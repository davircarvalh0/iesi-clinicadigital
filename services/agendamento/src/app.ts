import express from 'express';
import { verificarSessaoRemota, type IdentidadeAcesso } from '@clinica/eventos';
import { rotasConsultas, rotasPortal } from './consultas/rotas';
import { rotasFila } from './fila/rotas';
import { rotasDemo } from './demo/rotas';
import { exigir, somenteAdministradorEmTeste } from './http/acesso';
import { tratarErros } from './http/erros';
import { rotasIndicadores } from './indicadores/rotas';
import { rotasEventos } from './outbox/rotas';
import { rotasProfissionais } from './profissionais/rotas';

export function criarApp(identificar: (authorization: string | undefined) => IdentidadeAcesso | null | Promise<IdentidadeAcesso | null> = verificarSessaoRemota) {
  const app = express();
  app.use(express.json());

  app.get('/saude', (_req, res) => {
    res.json({ servico: 'agendamento', status: 'ok' });
  });
  // Autenticação aqui; cada rota declara a ação da matriz de acesso que exige (http/acesso.ts).
  app.use(async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    let usuario: IdentidadeAcesso | null;
    try { usuario = await identificar(req.headers.authorization); }
    catch { res.status(503).json({ erro: 'Validação de sessão indisponível.' }); return; }
    if (!usuario) { res.status(401).json({ erro: 'Login obrigatório.' }); return; }
    res.locals.usuario = usuario;
    next();
  });
  app.use('/profissionais', rotasProfissionais);
  app.use('/consultas', rotasConsultas);
  app.use('/pacientes', rotasPortal);
  app.use('/fila-espera', rotasFila);
  app.use('/indicadores', rotasIndicadores);
  app.use('/eventos', exigir('integracao.verEventos'), rotasEventos);
  if (process.env.TEST_CONTROLS === 'true') app.use('/demo', somenteAdministradorEmTeste, rotasDemo);

  app.use(tratarErros);
  return app;
}
