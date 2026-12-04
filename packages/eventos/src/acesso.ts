import { createHmac, timingSafeEqual } from 'node:crypto';
import { modeloDoPerfil, motivoExcecoesInvalidas, type Excecoes } from './permissoes';

/** Perfis de login. Os de funcionário usam um modelo da matriz de acesso (permissoes.ts); o paciente usa o portal. */
export const PERFIS = ['administrador', 'gerente', 'recepcionista', 'profissional', 'paciente'] as const;
export type Perfil = (typeof PERFIS)[number];
/** Resposta de `GET /usuarios/sessao`: a sessão vale, com as permissões individuais atuais da conta. */
export interface EstadoSessao { excecoes: Excecoes; }

/**
 * `pacienteId` só existe no perfil paciente (US-27): o vínculo com o cadastro mestre.
 * `excecoes` são as permissões individuais do funcionário (permissoes.ts). Não vão no token: são lidas a cada
 * pedido da sessão central, para que uma revogação valha também para quem já está logado.
 */
export interface Identidade { id: string; nome: string; perfil: Perfil; profissionalId: string | null; pacienteId?: string | null; excecoes?: Excecoes; }
/** Identidade lida de um token. `sessaoId` existe nos tokens emitidos pelo login (US-25). */
export type IdentidadeAcesso = Identidade & { sessaoId?: string };
/** Validade do token e da sessão aberta no login. */
export const DURACAO_ACESSO_MS = 30 * 60_000;
function chave() {
  const valor = process.env.AUTH_SECRET;
  if (!valor || Buffer.byteLength(valor) < 32) throw new Error('AUTH_SECRET deve ter pelo menos 32 bytes');
  return valor;
}
export function emitirAcesso(usuario: Identidade, sessaoId?: string) {
  // As permissões individuais ficam fora do token (veja `Identidade`).
  const { excecoes: _fora, ...resto } = usuario;
  const conteudo = { ...resto, exp: Date.now() + DURACAO_ACESSO_MS, ...(sessaoId ? { sid: sessaoId } : {}) };
  const dados = Buffer.from(JSON.stringify(conteudo)).toString('base64url');
  return `${dados}.${createHmac('sha256', chave()).update(dados).digest('base64url')}`;
}
export function verificarAcesso(authorization: string | undefined): IdentidadeAcesso | null {
  try {
    const partes = authorization?.match(/^Bearer ([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/);
    if (!partes) return null;
    const [, dados, assinatura] = partes;
    const esperada = createHmac('sha256', chave()).update(dados).digest();
    const recebida = Buffer.from(assinatura, 'base64url');
    if (recebida.length !== esperada.length || !timingSafeEqual(esperada, recebida)) return null;
    const u = JSON.parse(Buffer.from(dados, 'base64url').toString('utf8'));
    if (!u || typeof u.id !== 'string' || typeof u.nome !== 'string' || !(PERFIS as readonly string[]).includes(u.perfil) || typeof u.exp !== 'number' || u.exp <= Date.now()) return null;
    if (u.perfil === 'profissional' && typeof u.profissionalId !== 'string') return null;
    if (u.perfil === 'paciente' && typeof u.pacienteId !== 'string') return null;
    if (u.sid !== undefined && typeof u.sid !== 'string') return null;
    return {
      id: u.id, nome: u.nome, perfil: u.perfil, profissionalId: u.profissionalId ?? null,
      ...(u.perfil === 'paciente' ? { pacienteId: u.pacienteId } : {}), ...(u.sid ? { sessaoId: u.sid } : {}),
    };
  } catch { return null; }
}

/** Exceções só em conta de funcionário, e só as que o modelo aceita. */
export function excecoesValidas(perfil: Perfil, excecoes: unknown): excecoes is Excecoes {
  const modelo = modeloDoPerfil(perfil);
  return !!modelo && typeof excecoes === 'object' && excecoes !== null && !Array.isArray(excecoes)
    && motivoExcecoesInvalidas(modelo, excecoes as Record<string, unknown>) === null;
}

export async function verificarSessaoRemota(authorization: string | undefined): Promise<IdentidadeAcesso | null> {
  const identidade = verificarAcesso(authorization);
  if (!identidade?.sessaoId || !authorization) return null;
  const resposta = await fetch(new URL('/usuarios/sessao', process.env.CADASTRO_AUTH_URL ?? 'http://localhost:3003'), {
    headers: { Authorization: authorization }, signal: AbortSignal.timeout(3000),
  });
  if (resposta.status === 401) return null;
  if (!resposta.ok) throw new Error('Identidade indisponível');
  // A sessão central devolve as permissões individuais atuais da conta: revogar vale no pedido seguinte.
  const corpo: unknown = resposta.status === 204 ? null : await resposta.json();
  const excecoes = (corpo as { excecoes?: unknown } | null)?.excecoes;
  const vazias = excecoes === undefined || (typeof excecoes === 'object' && excecoes !== null && !Array.isArray(excecoes) && !Object.keys(excecoes).length);
  if (vazias) return identidade;
  if (!excecoesValidas(identidade.perfil, excecoes)) throw new Error('Identidade inconsistente');
  return { ...identidade, excecoes };
}
