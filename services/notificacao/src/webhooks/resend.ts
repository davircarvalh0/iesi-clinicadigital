import { createHmac, timingSafeEqual } from 'node:crypto';
import { Router, type Request } from 'express';
import { processarEventoWebhookEmail, type EventoResendRecebido, type TipoEventoResend } from './servico';

const TOLERANCIA_SEGUNDOS = 300;
const TIPOS_SUPORTADOS = new Set<TipoEventoResend>([
  'email.sent',
  'email.delivered',
  'email.delivery_delayed',
  'email.bounced',
  'email.complained',
  'email.failed',
]);

export interface CabecalhosSvix {
  id: string | undefined;
  timestamp: string | undefined;
  signature: string | undefined;
}

/**
 * Verifica a assinatura Svix usada pelos webhooks do Resend:
 * HMAC-SHA256 sobre `${svix-id}.${svix-timestamp}.${corpoBruto}` com o segredo decodificado de base64.
 */
export function assinaturaResendValida(
  corpo: Buffer | undefined,
  cabecalhos: CabecalhosSvix,
  segredo: string,
  agoraSegundos = Math.floor(Date.now() / 1000),
): boolean {
  if (!corpo || !cabecalhos.id || !cabecalhos.timestamp || !cabecalhos.signature || !segredo) return false;
  if (!/^\d+$/.test(cabecalhos.timestamp)) return false;
  const ts = Number(cabecalhos.timestamp);
  if (!Number.isSafeInteger(ts) || Math.abs(agoraSegundos - ts) > TOLERANCIA_SEGUNDOS) return false;

  const chaveBase64 = segredo.startsWith('whsec_') ? segredo.slice(6) : segredo;
  if (!chaveBase64) return false;
  const chave = Buffer.from(chaveBase64, 'base64');
  if (chave.length === 0) return false;

  const esperado = createHmac('sha256', chave)
    .update(`${cabecalhos.id}.${cabecalhos.timestamp}.${corpo.toString('utf8')}`)
    .digest();

  for (const parte of cabecalhos.signature.trim().split(/\s+/)) {
    const [versao, assinaturaB64] = parte.split(',', 2);
    if (versao !== 'v1' || !assinaturaB64) continue;
    const recebida = Buffer.from(assinaturaB64, 'base64');
    if (recebida.length === esperado.length && timingSafeEqual(recebida, esperado)) {
      return true;
    }
  }
  return false;
}

/** Extrai o evento relevante do payload JSON do Resend sem guardar endereços de e-mail. */
export function extrairEventoResend(corpo: unknown): Omit<EventoResendRecebido, 'idEvento'> | null {
  if (!corpo || typeof corpo !== 'object') return null;
  const { type, created_at, data } = corpo as {
    type?: unknown;
    created_at?: unknown;
    data?: { email_id?: unknown; bounce?: { type?: unknown; subType?: unknown } };
  };
  if (typeof type !== 'string' || !TIPOS_SUPORTADOS.has(type as TipoEventoResend)) return null;
  const idExterno = typeof data?.email_id === 'string' ? data.email_id.trim() : '';
  if (!idExterno) return null;

  const parsed = typeof created_at === 'string' ? new Date(created_at) : new Date();
  const ocorridoEm = Number.isNaN(parsed.getTime()) ? new Date() : parsed;

  let motivo: string | undefined;
  if (type === 'email.bounced') {
    const detalhes = [data?.bounce?.type, data?.bounce?.subType]
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .join(' / ');
    motivo = detalhes
      ? `E-mail devolvido pelo provedor (${detalhes})`
      : 'E-mail devolvido pelo provedor (bounce)';
  }
  return { tipo: type as TipoEventoResend, idExterno, ocorridoEm, motivo };
}

/**
 * Webhook do Resend (sem login: quem chama é o Resend/Svix).
 * Protegido pela assinatura Svix com RESEND_WEBHOOK_SECRET. Sem segredo configurado, responde 404.
 */
export const rotasWebhookResend = Router();

rotasWebhookResend.post('/webhook', async (req: Request & { corpoBruto?: Buffer }, res) => {
  const segredo = process.env.RESEND_WEBHOOK_SECRET;
  if (!segredo) { res.sendStatus(404); return; }

  const cabecalhos: CabecalhosSvix = {
    id: req.get('svix-id'),
    timestamp: req.get('svix-timestamp'),
    signature: req.get('svix-signature'),
  };
  if (!assinaturaResendValida(req.corpoBruto, cabecalhos, segredo)) {
    res.sendStatus(401);
    return;
  }

  const evento = extrairEventoResend(req.body);
  if (evento) {
    await processarEventoWebhookEmail({ ...evento, idEvento: cabecalhos.id! });
  }
  res.sendStatus(200);
});
