import { Router, type Request } from 'express';
import type { Acao } from '@clinica/eventos';
import { z } from 'zod';
import { prisma } from '../db';
import { alcanceNaRota, exigir, somentePaciente, usuarioDe } from '../http/acesso';
import { ErroHttp } from '../http/erros';
import { esquemaGrade, esquemaHorarios, gradeDaAgenda, horariosDisponiveis } from './horarios';
import { confirmarPeloPaciente, esquemaSolicitacao, minhasConsultas, paraPaciente, solicitar } from './portal';
import * as servico from './servico';
import { esquemaNovaConsulta, esquemaRemarcacao } from './validacao';

export const rotasConsultas = Router();
const id = (valor: unknown) => String(valor);
const NAO_ENCONTRADA = 'Consulta não encontrada';

/** Dono da consulta do parâmetro `:id`, para o alcance "próprios". */
const daConsulta = async (req: Request) =>
  prisma.consulta.findUnique({ where: { id: id(req.params.id) }, select: { profissionalId: true } });
/** Dono da nova consulta: o profissional escolhido pelo nome. */
const doProfissionalPedido = async (req: Request) => {
  const nome = typeof req.body?.profissional === 'string' ? req.body.profissional.trim() : '';
  const profissional = nome ? await prisma.profissional.findUnique({ where: { nome }, select: { id: true } }) : null;
  return { profissionalId: profissional?.id ?? null };
};

rotasConsultas.get('/', exigir('consulta.ver', { lista: true }), async (_req, res) => {
  if (alcanceNaRota(res) === 'equipe') { res.json(await servico.listarConsultas()); return; }
  // Alcance "próprios": só as do profissional vinculado; conta sem vínculo não vê nenhuma.
  const { profissionalId } = usuarioDe(res);
  res.json(profissionalId ? await servico.listarConsultas(profissionalId) : []);
});

// Rotas fixas antes de '/:id' para não serem lidas como identificador.
rotasConsultas.get('/horarios-disponiveis', exigir('agenda.verHorarios', {
  paciente: true,
  registro: (req) => ({ profissionalId: typeof req.query.profissionalId === 'string' ? req.query.profissionalId : null }),
}), async (req, res) => {
  res.json(await horariosDisponiveis(esquemaHorarios.parse(req.query)));
});

rotasConsultas.get('/grade', exigir('consulta.ver', { lista: true }), async (req, res) => {
  const filtro = esquemaGrade.parse(req.query);
  if (alcanceNaRota(res) === 'equipe') { res.json(await gradeDaAgenda(filtro)); return; }
  const { profissionalId } = usuarioDe(res);
  if (!profissionalId) {
    res.json({ data: filtro.data, dias: filtro.dias, geradoEm: new Date().toISOString(), profissionais: [] });
    return;
  }
  res.json(await gradeDaAgenda({ ...filtro, profissionalId }));
});

rotasConsultas.post('/solicitar', somentePaciente, async (req, res) => {
  res.status(201).json(await solicitar(usuarioDe(res).pacienteId!, esquemaSolicitacao.parse(req.body)));
});

const exigirFila = exigir('filaEspera.gerenciar');
rotasConsultas.post('/', exigir('consulta.agendar', { registro: doProfissionalPedido }), (req, res, next) => {
  if (req.body?.idPedidoEspera !== undefined) return exigirFila(req, res, next);
  next();
}, async (req, res) => {
  const consulta = await servico.agendar(esquemaNovaConsulta.parse(req.body));
  res.status(201).json(consulta);
});

/** US-29: detalhe. Fora do alcance responde 404; o paciente só vê as próprias. */
rotasConsultas.get('/:id', exigir('consulta.ver', { paciente: true, registro: daConsulta, ocultar: NAO_ENCONTRADA }), async (req, res) => {
  const usuario = usuarioDe(res);
  const consulta = await prisma.consulta.findUnique({ where: { id: id(req.params.id) } });
  const visivel = consulta && (usuario.perfil !== 'paciente'
    || (!consulta.vinculoPacientePendente && consulta.idPaciente === usuario.pacienteId));
  if (!visivel) throw new ErroHttp(404, NAO_ENCONTRADA);
  res.json(usuario.perfil === 'paciente' ? paraPaciente(consulta) : consulta);
});

rotasConsultas.patch('/:id', exigir('consulta.remarcar', { registro: daConsulta, ocultar: NAO_ENCONTRADA }), async (req, res) => {
  res.json(await servico.remarcar(id(req.params.id), esquemaRemarcacao.parse(req.body)));
});

/** US-28: confirmar presença e registrar conclusão ou falta são ações diferentes na matriz. */
const esquemaSituacao = z.object({ status: z.enum(['confirmada', 'concluida', 'falta'], 'Situação inválida. Use confirmada, concluida ou falta.') }).strict();
const acaoDaSituacao = (req: Request): Acao => (req.body?.status === 'confirmada' ? 'consulta.confirmar' : 'consulta.registrarAtendimento');
rotasConsultas.patch('/:id/status', exigir(acaoDaSituacao, { registro: daConsulta, ocultar: NAO_ENCONTRADA }), async (req, res) => {
  const { status } = esquemaSituacao.parse(req.body);
  res.json(await servico.mudarSituacao(id(req.params.id), status));
});

rotasConsultas.patch('/:id/chegada', exigir('consulta.registrarChegada', { registro: daConsulta, ocultar: NAO_ENCONTRADA }), async (req, res) => {
  const { chegou } = z.object({ chegou: z.boolean('Informe se o paciente chegou.') }).strict().parse(req.body);
  res.json(await servico.registrarChegada(id(req.params.id), chegou));
});

rotasConsultas.patch('/:id/confirmar', somentePaciente, async (req, res) => {
  res.json(await confirmarPeloPaciente(usuarioDe(res).pacienteId!, id(req.params.id)));
});

rotasConsultas.delete('/:id', exigir('consulta.cancelar', { registro: daConsulta, ocultar: NAO_ENCONTRADA }), async (req, res) => {
  res.json(await servico.cancelar(id(req.params.id)));
});

/** US-27: consultas do paciente logado (`/pacientes/minha-conta/consultas`). */
export const rotasPortal = Router();
rotasPortal.get('/minha-conta/consultas', somentePaciente, async (_req, res) => {
  res.json(await minhasConsultas(usuarioDe(res).pacienteId!));
});
