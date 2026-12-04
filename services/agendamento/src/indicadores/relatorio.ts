import { gradeDoDia, proximoDia, type Intervalo } from '../agenda/horario';

/**
 * Relatórios operacionais: ocupação, faltas e cancelamentos por período e profissional.
 * Cálculo puro (sem banco), para ser testado com dados fixos.
 *
 * Definições propostas, que ainda precisam do aceite da gerência:
 * - Ocupação: horários da grade com consulta ÷ horários da grade no período. A grade é a mesma da
 *   Agenda (disponibilidade semanal dividida pela duração da consulta). Consulta fora da
 *   disponibilidade não entra. A disponibilidade usada é a atual: o sistema não guarda o histórico.
 * - Faltas: faltas ÷ (concluídas + faltas), as consultas já encerradas. Mesma regra do US-29.
 * - Cancelamentos: canceladas ÷ todas as consultas do período, pelo início da consulta.
 * - A fechar: consulta que já terminou e continua agendada ou confirmada. Enquanto não for fechada
 *   (concluída ou falta), as taxas de faltas do período ficam incompletas.
 */

export const SITUACOES = ['agendada', 'confirmada', 'concluida', 'cancelada', 'falta'] as const;
export type Situacao = (typeof SITUACOES)[number];
type Contagem = Record<Situacao, number> & { total: number };

export interface ProfissionalDoRelatorio {
  id: string;
  nome: string;
  especialidade: string;
  ativo: boolean;
  duracaoConsultaMinutos: number;
  disponibilidades: Intervalo[];
}
export interface ConsultaDoRelatorio {
  id: string;
  profissionalId: string;
  pacienteNome: string;
  inicio: Date;
  duracaoMinutos: number;
  status: Situacao;
}

const OCUPAM: Situacao[] = ['agendada', 'confirmada', 'concluida', 'falta'];
const vazia = (): Contagem => ({ agendada: 0, confirmada: 0, concluida: 0, cancelada: 0, falta: 0, total: 0 });
/** Percentual com uma casa decimal; null quando não há base. */
export const taxa = (parte: number, todo: number) => (todo ? Math.round((parte / todo) * 1000) / 10 : null);

export const aFechar = (c: ConsultaDoRelatorio, agora: Date) =>
  (c.status === 'agendada' || c.status === 'confirmada') && c.inicio.getTime() + c.duracaoMinutos * 60_000 <= agora.getTime();

function linha(consultas: ConsultaDoRelatorio[], horarios: { capacidade: number; ocupados: number }, agora: Date) {
  const contagem = vazia();
  for (const c of consultas) { contagem[c.status] += 1; contagem.total += 1; }
  return {
    consultas: contagem,
    horarios,
    aFechar: consultas.filter((c) => aFechar(c, agora)).length,
    taxas: {
      ocupacao: taxa(horarios.ocupados, horarios.capacidade),
      falta: taxa(contagem.falta, contagem.concluida + contagem.falta),
      cancelamento: taxa(contagem.cancelada, contagem.total),
    },
  };
}

/** Horários da grade e quantos tiveram consulta, dia a dia, de `de` até `ate` (inclusive). */
export function horariosDoPeriodo(p: ProfissionalDoRelatorio, consultas: ConsultaDoRelatorio[], de: string, ate: string) {
  const ocupadas = consultas.filter((c) => OCUPAM.includes(c.status));
  let capacidade = 0, ocupados = 0;
  for (let d = de; d <= ate; d = proximoDia(d)) {
    // `agora` no passado distante: o relatório quer a grade inteira, sem bloquear o que já passou.
    for (const h of gradeDoDia(d, p.duracaoConsultaMinutos, p.disponibilidades, ocupadas, { agora: new Date(0), ativo: p.ativo })) {
      if (h.estado === 'ocupado') { capacidade += 1; ocupados += 1; }
      else if (h.estado === 'livre') capacidade += 1;
    }
  }
  return { capacidade, ocupados };
}

export function montarRelatorio(
  { de, ate }: { de: string; ate: string },
  profissionais: ProfissionalDoRelatorio[],
  consultas: ConsultaDoRelatorio[],
  agora = new Date(),
) {
  const porProfissional = profissionais
    .map((p) => {
      const dele = consultas.filter((c) => c.profissionalId === p.id);
      return {
        profissionalId: p.id, profissional: p.nome, especialidade: p.especialidade, ativo: p.ativo,
        ...linha(dele, horariosDoPeriodo(p, dele, de, ate), agora),
      };
    })
    // Inativo sem consulta no período não tem o que mostrar.
    .filter((l) => l.ativo || l.consultas.total > 0)
    .sort((a, b) => a.profissional.localeCompare(b.profissional, 'pt-BR'));

  const somaHorarios = porProfissional.reduce((s, l) => ({ capacidade: s.capacidade + l.horarios.capacidade, ocupados: s.ocupados + l.horarios.ocupados }), { capacidade: 0, ocupados: 0 });
  const nome = new Map(profissionais.map((p) => [p.id, p.nome]));
  const pendentes = consultas.filter((c) => aFechar(c, agora)).sort((a, b) => a.inicio.getTime() - b.inicio.getTime());

  return {
    total: linha(consultas.filter((c) => nome.has(c.profissionalId)), somaHorarios, agora),
    porProfissional,
    /** Conferência dos dados: as consultas que ainda precisam ser fechadas (as 50 mais antigas). */
    pendentesDeFechamento: pendentes.slice(0, 50).map((c) => ({
      id: c.id, inicio: c.inicio.toISOString(), pacienteNome: c.pacienteNome, profissionalId: c.profissionalId,
      profissional: nome.get(c.profissionalId) ?? '', status: c.status,
    })),
  };
}
