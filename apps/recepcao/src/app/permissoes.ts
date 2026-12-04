import type { Acao, Alcance, Perfil, UsuarioSessao } from '../api/tipos';

// As telas mostram o que a matriz de acesso permite (docs/matriz-acesso.md). Quem decide de verdade
// são os serviços; aqui só se evita oferecer o que seria recusado.

export const alcanceDe = (usuario: UsuarioSessao, acao: Acao): Alcance | null => usuario.permissoes?.[acao] ?? null;
export const pode = (usuario: UsuarioSessao, acao: Acao) => alcanceDe(usuario, acao) !== null;
/** Sobre registros de toda a clínica (ex.: a agenda de todos os profissionais). */
export const podeNaEquipe = (usuario: UsuarioSessao, acao: Acao) => alcanceDe(usuario, acao) === 'equipe';

export const NOME_PERFIL: Record<Perfil, string> = {
  administrador: 'Administração', gerente: 'Gerência', recepcionista: 'Recepção', profissional: 'Profissional', paciente: 'Paciente',
};

/** Quem vê cada tela. As rotas (App.tsx) e o menu (Estrutura.tsx) usam as mesmas regras. */
export const TELAS = {
  agenda: (u: UsuarioSessao) => podeNaEquipe(u, 'consulta.ver'),
  minhaAgenda: (u: UsuarioSessao) => alcanceDe(u, 'consulta.ver') === 'proprios',
  pacientes: (u: UsuarioSessao) => pode(u, 'paciente.ver'),
  lembretes: (u: UsuarioSessao) => pode(u, 'lembrete.ver'),
  filaEspera: (u: UsuarioSessao) => podeNaEquipe(u, 'filaEspera.gerenciar'),
  equipe: (u: UsuarioSessao) => pode(u, 'profissional.gerenciar') || pode(u, 'funcionario.gerenciar') || pode(u, 'funcionario.ajustarPermissoes'),
  operacao: (u: UsuarioSessao) => pode(u, 'integracao.reprocessarErros'),
  /** Saúde dos serviços e eventos ao vivo na barra do topo. */
  integracao: (u: UsuarioSessao) => pode(u, 'integracao.verEventos'),
} as const;

/** Primeira tela: o portal do paciente, a agenda da clínica, a própria agenda ou a gestão da equipe. */
export function inicioDe(usuario: UsuarioSessao): string {
  if (usuario.perfil === 'paciente') return '/portal';
  if (TELAS.agenda(usuario)) return '/agenda';
  if (TELAS.minhaAgenda(usuario)) return '/minha-agenda';
  if (TELAS.equipe(usuario)) return '/administracao/equipe';
  if (TELAS.filaEspera(usuario)) return '/fila-espera';
  return '/sem-acesso';
}
