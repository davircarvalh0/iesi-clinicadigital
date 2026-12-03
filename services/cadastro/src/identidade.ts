import express from 'express';
import { prisma } from './db';
import { exigirSessao } from './sessao';
import type { EstadoSessao, IdentidadeAcesso } from '@clinica/eventos';

// Processo de identidade do domínio Cadastro, isolado do consumidor e da API cadastral.
const app = express();
app.disable('x-powered-by');
app.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
app.get('/saude', async (_req, res) => {
  try { await prisma.$queryRaw`SELECT 1`; res.sendStatus(204); }
  catch { res.sendStatus(503); }
});
// A sessão vale, com as permissões individuais atuais da conta (revogar vale no pedido seguinte).
app.get('/usuarios/sessao', exigirSessao(), (_req, res) => {
  const estado: EstadoSessao = { excecoes: (res.locals.usuario as IdentidadeAcesso).excecoes ?? {} };
  res.json(estado);
});
app.listen(3010);
