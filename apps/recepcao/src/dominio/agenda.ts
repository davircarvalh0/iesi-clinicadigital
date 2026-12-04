import type { Consulta, PedidoEspera, StatusConsulta } from '../api/tipos';
import { chaveDia, hoje } from './datas';
import type { Tom } from './lembretes';

// ---------- Visão e filtros (guardados na URL, para recarregar e compartilhar a mesma agenda) ----------

export type Visao = 'dia' | 'semana' | 'turno';
export const VISOES: { id: Visao; nome: string }[] = [
  { id: 'dia', nome: 'Dia' },
  { id: 'semana', nome: 'Semana' },
  { id: 'turno', nome: 'Turno' },
];

export const SITUACOES_CONSULTA: StatusConsulta[] = ['agendada', 'confirmada', 'concluida', 'falta', 'cancelada'];
export const NOME_SITUACAO: Record<StatusConsulta, { nome: string; filtro: string; tom: Tom }> = {
  agendada: { nome: 'Agendada', filtro: 'Agendadas', tom: 'info' },
  confirmada: { nome: 'Confirmada', filtro: 'Confirmadas', tom: 'ok' },
  concluida: { nome: 'Concluída', filtro: 'Concluídas', tom: 'neutro' },
  falta: { nome: 'Faltou', filtro: 'Faltas', tom: 'alerta' },
  cancelada: { nome: 'Cancelada', filtro: 'Canceladas', tom: 'perigo' },
};

export interface FiltroAgenda {
  profissionalId: string;
  especialidade: string;
  /** Vazio = todas as situações. */
  situacoes: StatusConsulta[];
}

export interface EstadoAgenda extends FiltroAgenda {
  visao: Visao;
  dia: string;
}

const DIA = /^\d{4}-\d{2}-\d{2}$/;

export function lerEstadoAgenda(p: URLSearchParams): EstadoAgenda {
  const visao = VISOES.some((v) => v.id === p.get('visao')) ? p.get('visao') as Visao : 'dia';
  const dia = DIA.test(p.get('dia') ?? '') ? p.get('dia')! : hoje();
  const situacoes = (p.get('situacao') ?? '').split(',').filter((s): s is StatusConsulta => SITUACOES_CONSULTA.includes(s as StatusConsulta));
  return { visao, dia, profissionalId: p.get('profissional') ?? '', especialidade: p.get('especialidade') ?? '', situacoes };
}

/** Só grava o que difere do padrão: a agenda de hoje, sem filtro, fica com a URL limpa. */
export function escreverEstadoAgenda(e: EstadoAgenda): Record<string, string> {
  const p: Record<string, string> = {};
  if (e.visao !== 'dia') p.visao = e.visao;
  if (e.dia !== hoje()) p.dia = e.dia;
  if (e.profissionalId) p.profissional = e.profissionalId;
  if (e.especialidade) p.especialidade = e.especialidade;
  if (e.situacoes.length) p.situacao = e.situacoes.join(',');
  return p;
}

/** Profissional e especialidade (sem a situação): o que também vale para a grade de horários. */
export function doProfissional(c: Pick<Consulta, 'profissionalId' | 'especialidade'>, f: Pick<FiltroAgenda, 'profissionalId' | 'especialidade'>): boolean {
  return (!f.profissionalId || c.profissionalId === f.profissionalId)
    && (!f.especialidade || c.especialidade.localeCompare(f.especialidade, 'pt-BR', { sensitivity: 'base' }) === 0);
}

export function filtrarConsultas(consultas: Consulta[], f: FiltroAgenda): Consulta[] {
  return consultas.filter((c) => doProfissional(c, f) && (!f.situacoes.length || f.situacoes.includes(c.status)));
}

export const filtroAtivo = (f: FiltroAgenda) => !!(f.profissionalId || f.especialidade || f.situacoes.length);

// ---------- Duração ----------

export const fimDaConsulta = (c: Pick<Consulta, 'inicio' | 'duracaoMinutos'>) =>
  new Date(new Date(c.inicio).getTime() + (c.duracaoMinutos ?? 30) * 60_000);

export function textoDuracao(minutos: number): string {
  if (minutos < 60) return `${minutos} min`;
  const h = Math.floor(minutos / 60), m = minutos % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

// ---------- Turno ----------

export type Turno = 'manha' | 'tarde' | 'noite';
/** Limites no horário da clínica, em minutos desde 00:00. Antes das 6 h conta como manhã. */
export const TURNOS: Record<Turno, { nome: string; inicio: number; fim: number }> = {
  manha: { nome: 'Manhã', inicio: 0, fim: 12 * 60 },
  tarde: { nome: 'Tarde', inicio: 12 * 60, fim: 18 * 60 },
  noite: { nome: 'Noite', inicio: 18 * 60, fim: 24 * 60 },
};

const fMinutos = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Recife', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export function minutosNaClinica(v: string | number | Date): number {
  const [h, m] = fMinutos.format(new Date(v)).split(':').map(Number);
  return h * 60 + m;
}

export function turnoDe(v: string | number | Date): Turno {
  const m = minutosNaClinica(v);
  return m < TURNOS.manha.fim ? 'manha' : m < TURNOS.tarde.fim ? 'tarde' : 'noite';
}

export const noTurno = (inicio: string, dia: string, turno: Turno) => chaveDia(inicio) === dia && turnoDe(inicio) === turno;

export type GrupoTurno = 'proximas' | 'naRecepcao' | 'aConfirmar' | 'naoChegaram' | 'canceladas' | 'faltas';
export const GRUPOS_TURNO: { id: GrupoTurno; nome: string; descricao: string; tom: Tom }[] = [
  { id: 'proximas', nome: 'Próximas', descricao: 'Ainda não começaram e o paciente não chegou.', tom: 'marca' },
  { id: 'naRecepcao', nome: 'Na recepção', descricao: 'Fizeram check-in e aguardam o atendimento ser registrado.', tom: 'ok' },
  { id: 'aConfirmar', nome: 'A confirmar', descricao: 'Próximas que o paciente ainda não confirmou.', tom: 'alerta' },
  { id: 'naoChegaram', nome: 'Não chegaram', descricao: 'Já começaram e o paciente não fez check-in.', tom: 'info' },
  { id: 'canceladas', nome: 'Cancelamentos', descricao: 'Canceladas neste turno.', tom: 'perigo' },
  { id: 'faltas', nome: 'Faltas', descricao: 'Pacientes que não vieram.', tom: 'alerta' },
];

/**
 * Visão do turno para a recepção. "A confirmar" é um recorte de "Próximas"; as demais listas são exclusivas.
 * O check-in (chegadaEm) tira a consulta de "Próximas"/"Não chegaram" e a põe em "Na recepção".
 */
export function resumoDoTurno(consultas: Consulta[], dia: string, turno: Turno, agora = Date.now()): Record<GrupoTurno, Consulta[]> {
  const doTurno = consultas.filter((c) => noTurno(c.inicio, dia, turno)).sort((a, b) => a.inicio.localeCompare(b.inicio));
  const ativa = (c: Consulta) => c.status === 'agendada' || c.status === 'confirmada';
  const futura = (c: Consulta) => new Date(c.inicio).getTime() > agora;
  return {
    proximas: doTurno.filter((c) => ativa(c) && !c.chegadaEm && futura(c)),
    naRecepcao: doTurno.filter((c) => ativa(c) && !!c.chegadaEm),
    aConfirmar: doTurno.filter((c) => c.status === 'agendada' && !c.chegadaEm && futura(c)),
    naoChegaram: doTurno.filter((c) => ativa(c) && !c.chegadaEm && !futura(c)),
    canceladas: doTurno.filter((c) => c.status === 'cancelada'),
    faltas: doTurno.filter((c) => c.status === 'falta'),
  };
}

/** Check-in só no dia da consulta, enquanto ela ainda está ativa. */
export const podeFazerCheckin = (c: Consulta, agora = Date.now()) =>
  (c.status === 'agendada' || c.status === 'confirmada') && !c.chegadaEm && chaveDia(c.inicio) === chaveDia(agora);

// ---------- Fila de espera ----------

/** Mesma regra do Agendamento (fila/servico.ts): especialidade, profissional (se pedido) e período. */
export function pedidoCompativel(
  p: Pick<PedidoEspera, 'especialidade' | 'profissionalId' | 'desde' | 'ate'>,
  profissional: { id: string; especialidade: string },
  data: string,
): boolean {
  return p.especialidade.localeCompare(profissional.especialidade, 'pt-BR', { sensitivity: 'base' }) === 0
    && (!p.profissionalId || p.profissionalId === profissional.id)
    && p.desde <= data && data <= p.ate;
}

/** "em 12 min", "em 1 h 5 min", "agora". */
export function emQuantoTempo(inicio: string, agora = Date.now()): string {
  const min = Math.round((new Date(inicio).getTime() - agora) / 60_000);
  if (min <= 0) return 'agora';
  return `em ${textoDuracao(min)}`;
}
