import { Router } from 'express';
import { copiaDoPaciente } from './servico';
import { exigir } from '../http/acesso';

export const rotasAutorizacoes = Router();

// GET /autorizacoes/:idPaciente: a cópia que a Notificação usa no envio (sem CPF nem contato).
rotasAutorizacoes.get('/:idPaciente', exigir('paciente.ver'), async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await copiaDoPaciente(String(req.params.idPaciente)));
});
