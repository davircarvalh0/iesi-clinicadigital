import type { Request, RequestHandler, Response } from 'express';
import { alcanceDoFuncionario, funcionarioDe, podeExecutar, type Acao, type Alcance, type IdentidadeAcesso, type Registro } from '@clinica/eventos';
import { ErroHttp } from './erros';

export const usuarioDe = (res: Response) => res.locals.usuario as IdentidadeAcesso;
/** Alcance concedido pela matriz na rota atual; `undefined` quando quem pede é o paciente. */
export const alcanceNaRota = (res: Response) => res.locals.alcance as Alcance | undefined;

const RESTRITO = { erro: 'Acesso restrito.' };

interface Opcoes {
  /**
   * De quem é o registro alvo, para o alcance "próprios" (docs/matriz-acesso.md). `null` = não existe.
   * Sem `registro` nem `lista`, a rota só aceita o alcance "equipe": nada é liberado por engano.
   */
  registro?: (req: Request) => Registro | null | Promise<Registro | null>;
  /** Rota de listagem: o handler filtra pelo alcance (`alcanceNaRota`). */
  lista?: true;
  /** Mensagem do 404 para registro inexistente, e também fora do alcance: não revela que o registro existe. */
  ocultar?: string;
  /** O paciente também usa a rota, com as regras do portal aplicadas no handler (US-27). */
  paciente?: true;
}

/**
 * Autoriza pela matriz de acesso (`@clinica/eventos`, permissoes.ts), com as permissões individuais da conta
 * (lidas da sessão central a cada pedido). A autenticação já ocorreu em app.ts.
 * `acao` pode depender do pedido (ex.: confirmar ou registrar atendimento na mesma rota).
 */
export function exigir(acao: Acao | ((req: Request) => Acao), opcoes: Opcoes = {}): RequestHandler {
  return async (req, res, next) => {
    const usuario = usuarioDe(res);
    if (usuario.perfil === 'paciente') {
      if (opcoes.paciente) next(); else res.status(403).json(RESTRITO);
      return;
    }
    const funcionario = funcionarioDe(usuario);
    const qual = typeof acao === 'function' ? acao(req) : acao;
    const alcance = funcionario && alcanceDoFuncionario(funcionario, qual);
    if (!funcionario || !alcance) { res.status(403).json(RESTRITO); return; }
    res.locals.alcance = alcance;
    if (alcance === 'equipe' || opcoes.lista) { next(); return; }
    if (!opcoes.registro) { res.status(403).json(RESTRITO); return; }
    try {
      const registro = await opcoes.registro(req);
      if (registro && podeExecutar(funcionario, qual, registro)) { next(); return; }
      if (!registro || opcoes.ocultar) throw new ErroHttp(404, opcoes.ocultar ?? 'Registro não encontrado.');
      res.status(403).json(RESTRITO);
    } catch (erro) { next(erro); }
  };
}

/** Só o paciente (portal, US-27). */
export const somentePaciente: RequestHandler = (_req, res, next) => {
  if (usuarioDe(res).perfil === 'paciente') next(); else res.status(403).json(RESTRITO);
};

/** Só o administrador: controles do ambiente de testes (`/demo`), fora da matriz. */
export const somenteAdministradorEmTeste: RequestHandler = (_req, res, next) => {
  if (usuarioDe(res).perfil === 'administrador') next(); else res.status(403).json(RESTRITO);
};
