import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gradeDoDia, instanteNaClinica, noFusoDaClinica } from '../src/agenda/horario';

// 2026-12-07 é uma segunda-feira (diaSemana 1).
const SEGUNDA = '2026-12-07';
const manha = { diaSemana: 1, inicioMinutos: 8 * 60, fimMinutos: 10 * 60 };
const antes = new Date('2026-12-01T00:00:00Z');
const horas = (grade: { inicio: Date }[]) => grade.map((h) => noFusoDaClinica(h.inicio).minutos / 60);

test('US-31: a grade mostra todos os horários da disponibilidade, cada um com o seu estado', () => {
  const ocupada = { id: 'c1', inicio: instanteNaClinica(SEGUNDA, 9 * 60), duracaoMinutos: 30 };
  const grade = gradeDoDia(SEGUNDA, 30, [manha], [ocupada], { agora: antes });
  assert.deepEqual(horas(grade), [8, 8.5, 9, 9.5]);
  assert.deepEqual(grade.map((h) => h.estado), ['livre', 'livre', 'ocupado', 'livre']);
  assert.deepEqual(grade[2].consultas, ['c1']);
  assert.equal(grade[0].fim.getTime() - grade[0].inicio.getTime(), 30 * 60_000);
});

test('US-31: consulta mais longa que a grade ocupa todos os horários que toca', () => {
  const longa = { id: 'c2', inicio: instanteNaClinica(SEGUNDA, 8 * 60 + 15), duracaoMinutos: 60 };
  const grade = gradeDoDia(SEGUNDA, 30, [manha], [longa], { agora: antes });
  assert.deepEqual(grade.map((h) => h.estado), ['ocupado', 'ocupado', 'ocupado', 'livre']);
});

test('US-31: horário que já começou fica bloqueado; o ocupado continua ocupado', () => {
  const ocupada = { id: 'c3', inicio: instanteNaClinica(SEGUNDA, 8 * 60), duracaoMinutos: 30 };
  const grade = gradeDoDia(SEGUNDA, 30, [manha], [ocupada], { agora: instanteNaClinica(SEGUNDA, 9 * 60) });
  assert.deepEqual(grade.map((h) => [h.estado, h.motivo]), [
    ['ocupado', undefined], ['bloqueado', 'passado'], ['bloqueado', 'passado'], ['livre', undefined],
  ]);
});

test('US-31: profissional inativo não tem horário livre, mas as consultas existentes aparecem', () => {
  const ocupada = { id: 'c4', inicio: instanteNaClinica(SEGUNDA, 8 * 60), duracaoMinutos: 30 };
  const grade = gradeDoDia(SEGUNDA, 30, [manha], [ocupada], { agora: antes, ativo: false });
  assert.deepEqual(grade.map((h) => h.motivo ?? h.estado), ['ocupado', 'inativo', 'inativo', 'inativo']);
});

test('US-31: dia sem disponibilidade não tem grade', () => {
  assert.deepEqual(gradeDoDia('2026-12-08', 30, [manha], [], { agora: antes }), []);
});

test('US-31: pedido da fila de espera aceita especialidade, profissional e período', async () => {
  const { pedidoCompativel } = await import('../src/fila/servico');
  const ana = { id: 'p-ana', especialidade: 'Cardiologia' };
  const qualquer = { especialidade: 'cardiologia', profissionalId: null, desde: '2026-12-07', ate: '2026-12-11' };
  assert.equal(pedidoCompativel(qualquer, ana, '2026-12-07'), true, 'primeiro dia, sem diferenciar maiúsculas');
  assert.equal(pedidoCompativel(qualquer, ana, '2026-12-11'), true, 'último dia');
  assert.equal(pedidoCompativel(qualquer, ana, '2026-12-12'), false, 'depois do período');
  assert.equal(pedidoCompativel(qualquer, { ...ana, especialidade: 'Pediatria' }, '2026-12-08'), false, 'outra especialidade');
  assert.equal(pedidoCompativel({ ...qualquer, profissionalId: 'p-ana' }, ana, '2026-12-08'), true, 'profissional pedido');
  assert.equal(pedidoCompativel({ ...qualquer, profissionalId: 'p-outro' }, ana, '2026-12-08'), false, 'outro profissional');
});
