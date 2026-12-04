// Migração das contas atuais para as permissões individuais (20261203130000_permissoes_individuais):
// num banco temporário com contas de cada perfil já existentes, aplica as migrações reais do Cadastro e
// confere que cada funcionário fica com exatamente o acesso que tinha, com uma linha na trilha.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { excecoesValidasDe, modeloDoPerfil, permissoesDoPerfil } from '@clinica/eventos';

const projeto = process.env.COMPOSE_PROJECT_NAME;
if (!projeto || projeto === 'iesi-clinicadigital' || process.env.TEST_CONTROLS !== 'true') throw new Error('Execute exclusivamente no Compose isolado de testes.');
const BANCO = 'cadastro_migracao_permissoes';
const MIGRACOES = join(import.meta.dirname, '..', 'services', 'cadastro', 'prisma', 'migrations');
const ALVO = '20261203130000_permissoes_individuais';

function psql(sql, banco = BANCO) {
  return execFileSync('docker', ['compose', '-p', projeto, 'exec', '-T', 'db-cadastro', 'psql', '-U', 'cadastro', '-d', banco, '-v', 'ON_ERROR_STOP=1', '-qtA', '-F', '\t'],
    { input: sql, encoding: 'utf8' }).trim();
}
const linhas = (sql) => { const saida = psql(sql); return saida ? saida.split('\n').map((l) => l.split('\t')) : []; };
const aplicar = (pasta) => psql(readFileSync(join(MIGRACOES, pasta, 'migration.sql'), 'utf8'));

const contas = {
  administrador: randomUUID(), gerente: randomUUID(), recepcionista: randomUUID(), profissional: randomUUID(), paciente: randomUUID(),
};

before(() => {
  psql(`DROP DATABASE IF EXISTS ${BANCO} WITH (FORCE);`, 'cadastro');
  psql(`CREATE DATABASE ${BANCO};`, 'cadastro');
  const pastas = readdirSync(MIGRACOES).filter((p) => /^\d{14}_/.test(p)).sort();
  assert.ok(pastas.includes(ALVO));
  for (const pasta of pastas.filter((p) => p < ALVO)) aplicar(pasta);
  // As contas como estavam antes da migração (o enum já tem gerente desde 20261203120000).
  const paciente = randomUUID();
  psql(`
    INSERT INTO pacientes (id, cpf, nome, telefone, atualizado_em) VALUES ('${paciente}', '00012345678', 'Paciente Fictício', '81900000000', now());
    INSERT INTO usuarios (id, nome, email, senha_hash, perfil, profissional_id, paciente_id) VALUES
      ('${contas.administrador}', 'Admin Antigo', 'admin@migracao.invalid', 'x', 'administrador', NULL, NULL),
      ('${contas.gerente}', 'Gerente Antigo', 'gerente@migracao.invalid', 'x', 'gerente', NULL, NULL),
      ('${contas.recepcionista}', 'Recepção Antiga', 'recepcao@migracao.invalid', 'x', 'recepcionista', NULL, NULL),
      ('${contas.profissional}', 'Profissional Antigo', 'prof@migracao.invalid', 'x', 'profissional', 'p-antigo', NULL),
      ('${contas.paciente}', 'Paciente Fictício', 'paciente@migracao.invalid', 'x', 'paciente', NULL, '${paciente}');`);
  aplicar(ALVO);
  for (const pasta of pastas.filter((p) => p > ALVO)) aplicar(pasta);
});
after(() => { psql(`DROP DATABASE IF EXISTS ${BANCO} WITH (FORCE);`, 'cadastro'); });

test('migração: cada funcionário fica com o acesso equivalente ao que tinha (o modelo do perfil, sem exceções)', () => {
  const perfis = linhas('SELECT id, perfil FROM usuarios ORDER BY id');
  assert.equal(perfis.length, 5);
  const excecoes = linhas('SELECT usuario_id, acao, ajuste FROM excecoes_acesso');
  assert.deepEqual(excecoes, [], 'ninguém ganha nem perde nada na migração');
  for (const [id, perfil] of perfis) {
    const modelo = modeloDoPerfil(perfil);
    const daConta = excecoes.filter(([u]) => u === id).map(([, acao, ajuste]) => ({ acao, ajuste }));
    const efetivas = modelo ? permissoesDoPerfil(perfil, excecoesValidasDe(modelo, daConta)) : permissoesDoPerfil(perfil);
    assert.deepEqual(efetivas, permissoesDoPerfil(perfil), `${perfil}: mesmo acesso de antes`);
  }
});

test('migração: a trilha registra o modelo atribuído a cada funcionário; o paciente fica fora', () => {
  const trilha = Object.fromEntries(linhas(`SELECT usuario_id, autor_nome, tipo, depois FROM auditoria_acesso WHERE tipo = 'conta_migrada'`)
    .map(([usuario, autor, tipo, depois]) => [usuario, { autor, tipo, depois }]));
  assert.deepEqual(trilha[contas.administrador], { autor: 'Migração', tipo: 'conta_migrada', depois: 'administrador' });
  assert.equal(trilha[contas.gerente].depois, 'gerente');
  assert.equal(trilha[contas.recepcionista].depois, 'recepcao');
  assert.equal(trilha[contas.profissional].depois, 'profissional');
  assert.equal(trilha[contas.paciente], undefined);
  assert.equal(Object.keys(trilha).length, 4);
});

test('migração: o gerente começa podendo delegar as ações sobre consultas', () => {
  assert.deepEqual(linhas('SELECT acao FROM acoes_delegaveis ORDER BY acao').map(([a]) => a),
    ['consulta.agendar', 'consulta.cancelar', 'consulta.confirmar', 'consulta.registrarAtendimento', 'consulta.remarcar']);
  // A regra do banco recusa ajuste que não existe.
  assert.throws(() => psql(`INSERT INTO excecoes_acesso (usuario_id, acao, ajuste) VALUES ('${contas.recepcionista}', 'consulta.remarcar', 'tudo');`));
});
