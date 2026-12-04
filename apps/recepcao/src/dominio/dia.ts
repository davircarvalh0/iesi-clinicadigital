import type { Consulta, GradeAgenda, PedidoEspera } from '../api/tipos';
import { fimDaConsulta, pedidoCompativel } from './agenda';
import { chaveDia } from './datas';

/**
 * Visão do dia: o que a recepção precisa resolver hoje e quem vem a seguir.
 * As regras de "próxima", "a confirmar" e "não chegou" são as mesmas da visão do turno (agenda.ts),
 * aplicadas ao dia inteiro.
 */
export interface ResumoDoDia {
  /** Hoje, ainda não começaram e o paciente não chegou. */
  proximas: Consulta[];
  /** Hoje, com check-in feito e atendimento ainda não registrado. */
  naRecepcao: Consulta[];
  /** Próximas de hoje que o paciente ainda não confirmou. */
  aConfirmar: Consulta[];
  /** Hoje, já começaram e o paciente não fez check-in. */
  naoChegaram: Consulta[];
  /** De qualquer dia: já terminaram e continuam agendadas ou confirmadas (falta registrar concluída ou falta). */
  aFechar: Consulta[];
}

const ativa = (c: Consulta) => c.status === 'agendada' || c.status === 'confirmada';

export function resumoDoDia(consultas: Consulta[], agora = Date.now()): ResumoDoDia {
  const dia = chaveDia(agora);
  const ordenadas = [...consultas].sort((a, b) => a.inicio.localeCompare(b.inicio));
  const deHoje = ordenadas.filter((c) => chaveDia(c.inicio) === dia && ativa(c));
  const comecou = (c: Consulta) => new Date(c.inicio).getTime() <= agora;
  return {
    proximas: deHoje.filter((c) => !c.chegadaEm && !comecou(c)),
    naRecepcao: deHoje.filter((c) => !!c.chegadaEm && fimDaConsulta(c).getTime() > agora),
    aConfirmar: deHoje.filter((c) => c.status === 'agendada' && !c.chegadaEm && !comecou(c)),
    naoChegaram: deHoje.filter((c) => !c.chegadaEm && comecou(c) && fimDaConsulta(c).getTime() > agora),
    aFechar: ordenadas.filter((c) => ativa(c) && fimDaConsulta(c).getTime() <= agora),
  };
}

/** Pedidos da fila de espera que cabem em algum horário livre da grade (do dia consultado). */
export function pedidosComVaga(fila: PedidoEspera[], grade: GradeAgenda | undefined): PedidoEspera[] {
  if (!grade) return [];
  return fila.filter((p) => grade.profissionais.some((prof) => prof.ativo && prof.dias.some((d) =>
    d.totais.livre > 0 && pedidoCompativel(p, { id: prof.profissionalId, especialidade: prof.especialidade }, d.data))));
}
