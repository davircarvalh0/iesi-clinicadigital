import { createHash } from 'node:crypto';
import { EnvioIncerto, FalhaEnvio, type CanalEnvio, type MensagemLembrete, type ResultadoEnvio } from './canal-envio';

export interface ConfigEmail {
  token: string;
  remetente: string;
  destinosPermitidos: ReadonlySet<string> | 'todos';
}

const EMAIL_SIMPLES = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const REMETENTE_COM_NOME = /^[^<>]+<\s*([^\s@<>]+@[^\s@<>]+\.[^\s@<>]+)\s*>$/;

export function remetenteEmailValido(valor: string | undefined): boolean {
  const texto = valor?.trim() ?? '';
  if (!texto) return false;
  return EMAIL_SIMPLES.test(texto) || REMETENTE_COM_NOME.test(texto);
}

export function lerDestinosEmail(valor: string | undefined): ConfigEmail['destinosPermitidos'] {
  if (valor?.trim() === '*') return 'todos';
  return new Set((valor ?? '').split(/[,;\n]/).map(v => v.trim().toLowerCase()).filter(Boolean));
}

export function destinatarioEmail(email: string | null | undefined): string {
  const destino = email?.trim();
  if (!destino || !EMAIL_SIMPLES.test(destino)) {
    throw new FalhaEnvio('Paciente sem e-mail válido no cadastro', true);
  }
  return destino;
}

export interface DadosIdempotenciaEmail {
  idLembrete: string;
  idEventoConsulta?: string | null;
  inicioConsulta: Date;
  email: string;
  cicloReenvio?: number;
}

/**
 * Chave determinística para o cabeçalho Idempotency-Key do Resend (até 256 caracteres, sem expor PII).
 * Mantém o mesmo valor nas novas tentativas do mesmo envio e muda em remarcação, reenvio após falha
 * ou alteração do endereço de destino.
 */
export function chaveIdempotenciaEmail({
  idLembrete, idEventoConsulta, inicioConsulta, email, cicloReenvio = 0,
}: DadosIdempotenciaEmail): string {
  const destinoNormalizado = email.trim().toLowerCase();
  const resumo = createHash('sha256')
    .update(`${idEventoConsulta ?? inicioConsulta.toISOString()}|${inicioConsulta.toISOString()}|${destinoNormalizado}|${cicloReenvio}`)
    .digest('hex')
    .slice(0, 24);
  return `lembrete/${idLembrete}/${cicloReenvio}/${resumo}`;
}

const formatoCompleto = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'full', timeStyle: 'short', timeZone: 'America/Recife',
});
const formatoData = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full', timeZone: 'America/Recife' });
const formatoHora = new Intl.DateTimeFormat('pt-BR', { timeStyle: 'short', timeZone: 'America/Recife' });

function escaparHtml(texto: string): string {
  return texto.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

export function montarMensagem(m: MensagemLembrete) {
  const especialidade = m.especialidade?.trim();
  const orientacao = 'Caso precise alterar o agendamento, entre em contato com a recepção.';
  return {
    subject: 'Lembrete de consulta - Clínica Digital',
    text: `Olá, ${m.pacienteNome}!\n\nVocê tem uma consulta com ${m.profissional}${especialidade ? ` (${especialidade})` : ''} em ${formatoCompleto.format(m.inicioConsulta)}.\n\n${orientacao}\n\nClínica Digital`,
    html: `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Lembrete de consulta | Clínica Digital</title></head>
<body style="margin:0;padding:0;background-color:#f8f6f2;color:#192c28;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f8f6f2;">
    <tr><td align="center" style="padding:28px 12px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
        <tr><td align="left" bgcolor="#124c42" style="padding:26px 24px 28px;border-radius:20px 20px 0 0;background-color:#124c42;color:#ffffff;">
          <p style="margin:0 0 24px;font-size:16px;line-height:22px;font-weight:bold;"><span aria-hidden="true" style="color:#b9ded2;">&#10010;</span><span aria-hidden="true" style="color:#ff8c7c;">&#8226;</span>&nbsp; Clínica Digital</p>
          <h1 style="margin:0;font-size:30px;line-height:35px;letter-spacing:-0.6px;">Lembrete de consulta</h1>
        </td></tr>
        <tr><td align="left" bgcolor="#ffffff" style="padding:26px 23px 28px;border:1px solid #e5e0d7;border-top:0;border-radius:0 0 20px 20px;background-color:#ffffff;">
          <p style="margin:0 0 20px;font-size:18px;line-height:26px;font-weight:bold;overflow-wrap:anywhere;">Olá, ${escaparHtml(m.pacienteNome)}!</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#edf5f0;border:1px solid #d7e6de;border-radius:12px;">
            <tr><td align="left" style="padding:17px 16px;color:#124c42;">
              <p style="margin:0 0 4px;font-size:12px;line-height:18px;font-weight:bold;letter-spacing:0.8px;text-transform:uppercase;">Data e horário</p>
              <p style="margin:0;font-size:17px;line-height:25px;font-weight:bold;">${formatoData.format(m.inicioConsulta)}</p>
              <p style="margin:3px 0 0;font-size:20px;line-height:28px;font-weight:bold;">${formatoHora.format(m.inicioConsulta)} <span style="font-size:13px;font-weight:normal;">(horário de Recife)</span></p>
            </td></tr>
            <tr><td align="left" style="padding:14px 16px;border-top:1px solid #d7e6de;overflow-wrap:anywhere;">
              <p style="margin:0 0 4px;font-size:12px;line-height:18px;font-weight:bold;letter-spacing:0.8px;text-transform:uppercase;color:#124c42;">Profissional</p>
              <p style="margin:0;font-size:16px;line-height:23px;font-weight:bold;">${escaparHtml(m.profissional)}</p>
              ${especialidade ? `<p style="margin:3px 0 0;font-size:14px;line-height:21px;color:#445650;">${escaparHtml(especialidade)}</p>` : ''}
            </td></tr>
          </table>
          <p style="margin:20px 0 0;font-size:14px;line-height:22px;color:#445650;">${orientacao}</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`,
  };
}

export class CanalEmail implements CanalEnvio {
  readonly nome = 'email' as const;
  readonly canalContato = 'email' as const;

  constructor(private readonly cfg: ConfigEmail, private readonly requisitar: typeof fetch = fetch) {}

  async enviar(m: MensagemLembrete): Promise<ResultadoEnvio> {
    if (!remetenteEmailValido(this.cfg.remetente)) {
      throw new FalhaEnvio('Remetente de e-mail inválido na configuração', true);
    }
    const email = destinatarioEmail(m.email);
    if (this.cfg.destinosPermitidos !== 'todos' && !this.cfg.destinosPermitidos.has(email.toLowerCase())) {
      throw new FalhaEnvio('E-mail fora da lista de destinos permitidos', true);
    }
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.cfg.token}`,
      'Content-Type': 'application/json',
    };
    if (m.chaveIdempotencia) {
      headers['Idempotency-Key'] = m.chaveIdempotencia;
    }
    let resposta: Response;
    try {
      resposta = await this.requisitar('https://api.resend.com/emails', {
        method: 'POST',
        headers,
        body: JSON.stringify({ from: this.cfg.remetente, to: [email], ...montarMensagem(m) }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new EnvioIncerto('Sem resposta do provedor de e-mail: a mensagem pode ter sido enviada');
    }
    if (resposta.status >= 500) throw new EnvioIncerto('Provedor de e-mail indisponível: resultado do envio desconhecido');
    if (!resposta.ok) throw new FalhaEnvio(`Provedor de e-mail respondeu HTTP ${resposta.status}`, resposta.status !== 429);
    const corpo: unknown = await resposta.json().catch(() => null);
    const id = (corpo as { id?: unknown } | null)?.id;
    if (typeof id !== 'string' || !id.trim()) throw new EnvioIncerto('Provedor de e-mail respondeu sem identificador');
    return { status: 'aceito_provedor', modoEnvio: 'real', canalEnvio: 'email', idExterno: id };
  }
}
