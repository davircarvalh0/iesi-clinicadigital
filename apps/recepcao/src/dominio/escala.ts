import type { IntervaloDisponibilidade } from '../api/tipos';

const minutos = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/**
 * Resumo da escala semanal: intervalos de cada dia (0 = domingo) em ordem, total de minutos e quantos
 * horários de consulta cabem. A conta dos horários é a mesma da grade do Agendamento: cada intervalo é
 * dividido pela duração da consulta, e a sobra do fim do intervalo não vira horário.
 */
export function resumoDaSemana(intervalos: IntervaloDisponibilidade[], duracaoMinutos: number) {
  const porDia: IntervaloDisponibilidade[][] = Array.from({ length: 7 }, () => []);
  let total = 0, horarios = 0;
  for (const it of intervalos) {
    porDia[it.diaSemana]?.push(it);
    const duracao = Math.max(0, minutos(it.fim) - minutos(it.inicio));
    total += duracao;
    if (duracaoMinutos > 0) horarios += Math.floor(duracao / duracaoMinutos);
  }
  for (const dia of porDia) dia.sort((a, b) => a.inicio.localeCompare(b.inicio));
  return { porDia, minutos: total, horarios };
}
