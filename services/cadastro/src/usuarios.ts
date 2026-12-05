import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { DURACAO_ACESSO_MS, emitirAcesso, modeloDoPerfil, permissoesDoPerfil, type EstadoSessao, type IdentidadeAcesso } from '@clinica/eventos';
import type { Prisma } from '../generated/prisma';
import { prisma } from './db';
import { enfileirar, ErroCadastro } from './servico';
import { encerrarSessoes, exigirAcao, exigirSessao } from './sessao';
import { entregarCodigo, recuperacaoConfigurada } from './recuperacao-email';
import { auditar, autorDe, excecoesDaConta, restaurarTodas, rotasPermissoes } from './permissoes';

const derivar = promisify(scrypt);
const senha = z.string().min(12).max(128);
const email = z.email().max(254).transform(v => v.toLowerCase());
const nome = z.string().trim().min(3).max(80);
/** Perfis de funcionário. O perfil paciente (US-27) só nasce ligado a um paciente e não é trocado. */
const perfilEquipe = z.enum(['administrador', 'gerente', 'recepcionista', 'profissional']);
const publico = { id: true, nome: true, email: true, perfil: true, profissionalId: true, pacienteId: true, ativo: true, criadoEm: true, atualizadoEm: true } as const;
const vinculoCoerente = (u: { perfil: string; profissionalId?: string | null; pacienteId?: string | null }) =>
  (u.perfil === 'profissional') === !!u.profissionalId && (u.perfil === 'paciente') === !!u.pacienteId;
const cadastro = z.object({
  nome, email, senha, perfil: z.enum([...perfilEquipe.options, 'paciente']),
  profissionalId: z.uuid().nullable().optional(), pacienteId: z.uuid().nullable().optional(),
}).refine(vinculoCoerente);
const edicao = z.object({ nome, email, perfil: perfilEquipe, profissionalId: z.uuid().nullable() }).partial().strict()
  .refine(d => Object.keys(d).length > 0);
const minhaConta = z.object({
  nome, email,
  telefone: z.string().transform((v) => v.replace(/\D/g, '')).refine((v) => /^(?:55)?[1-9]\d{9,10}$/.test(v), 'Informe DDD e telefone válidos'),
}).partial().strict().refine(d => Object.keys(d).length > 0);
/** Validade do código de recuperação de senha. */
const VALIDADE_RECUPERACAO_MS = 30 * 60_000;

async function hash(valor: string) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${(await derivar(valor, salt, 64) as Buffer).toString('hex')}`;
}
async function conferir(valor: string, armazenado: string) {
  const [salt, chave] = armazenado.split(':');
  const esperado = Buffer.from(chave, 'hex');
  const obtido = await derivar(valor, salt, 64) as Buffer;
  return esperado.length === obtido.length && timingSafeEqual(esperado, obtido);
}
const HASH_FICTICIO = '00000000000000000000000000000000:' + '00'.repeat(64);
const hashCodigo = (codigo: string) => createHash('sha256').update(codigo).digest('hex');

export async function inicializarAdministrador() {
  if (!process.env.AUTH_SECRET || Buffer.byteLength(process.env.AUTH_SECRET) < 32) throw new Error('AUTH_SECRET inválido');
  const emailAdmin = process.env.ADMIN_EMAIL;
  const senhaAdmin = process.env.ADMIN_SENHA;
  if (await prisma.usuario.count()) return;
  if (!emailAdmin || !senhaAdmin) throw new Error('Configure ADMIN_EMAIL e ADMIN_SENHA para o primeiro acesso');
  const dados = cadastro.parse({ nome: 'Administrador', email: emailAdmin, senha: senhaAdmin, perfil: 'administrador' });
  await prisma.usuario.create({ data: { nome: dados.nome, email: dados.email, perfil: dados.perfil, senhaHash: await hash(dados.senha) } });
}

/**
 * Entrega do código de recuperação. Não há serviço de e-mail no protótipo: o envio é simulado no log
 * do Cadastro (como CANAL_ENVIO=log na Notificação). O e-mail não vai para o log.
 */
export type EntregaRecuperacao = (codigo: string, email: string) => void | Promise<void>;
let entregarRecuperacao: EntregaRecuperacao = entregarCodigo;
export function definirEntregaRecuperacao(entrega: EntregaRecuperacao) { entregarRecuperacao = entrega; }

/** Limite simples por IP e rota: 10 falhas por minuto. */
function limitador() {
  const falhas = new Map<string, { quantidade: number; ate: number }>();
  return {
    bloqueado(req: Request) { const a = falhas.get(req.ip ?? 'local'); return !!a && a.ate > Date.now() && a.quantidade >= 10; },
    falhou(req: Request) {
      const chave = req.ip ?? 'local', anterior = falhas.get(chave);
      falhas.set(chave, { quantidade: anterior && anterior.ate > Date.now() ? anterior.quantidade + 1 : 1, ate: Date.now() + 60_000 });
    },
    limpar(req: Request) { falhas.delete(req.ip ?? 'local'); },
  };
}
const MUITAS_TENTATIVAS = { erro: 'Muitas tentativas. Aguarde alguns minutos.' };

/** Impede que a clínica fique sem administrador ativo. Roda dentro da transação, com trava. */
async function garantirOutroAdministrador(tx: Prisma.TransactionClient, alvo: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(250001)`;
  const outros = await tx.usuario.count({ where: { perfil: 'administrador', ativo: true, id: { not: alvo } } });
  if (!outros) throw new ErroCadastro(409, 'A clínica precisa de ao menos um administrador ativo.');
}

const eu = (res: Response) => res.locals.usuario as IdentidadeAcesso;
const conflitoEmail = (erro: unknown) => (erro as { code?: string }).code === 'P2002';

export const rotasUsuarios = Router();
rotasUsuarios.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

// ---------- sem login ----------
const tentativasLogin = limitador();
rotasUsuarios.post('/login', async (req, res) => {
  if (tentativasLogin.bloqueado(req)) { res.status(429).json(MUITAS_TENTATIVAS); return; }
  const entrada = z.object({ email, senha: z.string().min(1).max(128) }).parse(req.body);
  const usuario = await prisma.usuario.findUnique({ where: { email: entrada.email } });
  const valido = await conferir(entrada.senha, usuario?.senhaHash ?? HASH_FICTICIO);
  if (!usuario || !valido) { tentativasLogin.falhou(req); res.status(401).json({ erro: 'E-mail ou senha inválidos.' }); return; }
  tentativasLogin.limpar(req);
  if (!usuario.ativo) { res.status(403).json({ erro: 'Conta desativada. Procure o administrador da clínica.' }); return; }
  const expiraEm = new Date(Date.now() + DURACAO_ACESSO_MS);
  const resultado = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM usuarios WHERE id = ${usuario.id} FOR UPDATE`;
    const atual = await tx.usuario.findUnique({ where: { id: usuario.id } });
    if (!atual || !atual.ativo || atual.senhaHash !== usuario.senhaHash || atual.email !== entrada.email) return null;
    const sessao = await tx.sessao.create({ data: { usuarioId: atual.id, expiraEm } });
    const modelo = modeloDoPerfil(atual.perfil);
    return { atual, sessao, excecoes: modelo ? await excecoesDaConta(tx, atual.id, modelo) : {} };
  });
  if (!resultado) { res.status(401).json({ erro: 'Credenciais alteradas. Entre novamente.' }); return; }
  const { atual, sessao, excecoes } = resultado;
  const { id, nome, perfil, profissionalId, pacienteId } = atual;
  const identidade = { id, nome, perfil, profissionalId, ...(perfil === 'paciente' ? { pacienteId } : {}) };
  // As telas mostram só o que a matriz permite (modelo + permissões individuais); o paciente (portal) não tem.
  res.json({ usuario: { ...identidade, permissoes: permissoesDoPerfil(perfil, excecoes) }, token: emitirAcesso(identidade, sessao.id), expiraEm });
});

const tentativasRecuperacao = limitador();
const RESPOSTA_RECUPERACAO = { mensagem: 'Se o e-mail estiver cadastrado, enviaremos um código para redefinir a senha.' };
rotasUsuarios.post('/recuperar-senha', async (req, res) => {
  if (!recuperacaoConfigurada()) { res.status(503).json({ erro: 'Recuperação indisponível: procure a administração da clínica.' }); return; }
  if (tentativasRecuperacao.bloqueado(req)) { res.status(429).json(MUITAS_TENTATIVAS); return; }
  const entrada = z.object({ email }).parse(req.body);
  tentativasRecuperacao.falhou(req); // conta todo pedido: o limite vale também para e-mails existentes
  const usuario = await prisma.usuario.findUnique({ where: { email: entrada.email }, select: { id: true, ativo: true } });
  // Mesma resposta com ou sem conta: a rota não revela quais e-mails existem.
  if (usuario?.ativo) {
    const codigo = randomBytes(24).toString('base64url');
    const pedido = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM usuarios WHERE id = ${usuario.id} FOR UPDATE`;
      const atual = await tx.usuario.findUnique({ where: { id: usuario.id }, select: { ativo: true, email: true } });
      if (!atual?.ativo || atual.email !== entrada.email) return null;
      // Um pedido novo invalida os anteriores ainda não usados.
      await tx.redefinicaoSenha.updateMany({ where: { usuarioId: usuario.id, usadaEm: null }, data: { usadaEm: new Date() } });
      return tx.redefinicaoSenha.create({ data: { usuarioId: usuario.id, codigoHash: hashCodigo(codigo), expiraEm: new Date(Date.now() + VALIDADE_RECUPERACAO_MS) } });
    });
    if (pedido) {
      try { await entregarRecuperacao(codigo, entrada.email); }
      catch {
        await prisma.redefinicaoSenha.updateMany({ where: { id: pedido.id, usadaEm: null }, data: { usadaEm: new Date() } });
        console.error('[cadastro] falha na entrega da recuperação');
      }
    }
  }
  res.status(202).json(RESPOSTA_RECUPERACAO);
});

const tentativasRedefinicao = limitador();
rotasUsuarios.post('/redefinir-senha', async (req, res) => {
  if (tentativasRedefinicao.bloqueado(req)) { res.status(429).json(MUITAS_TENTATIVAS); return; }
  const entrada = z.object({ codigo: z.string().min(16).max(128), novaSenha: senha }).parse(req.body);
  const novaHash = await hash(entrada.novaSenha);
  const aplicado = await prisma.$transaction(async (tx) => {
    // updateMany com as condições garante uso único mesmo com dois pedidos simultâneos.
    const agora = new Date();
    const pedido = await tx.redefinicaoSenha.findUnique({ where: { codigoHash: hashCodigo(entrada.codigo) }, include: { usuario: { select: { ativo: true } } } });
    if (!pedido || !pedido.usuario.ativo) return false;
    await tx.$queryRaw`SELECT id FROM usuarios WHERE id = ${pedido.usuarioId} FOR UPDATE`;
    const atual = await tx.usuario.findUnique({ where: { id: pedido.usuarioId }, select: { ativo: true } });
    if (!atual?.ativo) return false;
    const marcado = await tx.redefinicaoSenha.updateMany({ where: { id: pedido.id, usadaEm: null, expiraEm: { gt: agora } }, data: { usadaEm: agora } });
    if (!marcado.count) return false;
    await tx.usuario.update({ where: { id: pedido.usuarioId }, data: { senhaHash: novaHash } });
    await tx.redefinicaoSenha.updateMany({ where: { usuarioId: pedido.usuarioId, usadaEm: null }, data: { usadaEm: agora } });
    await encerrarSessoes(tx, pedido.usuarioId);
    return true;
  });
  if (!aplicado) { tentativasRedefinicao.falhou(req); res.status(400).json({ erro: 'Código inválido ou expirado. Peça um novo.' }); return; }
  tentativasRedefinicao.limpar(req);
  res.sendStatus(204);
});

// ---------- qualquer perfil, com sessão ----------
// Validação da sessão, usada pelos outros serviços para qualquer perfil (fora da matriz). Devolve as permissões
// individuais atuais da conta: assim uma revogação vale no pedido seguinte, também para quem já está logado.
const responderSessao = (res: Response) => {
  const estado: EstadoSessao = { excecoes: eu(res).excecoes ?? {} };
  res.json(estado);
};
rotasUsuarios.get('/sessao', exigirSessao(), (_req, res) => { responderSessao(res); });

/** A própria conta: todo funcionário pela matriz, e também o paciente do portal. */
const propriaConta = exigirAcao('conta.gerenciarPropria', { paciente: true, registro: (_req, usuario) => ({ contaId: usuario.id }) });
rotasUsuarios.post('/logout', propriaConta, async (_req, res) => {
  await prisma.sessao.updateMany({ where: { id: eu(res).sessaoId, encerradaEm: null }, data: { encerradaEm: new Date() } });
  res.sendStatus(204);
});

rotasUsuarios.patch('/minha-conta/senha', propriaConta, async (req, res) => {
  const entrada = z.object({ senhaAtual: z.string().min(1).max(128), novaSenha: senha }).strict().parse(req.body);
  if (entrada.senhaAtual === entrada.novaSenha) throw new ErroCadastro(400, 'A nova senha deve ser diferente da atual.');
  const usuario = await prisma.usuario.findUniqueOrThrow({ where: { id: eu(res).id } });
  if (!await conferir(entrada.senhaAtual, usuario.senhaHash)) throw new ErroCadastro(400, 'Senha atual incorreta.');
  const senhaHash = await hash(entrada.novaSenha);
  await prisma.$transaction(async (tx) => {
    const resultado = await tx.usuario.updateMany({ where: { id: usuario.id, senhaHash: usuario.senhaHash, ativo: true }, data: { senhaHash } });
    if (!resultado.count) throw new ErroCadastro(409, 'A conta foi alterada. Entre novamente.');
    await tx.redefinicaoSenha.updateMany({ where: { usuarioId: usuario.id, usadaEm: null }, data: { usadaEm: new Date() } });
    // Mantém a sessão de quem trocou; derruba as outras (outro computador, senha vazada).
    await encerrarSessoes(tx, usuario.id, eu(res).sessaoId);
  });
  res.sendStatus(204);
});

/**
 * US-27: nome e e-mail da própria conta. No perfil paciente, nome e telefone também atualizam o
 * cadastro mestre (nova revisão + `paciente.atualizado`), como a edição feita pela recepção.
 */
rotasUsuarios.patch('/minha-conta', propriaConta, async (req, res) => {
  const dados = minhaConta.parse(req.body);
  const conta = await prisma.usuario.findUniqueOrThrow({ where: { id: eu(res).id } });
  if (dados.telefone !== undefined && conta.perfil !== 'paciente') throw new ErroCadastro(400, 'Telefone só se altera na conta de paciente.');
  try {
    res.json(await prisma.$transaction(async (tx) => {
      const atualizado = await tx.usuario.update({ where: { id: conta.id }, data: { nome: dados.nome, email: dados.email }, select: publico });
      if (dados.email !== undefined) await tx.redefinicaoSenha.updateMany({ where: { usuarioId: conta.id, usadaEm: null }, data: { usadaEm: new Date() } });
      if (conta.pacienteId && (dados.nome !== undefined || dados.telefone !== undefined)) {
        const paciente = await tx.paciente.update({ where: { id: conta.pacienteId }, data: { nome: dados.nome, telefone: dados.telefone, revisao: { increment: 1 } } });
        await enfileirar(tx, paciente, `paciente-${paciente.id}`);
      }
      return atualizado;
    }));
  } catch (erro) {
    if (conflitoEmail(erro)) { res.status(409).json({ erro: 'E-mail já cadastrado.' }); return; }
    throw erro;
  }
});

/** As permissões atuais de quem está logado: as telas atualizam o que mostram sem novo login. */
rotasUsuarios.get('/minha-conta/permissoes', propriaConta, (_req, res) => {
  const usuario = eu(res);
  res.json({ permissoes: permissoesDoPerfil(usuario.perfil, usuario.excecoes) });
});

// ---------- permissões individuais, delegação e trilha (permissoes.ts) ----------
rotasUsuarios.use(rotasPermissoes);

// ---------- abrir conta: de paciente (portal) ou de funcionário, ações diferentes na matriz ----------
const acaoDaNovaConta = (req: Request) => (req.body?.perfil === 'paciente' ? 'paciente.abrirContaPortal' as const : 'funcionario.gerenciar' as const);
rotasUsuarios.post('/', exigirAcao(acaoDaNovaConta), async (req, res) => {
  const dados = cadastro.parse(req.body);
  const senhaHash = await hash(dados.senha);
  try {
    res.status(201).json(await prisma.$transaction(async (tx) => {
      // Validação do vínculo: a conta do portal só existe para um paciente do cadastro mestre.
      const paciente = dados.pacienteId ? await tx.paciente.findUnique({ where: { id: dados.pacienteId } }) : null;
      if (dados.pacienteId && !paciente) throw new ErroCadastro(404, 'Paciente não encontrado.');
      if (paciente && await tx.usuario.findUnique({ where: { pacienteId: paciente.id }, select: { id: true } })) throw new ErroCadastro(409, 'Este paciente já tem conta.');
      const criado = await tx.usuario.create({ data: {
        nome: dados.nome, email: dados.email, perfil: dados.perfil, senhaHash,
        profissionalId: dados.profissionalId ?? null, pacienteId: dados.pacienteId ?? null,
      }, select: publico });
      // Garante que o Agendamento tenha a cópia de contato antes da primeira solicitação pelo portal.
      if (paciente) await enfileirar(tx, paciente, `paciente-${paciente.id}`);
      await auditar(tx, autorDe(res), { tipo: 'conta_criada', alvo: criado, depois: criado.perfil });
      return criado;
    }));
  } catch (erro) {
    if (conflitoEmail(erro)) { res.status(409).json({ erro: 'E-mail já cadastrado.' }); return; }
    throw erro;
  }
});

// ---------- contas de funcionários (funcionario.gerenciar) ----------
/** Quem ajusta permissões (o gerente) também lista as contas, para escolher a quem ajustar. */
const listar = exigirAcao(['funcionario.gerenciar', 'funcionario.ajustarPermissoes']);
/** A conta do `:id` é o registro alvo, para o alcance "próprios". */
const gerenciarConta = exigirAcao('funcionario.gerenciar', { registro: (req) => ({ contaId: String(req.params.id) }) });

rotasUsuarios.get('/', listar, async (_req, res) => { res.json(await prisma.usuario.findMany({ select: publico, orderBy: { nome: 'asc' } })); });

const idUsuario = z.uuid();
async function buscar(tx: Prisma.TransactionClient, id: string) {
  const usuario = await tx.usuario.findUnique({ where: { id: idUsuario.parse(id) }, select: publico });
  if (!usuario) throw new ErroCadastro(404, 'Usuário não encontrado.');
  return usuario;
}

rotasUsuarios.get('/:id', gerenciarConta, async (req, res) => { res.json(await buscar(prisma, String(req.params.id))); });

rotasUsuarios.patch('/:id', gerenciarConta, async (req, res) => {
  const mudancas = edicao.parse(req.body);
  try {
    res.json(await prisma.$transaction(async (tx) => {
      const atual = await buscar(tx, String(req.params.id));
      if (atual.perfil === 'paciente' && (mudancas.perfil || mudancas.profissionalId !== undefined)) throw new ErroCadastro(400, 'A conta de paciente não muda de perfil.');
      const final = { ...atual, ...mudancas };
      // Ao sair do perfil profissional, o vínculo é desfeito junto.
      if (mudancas.perfil && mudancas.perfil !== 'profissional' && mudancas.profissionalId === undefined) final.profissionalId = null;
      if (!vinculoCoerente(final)) throw new ErroCadastro(400, 'O perfil profissional exige o vínculo com um profissional (e só ele).');
      if (atual.perfil === 'administrador' && final.perfil !== 'administrador' && atual.ativo) await garantirOutroAdministrador(tx, atual.id);
      const atualizado = await tx.usuario.update({
        where: { id: atual.id },
        data: { nome: final.nome, email: final.email, perfil: final.perfil, profissionalId: final.profissionalId },
        select: publico,
      });
      // O token carrega nome, perfil e vínculo: quem mudou de acesso precisa entrar de novo.
      if (mudancas.email !== undefined) await tx.redefinicaoSenha.updateMany({ where: { usuarioId: atual.id, usadaEm: null }, data: { usadaEm: new Date() } });
      if (final.perfil !== atual.perfil || final.profissionalId !== atual.profissionalId) await encerrarSessoes(tx, atual.id);
      const autor = autorDe(res);
      if (final.perfil !== atual.perfil) {
        await auditar(tx, autor, { tipo: 'perfil_alterado', alvo: atualizado, antes: atual.perfil, depois: final.perfil });
        // As permissões individuais eram relativas ao modelo antigo: voltam ao padrão do novo.
        await restaurarTodas(tx, autor, atualizado);
      }
      if (final.profissionalId !== atual.profissionalId) {
        await auditar(tx, autor, { tipo: 'vinculo_alterado', alvo: atualizado, antes: atual.profissionalId, depois: final.profissionalId });
      }
      return atualizado;
    }));
  } catch (erro) {
    if (conflitoEmail(erro)) { res.status(409).json({ erro: 'E-mail já cadastrado.' }); return; }
    throw erro;
  }
});

rotasUsuarios.patch('/:id/status', gerenciarConta, async (req, res) => {
  const { ativo } = z.object({ ativo: z.boolean() }).strict().parse(req.body);
  res.json(await prisma.$transaction(async (tx) => {
    const atual = await buscar(tx, String(req.params.id));
    if (!ativo && atual.id === eu(res).id) throw new ErroCadastro(409, 'Você não pode desativar a própria conta.');
    if (!ativo && atual.ativo && atual.perfil === 'administrador') await garantirOutroAdministrador(tx, atual.id);
    const atualizado = await tx.usuario.update({ where: { id: atual.id }, data: { ativo }, select: publico });
    if (!ativo) await encerrarSessoes(tx, atual.id);
    if (ativo !== atual.ativo) await auditar(tx, autorDe(res), { tipo: ativo ? 'conta_ativada' : 'conta_desativada', alvo: atualizado });
    return atualizado;
  }));
});
