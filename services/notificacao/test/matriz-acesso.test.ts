import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, mock, test } from 'node:test';
import { alcanceDe, modeloDoPerfil, type Acao, type IdentidadeAcesso } from '@clinica/eventos';

/**
 * Conformidade com a matriz de acesso (docs/matriz-acesso.md): cada rota da Notificação, para cada
 * perfil de funcionário, libera ou nega o que a matriz define. Nenhuma ação daqui é "por registro".
 * Sem banco nem RabbitMQ: o que passa da autorização falha depois (500/503).
 */
const IDENTIDADES: Record<string, IdentidadeAcesso> = {
  administrador: { id: 'u-admin', nome: 'Admin', perfil: 'administrador', profissionalId: null },
  gerente: { id: 'u-gerente', nome: 'Gerência', perfil: 'gerente', profissionalId: null },
  recepcionista: { id: 'u-recepcao', nome: 'Recepção', perfil: 'recepcionista', profissionalId: null },
  profissional: { id: 'u-medico', nome: 'Médico', perfil: 'profissional', profissionalId: '11111111-1111-4111-8111-111111111111' },
};
const PACIENTE: IdentidadeAcesso = { id: 'u-paciente', nome: 'Paciente', perfil: 'paciente', profissionalId: null, pacienteId: '66666666-6666-4666-8666-666666666666' };
const CONSULTA = '33333333-3333-4333-8333-333333333333';
const ROTAS: { acao: Acao; metodo: string; caminho: string; corpo?: unknown }[] = [
  { acao: 'lembrete.ver', metodo: 'GET', caminho: '/lembretes' },
  { acao: 'lembrete.ver', metodo: 'GET', caminho: '/lembretes/painel' },
  { acao: 'lembrete.ver', metodo: 'GET', caminho: `/lembretes/${CONSULTA}/trilha` },
  { acao: 'lembrete.ver', metodo: 'GET', caminho: '/atividades' },
  { acao: 'lembrete.ver', metodo: 'GET', caminho: '/envio/configuracao' },
  { acao: 'lembrete.resolver', metodo: 'POST', caminho: `/lembretes/${CONSULTA}/resolucao`, corpo: { acao: 'marcar_enviado' } },
  { acao: 'lembrete.resolver', metodo: 'POST', caminho: `/lembretes/${CONSULTA}/reenviar`, corpo: {} },
  { acao: 'paciente.ver', metodo: 'GET', caminho: '/autorizacoes/44444444-4444-4444-8444-444444444444' },
  { acao: 'integracao.reprocessarErros', metodo: 'GET', caminho: '/operacao/erros' },
  { acao: 'integracao.reprocessarErros', metodo: 'POST', caminho: '/operacao/erros/evento-1/reprocessar' },
  { acao: 'integracao.reprocessarErros', metodo: 'GET', caminho: '/operacao/reprocessamentos' },
];

let base = '';
let servidor: Server;
before(async () => {
  // Endereço sem servidor: a configuração exige a variável, e nenhuma conexão chega a abrir.
  process.env.RABBITMQ_URL = 'amqp://teste:teste@127.0.0.1:1';
  process.env.OPERACAO_HABILITADA = 'true';
  // URL inválida de propósito: o Prisma recusa na hora, e nenhuma rota liberada lê ou grava dados reais.
  process.env.DATABASE_URL = 'sem-banco://';
  delete process.env.TEST_CONTROLS;
  mock.method(console, 'error', () => {}); // as rotas liberadas falham sem banco, de propósito
  const { criarApp } = await import('../src/app');
  servidor = criarApp((authorization) => ({ ...IDENTIDADES, paciente: PACIENTE })[authorization?.replace('Bearer ', '') ?? ''] ?? null).listen(0);
  await new Promise((resolve) => servidor.once('listening', resolve));
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
});
after(() => new Promise<void>((resolve) => servidor.close(() => resolve())));

test('matriz de acesso: as rotas da Notificação liberam e negam o que a matriz define para cada perfil', async () => {
  const divergencias: string[] = [];
  for (const [perfil, identidade] of Object.entries(IDENTIDADES)) {
    const modelo = modeloDoPerfil(identidade.perfil)!;
    for (const rota of ROTAS) {
      const resposta = await fetch(`${base}${rota.caminho}`, {
        method: rota.metodo,
        headers: { Authorization: `Bearer ${perfil}`, 'Content-Type': 'application/json' },
        ...(rota.corpo === undefined ? {} : { body: JSON.stringify(rota.corpo) }),
      });
      assert.notEqual(resposta.status, 401, `${perfil} ${rota.metodo} ${rota.caminho}: a identidade foi aceita`);
      const obtido = resposta.status !== 403;
      const esperado = alcanceDe(modelo, rota.acao) !== null;
      if (obtido !== esperado) divergencias.push(`${perfil} ${rota.metodo} ${rota.caminho} [${rota.acao}]: matriz ${esperado ? 'libera' : 'nega'}, serviço ${obtido ? 'libera' : 'nega'}`);
    }
  }
  assert.deepEqual(divergencias, []);
});

test('matriz de acesso: o paciente fica fora da matriz e não usa nenhuma rota da Notificação', async () => {
  for (const rota of ROTAS) {
    const resposta = await fetch(`${base}${rota.caminho}`, { method: rota.metodo, headers: { Authorization: 'Bearer paciente', 'Content-Type': 'application/json' }, ...(rota.corpo === undefined ? {} : { body: JSON.stringify(rota.corpo) }) });
    assert.equal(resposta.status, 403, `${rota.metodo} ${rota.caminho}`);
  }
});
