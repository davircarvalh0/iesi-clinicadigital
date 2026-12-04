import type { Perfil } from '../api/tipos';

/** Perfis que usam as telas da recepção. */
export const RECEPCAO: Perfil[] = ['recepcionista', 'administrador'];

/** Primeira tela de cada perfil: a equipe da recepção começa pela Visão do dia. */
export const inicioDoPerfil = (perfil: Perfil) =>
  perfil === 'profissional' ? '/minha-agenda' : perfil === 'paciente' ? '/portal' : '/hoje';
