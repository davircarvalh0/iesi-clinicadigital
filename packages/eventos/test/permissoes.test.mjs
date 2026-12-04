import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  ACOES, ALCANCES, DONO_DOS_REGISTROS, LISTA_ACOES, MATRIZ_ACESSO, MODELOS_ACESSO,
  alcanceDe, funcionarioDe, modeloDoPerfil, permissoesDoPerfil, podeExecutar,
} from '../dist/permissoes.js';
import { PERFIS } from '../dist/acesso.js';

const concedidas = (modelo) => Object.keys(MATRIZ_ACESSO[modelo]).sort();

test('matriz: os quatro modelos iniciais existem e só usam ações e alcances do catálogo', () => {
  assert.deepEqual([...MODELOS_ACESSO], ['administrador', 'gerente', 'recepcao', 'profissional']);
  assert.deepEqual(Object.keys(MATRIZ_ACESSO).sort(), [...MODELOS_ACESSO].sort());
  assert.deepEqual(Object.keys(DONO_DOS_REGISTROS).sort(), [...LISTA_ACOES].sort(), 'toda ação diz quem é o dono dos registros');
  for (const modelo of MODELOS_ACESSO) {
    for (const [acao, alcance] of Object.entries(MATRIZ_ACESSO[modelo])) {
      assert.ok(acao in ACOES, `${modelo}: ação desconhecida ${acao}`);
      assert.ok(ALCANCES.includes(alcance), `${modelo}: alcance desconhecido em ${acao}`);
      if (alcance === 'proprios') assert.notEqual(DONO_DOS_REGISTROS[acao], null, `${modelo}: ${acao} não tem dono para "próprios"`);
    }
  }
});

test('matriz: o administrador executa todas as ações sobre a equipe, e cada um gerencia a própria conta', () => {
  for (const acao of LISTA_ACOES) {
    if (acao === 'conta.gerenciarPropria') continue;
    assert.equal(alcanceDe('administrador', acao), 'equipe', acao);
  }
  for (const modelo of MODELOS_ACESSO) assert.equal(alcanceDe(modelo, 'conta.gerenciarPropria'), 'proprios', `${modelo}: a própria conta`);
});

test('matriz: os modelos formam uma hierarquia (profissional ⊂ recepção ⊂ gerente ⊂ administrador) em ações', () => {
  const contem = (maior, menor) => concedidas(menor).every((a) => a in MATRIZ_ACESSO[maior]);
  assert.ok(contem('recepcao', 'profissional'));
  assert.ok(contem('gerente', 'recepcao'));
  assert.ok(contem('administrador', 'gerente'));
});

test('matriz: o que distingue cada modelo', () => {
  const diferenca = (maior, menor) => concedidas(maior).filter((a) => !(a in MATRIZ_ACESSO[menor]));
  assert.deepEqual(diferenca('administrador', 'gerente'), ['funcionario.gerenciar', 'integracao.reprocessarErros']);
  assert.deepEqual(diferenca('gerente', 'recepcao'), ['funcionario.ajustarPermissoes', 'indicadores.ver', 'profissional.definirDisponibilidade', 'profissional.gerenciar']);
  assert.deepEqual(concedidas('profissional'), ['consulta.registrarAtendimento', 'consulta.ver', 'conta.gerenciarPropria', 'profissional.ver']);
  for (const acao of concedidas('profissional')) assert.equal(alcanceDe('profissional', acao), 'proprios', acao);
});

test('matriz: ação fora do modelo não é permitida', () => {
  assert.equal(alcanceDe('recepcao', 'funcionario.gerenciar'), null);
  assert.equal(alcanceDe('gerente', 'integracao.reprocessarErros'), null);
  assert.equal(alcanceDe('profissional', 'consulta.remarcar'), null);
  assert.equal(alcanceDe('profissional', 'consulta.confirmar'), null, 'a confirmação é da recepção ou do paciente');
});

test('perfis de login: cada perfil de funcionário usa um modelo; o paciente não usa a matriz', () => {
  assert.deepEqual([...PERFIS], ['administrador', 'gerente', 'recepcionista', 'profissional', 'paciente']);
  assert.equal(modeloDoPerfil('administrador'), 'administrador');
  assert.equal(modeloDoPerfil('gerente'), 'gerente');
  assert.equal(modeloDoPerfil('recepcionista'), 'recepcao');
  assert.equal(modeloDoPerfil('profissional'), 'profissional');
  assert.equal(modeloDoPerfil('paciente'), null);
  assert.equal(permissoesDoPerfil('paciente'), null);
  assert.deepEqual(permissoesDoPerfil('gerente'), MATRIZ_ACESSO.gerente);
  assert.deepEqual(permissoesDoPerfil('recepcionista'), MATRIZ_ACESSO.recepcao);
  assert.equal(funcionarioDe({ id: 'u1', perfil: 'paciente', profissionalId: null }), null);
  assert.deepEqual(funcionarioDe({ id: 'u2', perfil: 'profissional', profissionalId: 'p1' }), { id: 'u2', modelo: 'profissional', profissionalId: 'p1' });
});

test('registros: o médico atualiza a situação só das próprias consultas; a recepção, das de toda a equipe', () => {
  const medico = { id: 'u-medico', modelo: 'profissional', profissionalId: 'p1' };
  const recepcao = { id: 'u-recepcao', modelo: 'recepcao', profissionalId: null };
  const daPropria = { profissionalId: 'p1' }, deOutro = { profissionalId: 'p2' };
  assert.equal(podeExecutar(medico, 'consulta.registrarAtendimento', daPropria), true);
  assert.equal(podeExecutar(medico, 'consulta.registrarAtendimento', deOutro), false);
  assert.equal(podeExecutar(medico, 'consulta.remarcar', daPropria), false, 'remarcar não é do profissional, nem nas próprias');
  assert.equal(podeExecutar(recepcao, 'consulta.remarcar', deOutro), true);
  assert.equal(podeExecutar(recepcao, 'consulta.registrarAtendimento', daPropria), true);
});

test('registros: "próprios" exige o vínculo; sem dono informado ou sem vínculo, nega', () => {
  const semVinculo = { id: 'u1', modelo: 'profissional', profissionalId: null };
  assert.equal(podeExecutar(semVinculo, 'consulta.ver', { profissionalId: null }), false);
  assert.equal(podeExecutar(semVinculo, 'consulta.ver', {}), false);
  const medico = { id: 'u2', modelo: 'profissional', profissionalId: 'p1' };
  assert.equal(podeExecutar(medico, 'consulta.ver', {}), false);
  assert.equal(podeExecutar(medico, 'profissional.ver', { profissionalId: 'p1' }), true);
  assert.equal(podeExecutar(medico, 'profissional.ver', { profissionalId: 'p2' }), false);
});

test('registros: a própria conta é de cada um; a de outros, só de quem gerencia funcionários', () => {
  const gerente = { id: 'u-gerente', modelo: 'gerente', profissionalId: null };
  const admin = { id: 'u-admin', modelo: 'administrador', profissionalId: null };
  assert.equal(podeExecutar(gerente, 'conta.gerenciarPropria', { contaId: 'u-gerente' }), true);
  assert.equal(podeExecutar(gerente, 'conta.gerenciarPropria', { contaId: 'u-admin' }), false);
  assert.equal(podeExecutar(gerente, 'funcionario.gerenciar', { contaId: 'u-recepcao' }), false);
  assert.equal(podeExecutar(admin, 'funcionario.gerenciar', { contaId: 'u-recepcao' }), true);
});

test('documentação: a tabela de docs/matriz-acesso.md é a mesma matriz do código', () => {
  const texto = readFileSync(new URL('../../../docs/matriz-acesso.md', import.meta.url), 'utf8');
  const bloco = texto.split('<!-- matriz:inicio -->')[1]?.split('<!-- matriz:fim -->')[0];
  assert.ok(bloco, 'marcadores da tabela não encontrados');
  const celula = { Equipe: 'equipe', 'Próprios': 'proprios', '—': undefined };
  const linhas = bloco.trim().split('\n').slice(2).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));
  assert.deepEqual(linhas.map(([acao]) => acao.replaceAll('`', '')), LISTA_ACOES, 'mesmas ações, na mesma ordem');
  for (const [acao, descricao, ...alcances] of linhas) {
    const chave = acao.replaceAll('`', '');
    assert.equal(descricao, ACOES[chave], `${chave}: descrição`);
    MODELOS_ACESSO.forEach((modelo, i) => {
      assert.ok(alcances[i] in celula, `${chave}/${modelo}: célula inválida "${alcances[i]}"`);
      assert.equal(celula[alcances[i]], MATRIZ_ACESSO[modelo][chave], `${chave}/${modelo}`);
    });
  }
});

test('permissões individuais: a conta concede ou nega ações sobre o modelo', async () => {
  const { permissoesEfetivas, alcanceDoFuncionario } = await import('../dist/permissoes.js');
  // O exemplo do backlog: só atendentes autorizados remarcam.
  const naoAutorizada = { id: 'u1', modelo: 'recepcao', profissionalId: null, excecoes: { 'consulta.remarcar': 'negado' } };
  assert.equal(alcanceDoFuncionario(naoAutorizada, 'consulta.remarcar'), null);
  assert.equal(podeExecutar(naoAutorizada, 'consulta.remarcar', { profissionalId: 'p1' }), false);
  assert.equal(alcanceDoFuncionario(naoAutorizada, 'consulta.cancelar'), 'equipe', 'o resto segue o modelo');
  // Conceder: o profissional passa a remarcar as próprias consultas.
  const medico = { id: 'u2', modelo: 'profissional', profissionalId: 'p1', excecoes: { 'consulta.remarcar': 'proprios' } };
  assert.equal(podeExecutar(medico, 'consulta.remarcar', { profissionalId: 'p1' }), true);
  assert.equal(podeExecutar(medico, 'consulta.remarcar', { profissionalId: 'p2' }), false);
  // Efetivas: o que a tela recebe no login.
  const efetivas = permissoesEfetivas('recepcao', { 'consulta.remarcar': 'negado', 'indicadores.ver': 'equipe' });
  assert.equal(efetivas['consulta.remarcar'], undefined);
  assert.equal(efetivas['indicadores.ver'], 'equipe');
  assert.deepEqual(permissoesEfetivas('gerente'), MATRIZ_ACESSO.gerente);
  assert.deepEqual(permissoesDoPerfil('recepcionista', { 'indicadores.ver': 'equipe' })['indicadores.ver'], 'equipe');
});

test('permissões individuais: o que não se ajusta é recusado com motivo', async () => {
  const { motivoExcecoesInvalidas } = await import('../dist/permissoes.js');
  assert.equal(motivoExcecoesInvalidas('recepcao', { 'consulta.remarcar': 'negado', 'indicadores.ver': 'equipe' }), null);
  assert.match(motivoExcecoesInvalidas('administrador', { 'indicadores.ver': 'negado' }), /administrador/);
  assert.equal(motivoExcecoesInvalidas('administrador', {}), null);
  assert.match(motivoExcecoesInvalidas('gerente', { 'funcionario.gerenciar': 'equipe' }), /não se ajusta/, 'sem escalada para gerir acessos');
  assert.match(motivoExcecoesInvalidas('recepcao', { 'conta.gerenciarPropria': 'negado' }), /não se ajusta/);
  assert.match(motivoExcecoesInvalidas('recepcao', { 'indicadores.ver': 'proprios' }), /próprios/);
  assert.match(motivoExcecoesInvalidas('recepcao', { 'consulta.voar': 'equipe' }), /desconhecida/);
  assert.match(motivoExcecoesInvalidas('recepcao', { 'consulta.ver': 'tudo' }), /inválido/);
});

test('permissões individuais: exceções que repetem o modelo são descartadas', async () => {
  const { normalizarExcecoes } = await import('../dist/permissoes.js');
  assert.deepEqual(normalizarExcecoes('recepcao', {
    'consulta.remarcar': 'equipe', // igual ao modelo
    'indicadores.ver': 'negado', // o modelo já não dá
    'consulta.cancelar': 'negado', // muda: fica
    'profissional.gerenciar': 'equipe', // muda: fica
  }), { 'consulta.cancelar': 'negado', 'profissional.gerenciar': 'equipe' });
});

test('delegação: o administrador ajusta qualquer conta de funcionário; o gerente, só o que foi liberado', async () => {
  const { motivoAjusteNegado } = await import('../dist/permissoes.js');
  const admin = { id: 'a', modelo: 'administrador', profissionalId: null };
  const gerente = { id: 'g', modelo: 'gerente', profissionalId: null };
  const recepcao = { id: 'r', modelo: 'recepcao' }, outroGerente = { id: 'g2', modelo: 'gerente' };
  const medico = { id: 'm', modelo: 'profissional' }, chefe = { id: 'a2', modelo: 'administrador' };
  const liberadas = new Set(['consulta.remarcar']);
  // Administrador: qualquer conta que aceite exceções, mesmo sem a ação liberada para o gerente.
  assert.equal(motivoAjusteNegado(admin, recepcao, 'indicadores.ver', 'equipe', liberadas), null);
  assert.equal(motivoAjusteNegado(admin, outroGerente, 'indicadores.ver', 'negado', liberadas), null);
  assert.match(motivoAjusteNegado(admin, chefe, 'indicadores.ver', 'negado', liberadas), /administrador/);
  assert.match(motivoAjusteNegado(admin, { id: 'p', modelo: null }, 'consulta.ver', 'equipe', liberadas), /paciente/);
  // Gerente: concede e revoga remarcar a uma atendente (o aceite), e restaura o padrão.
  assert.equal(motivoAjusteNegado(gerente, recepcao, 'consulta.remarcar', 'equipe', liberadas), null);
  assert.equal(motivoAjusteNegado(gerente, recepcao, 'consulta.remarcar', 'negado', liberadas), null);
  assert.equal(motivoAjusteNegado(gerente, recepcao, 'consulta.remarcar', undefined, liberadas), null);
  assert.equal(motivoAjusteNegado(gerente, medico, 'consulta.remarcar', 'proprios', liberadas), null);
  // ...mas não o que não foi liberado, nem contas de gestão, nem a própria, nem ações fixas.
  assert.match(motivoAjusteNegado(gerente, recepcao, 'consulta.cancelar', 'negado', liberadas), /não liberou/);
  assert.match(motivoAjusteNegado(gerente, outroGerente, 'consulta.remarcar', 'negado', liberadas), /só contas de recepção/);
  assert.match(motivoAjusteNegado(gerente, gerente, 'consulta.remarcar', 'negado', liberadas), /próprias/);
  assert.match(motivoAjusteNegado(gerente, recepcao, 'funcionario.gerenciar', 'equipe', new Set(['funcionario.gerenciar'])), /não se ajusta/);
  // Só se delega o que se tem: um gerente sem remarcar não concede remarcar.
  const gerenteSemRemarcar = { ...gerente, excecoes: { 'consulta.remarcar': 'negado' } };
  assert.match(motivoAjusteNegado(gerenteSemRemarcar, recepcao, 'consulta.remarcar', 'equipe', liberadas), /o que se tem/);
  // Recepção não ajusta ninguém.
  assert.equal(motivoAjusteNegado({ id: 'r2', modelo: 'recepcao', profissionalId: null }, recepcao, 'consulta.remarcar', 'negado', liberadas), 'Acesso restrito.');
});

test('delegação: só entram na lista do gerente ações ajustáveis que o próprio gerente tem', async () => {
  const { motivoDelegaveisInvalidas, CANDIDATAS_A_DELEGAVEIS } = await import('../dist/permissoes.js');
  assert.equal(motivoDelegaveisInvalidas(['consulta.remarcar', 'indicadores.ver']), null);
  assert.match(motivoDelegaveisInvalidas(['integracao.reprocessarErros']), /não pode ser delegada/, 'o gerente não tem');
  assert.match(motivoDelegaveisInvalidas(['funcionario.ajustarPermissoes']), /não pode ser delegada/, 'fixa');
  for (const acao of CANDIDATAS_A_DELEGAVEIS) assert.ok(acao in MATRIZ_ACESSO.gerente, acao);
});
