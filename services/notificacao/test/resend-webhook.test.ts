import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { describe, test } from 'node:test';
import { assinaturaResendValida, extrairEventoResend } from '../src/webhooks/resend';
import { transicaoWebhookEmail } from '../src/webhooks/servico';

const SEGREDO_BRUTO = Buffer.from('segredo-teste-resend-webhook-12345');
const SEGREDO = `whsec_${SEGREDO_BRUTO.toString('base64')}`;

function assinar(id: string, timestamp: string, corpo: string, segredo = SEGREDO_BRUTO): string {
  const assinatura = createHmac('sha256', segredo).update(`${id}.${timestamp}.${corpo}`).digest('base64');
  return `v1,${assinatura}`;
}

describe('Resend webhook: verificação de assinatura Svix', () => {
  const agora = 1_800_000_000;
  const corpo = Buffer.from(JSON.stringify({ type: 'email.delivered', created_at: '2026-12-04T15:00:00.000Z', data: { email_id: 're_123' } }));

  test('aceita assinatura v1 válida e lista com múltiplas assinaturas (rotação de segredo)', () => {
    const id = 'msg_01';
    const ts = String(agora - 30);
    const valida = assinar(id, ts, corpo.toString('utf8'));
    assert.equal(assinaturaResendValida(corpo, { id, timestamp: ts, signature: valida }, SEGREDO, agora), true);
    assert.equal(assinaturaResendValida(corpo, { id, timestamp: ts, signature: `v1,invalida== ${valida}` }, SEGREDO, agora), true);
  });

  test('recusa corpo adulterado, segredo errado, cabeçalho ausente ou timestamp expirado', () => {
    const id = 'msg_02';
    const ts = String(agora);
    const valida = assinar(id, ts, corpo.toString('utf8'));
    assert.equal(assinaturaResendValida(Buffer.from('{"adulterado":true}'), { id, timestamp: ts, signature: valida }, SEGREDO, agora), false);
    assert.equal(assinaturaResendValida(corpo, { id, timestamp: ts, signature: valida }, `whsec_${Buffer.from('outro').toString('base64')}`, agora), false);
    assert.equal(assinaturaResendValida(corpo, { id: undefined, timestamp: ts, signature: valida }, SEGREDO, agora), false);
    assert.equal(assinaturaResendValida(corpo, { id, timestamp: String(agora - 301), signature: assinar(id, String(agora - 301), corpo.toString('utf8')) }, SEGREDO, agora), false);
    assert.equal(assinaturaResendValida(corpo, { id, timestamp: String(agora + 301), signature: assinar(id, String(agora + 301), corpo.toString('utf8')) }, SEGREDO, agora), false);
    assert.equal(assinaturaResendValida(undefined, { id, timestamp: ts, signature: valida }, SEGREDO, agora), false);
  });
});

describe('Resend webhook: extração de evento e transições de estado', () => {
  test('extrai eventos de entrega e devolução sem expor e-mail do paciente no motivo', () => {
    const entregue = extrairEventoResend({
      type: 'email.delivered',
      created_at: '2026-12-04T15:00:00.000Z',
      data: { email_id: 're_1', to: ['paciente@example.test'] },
    });
    assert.ok(entregue);
    assert.equal(entregue.tipo, 'email.delivered');
    assert.equal(entregue.idExterno, 're_1');

    const devolvido = extrairEventoResend({
      type: 'email.bounced',
      created_at: '2026-12-04T15:01:00.000Z',
      data: {
        email_id: 're_2',
        to: ['paciente@example.test'],
        bounce: { type: 'Permanent', subType: 'Suppressed', message: 'paciente@example.test mailbox not found' },
      },
    });
    assert.ok(devolvido);
    assert.equal(devolvido.tipo, 'email.bounced');
    assert.equal(devolvido.idExterno, 're_2');
    assert.ok(devolvido.motivo && !devolvido.motivo.includes('paciente@example.test'));

    assert.equal(extrairEventoResend({ type: 'email.delivered', data: {} }), null);
    assert.equal(extrairEventoResend(null), null);
  });

  test('regras de transição preservam devolução e atualizam entrega corretamente', () => {
    assert.equal(transicaoWebhookEmail('aceito_provedor', 'email.delivered')?.novoStatus, 'entregue');
    assert.equal(transicaoWebhookEmail('incerto', 'email.delivered')?.novoStatus, 'entregue');
    assert.equal(transicaoWebhookEmail('aceito_provedor', 'email.bounced')?.novoStatus, 'devolvido');
    assert.equal(transicaoWebhookEmail('entregue', 'email.bounced')?.novoStatus, 'devolvido');
    assert.equal(transicaoWebhookEmail('aceito_provedor', 'email.failed')?.novoStatus, 'devolvido');
    // Não rebaixa devolvido para entregue se eventos chegarem fora de ordem.
    assert.equal(transicaoWebhookEmail('devolvido', 'email.delivered')?.novoStatus, undefined);
    // Atraso registra atividade sem mudar status.
    const atraso = transicaoWebhookEmail('aceito_provedor', 'email.delivery_delayed');
    assert.ok(atraso && atraso.novoStatus === undefined && atraso.acao === 'lembrete.atraso_entrega');
  });
});

describe('Ciclo completo de lembretes por e-mail com banco', { skip: !process.env.TEST_DATABASE_URL }, () => {
  test('agendamento, retry com mesma Idempotency-Key, remarcação com nova chave, entrega, devolução e reenvio', async (t) => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    process.env.RABBITMQ_URL = 'amqp://localhost';
    const { prisma } = await import('../src/db');
    const { programar, reprogramar, cancelar } = await import('../src/lembretes/servico');
    const { iniciarRotinaEnvio } = await import('../src/envio/rotina-envio');
    const { tratarEvento } = await import('../src/consumidor/tratadores');
    const { CanalEmail, lerDestinosEmail } = await import('../src/canais/canal-email');
    const { processarEventoWebhookEmail } = await import('../src/webhooks/servico');
    const { reenviarLembreteComFalha } = await import('../src/lembretes/resolucao');
    const { criarEnvelope } = await import('@clinica/eventos');
    t.after(() => prisma.$disconnect());

    const cpf = '00000032001';
    const email = 'teste-ciclo@example.test';
    const idConsulta = crypto.randomUUID();
    const cfg = { token: 're_test', remetente: 'Clínica Digital <lembretes@clinica.example.test>', destinosPermitidos: lerDestinosEmail(email) };

    await prisma.eventoWebhookEmail.deleteMany({ where: { idConsulta } });
    await prisma.atividade.deleteMany({ where: { idConsulta } });
    await prisma.lembrete.deleteMany({ where: { idConsulta } });
    await prisma.autorizacaoContato.deleteMany({ where: { cpf } });
    await prisma.contatoPaciente.deleteMany({ where: { cpf } });

    try {
      // 1. Cadastra contato e autoriza e-mail
      await prisma.$transaction(async (tx) => {
        await tratarEvento(tx, criarEnvelope({
          tipo: 'paciente.atualizado', origem: 'cadastro', id_correlacao: idConsulta,
          payload: { id_paciente: idConsulta, cpf, nome: 'Paciente Ciclo', telefone: '81900000001', email, revisao: 1 },
        }));
        await tx.autorizacaoContato.create({
          data: { cpf, canal: 'email', idPaciente: idConsulta, situacao: 'autorizado', versao: 1, registradoEm: new Date() },
        });
        await programar(tx, {
          id_consulta: idConsulta,
          paciente: { cpf, nome: 'Paciente Ciclo', telefone: '81900000001' },
          profissional: 'Dra. Teste',
          especialidade: 'Cardiologia',
          inicio: new Date(Date.now() + 3_600_000).toISOString(),
          sequencia: 1,
        }, `${idConsulta}-ev-1`);
      });

      // 2. Primeira tentativa retorna 429 (rate limit), segunda aceita; ambas devem usar a MESMA Idempotency-Key!
      const chavesRecebidas: string[] = [];
      let chamada = 0;
      const canal = new CanalEmail(cfg, async (_url, init) => {
        chamada++;
        const headers = init?.headers as Record<string, string>;
        chavesRecebidas.push(headers['Idempotency-Key']);
        if (chamada === 1) return new Response('rate limit', { status: 429 });
        return Response.json({ id: `re_email_${chamada}` });
      });

      const parar = iniciarRotinaEnvio(canal, 20, 3);
      try {
        const limite = Date.now() + 6000;
        let l = await prisma.lembrete.findUniqueOrThrow({ where: { idConsulta } });
        while (['programado', 'enviando'].includes(l.status) && Date.now() < limite) {
          await new Promise((r) => setTimeout(r, 40));
          l = await prisma.lembrete.findUniqueOrThrow({ where: { idConsulta } });
        }
        assert.equal(l.status, 'aceito_provedor');
        assert.equal(l.idExterno, 're_email_2');
        assert.equal(chavesRecebidas.length, 2);
        assert.ok(chavesRecebidas[0]);
        assert.equal(chavesRecebidas[0], chavesRecebidas[1], 'novas tentativas do mesmo envio devem usar a mesma Idempotency-Key');

        // 3. Webhook email.delivered atualiza para entregue (idempotente por svix-id)
        await processarEventoWebhookEmail({ idEvento: 'svix-1', tipo: 'email.delivered', idExterno: 're_email_2', ocorridoEm: new Date() });
        await processarEventoWebhookEmail({ idEvento: 'svix-1', tipo: 'email.delivered', idExterno: 're_email_2', ocorridoEm: new Date() });
        l = await prisma.lembrete.findUniqueOrThrow({ where: { idConsulta } });
        assert.equal(l.status, 'entregue');
        assert.ok(l.entregueEm);

        // 4. Webhook email.bounced marca devolvido e permite ação clara de reenvio
        await processarEventoWebhookEmail({ idEvento: 'svix-2', tipo: 'email.bounced', idExterno: 're_email_2', ocorridoEm: new Date(), motivo: 'E-mail devolvido pelo provedor (Permanent)' });
        l = await prisma.lembrete.findUniqueOrThrow({ where: { idConsulta } });
        assert.equal(l.status, 'devolvido');
        assert.ok(l.devolvidoEm);

        // 5. Reenvio após devolução incrementa cicloReenvio -> gera nova Idempotency-Key
        await reenviarLembreteComFalha(idConsulta, 'Recepcionista Teste');
        const limite2 = Date.now() + 6000;
        l = await prisma.lembrete.findUniqueOrThrow({ where: { idConsulta } });
        while (['programado', 'enviando'].includes(l.status) && Date.now() < limite2) {
          await new Promise((r) => setTimeout(r, 40));
          l = await prisma.lembrete.findUniqueOrThrow({ where: { idConsulta } });
        }
        assert.equal(l.status, 'aceito_provedor');
        assert.equal(chavesRecebidas.length, 3);
        assert.notEqual(chavesRecebidas[2], chavesRecebidas[0], 'reenvio após devolução deve usar nova Idempotency-Key');

        // 6. Remarcação reprograma e cancelamento posterior cancela
        await prisma.$transaction(async (tx) => {
          await reprogramar(tx, {
            id_consulta: idConsulta,
            paciente: { cpf, nome: 'Paciente Ciclo', telefone: '81900000001' },
            profissional: 'Dra. Teste',
            especialidade: 'Cardiologia',
            inicio: new Date(Date.now() + 72 * 3_600_000).toISOString(),
            sequencia: 2,
          }, `${idConsulta}-ev-2`);
        });
        l = await prisma.lembrete.findUniqueOrThrow({ where: { idConsulta } });
        assert.equal(l.status, 'programado');
        assert.equal(l.entregueEm, null);
        assert.equal(l.devolvidoEm, null);

        await prisma.$transaction(async (tx) => {
          await cancelar(tx, {
            id_consulta: idConsulta,
            paciente: { cpf, nome: 'Paciente Ciclo', telefone: '81900000001' },
            profissional: 'Dra. Teste',
            especialidade: 'Cardiologia',
            inicio: new Date(Date.now() + 72 * 3_600_000).toISOString(),
            sequencia: 3,
          }, `${idConsulta}-ev-3`);
        });
        l = await prisma.lembrete.findUniqueOrThrow({ where: { idConsulta } });
        assert.equal(l.status, 'cancelado');
      } finally {
        parar();
      }
    } finally {
      await prisma.eventoWebhookEmail.deleteMany({ where: { idConsulta } });
      await prisma.atividade.deleteMany({ where: { idConsulta } });
      await prisma.lembrete.deleteMany({ where: { idConsulta } });
      await prisma.autorizacaoContato.deleteMany({ where: { cpf } });
      await prisma.contatoPaciente.deleteMany({ where: { cpf } });
    }
  });
});
