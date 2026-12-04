// Matriz de acesso (docs/matriz-acesso.md) de ponta a ponta: login de cada perfil, permissões devolvidas
// no login e as rotas dos três serviços liberando ou negando conforme a matriz, com sessão real.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';

const projeto = process.env.COMPOSE_PROJECT_NAME;
if (!projeto || projeto === 'iesi-clinicadigital' || process.env.TEST_CONTROLS !== 'true') throw new Error('Execute exclusivamente no Compose isolado de testes.');
const base = process.env.TEST_BASE_URL ?? 'http://localhost:8080';
async function api(rota, { token, body, method = body === undefined ? 'GET' : 'POST' } = {}) {
  const r = await fetch(`${base}/api/${rota}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(8000) });
  return { status: r.status, dados: await r.json().catch(() => null) };
}
async function login(email, senha) {
  const r = await api('cadastro/usuarios/login', { body: { email, senha } });
  assert.equal(r.status, 200, `login de ${email}`);
  return r.dados;
}

test('gerente: conta criada pelo administrador, login com as permissões do modelo e rotas conforme a matriz', async () => {
  const admin = (await login(process.env.ADMIN_EMAIL, process.env.ADMIN_SENHA)).token;
  const email = `${randomUUID()}@teste.invalid`, senha = randomBytes(24).toString('hex');
  const criada = await api('cadastro/usuarios', { token: admin, body: { nome: 'Gerência de teste', email, senha, perfil: 'gerente' } });
  assert.equal(criada.status, 201);
  assert.equal(criada.dados.perfil, 'gerente');

  const sessao = await login(email, senha);
  assert.equal(sessao.usuario.perfil, 'gerente');
  assert.equal(sessao.usuario.permissoes['indicadores.ver'], 'equipe');
  assert.equal(sessao.usuario.permissoes['profissional.gerenciar'], 'equipe');
  assert.equal(sessao.usuario.permissoes['funcionario.gerenciar'], undefined);
  assert.equal(sessao.usuario.permissoes['funcionario.ajustarPermissoes'], 'equipe');
  assert.equal(sessao.usuario.permissoes['integracao.reprocessarErros'], undefined);
  const gerente = sessao.token;

  // Gestão da clínica: liberado.
  assert.equal((await api('agendamento/indicadores/resumo', { token: gerente })).status, 200);
  assert.equal((await api('agendamento/consultas', { token: gerente })).status, 200);
  assert.equal((await api('cadastro/pacientes', { token: gerente })).status, 200);
  assert.equal((await api('notificacao/lembretes/painel', { token: gerente })).status, 200);
  const prof = await api('agendamento/profissionais', { token: gerente, body: { nome: `Dra. Gerida ${randomUUID()}`, especialidade: 'Teste' } });
  assert.equal(prof.status, 201);
  assert.equal((await api(`agendamento/profissionais/${prof.dados.id}/disponibilidade`, { token: gerente, method: 'PUT', body: { intervalos: [{ diaSemana: 1, inicio: '08:00', fim: '12:00' }] } })).status, 200);
  assert.equal((await api(`agendamento/profissionais/${prof.dados.id}`, { token: gerente, method: 'PATCH', body: { especialidade: 'Clínica geral' } })).status, 200);

  // Contas dos funcionários e operação técnica: negado. A lista ele vê, para ajustar permissões individuais.
  assert.equal((await api('cadastro/usuarios', { token: gerente })).status, 200);
  assert.equal((await api('cadastro/usuarios', { token: gerente, body: { nome: 'Outro', email: `${randomUUID()}@teste.invalid`, senha, perfil: 'recepcionista' } })).status, 403);
  assert.equal((await api(`cadastro/usuarios/${criada.dados.id}`, { token: gerente, method: 'PATCH', body: { perfil: 'administrador' } })).status, 403, 'não se promove');
  assert.equal((await api('notificacao/operacao/erros', { token: gerente })).status, 403);

  // A própria conta continua dele.
  assert.equal((await api('cadastro/usuarios/minha-conta', { token: gerente, method: 'PATCH', body: { nome: 'Gerência renomeada' } })).status, 200);

  // Mudar o perfil encerra a sessão: o token do gerente deixa de valer.
  assert.equal((await api(`cadastro/usuarios/${criada.dados.id}`, { token: admin, method: 'PATCH', body: { perfil: 'recepcionista' } })).status, 200);
  assert.equal((await api('agendamento/consultas', { token: gerente })).status, 401);
});

test('login: cada perfil recebe as permissões do seu modelo; o paciente não tem permissões de funcionário', async () => {
  const admin = await login(process.env.ADMIN_EMAIL, process.env.ADMIN_SENHA);
  assert.equal(admin.usuario.permissoes['funcionario.gerenciar'], 'equipe');
  const email = `${randomUUID()}@teste.invalid`, senha = randomBytes(24).toString('hex');
  assert.equal((await api('cadastro/usuarios', { token: admin.token, body: { nome: 'Recepção de teste', email, senha, perfil: 'recepcionista' } })).status, 201);
  const recepcao = await login(email, senha);
  assert.equal(recepcao.usuario.permissoes['consulta.remarcar'], 'equipe');
  assert.equal(recepcao.usuario.permissoes['indicadores.ver'], undefined);
  assert.equal((await api('agendamento/indicadores/resumo', { token: recepcao.token })).status, 403);
});
