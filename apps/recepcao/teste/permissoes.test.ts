import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LISTA_ACOES, permissoesDoPerfil } from '../../../packages/eventos/src/permissoes';
import { ACOES, type Perfil, type UsuarioSessao } from '../src/api/tipos';
import { inicioDe, NOME_PERFIL, pode, TELAS } from '../src/app/permissoes';

/** Usuário como o login devolve: as permissões vêm da matriz dos serviços. */
const usuario = (perfil: Perfil): UsuarioSessao => ({
  id: `u-${perfil}`, nome: perfil, perfil, profissionalId: perfil === 'profissional' ? 'p1' : null,
  permissoes: permissoesDoPerfil(perfil),
});
const telasDe = (perfil: Perfil) => Object.entries(TELAS).filter(([, regra]) => regra(usuario(perfil))).map(([tela]) => tela).sort();

test('as ações do front são as mesmas da matriz de acesso dos serviços', () => {
  assert.deepEqual([...ACOES], LISTA_ACOES);
});

test('cada perfil vê as telas que a matriz permite', () => {
  assert.deepEqual(telasDe('administrador'), ['agenda', 'disponibilidade', 'equipe', 'filaEspera', 'integracao', 'lembretes', 'operacao', 'pacientes', 'relatorios', 'visaoDoDia']);
  assert.deepEqual(telasDe('gerente'), ['agenda', 'disponibilidade', 'equipe', 'filaEspera', 'integracao', 'lembretes', 'pacientes', 'relatorios', 'visaoDoDia']);
  assert.deepEqual(telasDe('recepcionista'), ['agenda', 'filaEspera', 'integracao', 'lembretes', 'pacientes', 'visaoDoDia']);
  assert.deepEqual(telasDe('profissional'), ['minhaAgenda']);
  assert.deepEqual(telasDe('paciente'), [], 'o paciente usa só o portal');
});

test('a tela de equipe: o gerente gerencia profissionais e ajusta permissões, mas não cria contas', () => {
  assert.equal(pode(usuario('gerente'), 'profissional.gerenciar'), true);
  assert.equal(pode(usuario('gerente'), 'profissional.definirDisponibilidade'), true);
  assert.equal(pode(usuario('gerente'), 'funcionario.gerenciar'), false);
  assert.equal(pode(usuario('gerente'), 'funcionario.ajustarPermissoes'), true);
  assert.equal(pode(usuario('administrador'), 'funcionario.gerenciar'), true);
  assert.equal(pode(usuario('recepcionista'), 'funcionario.ajustarPermissoes'), false);
});

test('permissões individuais: as telas seguem as permissões efetivas que a sessão relê', () => {
  // Como chega de GET /usuarios/minha-conta/permissoes depois de uma revogação e de uma concessão.
  const atendente: UsuarioSessao = { ...usuario('recepcionista'), permissoes: permissoesDoPerfil('recepcionista', { 'consulta.remarcar': 'negado' }) };
  assert.equal(pode(atendente, 'consulta.remarcar'), false, 'o botão Remarcar some');
  assert.equal(pode(atendente, 'consulta.ver'), true);
  assert.equal(TELAS.filaEspera({ ...atendente, permissoes: permissoesDoPerfil('recepcionista', { 'filaEspera.gerenciar': 'negado' }) }), false);
  const medico: UsuarioSessao = { ...usuario('profissional'), permissoes: permissoesDoPerfil('profissional', { 'consulta.remarcar': 'proprios' }) };
  assert.equal(pode(medico, 'consulta.remarcar'), true);
  assert.deepEqual(telasDe('profissional'), ['minhaAgenda']);
});

test('primeira tela de cada perfil', () => {
  assert.equal(inicioDe(usuario('administrador')), '/hoje');
  assert.equal(inicioDe(usuario('gerente')), '/hoje');
  assert.equal(inicioDe(usuario('recepcionista')), '/hoje');
  assert.equal(inicioDe(usuario('profissional')), '/minha-agenda');
  assert.equal(inicioDe(usuario('paciente')), '/portal');
  assert.equal(inicioDe({ ...usuario('recepcionista'), permissoes: {} }), '/sem-acesso');
  assert.equal(NOME_PERFIL.gerente, 'Gerência');
});
