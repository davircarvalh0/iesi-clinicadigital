import type { Request, RequestHandler } from 'express';
import { alcanceDoFuncionario, excecoesValidasDe, funcionarioDe, modeloDoPerfil, podeExecutar, verificarAcesso, type Acao, type IdentidadeAcesso, type Registro } from '@clinica/eventos';
import type { Prisma } from '../generated/prisma';
import { prisma } from './db';

/**
 * US-25: no Cadastro, dono das contas, o token só vale com a sessão aberta e a conta ativa.
 * Logout, troca de senha, mudança de perfil e desativação encerram a sessão na hora.
 * Agendamento e Notificação consultam o estado central antes de autorizar.
 * As permissões individuais (exceções ao modelo) vêm do banco a cada pedido: uma revogação vale para quem já
 * está logado, sem derrubar a sessão.
 */
export async function identificar(authorization: string | undefined): Promise<IdentidadeAcesso | null> {
  const identidade = verificarAcesso(authorization);
  if (!identidade?.sessaoId) return null;
  const sessao = await prisma.sessao.findUnique({
    where: { id: identidade.sessaoId },
    select: { usuarioId: true, expiraEm: true, encerradaEm: true, usuario: { select: { ativo: true, excecoes: { select: { acao: true, ajuste: true } } } } },
  });
  if (!sessao || sessao.usuarioId !== identidade.id || sessao.encerradaEm || sessao.expiraEm <= new Date() || !sessao.usuario.ativo) return null;
  const modelo = modeloDoPerfil(identidade.perfil);
  const excecoes = modelo ? excecoesValidasDe(modelo, sessao.usuario.excecoes) : {};
  return Object.keys(excecoes).length ? { ...identidade, excecoes } : identidade;
}

/** Exige sessão válida (qualquer perfil). A identidade fica em `res.locals.usuario`. */
export function exigirSessao(): RequestHandler {
  return async (req, res, next) => {
    const usuario = await identificar(req.headers.authorization);
    if (!usuario) { res.status(401).json({ erro: 'Login obrigatório.' }); return; }
    res.locals.usuario = usuario;
    next();
  };
}

const RESTRITO = { erro: 'Acesso restrito.' };
interface OpcoesAcao {
  /**
   * De quem é o registro alvo, para o alcance "próprios" (docs/matriz-acesso.md). Sem ele, a rota só
   * aceita o alcance "equipe": nada é liberado por engano.
   */
  registro?: (req: Request, usuario: IdentidadeAcesso) => Registro;
  /** O paciente também usa a rota (a própria conta do portal, US-27); ele fica fora da matriz. */
  paciente?: true;
}

/**
 * Exige sessão válida e autoriza pela matriz de acesso (`@clinica/eventos`, permissoes.ts), com as permissões
 * individuais da conta. `acao` pode depender do pedido (ex.: abrir conta de paciente ou de funcionário na mesma
 * rota); com uma lista, basta uma delas (com alcance "equipe").
 */
export function exigirAcao(acao: Acao | readonly Acao[] | ((req: Request) => Acao), opcoes: OpcoesAcao = {}): RequestHandler {
  const sessao = exigirSessao();
  return (req, res, next) => sessao(req, res, (erro?: unknown) => {
    if (erro) { next(erro); return; }
    const usuario = res.locals.usuario as IdentidadeAcesso;
    if (usuario.perfil === 'paciente') {
      if (opcoes.paciente) next(); else res.status(403).json(RESTRITO);
      return;
    }
    const funcionario = funcionarioDe(usuario);
    if (!funcionario) { res.status(403).json(RESTRITO); return; }
    if (Array.isArray(acao)) {
      if (acao.some((a) => alcanceDoFuncionario(funcionario, a) === 'equipe')) next(); else res.status(403).json(RESTRITO);
      return;
    }
    const qual = typeof acao === 'function' ? acao(req) : acao as Acao;
    const alcance = alcanceDoFuncionario(funcionario, qual);
    const permitido = alcance === 'equipe' || (alcance === 'proprios' && !!opcoes.registro && podeExecutar(funcionario, qual, opcoes.registro(req, usuario)));
    if (permitido) next(); else res.status(403).json(RESTRITO);
  });
}

export function encerrarSessoes(tx: Prisma.TransactionClient, usuarioId: string, exceto?: string) {
  return tx.sessao.updateMany({
    where: { usuarioId, encerradaEm: null, ...(exceto ? { id: { not: exceto } } : {}) },
    data: { encerradaEm: new Date() },
  });
}
