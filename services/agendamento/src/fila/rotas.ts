import { Router } from 'express';
import { permitir } from '../http/acesso';
import { compativeis, esquemaCompativeis, esquemaPedido, incluir, listarAguardando, remover } from './servico';

/** US-31: fila de espera da recepção. */
export const rotasFila = Router();
rotasFila.use(permitir('administrador', 'recepcionista'));

rotasFila.get('/', async (_req, res) => { res.json(await listarAguardando()); });
rotasFila.get('/compativeis', async (req, res) => { res.json(await compativeis(esquemaCompativeis.parse(req.query))); });
rotasFila.post('/', async (req, res) => { res.status(201).json(await incluir(esquemaPedido.parse(req.body))); });
rotasFila.delete('/:id', async (req, res) => { res.json(await remover(String(req.params.id))); });
