import { z } from 'zod';
import type { PedidoEspera, Prisma } from '../../generated/prisma';
import { noFusoDaClinica } from '../agenda/horario';
import { prisma } from '../db';
import { ErroHttp } from '../http/erros';

const soDigitos = (v: string) => v.replace(/\D/g, '');
const dia = z.iso.date('Data inválida. Use AAAA-MM-DD.');

export const esquemaPedido = z.object({
  idPaciente: z.uuid('Identificador do paciente inválido.').optional(),
  nome: z.string('Informe o nome.').trim().min(3, 'Nome deve ter ao menos 3 caracteres.'),
  cpf: z.string('Informe o CPF.').trim()
    .regex(/^(?:\d{11}|\d{3}\.\d{3}\.\d{3}-\d{2})$/, 'CPF inválido. Use 11 dígitos ou 000.000.000-00.').transform(soDigitos),
  telefone: z.string('Informe o telefone.').transform(soDigitos)
    .refine((v) => /^(?:55)?[1-9]\d{9,10}$/.test(v), 'Telefone inválido. Informe DDD e número.'),
  especialidade: z.string('Informe a especialidade.').trim().min(1, 'Informe a especialidade.').max(120),
  profissionalId: z.uuid('Identificador do profissional inválido.').optional(),
  desde: dia,
  ate: dia,
  observacao: z.string().trim().max(300, 'Observação de até 300 caracteres.').optional(),
}).strict();

export const esquemaCompativeis = z.object({
  profissionalId: z.uuid('Identificador do profissional inválido.'),
  data: dia,
});

/** O pedido aceita um horário deste profissional neste dia? */
export function pedidoCompativel(
  p: Pick<PedidoEspera, 'especialidade' | 'profissionalId' | 'desde' | 'ate'>,
  profissional: { id: string; especialidade: string },
  data: string,
): boolean {
  return p.especialidade.localeCompare(profissional.especialidade, 'pt-BR', { sensitivity: 'base' }) === 0
    && (!p.profissionalId || p.profissionalId === profissional.id)
    && p.desde <= data && data <= p.ate;
}

export function listarAguardando() {
  return prisma.pedidoEspera.findMany({ where: { situacao: 'aguardando' }, orderBy: { criadoEm: 'asc' } });
}

/** Pedidos que aceitam um horário do profissional no dia, do mais antigo para o mais novo. */
export async function compativeis({ profissionalId, data }: z.infer<typeof esquemaCompativeis>) {
  const profissional = await prisma.profissional.findUnique({ where: { id: profissionalId } });
  if (!profissional) throw new ErroHttp(404, 'Profissional não encontrado.');
  const pedidos = await prisma.pedidoEspera.findMany({
    where: { situacao: 'aguardando', especialidade: { equals: profissional.especialidade, mode: 'insensitive' }, desde: { lte: data }, ate: { gte: data } },
    orderBy: { criadoEm: 'asc' },
  });
  return pedidos.filter((p) => pedidoCompativel(p, profissional, data));
}

export async function incluir(dados: z.infer<typeof esquemaPedido>, agora = new Date()) {
  if (dados.desde > dados.ate) throw new ErroHttp(400, 'Dados inválidos. O período deve começar antes de terminar.');
  if (dados.ate < noFusoDaClinica(agora).data) throw new ErroHttp(400, 'Dados inválidos. O período já terminou.');
  if (dados.profissionalId) {
    const p = await prisma.profissional.findUnique({ where: { id: dados.profissionalId } });
    if (!p || p.especialidade.localeCompare(dados.especialidade, 'pt-BR', { sensitivity: 'base' }) !== 0) throw new ErroHttp(400, 'Profissional ou especialidade inválidos.');
  }
  const repetido = await prisma.pedidoEspera.findFirst({
    where: { situacao: 'aguardando', pacienteCpf: dados.cpf, especialidade: { equals: dados.especialidade, mode: 'insensitive' } },
  });
  if (repetido) throw new ErroHttp(409, 'Este paciente já está na fila de espera para essa especialidade.');
  return prisma.pedidoEspera.create({
    data: {
      idPaciente: dados.idPaciente, pacienteNome: dados.nome, pacienteCpf: dados.cpf, pacienteTelefone: dados.telefone,
      especialidade: dados.especialidade, profissionalId: dados.profissionalId, desde: dados.desde, ate: dados.ate, observacao: dados.observacao,
    },
  });
}

export async function remover(id: string) {
  const pedido = await prisma.pedidoEspera.findUnique({ where: { id } });
  if (!pedido) throw new ErroHttp(404, 'Pedido não encontrado na fila.');
  if (pedido.situacao === 'removida') return pedido;
  if (pedido.situacao !== 'aguardando') throw new ErroHttp(409, 'O pedido já virou consulta.');
  return prisma.pedidoEspera.update({ where: { id }, data: { situacao: 'removida' } });
}

/**
 * Dentro da transação do agendamento: o pedido sai da fila junto com a criação da consulta.
 * Se o agendamento falhar (conflito, por exemplo), o pedido continua aguardando.
 */
export async function atenderNaTransacao(tx: Prisma.TransactionClient, idPedido: string, consulta: { id: string; pacienteCpf: string; inicio: Date }, profissional: { id: string; especialidade: string }) {
  const [linha] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM fila_espera WHERE id = ${idPedido} FOR UPDATE`;
  const pedido = linha ? await tx.pedidoEspera.findUnique({ where: { id: idPedido } }) : null;
  if (!pedido) throw new ErroHttp(404, 'Pedido não encontrado na fila.');
  if (pedido.situacao !== 'aguardando') throw new ErroHttp(409, 'O pedido da fila já foi atendido ou removido.');
  if (pedido.pacienteCpf !== consulta.pacienteCpf) throw new ErroHttp(400, 'O pedido da fila é de outro paciente.');
  if (!pedidoCompativel(pedido, profissional, noFusoDaClinica(consulta.inicio).data)) throw new ErroHttp(400, 'O horário escolhido não atende ao pedido da fila.');
  await tx.pedidoEspera.update({ where: { id: idPedido }, data: { situacao: 'agendada', idConsulta: consulta.id } });
}
