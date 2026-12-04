import type { Atividade, EventoPublicado } from '../api/tipos';
import { dataHora } from './datas';
import type { Tom } from './lembretes';

/** Linha do painel "Integração ao vivo": um evento publicado pelo Agendamento ou uma ação da Notificação. */
export interface Ocorrencia {
  chave: string;
  origem: 'Agendamento' | 'Notificação';
  titulo: string;
  detalhe: string;
  tipo: string | null;
  idEvento: string | null;
  em: string;
  tom: Tom;
}

const EVENTO: Record<string, string> = {
  'consulta.agendada': 'Consulta agendada publicada',
  'consulta.reagendada': 'Remarcação publicada',
  'consulta.cancelada': 'Cancelamento publicado',
};

const ATIVIDADE: Record<string, { titulo: string; tom: Tom }> = {
  'lembrete.programado': { titulo: 'Lembrete programado', tom: 'ok' },
  'lembrete.reprogramado': { titulo: 'Lembrete reprogramado', tom: 'ok' },
  'lembrete.cancelado': { titulo: 'Lembrete cancelado', tom: 'neutro' },
  'lembrete.evento_obsoleto': { titulo: 'Evento atrasado ignorado', tom: 'neutro' },
  'lembrete.corrida_envio': { titulo: 'Alteração durante o envio', tom: 'alerta' },
  'lembrete.expirado': { titulo: 'Lembrete fora do prazo', tom: 'alerta' },
  'lembrete.simulado': { titulo: 'Envio simulado', tom: 'neutro' },
  'lembrete.aceito_provedor': { titulo: 'Aceito pelo provedor', tom: 'ok' },
  'lembrete.enviado_provedor': { titulo: 'Envio iniciado pelo provedor', tom: 'info' },
  'lembrete.entregue': { titulo: 'Entrega confirmada', tom: 'ok' },
  'lembrete.devolvido': { titulo: 'E-mail devolvido', tom: 'perigo' },
  'lembrete.atraso_entrega': { titulo: 'Entrega atrasada', tom: 'alerta' },
  'lembrete.falhou': { titulo: 'Envio falhou', tom: 'perigo' },
  'lembrete.bloqueado': { titulo: 'Envio bloqueado', tom: 'alerta' },
  'lembrete.liberado': { titulo: 'Envio liberado', tom: 'ok' },
  'lembrete.incerto': { titulo: 'Envio sem confirmação', tom: 'alerta' },
  'lembrete.reenvio_solicitado': { titulo: 'Reenvio solicitado', tom: 'info' },
  'lembrete.mantido_sem_reenvio': { titulo: 'Mantido sem reenvio', tom: 'neutro' },
  'envio.retomado': { titulo: 'Envio retomado', tom: 'info' },
  'envio.nova_tentativa': { titulo: 'Nova tentativa de envio', tom: 'alerta' },
  'autorizacao.atualizada': { titulo: 'Autorização de contato atualizada', tom: 'info' },
  'evento.duplicado': { titulo: 'Evento duplicado ignorado', tom: 'marca' },
  'evento.nova_tentativa': { titulo: 'Evento em nova tentativa', tom: 'alerta' },
  'evento.rejeitado': { titulo: 'Evento recusado', tom: 'perigo' },
  'consumo.pausado': { titulo: 'Notificação fora do ar', tom: 'perigo' },
  'consumo.retomado': { titulo: 'Notificação de volta', tom: 'ok' },
  'reprocessamento.solicitado': { titulo: 'Reprocessamento solicitado', tom: 'info' },
  'reprocessamento.falhou': { titulo: 'Reprocessamento falhou', tom: 'perigo' },
};

export function juntarOcorrencias(eventos: EventoPublicado[], atividades: Atividade[], limite = 50): Ocorrencia[] {
  const doAgendamento: Ocorrencia[] = eventos.map((e) => ({
    chave: `e-${e.id}`,
    origem: 'Agendamento',
    titulo: e.duplicado ? 'Evento reenviado (duplicado)' : EVENTO[e.tipo] ?? 'Evento publicado',
    detalhe: `${e.pacienteNome} · consulta ${dataHora(e.inicio)}${e.publicadoEm ? '' : ' · aguardando o broker'}`,
    tipo: e.tipo,
    idEvento: e.idEvento,
    em: e.publicadoEm ?? e.criadoEm,
    tom: e.publicadoEm ? 'info' : 'alerta',
  }));
  const daNotificacao: Ocorrencia[] = atividades.map((a) => ({
    chave: `a-${a.id}`,
    origem: 'Notificação',
    titulo: ATIVIDADE[a.acao]?.titulo ?? a.acao,
    detalhe: a.descricao,
    tipo: null,
    idEvento: a.idEvento,
    em: a.ocorridoEm,
    tom: ATIVIDADE[a.acao]?.tom ?? 'neutro',
  }));
  return [...doAgendamento, ...daNotificacao]
    .sort((a, b) => new Date(b.em).getTime() - new Date(a.em).getTime())
    .slice(0, limite);
}

export const nomeAtividade = (acao: string) => ATIVIDADE[acao]?.titulo ?? acao;

/** Uma etapa de um evento no painel: o que cada serviço fez com ele. */
export interface PassoEvento {
  chave: string;
  titulo: string;
  detalhe: string | null;
  selo: string;
  tom: Tom;
  em: string;
}

/** Um evento do painel, com as etapas que o Agendamento e a Notificação registraram para ele. */
export interface GrupoEvento {
  chave: string;
  tipo: string;
  idEvento: string | null;
  sobre: string | null;
  em: string;
  passos: PassoEvento[];
  problema: boolean;
}

const COM_PROBLEMA: Tom[] = ['perigo', 'alerta', 'bloqueado'];

/**
 * Agrupa por identificador do evento: a publicação do Agendamento (e reenvios duplicados) seguida do
 * que a Notificação fez. Atividades sem identificador (ex.: consumo pausado) viram um grupo próprio.
 */
export function agruparPorEvento(eventos: EventoPublicado[], atividades: Atividade[], limite = 30): GrupoEvento[] {
  const grupos = new Map<string, GrupoEvento>();
  const ordenados = [...eventos].sort((a, b) => (a.publicadoEm ?? a.criadoEm).localeCompare(b.publicadoEm ?? b.criadoEm));
  for (const e of ordenados) {
    const em = e.publicadoEm ?? e.criadoEm;
    const g = grupos.get(e.idEvento) ?? {
      chave: `g-${e.idEvento}`, tipo: e.tipo, idEvento: e.idEvento, sobre: `${e.pacienteNome} · ${dataHora(e.inicio)}`, em, passos: [], problema: false,
    };
    g.passos.push(e.publicadoEm
      ? { chave: `e-${e.id}`, titulo: e.duplicado ? 'Agendamento reenviou o evento' : 'Agendamento publicou o evento', detalhe: null, selo: e.duplicado ? 'Duplicado' : 'Publicado', tom: e.duplicado ? 'marca' : 'ok', em }
      : { chave: `e-${e.id}`, titulo: 'Agendamento gravou o evento', detalhe: 'Aguardando o broker', selo: 'Pendente', tom: 'alerta', em });
    if (em > g.em) g.em = em;
    grupos.set(e.idEvento, g);
  }
  const avulsos: GrupoEvento[] = [];
  for (const a of [...atividades].sort((x, y) => x.ocorridoEm.localeCompare(y.ocorridoEm))) {
    const info = ATIVIDADE[a.acao] ?? { titulo: a.acao, tom: 'neutro' as Tom };
    const passo: PassoEvento = { chave: `a-${a.id}`, titulo: 'Notificação recebeu', detalhe: a.descricao, selo: info.titulo, tom: info.tom, em: a.ocorridoEm };
    const g = a.idEvento ? grupos.get(a.idEvento) : undefined;
    if (g) {
      g.passos.push(passo);
      if (a.ocorridoEm > g.em) g.em = a.ocorridoEm;
    } else {
      avulsos.push({ chave: `g-${a.id}`, tipo: a.acao, idEvento: a.idEvento, sobre: null, em: a.ocorridoEm, passos: [{ ...passo, titulo: 'Notificação' }], problema: false });
    }
  }
  const todos = [...grupos.values(), ...avulsos];
  for (const g of todos) {
    const ultimo = g.passos[g.passos.length - 1];
    g.problema = COM_PROBLEMA.includes(ultimo.tom);
  }
  return todos.sort((a, b) => b.em.localeCompare(a.em)).slice(0, limite);
}
