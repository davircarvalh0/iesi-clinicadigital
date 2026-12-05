import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { EntradaAuditoriaAcesso } from '../src/api/tipos';
import { descreverAuditoria, motivoGeral, opcoesDe, ORIGEM, rotuloAlcance, valorEfetivo } from '../src/dominio/acessos';

const entrada = (dados: Partial<EntradaAuditoriaAcesso>): EntradaAuditoriaAcesso => ({
  id: 'a1', ocorridoEm: '2026-12-03T12:00:00.000Z', autorId: 'u1', autorNome: 'Gina', usuarioId: 'u2', usuarioNome: 'Rita',
  tipo: 'permissao_concedida', acao: 'consulta.remarcar', antes: null, depois: null, ...dados,
});

test('trilha: diz quem mudou o quê, com antes e depois legíveis', () => {
  assert.equal(
    descreverAuditoria(entrada({ antes: 'padrão do modelo (sem acesso)', depois: 'equipe' })),
    'Gina concedeu consulta.remarcar: padrão do modelo (sem acesso) → equipe toda',
  );
  assert.equal(
    descreverAuditoria(entrada({ tipo: 'permissao_revogada', antes: 'equipe', depois: 'negado' }), true),
    'Gina revogou consulta.remarcar (Rita): equipe toda → sem acesso',
  );
  assert.equal(
    descreverAuditoria(entrada({ tipo: 'permissao_restaurada', antes: 'negado', depois: 'padrão do modelo (equipe)' })),
    'Gina restaurou o padrão de consulta.remarcar: sem acesso → padrão do modelo (equipe toda)',
  );
  assert.equal(descreverAuditoria(entrada({ tipo: 'conta_migrada', autorNome: 'Migração', acao: null, depois: 'recepcao' })),
    'Migração migrou a conta para a matriz de acesso: — → recepção');
  assert.equal(descreverAuditoria(entrada({ tipo: 'conta_desativada', acao: null })), 'Gina desativou a conta');
});

test('origem e opções de cada permissão', () => {
  assert.equal(ORIGEM.revogada.rotulo, 'Revogada');
  assert.equal(rotuloAlcance(null), 'Sem acesso');
  assert.deepEqual(opcoesDe({ aceitaProprios: false }).map((o) => o.valor), ['equipe', 'negado']);
  assert.deepEqual(opcoesDe({ aceitaProprios: true }).map((o) => o.valor), ['equipe', 'proprios', 'negado']);
  assert.equal(valorEfetivo({ efetiva: null }), 'negado');
  assert.equal(valorEfetivo({ efetiva: 'proprios' }), 'proprios');
});

test('motivo geral: só quando nada é editável, e o mais comum', () => {
  assert.equal(motivoGeral([{ editavel: true }, { editavel: false, motivo: 'x' }]), null);
  assert.equal(motivoGeral([{ editavel: false, motivo: 'fixa' }, { editavel: false, motivo: 'admin' }, { editavel: false, motivo: 'admin' }]), 'admin');
  assert.equal(motivoGeral([]), null);
});
