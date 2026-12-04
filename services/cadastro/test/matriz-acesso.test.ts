import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, mock, test } from 'node:test';
import { alcanceDoFuncionario, DURACAO_ACESSO_MS, emitirAcesso, funcionarioDe, podeExecutar, type Acao, type Identidade } from '@clinica/eventos';

/**
 * Conformidade com a matriz de acesso (docs/matriz-acesso.md): cada rota do Cadastro, para cada
 * perfil de funcionário, libera ou nega o que a matriz define, inclusive sobre de quem é a conta.
 * Sem banco: a sessão aberta (com as permissões individuais da conta) é simulada; o que passa da autorização
 * falha depois no banco.
 */
const IDENTIDADES: Record<string, Identidade> = {
  administrador: { id: 'u-admin', nome: 'Admin', perfil: 'administrador', profissionalId: null },
  gerente: { id: 'u-gerente', nome: 'Gerência', perfil: 'gerente', profissionalId: null },
  recepcionista: { id: 'u-recepcao', nome: 'Recepção', perfil: 'recepcionista', profissionalId: null },
  profissional: { id: 'u-medico', nome: 'Médico', perfil: 'profissional', profissionalId: '11111111-1111-4111-8111-111111111111' },
};
const OUTRA_CONTA = '55555555-5555-4555-8555-555555555555';
const PACIENTE = '44444444-4444-4444-8444-444444444444';
const novaConta = (perfil: string) => ({ nome: 'Conta de teste', email: 'conta@teste.invalid', senha: 'senha-de-teste-longa', perfil, ...(perfil === 'paciente' ? { pacienteId: PACIENTE } : {}) });

/** `conta`: dono do registro; `'eu'` = a conta de quem pede. Com lista de ações, basta uma (alcance "equipe"). */
const ROTAS: { acao: Acao | Acao[]; metodo: string; caminho: string; corpo?: unknown; conta?: string }[] = [
  { acao: 'paciente.ver', metodo: 'GET', caminho: '/pacientes' },
  { acao: 'paciente.ver', metodo: 'POST', caminho: '/pacientes/busca-cpf', corpo: { cpf: '00012345678' } },
  { acao: 'paciente.ver', metodo: 'GET', caminho: `/pacientes/${PACIENTE}` },
  { acao: 'paciente.ver', metodo: 'GET', caminho: `/pacientes/${PACIENTE}/autorizacoes` },
  { acao: 'paciente.editarContato', metodo: 'PATCH', caminho: `/pacientes/${PACIENTE}`, corpo: {} },
  { acao: 'paciente.registrarAutorizacao', metodo: 'POST', caminho: `/pacientes/${PACIENTE}/autorizacoes`, corpo: {} },
  { acao: 'paciente.abrirContaPortal', metodo: 'POST', caminho: '/usuarios', corpo: novaConta('paciente') },
  { acao: 'funcionario.gerenciar', metodo: 'POST', caminho: '/usuarios', corpo: novaConta('recepcionista') },
  { acao: 'funcionario.gerenciar', metodo: 'POST', caminho: '/usuarios', corpo: novaConta('gerente') },
  { acao: 'funcionario.gerenciar', metodo: 'PATCH', caminho: `/usuarios/${OUTRA_CONTA}`, corpo: { perfil: 'gerente' }, conta: OUTRA_CONTA },
  { acao: ['funcionario.gerenciar', 'funcionario.ajustarPermissoes'], metodo: 'GET', caminho: '/usuarios' },
  { acao: 'funcionario.gerenciar', metodo: 'GET', caminho: `/usuarios/${OUTRA_CONTA}`, conta: OUTRA_CONTA },
  { acao: 'funcionario.gerenciar', metodo: 'PATCH', caminho: `/usuarios/${OUTRA_CONTA}`, corpo: { nome: 'Outro nome' }, conta: OUTRA_CONTA },
  { acao: 'funcionario.gerenciar', metodo: 'PATCH', caminho: `/usuarios/${OUTRA_CONTA}/status`, corpo: { ativo: false }, conta: OUTRA_CONTA },
  { acao: ['funcionario.gerenciar', 'funcionario.ajustarPermissoes'], metodo: 'GET', caminho: `/usuarios/${OUTRA_CONTA}/permissoes` },
  { acao: ['funcionario.gerenciar', 'funcionario.ajustarPermissoes'], metodo: 'GET', caminho: `/usuarios/${OUTRA_CONTA}/auditoria` },
  { acao: 'funcionario.ajustarPermissoes', metodo: 'PUT', caminho: `/usuarios/${OUTRA_CONTA}/permissoes/consulta.remarcar`, corpo: { ajuste: 'negado' } },
  { acao: 'funcionario.ajustarPermissoes', metodo: 'DELETE', caminho: `/usuarios/${OUTRA_CONTA}/permissoes/consulta.remarcar` },
  { acao: ['funcionario.gerenciar', 'funcionario.ajustarPermissoes'], metodo: 'GET', caminho: '/usuarios/permissoes/delegaveis' },
  { acao: 'funcionario.gerenciar', metodo: 'PUT', caminho: '/usuarios/permissoes/delegaveis', corpo: { acoes: ['consulta.remarcar'] } },
  { acao: 'funcionario.gerenciar', metodo: 'GET', caminho: '/usuarios/auditoria/acesso' },
  { acao: 'conta.gerenciarPropria', metodo: 'GET', caminho: '/usuarios/minha-conta/permissoes', conta: 'eu' },
  { acao: 'conta.gerenciarPropria', metodo: 'POST', caminho: '/usuarios/logout', conta: 'eu' },
  { acao: 'conta.gerenciarPropria', metodo: 'PATCH', caminho: '/usuarios/minha-conta', corpo: { nome: 'Novo nome' }, conta: 'eu' },
  { acao: 'conta.gerenciarPropria', metodo: 'PATCH', caminho: '/usuarios/minha-conta/senha', corpo: { senhaAtual: 'senha-de-teste-longa', novaSenha: 'outra-senha-de-teste' }, conta: 'eu' },
];

const tokens: Record<string, string> = {};
/** Permissões individuais guardadas por conta, lidas a cada pedido pela sessão simulada. */
const EXCECOES: Record<string, { acao: string; ajuste: string }[]> = {};
let base = '';
let servidor: Server;
before(async () => {
  process.env.AUTH_SECRET = randomBytes(32).toString('hex');
  // URL inválida de propósito: o Prisma recusa na hora, e nenhuma rota liberada lê ou grava dados reais.
  process.env.DATABASE_URL = 'sem-banco://';
  const { prisma } = await import('../src/db');
  mock.method(console, 'error', () => {}); // as rotas liberadas falham sem banco, de propósito
  // Sessão aberta e conta ativa para os tokens deste teste (o id da sessão é o id da conta).
  (prisma.sessao as { findUnique: unknown }).findUnique = async ({ where }: { where: { id: string } }) =>
    ({ usuarioId: where.id, expiraEm: new Date(Date.now() + DURACAO_ACESSO_MS), encerradaEm: null, usuario: { ativo: true, excecoes: EXCECOES[where.id] ?? [] } });
  for (const [perfil, identidade] of Object.entries(IDENTIDADES)) tokens[perfil] = emitirAcesso(identidade, identidade.id);
  const { criarApp } = await import('../src/app');
  servidor = criarApp().listen(0);
  await new Promise((resolve) => servidor.once('listening', resolve));
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
});
after(() => new Promise<void>((resolve) => servidor.close(() => resolve())));

test('matriz de acesso: as rotas do Cadastro liberam e negam o que a matriz define para cada perfil', async () => {
  const divergencias: string[] = [];
  for (const [perfil, identidade] of Object.entries(IDENTIDADES)) {
    const funcionario = funcionarioDe(identidade)!;
    for (const rota of ROTAS) {
      const resposta = await fetch(`${base}${rota.caminho}`, {
        method: rota.metodo,
        headers: { Authorization: `Bearer ${tokens[perfil]}`, 'Content-Type': 'application/json' },
        ...(rota.corpo === undefined ? {} : { body: JSON.stringify(rota.corpo) }),
      });
      assert.notEqual(resposta.status, 401, `${perfil} ${rota.metodo} ${rota.caminho}: a sessão foi aceita`);
      const obtido = resposta.status !== 403;
      const esperado = Array.isArray(rota.acao)
        ? rota.acao.some((a) => alcanceDoFuncionario(funcionario, a) === 'equipe')
        : podeExecutar(funcionario, rota.acao, { contaId: rota.conta === 'eu' ? identidade.id : rota.conta });
      if (obtido !== esperado) divergencias.push(`${perfil} ${rota.metodo} ${rota.caminho} [${rota.acao}]: matriz ${esperado ? 'libera' : 'nega'}, serviço ${obtido ? 'libera' : 'nega'}`);
    }
  }
  assert.deepEqual(divergencias, []);
});

test('matriz de acesso: o paciente fica fora da matriz; no Cadastro usa só a própria conta', async () => {
  const paciente = { id: 'u-paciente', nome: 'Paciente', perfil: 'paciente' as const, profissionalId: null, pacienteId: PACIENTE };
  const token = emitirAcesso(paciente, paciente.id);
  for (const rota of ROTAS) {
    const resposta = await fetch(`${base}${rota.caminho}`, { method: rota.metodo, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(rota.corpo === undefined ? {} : { body: JSON.stringify(rota.corpo) }) });
    const esperado = rota.acao === 'conta.gerenciarPropria';
    assert.equal(resposta.status !== 403, esperado, `${rota.metodo} ${rota.caminho}`);
  }
});

test('sessão: GET /usuarios/sessao valida a sessão de qualquer perfil e devolve as permissões individuais atuais', async () => {
  for (const perfil of Object.keys(IDENTIDADES)) {
    const resposta = await fetch(`${base}/usuarios/sessao`, { headers: { Authorization: `Bearer ${tokens[perfil]}` } });
    assert.equal(resposta.status, 200, perfil);
    assert.deepEqual(await resposta.json(), { excecoes: {} }, perfil);
  }
  assert.equal((await fetch(`${base}/usuarios/sessao`)).status, 401);
});

test('permissões individuais: a revogação vale na sessão já aberta, sem novo login; restaurar devolve o acesso', async () => {
  const pedir = () => fetch(`${base}/pacientes/${PACIENTE}`, { method: 'PATCH', headers: { Authorization: `Bearer ${tokens.recepcionista}`, 'Content-Type': 'application/json' }, body: '{}' });
  const sessao = async () => (await (await fetch(`${base}/usuarios/sessao`, { headers: { Authorization: `Bearer ${tokens.recepcionista}` } })).json()) as { excecoes: object };
  const minhas = async () => (await (await fetch(`${base}/usuarios/minha-conta/permissoes`, { headers: { Authorization: `Bearer ${tokens.recepcionista}` } })).json()) as { permissoes: Record<string, string> };
  assert.notEqual((await pedir()).status, 403, 'a recepção edita o contato pelo modelo');
  EXCECOES['u-recepcao'] = [{ acao: 'paciente.editarContato', ajuste: 'negado' }];
  try {
    assert.equal((await pedir()).status, 403, 'revogada: o mesmo token passa a ser bloqueado');
    assert.deepEqual(await sessao(), { excecoes: { 'paciente.editarContato': 'negado' } }, 'os outros serviços recebem a revogação');
    assert.equal((await minhas()).permissoes['paciente.editarContato'], undefined, 'as telas também');
    // Uma linha inválida guardada (ação fixa) nunca amplia o acesso.
    EXCECOES['u-recepcao'] = [{ acao: 'funcionario.gerenciar', ajuste: 'equipe' }];
    assert.equal((await fetch(`${base}/usuarios`, { headers: { Authorization: `Bearer ${tokens.recepcionista}` } })).status, 403);
  } finally { delete EXCECOES['u-recepcao']; }
  assert.notEqual((await pedir()).status, 403, 'restaurada: volta ao modelo');
});
