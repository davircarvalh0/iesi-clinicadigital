import type { StatusLembrete } from '../../generated/prisma';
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

/**
 * Processa um evento de webhook do Resend de forma idempotente pelo `svix-id`.
 * Se o `idExterno` não pertencer a nenhum lembrete (ex.: e-mail de recuperação de senha), registra e ignora.
 */
export async function processarEventoWebhookEmail(evento: EventoResendRecebido): Promise<{ processado: boolean; duplicado?: boolean }> {
  return prisma.$transaction(async (tx) => {
    const jaProcessado = await tx.eventoWebhookEmail.findUnique({ where: { idEvento: evento.idEvento } });
    if (jaProcessado) return { processado: false, duplicado: true };

    const lembrete = await tx.lembrete.findFirst({
      where: { idExterno: evento.idExterno, canalEnvio: 'email' },
    });

    await tx.eventoWebhookEmail.create({
      data: {
        idEvento: evento.idEvento,
        idExterno: evento.idExterno,
        tipo: evento.tipo,
        idConsulta: lembrete?.idConsulta ?? null,
        ocorridoEm: evento.ocorridoEm,
      },
    });

    if (!lembrete) return { processado: false };

    const transicao = transicaoWebhookEmail(lembrete.status, evento.tipo, evento.motivo);
    if (!transicao) return { processado: true };

    if (transicao.novoStatus === 'entregue') {
      await tx.lembrete.update({
        where: { id: lembrete.id },
        data: {
          status: 'entregue',
          entregueEm: evento.ocorridoEm,
          motivoFalha: null,
        },
      });
    } else if (transicao.novoStatus === 'devolvido') {
      await tx.lembrete.update({
        where: { id: lembrete.id },
        data: {
          status: 'devolvido',
          devolvidoEm: evento.ocorridoEm,
          motivoFalha: transicao.motivoFalha ?? lembrete.motivoFalha,
        },
      });
    }

    await registrarAtividade({
      acao: transicao.acao,
      descricao: transicao.descricao,
      idEvento: evento.idEvento,
      idConsulta: lembrete.idConsulta,
    }, tx);

    return { processado: true };
  });
}
