import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { before, describe, test } from 'node:test';
import { ErroHttp } from '../src/http/erros';

const bancoTeste = process.env.TEST_DATABASE_URL;
let webhook: typeof import('../src/webhooks/resend');
let servicoWebhook: typeof import('../src/webhooks/servico');
let resolucao: typeof import('../src/lembretes/resolucao');

before(async () => {
  // Essas importações inicializam o Prisma. Configure o banco de teste antes de carregar o cliente.
  if (bancoTeste) {
    process.env.DATABASE_URL = bancoTeste;
    process.env.RABBITMQ_URL = 'amqp://localhost';
  }
  [webhook, servicoWebhook, resolucao] = await Promise.all([
    import('../src/webhooks/resend'), import('../src/webhooks/servico'), import('../src/lembretes/resolucao'),
  ]);
});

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
    const { assinaturaResendValida } = webhook;
    const id = 'msg_01';
    const ts = String(agora - 30);
    const valida = assinar(id, ts, corpo.toString('utf8'));
    assert.equal(assinaturaResendValida(corpo, { id, timestamp: ts, signature: valida }, SEGREDO, agora), true);
    assert.equal(assinaturaResendValida(corpo, { id, timestamp: ts, signature: `v1,invalida== ${valida}` }, SEGREDO, agora), true);
  });

  test('recusa corpo adulterado, segredo errado, cabeçalho ausente ou timestamp expirado', () => {
    const { assinaturaResendValida } = webhook;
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
    const { extrairEventoResend } = webhook;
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
    const { transicaoWebhookEmail } = servicoWebhook;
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

  test('bloqueia reenvio de lembrete devolvido ou com falha quando a consulta foi cancelada', () => {
    const { validarReenvioComFalha } = resolucao;
    const agora = new Date('2026-12-04T12:00:00Z');
    const futuro = new Date('2026-12-05T12:00:00Z');
    assert.throws(
      () => validarReenvioComFalha({ status: 'devolvido', inicioConsulta: futuro, consultaCanceladaEm: agora }, agora),
      (erro: unknown) => erro instanceof ErroHttp && erro.status === 409 && /cancelada/i.test(erro.message),
    );
    assert.throws(
      () => validarReenvioComFalha({ status: 'falhou', inicioConsulta: futuro, consultaCanceladaEm: agora }, agora),
      (erro: unknown) => erro instanceof ErroHttp && erro.status === 409 && /cancelada/i.test(erro.message),
    );
    assert.doesNotThrow(() => validarReenvioComFalha({ status: 'devolvido', inicioConsulta: futuro, consultaCanceladaEm: null }, agora));
  });
});

describe('Ciclo completo de lembretes por e-mail com banco', { skip: !bancoTeste }, () => {
  test('agendamento, retry com mesma Idempotency-Key, remarcação com nova chave, entrega, devolução e reenvio', async (t) => {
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

  test('webhook antecipado (antes da gravação do idExterno) fica pendente e é reaplicado ao salvar o aceite', async (t) => {
    const { prisma } = await import('../src/db');
    const { programar } = await import('../src/lembretes/servico');
    const { iniciarRotinaEnvio } = await import('../src/envio/rotina-envio');
    const { tratarEvento } = await import('../src/consumidor/tratadores');
    const { CanalEmail, lerDestinosEmail } = await import('../src/canais/canal-email');
    const { processarEventoWebhookEmail } = await import('../src/webhooks/servico');
    const { criarEnvelope } = await import('@clinica/eventos');
    t.after(() => prisma.$disconnect());

    const cpf = '00000032002';
    const email = 'webhook-cedo@example.test';
    const idConsulta = crypto.randomUUID();
    const idExterno = `re_cedo_${idConsulta.slice(0, 8)}`;
    const idEventoWebhook = `svix-cedo-${idConsulta.slice(0, 8)}`;
    const cfg = { token: 're_test', remetente: 'Clínica Digital <lembretes@clinica.example.test>', destinosPermitidos: lerDestinosEmail(email) };

    await prisma.eventoWebhookEmail.deleteMany({ where: { idExterno } });
    await prisma.atividade.deleteMany({ where: { idConsulta } });
    await prisma.lembrete.deleteMany({ where: { idConsulta } });
    await prisma.autorizacaoContato.deleteMany({ where: { cpf } });
    await prisma.contatoPaciente.deleteMany({ where: { cpf } });

    try {
      await prisma.$transaction(async (tx) => {
        await tratarEvento(tx, criarEnvelope({
          tipo: 'paciente.atualizado', origem: 'cadastro', id_correlacao: idConsulta,
          payload: { id_paciente: idConsulta, cpf, nome: 'Paciente Webhook Cedo', telefone: '81900000002', email, revisao: 1 },
        }));
        await tx.autorizacaoContato.create({
          data: { cpf, canal: 'email', idPaciente: idConsulta, situacao: 'autorizado', versao: 1, registradoEm: new Date() },
        });
        await programar(tx, {
          id_consulta: idConsulta,
          paciente: { cpf, nome: 'Paciente Webhook Cedo', telefone: '81900000002' },
          profissional: 'Dra. Teste',
          especialidade: 'Cardiologia',
          inicio: new Date(Date.now() + 3_600_000).toISOString(),
          sequencia: 1,
        }, `${idConsulta}-ev-1`);
      });

      // Webhook chega ANTES de a rotina gravar idExterno no banco.
      const antes = await processarEventoWebhookEmail({
        idEvento: idEventoWebhook,
        tipo: 'email.delivered',
        idExterno,
        ocorridoEm: new Date(),
      });
      assert.equal(antes.processado, false);
      const pendente = await prisma.eventoWebhookEmail.findUniqueOrThrow({ where: { idEvento: idEventoWebhook } });
      assert.equal(pendente.aplicadoEm, null);

      // Agora a rotina envia e recebe o mesmo idExterno: deve reaplicar o evento pendente automaticamente.
      const parar = iniciarRotinaEnvio(new CanalEmail(cfg, async () => Response.json({ id: idExterno })), 20, 1);
      try {
        const limite = Date.now() + 5000;
        let l = await prisma.lembrete.findUniqueOrThrow({ where: { idConsulta } });
        while (['programado', 'enviando'].includes(l.status) && Date.now() < limite) {
          await new Promise((r) => setTimeout(r, 30));
          l = await prisma.lembrete.findUniqueOrThrow({ where: { idConsulta } });
        }
        assert.equal(l.status, 'entregue');
        assert.ok(l.entregueEm);
        const aplicado = await prisma.eventoWebhookEmail.findUniqueOrThrow({ where: { idEvento: idEventoWebhook } });
        assert.ok(aplicado.aplicadoEm);
        assert.equal(aplicado.idConsulta, idConsulta);
      } finally {
        parar();
      }
    } finally {
      await prisma.eventoWebhookEmail.deleteMany({ where: { idExterno } });
      await prisma.atividade.deleteMany({ where: { idConsulta } });
      await prisma.lembrete.deleteMany({ where: { idConsulta } });
      await prisma.autorizacaoContato.deleteMany({ where: { cpf } });
      await prisma.contatoPaciente.deleteMany({ where: { cpf } });
    }
  });

  test('devolução após cancelamento preserva trilha e bloqueia reenvio na API (409)', async (t) => {
    const { prisma } = await import('../src/db');
    const { programar, cancelar } = await import('../src/lembretes/servico');
    const { iniciarRotinaEnvio } = await import('../src/envio/rotina-envio');
    const { tratarEvento } = await import('../src/consumidor/tratadores');
    const { CanalEmail, lerDestinosEmail } = await import('../src/canais/canal-email');
    const { processarEventoWebhookEmail } = await import('../src/webhooks/servico');
    const { reenviarLembreteComFalha } = await import('../src/lembretes/resolucao');
    const { criarEnvelope } = await import('@clinica/eventos');
    t.after(() => prisma.$disconnect());

    const cpf = '00000032003';
    const email = 'bounce-cancelado@example.test';
    const idConsulta = crypto.randomUUID();
    const idExterno = `re_canc_${idConsulta.slice(0, 8)}`;
    const cfg = { token: 're_test', remetente: 'Clínica Digital <lembretes@clinica.example.test>', destinosPermitidos: lerDestinosEmail(email) };

    await prisma.eventoWebhookEmail.deleteMany({ where: { idExterno } });
    await prisma.atividade.deleteMany({ where: { idConsulta } });
    await prisma.lembrete.deleteMany({ where: { idConsulta } });
    await prisma.autorizacaoContato.deleteMany({ where: { cpf } });
    await prisma.contatoPaciente.deleteMany({ where: { cpf } });

    try {
      const inicioIso = new Date(Date.now() + 3_600_000).toISOString();
      await prisma.$transaction(async (tx) => {
        await tratarEvento(tx, criarEnvelope({
          tipo: 'paciente.atualizado', origem: 'cadastro', id_correlacao: idConsulta,
          payload: { id_paciente: idConsulta, cpf, nome: 'Paciente Cancelado', telefone: '81900000003', email, revisao: 1 },
        }));
        await tx.autorizacaoContato.create({
          data: { cpf, canal: 'email', idPaciente: idConsulta, situacao: 'autorizado', versao: 1, registradoEm: new Date() },
        });
        await programar(tx, {
          id_consulta: idConsulta,
          paciente: { cpf, nome: 'Paciente Cancelado', telefone: '81900000003' },
          profissional: 'Dra. Teste',
          especialidade: 'Cardiologia',
          inicio: inicioIso,
          sequencia: 1,
        }, `${idConsulta}-ev-1`);
      });

      const parar = iniciarRotinaEnvio(new CanalEmail(cfg, async () => Response.json({ id: idExterno })), 20, 1);
      try {
        const limite = Date.now() + 5000;
        let l = await prisma.lembrete.findUniqueOrThrow({ where: { idConsulta } });
        while (['programado', 'enviando'].includes(l.status) && Date.now() < limite) {
          await new Promise((r) => setTimeout(r, 30));
          l = await prisma.lembrete.findUniqueOrThrow({ where: { idConsulta } });
        }
        assert.equal(l.status, 'aceito_provedor');
      } finally {
        parar();
      }

      // Consulta é cancelada depois do aceite
      await prisma.$transaction(async (tx) => {
        await cancelar(tx, {
          id_consulta: idConsulta,
          paciente: { cpf, nome: 'Paciente Cancelado', telefone: '81900000003' },
          profissional: 'Dra. Teste',
          especialidade: 'Cardiologia',
          inicio: inicioIso,
          sequencia: 2,
        }, `${idConsulta}-ev-2`);
      });

      // Devolução chega depois do cancelamento
      await processarEventoWebhookEmail({
        idEvento: `svix-canc-${idConsulta.slice(0, 8)}`,
        tipo: 'email.bounced',
        idExterno,
        ocorridoEm: new Date(),
        motivo: 'E-mail devolvido pelo provedor (Permanent)',
      });
      const aposBounce = await prisma.lembrete.findUniqueOrThrow({ where: { idConsulta } });
      assert.equal(aposBounce.status, 'devolvido');
      assert.ok(aposBounce.consultaCanceladaEm);

      // Reenvio deve ser recusado com 409 e não voltar para programado
      await assert.rejects(
        () => reenviarLembreteComFalha(idConsulta, 'Recepcionista Teste'),
        (erro: unknown) => erro instanceof ErroHttp && erro.status === 409 && /cancelada/i.test(erro.message),
      );
      const final = await prisma.lembrete.findUniqueOrThrow({ where: { idConsulta } });
      assert.equal(final.status, 'devolvido');
    } finally {
      await prisma.eventoWebhookEmail.deleteMany({ where: { idExterno } });
      await prisma.atividade.deleteMany({ where: { idConsulta } });
      await prisma.lembrete.deleteMany({ where: { idConsulta } });
      await prisma.autorizacaoContato.deleteMany({ where: { cpf } });
      await prisma.contatoPaciente.deleteMany({ where: { cpf } });
    }
  });
});
