import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Consulta, StatusConsulta } from '../src/api/tipos';
import {
  emQuantoTempo, escreverEstadoAgenda, filtrarConsultas, fimDaConsulta, lerEstadoAgenda, pedidoCompativel, podeFazerCheckin, resumoDoTurno,
  textoDuracao, turnoDe,
} from '../src/dominio/agenda';
import { hoje } from '../src/dominio/datas';

const DIA = '2026-12-07';
let n = 0;
function consulta(horario: string, status: StatusConsulta = 'agendada', extra: Partial<Consulta> = {}): Consulta {
  n += 1;
  return {
    id: `c${n}`, idPaciente: null, vinculoPacientePendente: false, pacienteNome: `Paciente ${n} Exemplo`, pacienteCpf: '000.000.000-00',
    pacienteTelefone: '81900000000', profissional: 'Dra. Ana', profissionalId: 'p1', especialidade: 'Clínica geral',
    inicio: `${DIA}T${horario}:00-03:00`, duracaoMinutos: 30, status, ...extra,
  };
}

describe('Agenda da clínica: filtros', () => {
  const lista = [
    consulta('08:00'),
    consulta('09:00', 'confirmada', { profissionalId: 'p2', profissional: 'Dr. Bruno', especialidade: 'Cardiologia' }),
    consulta('10:00', 'cancelada'),
  ];

  it('filtra por profissional, especialidade (sem diferenciar maiúsculas) e situação', () => {
    const sem = { profissionalId: '', especialidade: '', situacoes: [] };
    assert.equal(filtrarConsultas(lista, sem).length, 3);
    assert.deepEqual(filtrarConsultas(lista, { ...sem, profissionalId: 'p2' }).map((c) => c.profissional), ['Dr. Bruno']);
    assert.equal(filtrarConsultas(lista, { ...sem, especialidade: 'cardiologia' }).length, 1);
    assert.deepEqual(filtrarConsultas(lista, { ...sem, situacoes: ['agendada', 'cancelada'] }).map((c) => c.status), ['agendada', 'cancelada']);
    assert.equal(filtrarConsultas(lista, { profissionalId: 'p1', especialidade: '', situacoes: ['confirmada'] }).length, 0);
  });

  it('a URL guarda só o que difere do padrão e ignora valores inválidos', () => {
    const padrao = lerEstadoAgenda(new URLSearchParams());
    assert.deepEqual(padrao, { visao: 'dia', dia: hoje(), profissionalId: '', especialidade: '', situacoes: [] });
    assert.deepEqual(escreverEstadoAgenda(padrao), {});
    const lido = lerEstadoAgenda(new URLSearchParams('visao=semana&dia=2026-12-07&profissional=p1&situacao=falta,xyz,cancelada'));
    assert.deepEqual(lido, { visao: 'semana', dia: DIA, profissionalId: 'p1', especialidade: '', situacoes: ['falta', 'cancelada'] });
    assert.deepEqual(escreverEstadoAgenda(lido), { visao: 'semana', dia: DIA, profissional: 'p1', situacao: 'falta,cancelada' });
    assert.equal(lerEstadoAgenda(new URLSearchParams('visao=mes&dia=ontem')).visao, 'dia');
  });
});

describe('Agenda da clínica: duração e turno', () => {
  it('fim e duração legível', () => {
    assert.equal(fimDaConsulta(consulta('09:40', 'agendada', { duracaoMinutos: 50 })).toISOString(), '2026-12-07T13:30:00.000Z');
    assert.equal(textoDuracao(30), '30 min');
    assert.equal(textoDuracao(60), '1 h');
    assert.equal(textoDuracao(90), '1 h 30 min');
  });

  it('o turno usa o horário de Recife', () => {
    assert.equal(turnoDe(`${DIA}T05:30:00-03:00`), 'manha');
    assert.equal(turnoDe(`${DIA}T11:59:00-03:00`), 'manha');
    assert.equal(turnoDe(`${DIA}T12:00:00-03:00`), 'tarde');
    assert.equal(turnoDe(`${DIA}T18:00:00-03:00`), 'noite');
    assert.equal(turnoDe('2026-12-07T14:30:00Z'), 'manha', '14:30 UTC = 11:30 em Recife');
  });

  it('resumo do turno: próximas, na recepção, a confirmar, não chegaram, cancelamentos e faltas', () => {
    const agora = new Date(`${DIA}T10:00:00-03:00`).getTime();
    const lista = [
      consulta('08:00', 'falta'),
      consulta('09:00', 'confirmada'), // já começou, o paciente não chegou
      consulta('09:45', 'agendada', { chegadaEm: `${DIA}T09:40:00-03:00` }), // chegou, aguarda atendimento
      consulta('10:45', 'agendada', { chegadaEm: `${DIA}T09:55:00-03:00` }), // chegou adiantado
      consulta('09:30', 'concluida'),
      consulta('10:30', 'agendada'),
      consulta('11:00', 'confirmada'),
      consulta('11:30', 'cancelada'),
      consulta('14:00', 'agendada'), // outro turno
      consulta('10:30', 'agendada', { inicio: '2026-12-08T10:30:00-03:00' }), // outro dia
    ];
    const r = resumoDoTurno(lista, DIA, 'manha', agora);
    const horas = (cs: Consulta[]) => cs.map((c) => c.inicio.slice(11, 16));
    assert.deepEqual(horas(r.proximas), ['10:30', '11:00']);
    assert.deepEqual(horas(r.aConfirmar), ['10:30']);
    assert.deepEqual(horas(r.naoChegaram), ['09:00']);
    assert.deepEqual(horas(r.naRecepcao), ['09:45', '10:45'], 'check-in tira de Próximas e de A confirmar');
    assert.deepEqual(horas(r.canceladas), ['11:30']);
    assert.deepEqual(horas(r.faltas), ['08:00']);
    assert.deepEqual(horas(resumoDoTurno(lista, DIA, 'tarde', agora).aConfirmar), ['14:00']);
  });

  it('check-in só no dia, em consulta ativa e uma vez', () => {
    const agora = new Date(`${DIA}T08:00:00-03:00`).getTime();
    assert.equal(podeFazerCheckin(consulta('10:00'), agora), true);
    assert.equal(podeFazerCheckin(consulta('10:00', 'agendada', { inicio: '2026-12-08T10:00:00-03:00' }), agora), false, 'outro dia');
    assert.equal(podeFazerCheckin(consulta('10:00', 'cancelada'), agora), false);
    assert.equal(podeFazerCheckin(consulta('10:00', 'agendada', { chegadaEm: `${DIA}T07:50:00-03:00` }), agora), false, 'já chegou');
  });

  it('fila de espera: especialidade, profissional e período', () => {
    const ana = { id: 'p1', especialidade: 'Clínica geral' };
    const pedido = { especialidade: 'clínica geral', profissionalId: null, desde: DIA, ate: '2026-12-09' };
    assert.equal(pedidoCompativel(pedido, ana, DIA), true);
    assert.equal(pedidoCompativel(pedido, ana, '2026-12-10'), false);
    assert.equal(pedidoCompativel({ ...pedido, profissionalId: 'p2' }, ana, DIA), false);
  });

  it('quanto falta para a próxima', () => {
    const agora = new Date(`${DIA}T10:00:00-03:00`).getTime();
    assert.equal(emQuantoTempo(`${DIA}T10:12:00-03:00`, agora), 'em 12 min');
    assert.equal(emQuantoTempo(`${DIA}T11:05:00-03:00`, agora), 'em 1 h 5 min');
    assert.equal(emQuantoTempo(`${DIA}T09:59:00-03:00`, agora), 'agora');
  });
});
