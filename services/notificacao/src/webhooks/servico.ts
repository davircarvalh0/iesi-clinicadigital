import type { Prisma, StatusLembrete } from '../../generated/prisma';
import { registrarAtividade, type Acao } from '../atividades/registro';
import { prisma } from '../db';

export type TipoEventoResend =
  | 'email.sent'
  | 'email.delivered'
  | 'email.delivery_delayed'
  | 'email.bounced'
  | 'email.complained'
  | 'email.failed';

export interface EventoResendRecebido {
  idEvento: string;
  idExterno: string;
  tipo: TipoEventoResend;
  ocorridoEm: Date;
  motivo?: string;
}

export interface TransicaoWebhook {
  novoStatus?: 'entregue' | 'devolvido';
  acao: Acao;
  descricao: string;
  motivoFalha?: string | null;
}

interface LembreteAlvoWebhook {
  id: string;
  idConsulta: string;
  status: StatusLembrete;
  idExterno: string | null;
  motivoFalha: string | null;
}

/**
 * Decide a transição de estado e atividade do lembrete a partir de um evento do webhook do Resend.
 * - `email.delivered` confirma entrega de lembretes aceitos ou incertos (não sobrescreve `devolvido`).
 * - `email.bounced`, `email.failed` e `email.complained` marcam `devolvido` com motivo sanitizado.
 * - `email.delivery_delayed` e `email.sent` registram apenas atividade na trilha.
 */
export function transicaoWebhookEmail(
  statusAtual: StatusLembrete,
  tipo: TipoEventoResend,
  motivo?: string,
): TransicaoWebhook | null {
  if (tipo === 'email.delivered') {
    const podeEntregar = statusAtual === 'aceito_provedor' || statusAtual === 'incerto';
    return {
      novoStatus: podeEntregar ? 'entregue' : undefined,
      acao: 'lembrete.entregue',
      descricao: 'Entrega de e-mail confirmada pelo Resend',
      motivoFalha: podeEntregar ? null : undefined,
    };
  }
  if (tipo === 'email.bounced' || tipo === 'email.failed' || tipo === 'email.complained') {
    const motivoPadrao = tipo === 'email.complained'
      ? 'E-mail marcado como spam pelo provedor de destino'
      : tipo === 'email.failed'
        ? 'Falha na entrega do e-mail relatada pelo Resend'
        : 'E-mail devolvido pelo provedor (bounce)';
    const motivoFinal = motivo?.trim() || motivoPadrao;
    const podeDevolver = statusAtual !== 'cancelado' && statusAtual !== 'programado';
    return {
      novoStatus: podeDevolver ? 'devolvido' : undefined,
      acao: 'lembrete.devolvido',
      descricao: motivoFinal,
      motivoFalha: podeDevolver ? motivoFinal : undefined,
    };
  }
  if (tipo === 'email.delivery_delayed') {
    return {
      acao: 'lembrete.atraso_entrega',
      descricao: 'Entrega do e-mail temporariamente atrasada pelo provedor de destino',
    };
  }
  if (tipo === 'email.sent') {
    return {
      acao: 'lembrete.enviado_provedor',
      descricao: 'Envio iniciado pelo Resend',
    };
  }
  return null;
}

async function aplicarEventoNoLembrete(
  tx: Prisma.TransactionClient,
  lembrete: LembreteAlvoWebhook,
  evento: EventoResendRecebido,
): Promise<LembreteAlvoWebhook> {
  const transicao = transicaoWebhookEmail(lembrete.status, evento.tipo, evento.motivo);
  if (!transicao) return lembrete;

  let proximoStatus = lembrete.status;
  let proximoMotivo = lembrete.motivoFalha;

  if (transicao.novoStatus === 'entregue') {
    proximoStatus = 'entregue';
    proximoMotivo = null;
    await tx.lembrete.update({
      where: { id: lembrete.id },
      data: {
        status: 'entregue',
        entregueEm: evento.ocorridoEm,
        motivoFalha: null,
      },
    });
  } else if (transicao.novoStatus === 'devolvido') {
    proximoStatus = 'devolvido';
    proximoMotivo = transicao.motivoFalha ?? lembrete.motivoFalha;
    await tx.lembrete.update({
      where: { id: lembrete.id },
      data: {
        status: 'devolvido',
        devolvidoEm: evento.ocorridoEm,
        motivoFalha: proximoMotivo,
      },
    });
  }

  await registrarAtividade({
    acao: transicao.acao,
    descricao: transicao.descricao,
    idEvento: evento.idEvento,
    idConsulta: lembrete.idConsulta,
  }, tx);

  return { ...lembrete, status: proximoStatus, motivoFalha: proximoMotivo };
}

/**
 * Reaplica eventos de webhook do Resend que chegaram antes de o backend gravar `idExterno` no lembrete.
 * Deve ser chamada na mesma transação em que o aceite do envio (`aceito_provedor` + `idExterno`) é salvo.
 */
export async function aplicarEventosWebhookPendentes(
  tx: Prisma.TransactionClient,
  lembreteInicial: LembreteAlvoWebhook,
): Promise<number> {
  if (!lembreteInicial.idExterno) return 0;
  const pendentes = await tx.eventoWebhookEmail.findMany({
    where: { idExterno: lembreteInicial.idExterno, aplicadoEm: null },
    orderBy: [{ ocorridoEm: 'asc' }, { recebidoEm: 'asc' }],
  });
  if (!pendentes.length) return 0;

  let atual = lembreteInicial;
  const agora = new Date();
  for (const p of pendentes) {
    atual = await aplicarEventoNoLembrete(tx, atual, {
      idEvento: p.idEvento,
      idExterno: p.idExterno,
      tipo: p.tipo as TipoEventoResend,
      ocorridoEm: p.ocorridoEm,
      motivo: p.motivo ?? undefined,
    });
    await tx.eventoWebhookEmail.update({
      where: { idEvento: p.idEvento },
      data: { idConsulta: atual.idConsulta, aplicadoEm: agora },
    });
  }
  return pendentes.length;
}

/**
 * Processa um evento de webhook do Resend de forma idempotente pelo `svix-id`.
 * Se o `idExterno` ainda não existir no banco (webhook chegou antes de gravar o aceite),
 * guarda o evento como pendente (`aplicadoEm = null`) para ser reaplicado ao salvar `idExterno`.
 */
export async function processarEventoWebhookEmail(evento: EventoResendRecebido): Promise<{ processado: boolean; duplicado?: boolean }> {
  return prisma.$transaction(async (tx) => {
    const existente = await tx.eventoWebhookEmail.findUnique({ where: { idEvento: evento.idEvento } });
    if (existente?.aplicadoEm) return { processado: false, duplicado: true };

    const lembrete = await tx.lembrete.findFirst({
      where: { idExterno: evento.idExterno, canalEnvio: 'email' },
      select: { id: true, idConsulta: true, status: true, idExterno: true, motivoFalha: true },
    });

    if (!lembrete) {
      if (!existente) {
        await tx.eventoWebhookEmail.create({
          data: {
            idEvento: evento.idEvento,
            idExterno: evento.idExterno,
            tipo: evento.tipo,
            motivo: evento.motivo ?? null,
            idConsulta: null,
            ocorridoEm: evento.ocorridoEm,
            aplicadoEm: null,
          },
        });
      }
      return { processado: false };
    }

    const agora = new Date();
    if (existente) {
      await tx.eventoWebhookEmail.update({
        where: { idEvento: evento.idEvento },
        data: { idConsulta: lembrete.idConsulta, motivo: evento.motivo ?? existente.motivo, aplicadoEm: agora },
      });
    } else {
      await tx.eventoWebhookEmail.create({
        data: {
          idEvento: evento.idEvento,
          idExterno: evento.idExterno,
          tipo: evento.tipo,
          motivo: evento.motivo ?? null,
          idConsulta: lembrete.idConsulta,
          ocorridoEm: evento.ocorridoEm,
          aplicadoEm: agora,
        },
      });
    }

    await aplicarEventoNoLembrete(tx, lembrete, evento);
    return { processado: true };
  });
}
