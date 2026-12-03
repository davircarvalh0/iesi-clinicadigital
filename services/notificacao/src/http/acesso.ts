import type { RequestHandler } from 'express';
import { alcanceDoFuncionario, funcionarioDe, type Acao, type IdentidadeAcesso } from '@clinica/eventos';

const RESTRITO = { erro: 'Acesso restrito.' };

/**
 * Autoriza pela matriz de acesso (`@clinica/eventos`, permissoes.ts), com as permissões individuais da conta
 * (lidas da sessão central a cada pedido). A autenticação já ocorreu em app.ts.
 * Nenhuma ação da Notificação tem dono por registro (lembretes, autorizações e fila são da clínica),
 * então só o alcance "equipe" passa: "próprios" é negado por padrão. O paciente não usa a Notificação.
 */
export function exigir(acao: Acao): RequestHandler {
  return (_req, res, next) => {
    const funcionario = funcionarioDe(res.locals.usuario as IdentidadeAcesso);
    if (funcionario && alcanceDoFuncionario(funcionario, acao) === 'equipe') { next(); return; }
    res.status(403).json(RESTRITO);
  };
}

/** Só o administrador: controles do ambiente de testes (`/demo`), fora da matriz. */
export const somenteAdministradorEmTeste: RequestHandler = (_req, res, next) => {
  if ((res.locals.usuario as IdentidadeAcesso).perfil === 'administrador') next(); else res.sendStatus(403);
};
