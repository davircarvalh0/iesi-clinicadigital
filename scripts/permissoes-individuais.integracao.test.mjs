// Permissões individuais por funcionário (docs/matriz-acesso.md), de ponta a ponta pela API real:
// conceder, revogar e restaurar; a revogação vale na sessão já aberta; o que o gerente pode delegar; a trilha.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { api, as, criarConta, criarProfissional, entrarAdmin, pacienteComConsulta, segundaFutura } from './apoio-api.mjs';

const permissao = (visao, acao) => visao.acoes.find((a) => a.acao === acao);
const ajustar = (token, conta, acao, ajuste) => api(`cadastro/usuarios/${conta.id}/permissoes/${acao}`, { token, method: 'PUT', body: { ajuste } });
const restaurar = (token, conta, acao) => api(`cadastro/usuarios/${conta.id}/permissoes/${acao}`, { token, method: 'DELETE' });
const remarcar = (token, consulta, inicio) => api(`agendamento/consultas/${consulta.id}`, { token, method: 'PATCH', body: { inicio } });
const trilhaDe = async (token, conta) => (await api(`cadastro/usuarios/${conta.id}/auditoria`, { token })).dados;

test('aceite: o gerente concede a uma atendente acesso para remarcar, revoga, e a API bloqueia na sessão que já estava aberta', { timeout: 120_000 }, async () => {
  const admin = await entrarAdmin();
  const dia = segundaFutura();
  const profissional = await criarProfissional(admin, 'Profissional Permissões');
  const { consulta } = await pacienteComConsulta(admin, profissional, as(dia, '08:00'));
  const gerente = await criarConta(admin, 'gerente');
  // A sessão da atendente fica aberta do começo ao fim: nenhum novo login.
  const atendente = await criarConta(admin, 'recepcionista');

  // Ponto de partida "só atendentes autorizados remarcam": a administração tira o remarcar desta atendente.
  const revogadaPeloAdmin = await ajustar(admin, atendente, 'consulta.remarcar', 'negado');
  assert.equal(revogadaPeloAdmin.status, 200, JSON.stringify(revogadaPeloAdmin.dados));
  assert.equal(permissao(revogadaPeloAdmin.dados, 'consulta.remarcar').origem, 'revogada');
  assert.equal((await remarcar(atendente.token, consulta, as(dia, '08:30'))).status, 403, 'sem autorização, não remarca');

  // 1. O gerente concede.
  const concedida = await ajustar(gerente.token, atendente, 'consulta.remarcar', 'equipe');
  assert.equal(concedida.status, 200, JSON.stringify(concedida.dados));
  assert.equal(permissao(concedida.dados, 'consulta.remarcar').efetiva, 'equipe');
  assert.equal((await api('cadastro/usuarios/minha-conta/permissoes', { token: atendente.token })).dados.permissoes['consulta.remarcar'], 'equipe');
  const remarcada = await remarcar(atendente.token, consulta, as(dia, '08:30'));
  assert.equal(remarcada.status, 200, JSON.stringify(remarcada.dados));

  // 2. O gerente revoga.
  const revogada = await ajustar(gerente.token, atendente, 'consulta.remarcar', 'negado');
  assert.equal(revogada.status, 200, JSON.stringify(revogada.dados));
  assert.equal(permissao(revogada.dados, 'consulta.remarcar').origem, 'revogada');

  // 3. A mesma sessão, ainda aberta, é bloqueada na hora; o resto do acesso continua.
  assert.equal((await remarcar(atendente.token, consulta, as(dia, '09:00'))).status, 403, 'a API bloqueia na sessão aberta');
  assert.equal((await api('agendamento/consultas', { token: atendente.token })).status, 200, 'a sessão continua válida');
  assert.equal((await api('cadastro/usuarios/minha-conta/permissoes', { token: atendente.token })).dados.permissoes['consulta.remarcar'], undefined);
  const agora = await api(`agendamento/consultas/${consulta.id}`, { token: admin });
  assert.equal(Date.parse(agora.dados.inicio), Date.parse(as(dia, '08:30')), 'a remarcação bloqueada não mudou a consulta');

  // A trilha diz quem mudou, quando e o quê.
  const trilha = await trilhaDe(admin, atendente);
  const doGerente = trilha.filter((e) => e.autorId === gerente.id);
  assert.deepEqual(doGerente.map((e) => e.tipo), ['permissao_revogada', 'permissao_restaurada'], 'mais recente primeiro');
  for (const e of doGerente) {
    assert.equal(e.acao, 'consulta.remarcar');
    assert.equal(e.autorNome, 'Teste gerente');
    assert.equal(e.usuarioId, atendente.id);
    assert.ok(Date.parse(e.ocorridoEm) > Date.now() - 120_000);
  }
  assert.deepEqual([doGerente[0].antes, doGerente[0].depois], ['padrão do modelo (equipe)', 'negado']);
  assert.deepEqual([doGerente[1].antes, doGerente[1].depois], ['negado', 'padrão do modelo (equipe)']);
  assert.ok(trilha.some((e) => e.tipo === 'permissao_revogada' && e.autorId !== gerente.id), 'a revogação do administrador também');
  assert.ok(trilha.some((e) => e.tipo === 'conta_criada'));

  // Restaurar o padrão devolve o acesso do modelo, também sem novo login.
  assert.equal((await restaurar(gerente.token, atendente, 'consulta.remarcar')).status, 200);
  assert.equal((await remarcar(atendente.token, consulta, as(dia, '09:00'))).status, 200);
});

test('conceder "próprios" a um profissional: remarca só as consultas dele', { timeout: 120_000 }, async () => {
  const admin = await entrarAdmin();
  const dia = segundaFutura();
  const [dele, outro] = [await criarProfissional(admin, 'Profissional Próprio'), await criarProfissional(admin, 'Profissional Outro')];
  const { consulta: sua } = await pacienteComConsulta(admin, dele, as(dia, '14:00'));
  const { consulta: alheia } = await pacienteComConsulta(admin, outro, as(dia, '14:00'));
  const gerente = await criarConta(admin, 'gerente');
  const medico = await criarConta(admin, 'profissional', { profissionalId: dele.id });

  assert.equal((await remarcar(medico.token, sua, as(dia, '14:30'))).status, 403, 'pelo modelo, o profissional não remarca');
  const concedida = await ajustar(gerente.token, medico, 'consulta.remarcar', 'proprios');
  assert.equal(concedida.status, 200, JSON.stringify(concedida.dados));
  assert.equal(permissao(concedida.dados, 'consulta.remarcar').origem, 'concedida');
  assert.equal((await remarcar(medico.token, sua, as(dia, '14:30'))).status, 200);
  assert.equal((await remarcar(medico.token, alheia, as(dia, '14:30'))).status, 404, 'a de outro profissional nem aparece');
  assert.equal((await ajustar(gerente.token, medico, 'consulta.remarcar', 'equipe')).status, 200, 'o gerente tem equipe e pode delegar até equipe');
});

test('limites: o que o gerente não pode ajustar, regras inválidas e o que o administrador libera para delegar', { timeout: 120_000 }, async () => {
  const admin = await entrarAdmin();
  const gerente = await criarConta(admin, 'gerente');
  const outroGerente = await criarConta(admin, 'gerente');
  const atendente = await criarConta(admin, 'recepcionista');
  const administrador = await criarConta(admin, 'administrador');

  // O gerente vê a equipe (para ajustar), mas não cria nem edita contas.
  assert.equal((await api('cadastro/usuarios', { token: gerente.token })).status, 200);
  assert.equal((await api(`cadastro/usuarios/${atendente.id}`, { token: gerente.token, method: 'PATCH', body: { perfil: 'gerente' } })).status, 403);
  assert.equal((await api(`cadastro/usuarios/${atendente.id}/permissoes`, { token: gerente.token })).status, 200);

  // 403: fora do que o gerente pode fazer.
  assert.equal((await ajustar(gerente.token, atendente, 'paciente.editarContato', 'negado')).status, 403, 'não liberada para delegar');
  assert.equal((await ajustar(gerente.token, outroGerente, 'consulta.remarcar', 'negado')).status, 403, 'outro gerente');
  assert.equal((await ajustar(gerente.token, gerente, 'consulta.remarcar', 'negado')).status, 403, 'a própria conta');
  assert.equal((await ajustar(atendente.token, atendente, 'consulta.remarcar', 'equipe')).status, 403, 'a recepção não ajusta');
  assert.equal((await api('cadastro/usuarios/permissoes/delegaveis', { token: gerente.token, method: 'PUT', body: { acoes: [] } })).status, 403);
  assert.equal((await api('cadastro/usuarios/auditoria/acesso', { token: gerente.token })).status, 403);

  // 400: regras que não existem para ninguém.
  assert.equal((await ajustar(admin, atendente, 'funcionario.gerenciar', 'equipe')).status, 400, 'ação fixa do perfil');
  assert.equal((await ajustar(admin, administrador, 'consulta.remarcar', 'negado')).status, 400, 'administrador não recebe exceções');
  assert.equal((await ajustar(admin, atendente, 'consulta.remarcar', 'tudo')).status, 400);
  assert.equal((await ajustar(admin, atendente, 'acao.inexistente', 'equipe')).status, 400);
  assert.equal((await ajustar(admin, { id: '00000000-0000-4000-8000-000000000000' }, 'consulta.remarcar', 'negado')).status, 404);

  // O administrador decide o que o gerente delega: tirar o remarcar da lista bloqueia o gerente.
  const antes = (await api('cadastro/usuarios/permissoes/delegaveis', { token: admin })).dados.acoes;
  try {
    const semRemarcar = antes.filter((a) => a !== 'consulta.remarcar');
    const salvo = await api('cadastro/usuarios/permissoes/delegaveis', { token: admin, method: 'PUT', body: { acoes: semRemarcar } });
    assert.equal(salvo.status, 200, JSON.stringify(salvo.dados));
    assert.equal((await ajustar(gerente.token, atendente, 'consulta.remarcar', 'negado')).status, 403);
    assert.equal((await ajustar(gerente.token, atendente, 'consulta.cancelar', 'negado')).status, 200, 'o restante continua delegável');
    assert.equal((await api('cadastro/usuarios/permissoes/delegaveis', { token: admin, method: 'PUT', body: { acoes: ['funcionario.gerenciar'] } })).status, 400, 'só ações que o gerente tem e que aceitam ajuste');
    const geral = (await api('cadastro/usuarios/auditoria/acesso', { token: admin })).dados;
    assert.ok(geral.some((e) => e.tipo === 'delegaveis_alterados' && e.depois === (semRemarcar.join(', ') || 'nenhuma')));
  } finally {
    assert.equal((await api('cadastro/usuarios/permissoes/delegaveis', { token: admin, method: 'PUT', body: { acoes: antes } })).status, 200);
  }
});

test('mudar o perfil restaura o padrão: as exceções eram relativas ao modelo antigo', { timeout: 60_000 }, async () => {
  const admin = await entrarAdmin();
  const conta = await criarConta(admin, 'recepcionista');
  assert.equal((await ajustar(admin, conta, 'consulta.cancelar', 'negado')).status, 200);
  assert.equal((await api(`cadastro/usuarios/${conta.id}`, { token: admin, method: 'PATCH', body: { perfil: 'gerente' } })).status, 200);
  const visao = (await api(`cadastro/usuarios/${conta.id}/permissoes`, { token: admin })).dados;
  assert.ok(visao.acoes.every((a) => a.origem === 'modelo'));
  const trilha = await trilhaDe(admin, conta);
  assert.deepEqual(trilha.slice(0, 2).map((e) => e.tipo).sort(), ['perfil_alterado', 'permissao_restaurada']);
});
