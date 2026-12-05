import { z } from 'zod';
import { gradeDoDia, horariosLivres, instanteNaClinica, paraHHMM, proximoDia, type EstadoHorario } from '../agenda/horario';
import { prisma } from '../db';
import { ErroHttp } from '../http/erros';
import { SITUACOES_ATIVAS, SITUACOES_QUE_OCUPAM } from './servico';

export const esquemaHorarios = z.object({
  profissionalId: z.uuid('Identificador do profissional inválido.'),
  data: z.iso.date('Data inválida. Use AAAA-MM-DD.'),
  dias: z.coerce.number().int().min(1).max(14, 'No máximo 14 dias por consulta.').default(1),
});

/** US-26: horários livres na grade semanal do profissional, a partir de `data`, por `dias` dias. */
export async function horariosDisponiveis({ profissionalId, data, dias }: z.infer<typeof esquemaHorarios>) {
  const profissional = await prisma.profissional.findUnique({ where: { id: profissionalId }, include: { disponibilidades: true } });
  if (!profissional) throw new ErroHttp(404, 'Profissional não encontrado.');
  const datas = [data];
  while (datas.length < dias) datas.push(proximoDia(datas.at(-1)!));
  const base = { profissionalId, profissional: profissional.nome, especialidade: profissional.especialidade, duracaoConsultaMinutos: profissional.duracaoConsultaMinutos };
  if (!profissional.ativo) return { ...base, horarios: [] };

  const inicioJanela = instanteNaClinica(data, 0), fimJanela = instanteNaClinica(proximoDia(datas.at(-1)!), 0);
  const ocupadas = await prisma.consulta.findMany({
    where: {
      profissionalId, status: { in: [...SITUACOES_ATIVAS] },
      // Uma consulta iniciada até 4 h antes da janela (duração máxima) ainda pode ocupá-la.
      inicio: { gte: new Date(inicioJanela.getTime() - 240 * 60_000), lt: fimJanela },
    },
    select: { inicio: true, duracaoMinutos: true },
  });
  const horarios = datas.flatMap((d) => horariosLivres(d, profissional.duracaoConsultaMinutos, profissional.disponibilidades, ocupadas));
  return { ...base, horarios: horarios.map((h) => h.toISOString()) };
}

export const esquemaGrade = z.object({
  data: z.iso.date('Data inválida. Use AAAA-MM-DD.'),
  dias: z.coerce.number().int().min(1).max(7, 'No máximo 7 dias por grade.').default(1),
  profissionalId: z.uuid('Identificador do profissional inválido.').optional(),
  especialidade: z.string().trim().min(1).max(120).optional(),
});

/**
 * Agenda da clínica: grade de cada profissional, dia a dia, com horários livres, ocupados e bloqueados.
 * Inclui inativos que ainda têm consultas no período (os horários deles aparecem bloqueados).
 */
export async function gradeDaAgenda({ data, dias, profissionalId, especialidade }: z.infer<typeof esquemaGrade>, agora = new Date()) {
  const datas = [data];
  while (datas.length < dias) datas.push(proximoDia(datas.at(-1)!));
  const inicioJanela = instanteNaClinica(data, 0), fimJanela = instanteNaClinica(proximoDia(datas.at(-1)!), 0);

  const profissionais = await prisma.profissional.findMany({
    where: { id: profissionalId, especialidade: especialidade ? { equals: especialidade, mode: 'insensitive' } : undefined },
    include: { disponibilidades: true },
    orderBy: { nome: 'asc' },
  });
  const ocupadas = profissionais.length ? await prisma.consulta.findMany({
    where: {
      profissionalId: { in: profissionais.map((p) => p.id) },
      status: { in: [...SITUACOES_QUE_OCUPAM] },
      // Uma consulta iniciada até 4 h antes da janela (duração máxima) ainda pode ocupá-la.
      inicio: { gte: new Date(inicioJanela.getTime() - 240 * 60_000), lt: fimJanela },
    },
    select: { id: true, profissionalId: true, inicio: true, duracaoMinutos: true },
  }) : [];

  return {
    data,
    dias,
    geradoEm: agora.toISOString(),
    profissionais: profissionais
      .filter((p) => p.ativo || ocupadas.some((o) => o.profissionalId === p.id))
      .map((p) => {
        const dele = ocupadas.filter((o) => o.profissionalId === p.id);
        return {
          profissionalId: p.id,
          profissional: p.nome,
          especialidade: p.especialidade,
          ativo: p.ativo,
          duracaoConsultaMinutos: p.duracaoConsultaMinutos,
          dias: datas.map((d) => {
            const diaSemana = new Date(`${d}T12:00:00Z`).getUTCDay();
            const horarios = gradeDoDia(d, p.duracaoConsultaMinutos, p.disponibilidades, dele, { agora, ativo: p.ativo });
            const totais: Record<EstadoHorario, number> = { livre: 0, ocupado: 0, bloqueado: 0 };
            for (const h of horarios) totais[h.estado] += 1;
            return {
              data: d,
              faixas: p.disponibilidades
                .filter((i) => i.diaSemana === diaSemana)
                .sort((a, b) => a.inicioMinutos - b.inicioMinutos)
                .map((i) => ({ inicio: paraHHMM(i.inicioMinutos), fim: paraHHMM(i.fimMinutos) })),
              horarios: horarios.map((h) => ({ ...h, inicio: h.inicio.toISOString(), fim: h.fim.toISOString() })),
              totais,
            };
          }),
        };
      }),
  };
}
