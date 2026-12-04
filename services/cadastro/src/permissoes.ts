import { Router, type Response } from 'express';
import { z } from 'zod';
import {
  ACOES, AJUSTES, CANDIDATAS_A_DELEGAVEIS, LISTA_ACOES, aceitaProprios, alcanceDe, excecoesValidasDe, funcionarioDe,
  modeloDoPerfil, motivoAjusteInvalido, motivoAjusteNegado, motivoAjusteProibido, motivoDelegaveisInvalidas, permissoesEfetivas,
  type Acao, type Ajuste, type Alcance, type Excecoes, type IdentidadeAcesso, type ModeloAcesso,
} from '@clinica/eventos';
import type { Prisma } from '../generated/prisma';
import { prisma } from './db';
import { ErroCadastro } from './servico';
import { exigirAcao } from './sessao';

// Permissões individuais por funcionário (docs/matriz-acesso.md): ver de onde vem cada permissão, conceder,
// revogar ou restaurar o padrão; a lista de ações que o gerente pode delegar; a trilha de quem mudou o quê.

type Tx = Prisma.TransactionClient;

// ---------- trilha de auditoria ----------

export type TipoAuditoria =
  | 'conta_criada' | 'perfil_alterado' | 'vinculo_alterado' | 'conta_ativada' | 'conta_desativada'
  | 'permissao_concedida' | 'permissao_revogada' | 'permissao_ajustada' | 'permissao_restaurada' | 'delegaveis_alterados';

interface Pessoa { id: string; nome: string }
interface EntradaAuditoria { tipo: TipoAuditoria; alvo?: Pessoa | null; acao?: Acao | null; antes?: string | null; depois?: string | null }

/** Registra uma mudança de acesso, na mesma transação da mudança. */
export function auditar(tx: Tx, autor: Pessoa, entrada: EntradaAuditoria) {
  return tx.auditoriaAcesso.create({ data: {
    autorId: autor.id, autorNome: autor.nome, usuarioId: entrada.alvo?.id ?? null, usuarioNome: entrada.alvo?.nome ?? null,
    tipo: entrada.tipo, acao: entrada.acao ?? null, antes: entrada.antes ?? null, depois: entrada.depois ?? null,
  } });
}

/** Quem pede, como autor da trilha. */
export const autorDe = (res: Response): Pessoa => {
  const { id, nome } = res.locals.usuario as IdentidadeAcesso;
  return { id, nome };
};

/**
 * Ao mudar o perfil, as exceções da conta deixam de fazer sentido (eram relativas ao modelo antigo):
 * voltam ao padrão, uma linha da trilha por ação.
 */
export async function restaurarTodas(tx: Tx, autor: Pessoa, alvo: Pessoa) {
  const linhas = await tx.excecaoAcesso.findMany({ where: { usuarioId: alvo.id } });
  for (const linha of linhas) {
    await auditar(tx, autor, { tipo: 'permissao_restaurada', alvo, acao: linha.acao as Acao, antes: linha.ajuste, depois: 'padrão do modelo' });
  }
  await tx.excecaoAcesso.deleteMany({ where: { usuarioId: alvo.id } });
}

// ---------- leitura ----------

export async function excecoesDaConta(tx: Tx, usuarioId: string, modelo: ModeloAcesso): Promise<Excecoes> {
  return excecoesValidasDe(modelo, await tx.excecaoAcesso.findMany({ where: { usuarioId }, select: { acao: true, ajuste: true } }));
}

async function delegaveis(tx: Tx): Promise<Set<Acao>> {
  const linhas = await tx.acaoDelegavel.findMany({ select: { acao: true } });
  return new Set(linhas.map((l) => l.acao).filter((a): a is Acao => (CANDIDATAS_A_DELEGAVEIS as readonly string[]).includes(a)));
}

/** De onde vem a permissão: do modelo, ou de um ajuste individual. */
type Origem = 'modelo' | 'concedida' | 'revogada' | 'ajustada';
function origemDe(padrao: Alcance | null, ajuste: Ajuste | undefined): Origem {
  if (ajuste === undefined) return 'modelo';
  if (ajuste === 'negado') return 'revogada';
  return padrao === null ? 'concedida' : 'ajustada';
}

interface ContaComPerfil { id: string; nome: string; perfil: string }

/** Visão das permissões de uma conta, com o que `autor` pode mudar em cada ação. */
async function visao(tx: Tx, autor: IdentidadeAcesso, conta: ContaComPerfil) {
  const modelo = modeloDoPerfil(conta.perfil as IdentidadeAcesso['perfil']);
  if (!modelo) throw new ErroCadastro(400, 'A conta de paciente não tem permissões de funcionário.');
  const [excecoes, liberadas] = await Promise.all([excecoesDaConta(tx, conta.id, modelo), delegaveis(tx)]);
  const quem = funcionarioDe(autor)!;
  const alvo = { id: conta.id, modelo };
  const efetivas = permissoesEfetivas(modelo, excecoes);
  const acoes = LISTA_ACOES.map((acao) => {
    const padrao = alcanceDe(modelo, acao);
    const ajuste = excecoes[acao];
    // Editável se ao menos um ajuste (ou a restauração) for aceito.
    const motivo = motivoAjusteNegado(quem, alvo, acao, undefined, liberadas);
    return {
      acao, descricao: ACOES[acao], padrao, ajuste: ajuste ?? null, efetiva: efetivas[acao] ?? null,
      origem: origemDe(padrao, ajuste), aceitaProprios: aceitaProprios(acao),
      editavel: motivo === null, ...(motivo ? { motivo } : {}),
    };
  });
  return { usuario: { id: conta.id, nome: conta.nome, perfil: conta.perfil }, modelo, acoes };
}

// ---------- rotas ----------

export const rotasPermissoes = Router();
const verOuAjustar = exigirAcao(['funcionario.gerenciar', 'funcionario.ajustarPermissoes']);
const ajustar = exigirAcao('funcionario.ajustarPermissoes');
const idConta = z.uuid('Identificador da conta inválido.');
const acaoValida = z.enum(LISTA_ACOES as [Acao, ...Acao[]], 'Ação desconhecida.');
const esquemaAjuste = z.object({ ajuste: z.enum(AJUSTES, 'Ajuste inválido. Use equipe, proprios ou negado.') }).strict();
const eu = (res: Response) => res.locals.usuario as IdentidadeAcesso;

/** Trava a conta alvo para a mudança e a trilha saírem juntas, sem corrida entre dois ajustes. */
async function contaTravada(tx: Tx, id: string): Promise<ContaComPerfil> {
  await tx.$queryRaw`SELECT id FROM usuarios WHERE id = ${id} FOR UPDATE`;
  const conta = await tx.usuario.findUnique({ where: { id }, select: { id: true, nome: true, perfil: true } });
  if (!conta) throw new ErroCadastro(404, 'Usuário não encontrado.');
  return conta;
}

// Ações que o gerente pode delegar (rotas fixas antes de '/:id').
rotasPermissoes.get('/permissoes/delegaveis', verOuAjustar, async (_req, res) => {
  const liberadas = await delegaveis(prisma);
  res.json({
    acoes: CANDIDATAS_A_DELEGAVEIS.filter((a) => liberadas.has(a)),
    candidatas: CANDIDATAS_A_DELEGAVEIS.map((acao) => ({ acao, descricao: ACOES[acao] })),
  });
});

rotasPermissoes.put('/permissoes/delegaveis', exigirAcao('funcionario.gerenciar'), async (req, res) => {
  const { acoes } = z.object({ acoes: z.array(z.string()).max(LISTA_ACOES.length) }).strict().parse(req.body);
  const motivo = motivoDelegaveisInvalidas(acoes);
  if (motivo) throw new ErroCadastro(400, motivo);
  const novas = CANDIDATAS_A_DELEGAVEIS.filter((a) => acoes.includes(a));
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(250002)`;
    const atuais = [...await delegaveis(tx)];
    const ordenadas = CANDIDATAS_A_DELEGAVEIS.filter((a) => atuais.includes(a));
    if (ordenadas.join() === novas.join()) return;
    await tx.acaoDelegavel.deleteMany({});
    await tx.acaoDelegavel.createMany({ data: novas.map((acao) => ({ acao, definidaPor: eu(res).id })) });
    await auditar(tx, autorDe(res), { tipo: 'delegaveis_alterados', antes: ordenadas.join(', ') || 'nenhuma', depois: novas.join(', ') || 'nenhuma' });
  });
  res.json({ acoes: novas });
});

/** Trilha geral de mudanças de acesso (administrador). */
rotasPermissoes.get('/auditoria/acesso', exigirAcao('funcionario.gerenciar'), async (req, res) => {
  const { limite } = z.object({ limite: z.coerce.number().int().min(1).max(200).default(100) }).parse(req.query);
  res.json(await prisma.auditoriaAcesso.findMany({ orderBy: { ocorridoEm: 'desc' }, take: limite }));
});

rotasPermissoes.get('/:id/permissoes', verOuAjustar, async (req, res) => {
  const conta = await prisma.usuario.findUnique({ where: { id: idConta.parse(req.params.id) }, select: { id: true, nome: true, perfil: true } });
  if (!conta) throw new ErroCadastro(404, 'Usuário não encontrado.');
  res.json(await visao(prisma, eu(res), conta));
});

/** Conceder (`equipe` ou `proprios`) ou revogar (`negado`) uma ação na conta. Igual ao modelo = restaurar. */
rotasPermissoes.put('/:id/permissoes/:acao', ajustar, async (req, res) => {
  const id = idConta.parse(req.params.id);
  const acao = acaoValida.parse(req.params.acao);
  const { ajuste } = esquemaAjuste.parse(req.body);
  res.json(await prisma.$transaction((tx) => mudar(tx, res, id, acao, ajuste)));
});

/** Restaurar o padrão do modelo. */
rotasPermissoes.delete('/:id/permissoes/:acao', ajustar, async (req, res) => {
  const id = idConta.parse(req.params.id);
  const acao = acaoValida.parse(req.params.acao);
  res.json(await prisma.$transaction((tx) => mudar(tx, res, id, acao, undefined)));
});

async function mudar(tx: Tx, res: Response, id: string, acao: Acao, pedido: Ajuste | undefined) {
  const conta = await contaTravada(tx, id);
  const modelo = modeloDoPerfil(conta.perfil as IdentidadeAcesso['perfil']);
  const alvo = { id: conta.id, modelo };
  const invalido = motivoAjusteInvalido(alvo, acao, pedido);
  if (invalido) throw new ErroCadastro(400, invalido);
  const proibido = motivoAjusteProibido(funcionarioDe(eu(res))!, alvo, acao, pedido, await delegaveis(tx));
  if (proibido) throw new ErroCadastro(403, proibido);
  const padrao = alcanceDe(modelo!, acao);
  const atual = (await tx.excecaoAcesso.findUnique({ where: { usuarioId_acao: { usuarioId: conta.id, acao } } }))?.ajuste as Ajuste | undefined;
  // Pedir o mesmo que o modelo dá é restaurar: só se guarda o que muda algo.
  const repeteModelo = pedido !== undefined && (pedido === padrao || (pedido === 'negado' && padrao === null));
  const novo = repeteModelo ? undefined : pedido;
  if (novo !== atual) {
    if (novo === undefined) await tx.excecaoAcesso.delete({ where: { usuarioId_acao: { usuarioId: conta.id, acao } } });
    else await tx.excecaoAcesso.upsert({
      where: { usuarioId_acao: { usuarioId: conta.id, acao } },
      create: { usuarioId: conta.id, acao, ajuste: novo }, update: { ajuste: novo },
    });
    const tipo: TipoAuditoria = novo === undefined ? 'permissao_restaurada' : novo === 'negado' ? 'permissao_revogada' : padrao === null ? 'permissao_concedida' : 'permissao_ajustada';
    const descrever = (a: Ajuste | undefined) => a ?? `padrão do modelo (${padrao ?? 'sem acesso'})`;
    await auditar(tx, autorDe(res), { tipo, alvo: conta, acao, antes: descrever(atual), depois: descrever(novo) });
  }
  return visao(tx, eu(res), conta);
}

/** Histórico de mudanças de acesso de uma conta, do mais recente ao mais antigo. */
rotasPermissoes.get('/:id/auditoria', verOuAjustar, async (req, res) => {
  const id = idConta.parse(req.params.id);
  const { limite } = z.object({ limite: z.coerce.number().int().min(1).max(200).default(50) }).parse(req.query);
  res.json(await prisma.auditoriaAcesso.findMany({ where: { usuarioId: id }, orderBy: { ocorridoEm: 'desc' }, take: limite }));
});
