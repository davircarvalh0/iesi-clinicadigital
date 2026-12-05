import type { Ajuste, Alcance, EntradaAuditoriaAcesso, OrigemPermissao, PermissaoDaConta, TipoAuditoriaAcesso } from '../api/tipos';
import type { Tom } from './lembretes';

// Textos das permissões individuais (Equipe e acessos): de onde vem cada permissão e a trilha de mudanças.

export const ROTULO_ALCANCE: Record<Alcance, string> = { equipe: 'Equipe toda', proprios: 'Só os próprios' };
export const rotuloAlcance = (alcance: Alcance | null) => (alcance ? ROTULO_ALCANCE[alcance] : 'Sem acesso');

export const ORIGEM: Record<OrigemPermissao, { rotulo: string; tom: Tom; dica: string }> = {
  modelo: { rotulo: 'Do modelo', tom: 'neutro', dica: 'Vem do modelo do perfil, sem ajuste individual.' },
  concedida: { rotulo: 'Concedida', tom: 'ok', dica: 'O modelo do perfil não dá esta ação; foi concedida a esta conta.' },
  revogada: { rotulo: 'Revogada', tom: 'perigo', dica: 'O modelo do perfil dá esta ação; foi revogada nesta conta.' },
  ajustada: { rotulo: 'Ajustada', tom: 'alerta', dica: 'O alcance foi mudado só para esta conta.' },
};

/** Opções do seletor de uma ação: o alcance que passa a valer. `negado` revoga. */
export function opcoesDe(p: Pick<PermissaoDaConta, 'aceitaProprios'>): { valor: Ajuste; rotulo: string }[] {
  return [
    { valor: 'equipe', rotulo: ROTULO_ALCANCE.equipe },
    ...(p.aceitaProprios ? [{ valor: 'proprios' as const, rotulo: ROTULO_ALCANCE.proprios }] : []),
    { valor: 'negado', rotulo: 'Sem acesso' },
  ];
}

/** Valor atual do seletor: o que vale de fato. */
export const valorEfetivo = (p: Pick<PermissaoDaConta, 'efetiva'>): Ajuste => p.efetiva ?? 'negado';

/**
 * Quando nada é editável, o motivo mais comum vira um aviso único (ex.: conta de administrador);
 * `null` quando há o que editar e cada linha mostra o próprio motivo.
 */
export function motivoGeral(acoes: Pick<PermissaoDaConta, 'editavel' | 'motivo'>[]): string | null {
  if (acoes.length === 0 || acoes.some((a) => a.editavel)) return null;
  const contagem = new Map<string, number>();
  for (const { motivo } of acoes) if (motivo) contagem.set(motivo, (contagem.get(motivo) ?? 0) + 1);
  return [...contagem.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'Você não pode ajustar as permissões desta conta.';
}

const TIPO: Record<TipoAuditoriaAcesso, string> = {
  conta_criada: 'criou a conta',
  conta_migrada: 'migrou a conta para a matriz de acesso',
  perfil_alterado: 'mudou o perfil',
  vinculo_alterado: 'mudou o vínculo com o profissional',
  conta_ativada: 'ativou a conta',
  conta_desativada: 'desativou a conta',
  permissao_concedida: 'concedeu',
  permissao_revogada: 'revogou',
  permissao_ajustada: 'ajustou',
  permissao_restaurada: 'restaurou o padrão de',
  delegaveis_alterados: 'mudou o que o gerente pode delegar',
};

const VALOR: Record<string, string> = {
  equipe: 'equipe toda', proprios: 'só os próprios', negado: 'sem acesso',
  // Perfis (conta criada, perfil alterado) e modelos (contas migradas).
  administrador: 'administração', gerente: 'gerência', recepcionista: 'recepção', recepcao: 'recepção', profissional: 'profissional',
};
const traduzir = (valor: string) => VALOR[valor] ?? valor.replace('(equipe)', '(equipe toda)').replace('(proprios)', '(só os próprios)');

/** "Ana concedeu consulta.remarcar: padrão do modelo (sem acesso) → equipe toda". */
export function descreverAuditoria(e: Pick<EntradaAuditoriaAcesso, 'autorNome' | 'tipo' | 'acao' | 'antes' | 'depois' | 'usuarioNome'>, comConta = false): string {
  const conta = comConta && e.usuarioNome ? ` (${e.usuarioNome})` : '';
  const acao = e.acao ? ` ${e.acao}` : '';
  const mudanca = e.antes !== null || e.depois !== null ? `: ${traduzir(e.antes ?? '—')} → ${traduzir(e.depois ?? '—')}` : '';
  return `${e.autorNome} ${TIPO[e.tipo] ?? e.tipo}${acao}${conta}${mudanca}`;
}
