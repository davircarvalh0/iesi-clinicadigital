import express from 'express';
import { verificarSessaoRemota, type IdentidadeAcesso } from '@clinica/eventos';
import { rotasAtividades } from './atividades/rotas';
import { rotasAutorizacoes } from './autorizacoes/rotas';
import { rotasDemoWhatsapp, rotasWebhookWhatsapp } from './confirmacoes/rotas';
import { rotasDemo } from './demo/rotas';
import { rotasEnvio } from './envio/rotas';
import { exigir, somenteAdministradorEmTeste } from './http/acesso';
import { tratarErros } from './http/erros';
import { rotasLembretes } from './lembretes/rotas';
import { rotasOperacao } from './reprocessamento/rotas';
import { rotasWebhookResend } from './webhooks/resend';

export function criarApp(identificar: (authorization: string | undefined) => IdentidadeAcesso | null | Promise<IdentidadeAcesso | null> = verificarSessaoRemota) {
  const app = express();
  // US-30: guarda o corpo bruto para conferir a assinatura do webhook do WhatsApp.
  app.use(express.json({ verify: (req, _res, corpo) => { (req as { corpoBruto?: Buffer }).corpoBruto = corpo; } }));

  app.get('/saude', (_req, res) => {
    res.json({ servico: 'notificacao', status: 'ok' });
  });
  // US-30: chamado pela Meta, sem login; protegido pela assinatura (confirmacoes/rotas.ts).
  app.use('/whatsapp', rotasWebhookWhatsapp);
  // Webhook do Resend (entrega e devolução de e-mail), sem login; protegido por assinatura Svix.
  app.use('/resend', rotasWebhookResend);
  app.use(async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    let usuario: IdentidadeAcesso | null;
    try { usuario = await identificar(req.headers.authorization); }
    catch { res.status(503).json({ erro: 'Validação de sessão indisponível.' }); return; }
    if (!usuario) { res.status(401).json({ erro: 'Login obrigatório.' }); return; }
    // Cada rota exige uma ação da matriz de acesso (http/acesso.ts); o paciente não tem nenhuma aqui.
    res.locals.usuario = usuario;
    next();
  });
  app.use('/lembretes', rotasLembretes);
  app.use('/envio', rotasEnvio);
  app.use('/atividades', rotasAtividades);
  app.use('/autorizacoes', rotasAutorizacoes);
  app.use('/operacao', exigir('integracao.reprocessarErros'), rotasOperacao);
  if (process.env.TEST_CONTROLS === 'true') app.use('/demo', somenteAdministradorEmTeste, rotasDemo, rotasDemoWhatsapp);

  app.use(tratarErros);
  return app;
}
