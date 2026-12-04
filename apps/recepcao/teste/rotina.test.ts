import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Consulta, GradeAgenda, PedidoEspera, StatusConsulta } from '../src/api/tipos';
import { pedidosComVaga, resumoDoDia } from '../src/dominio/dia';
import { resumoDaSemana } from '../src/dominio/escala';
import { intervaloDoPeriodo, textoPeriodo } from '../src/dominio/relatorios';

const DIA = '2026-12-07';
let n = 0;
function consulta(dia: string, horario: string, status: StatusConsulta = 'agendada', extra: Partial<Consulta> = {}): Consulta {
  n += 1;
  return {
    id: `c${n}`, idPaciente: null, vinculoPacientePendente: false, pacienteNome: `Paciente ${n}`, pacienteCpf: '000.000.000-00',
    pacienteTelefone: '81900000000', profissional: 'Dra. Ana', profissionalId: 'p1', especialidade: 'Clínica geral',
    inicio: `${dia}T${horario}:00-03:00`, duracaoMinutos: 30, status, ...extra,
  };
}
const agora = new Date(`${DIA}T10:10:00-03:00`).getTime();

describe('Visão do dia', () => {
  it('separa próximas, a confirmar, na recepção e não chegaram, só de hoje', () => {
    const proximaAgendada = consulta(DIA, '11:00');
    const proximaConfirmada = consulta(DIA, '11:30', 'confirmada');
    const chegou = consulta(DIA, '10:30', 'confirmada', { chegadaEm: `${DIA}T10:05:00-03:00` });
    const atrasada = consulta(DIA, '10:00');
    const amanha = consulta('2026-12-08', '09:00');
    const cancelada = consulta(DIA, '12:00', 'cancelada');
    const r = resumoDoDia([proximaConfirmada, atrasada, chegou, proximaAgendada, amanha, cancelada], agora);
    assert.deepEqual(r.proximas.map((c) => c.id), [proximaAgendada.id, proximaConfirmada.id]);
    assert.deepEqual(r.aConfirmar.map((c) => c.id), [proximaAgendada.id]);
    assert.deepEqual(r.naRecepcao.map((c) => c.id), [chegou.id]);
    assert.deepEqual(r.naoChegaram.map((c) => c.id), [atrasada.id]);
  });

  it('a fechar: já terminou e segue agendada ou confirmada, de qualquer dia', () => {
    const ontem = consulta('2026-12-06', '09:00', 'confirmada');
    const cedo = consulta(DIA, '08:00');
    const concluida = consulta(DIA, '08:30', 'concluida');
    const emAndamento = consulta(DIA, '10:00');
    const r = resumoDoDia([cedo, concluida, ontem, emAndamento], agora);
    assert.deepEqual(r.aFechar.map((c) => c.id), [ontem.id, cedo.id]);
  });

  it('fila com vaga: pedido compatível com profissional ativo que tem horário livre', () => {
    const pedido = (especialidade: string): PedidoEspera => ({
      id: especialidade, idPaciente: null, pacienteNome: 'X', pacienteCpf: '', pacienteTelefone: '', especialidade,
      profissionalId: null, desde: DIA, ate: DIA, observacao: null, criadoEm: '',
    });
    const grade = {
      data: DIA, dias: 1, geradoEm: '',
      profissionais: [
        { profissionalId: 'p1', profissional: 'Ana', especialidade: 'Cardiologia', ativo: true, duracaoConsultaMinutos: 30,
          dias: [{ data: DIA, faixas: [], horarios: [], totais: { livre: 2, ocupado: 0, bloqueado: 0 } }] },
        { profissionalId: 'p2', profissional: 'Rui', especialidade: 'Pediatria', ativo: true, duracaoConsultaMinutos: 30,
          dias: [{ data: DIA, faixas: [], horarios: [], totais: { livre: 0, ocupado: 4, bloqueado: 0 } }] },
      ],
    } as GradeAgenda;
    assert.deepEqual(pedidosComVaga([pedido('cardiologia'), pedido('Pediatria')], grade).map((p) => p.id), ['cardiologia']);
    assert.deepEqual(pedidosComVaga([pedido('cardiologia')], undefined), []);
  });
});

describe('Disponibilidade', () => {
  it('soma minutos e horários de consulta, sem contar a sobra do intervalo', () => {
    const r = resumoDaSemana([
      { diaSemana: 1, inicio: '14:00', fim: '17:00' },
      { diaSemana: 1, inicio: '08:00', fim: '09:50' },
    ], 30);
    assert.equal(r.minutos, 290);
    assert.equal(r.horarios, 9); // 3 (08:00–09:30) + 6 (14:00–17:00)
    assert.deepEqual(r.porDia[1].map((i) => i.inicio), ['08:00', '14:00']);
    assert.equal(r.porDia[0].length, 0);
  });
});

describe('Relatórios', () => {
  it('períodos prontos', () => {
    assert.deepEqual(intervaloDoPeriodo('mes', '2026-12-04'), { de: '2026-12-01', ate: '2026-12-31' });
    assert.deepEqual(intervaloDoPeriodo('mesPassado', '2026-01-15'), { de: '2025-12-01', ate: '2025-12-31' });
    assert.deepEqual(intervaloDoPeriodo('mesPassado', '2026-03-10'), { de: '2026-02-01', ate: '2026-02-28' });
    assert.deepEqual(intervaloDoPeriodo('semana', '2026-12-04'), { de: '2026-11-28', ate: '2026-12-04' });
  });
  it('texto do período', () => {
    assert.match(textoPeriodo({ de: '2026-12-01', ate: '2026-12-31' }), /^1 dez 2026 a 31 dez 2026$/);
  });
});
