import assert from 'node:assert/strict';
import { test } from 'node:test';
import { instanteNaClinica } from '../src/agenda/horario';
import { montarRelatorio, type ConsultaDoRelatorio, type ProfissionalDoRelatorio } from '../src/indicadores/relatorio';

// 2026-12-07 é segunda (diaSemana 1) e 2026-12-08, terça. Ana atende segunda das 8h às 10h: 4 horários de 30 min.
const ana: ProfissionalDoRelatorio = {
  id: 'p-ana', nome: 'Dra. Ana Lima', especialidade: 'Clínica geral', ativo: true, duracaoConsultaMinutos: 30,
  disponibilidades: [{ diaSemana: 1, inicioMinutos: 8 * 60, fimMinutos: 10 * 60 }],
};
const paulo: ProfissionalDoRelatorio = { ...ana, id: 'p-paulo', nome: 'Dr. Paulo Reis', ativo: false, disponibilidades: [] };
let n = 0;
const consulta = (dia: string, hora: number, status: ConsultaDoRelatorio['status'], profissionalId = 'p-ana'): ConsultaDoRelatorio =>
  ({ id: `c${++n}`, profissionalId, pacienteNome: `Paciente ${n}`, inicio: instanteNaClinica(dia, hora * 60), duracaoMinutos: 30, status });
const depois = new Date('2027-01-01T00:00:00Z');

test('Relatório: ocupação conta horários da grade com consulta, inclusive no passado; cancelada não ocupa', () => {
  const r = montarRelatorio({ de: '2026-12-07', ate: '2026-12-08' }, [ana], [
    consulta('2026-12-07', 8, 'concluida'),
    consulta('2026-12-07', 8.5, 'falta'),
    consulta('2026-12-07', 9, 'cancelada'),
  ], depois);
  assert.deepEqual(r.total.horarios, { capacidade: 4, ocupados: 2 });
  assert.equal(r.total.taxas.ocupacao, 50);
});

test('Relatório: faltas sobre as encerradas e cancelamentos sobre todas', () => {
  const r = montarRelatorio({ de: '2026-12-07', ate: '2026-12-07' }, [ana], [
    consulta('2026-12-07', 8, 'concluida'),
    consulta('2026-12-07', 8.5, 'concluida'),
    consulta('2026-12-07', 9, 'falta'),
    consulta('2026-12-07', 9.5, 'cancelada'),
  ], depois);
  assert.equal(r.total.taxas.falta, 33.3);
  assert.equal(r.total.taxas.cancelamento, 25);
});

test('Relatório: consulta que já terminou sem ser fechada aparece para conferência', () => {
  const agora = instanteNaClinica('2026-12-07', 9 * 60);
  const r = montarRelatorio({ de: '2026-12-07', ate: '2026-12-07' }, [ana], [
    consulta('2026-12-07', 8, 'confirmada'),
    consulta('2026-12-07', 8.5, 'agendada'), // termina às 9h: já terminou
    consulta('2026-12-07', 9, 'agendada'), // ainda vai acontecer
  ], agora);
  assert.equal(r.total.aFechar, 2);
  assert.deepEqual(r.pendentesDeFechamento.map((p) => p.status), ['confirmada', 'agendada']);
});

test('Relatório: sem base, a taxa é null; inativo sem consulta fica de fora', () => {
  const r = montarRelatorio({ de: '2026-12-08', ate: '2026-12-08' }, [ana, paulo], [], depois);
  assert.deepEqual(r.porProfissional.map((l) => l.profissional), ['Dra. Ana Lima']);
  assert.deepEqual(r.total.taxas, { ocupacao: null, falta: null, cancelamento: null });
});
