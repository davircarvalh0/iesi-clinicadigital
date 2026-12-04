# Homologação de Lembretes por E-mail (Resend)

## 1. Configuração no ambiente do backend (`.env`)

1. Verifique o domínio remetente no painel do Resend (registros SPF/DKIM).
2. Configure no `.env` do backend (nunca commitar segredos):
   - `CANAL_ENVIO=email`
   - `RESEND_API_KEY=re_...`
   - `LEMBRETE_EMAIL_REMETENTE=Clínica Digital <lembretes@seudominio.com>`
   - `LEMBRETE_EMAIL_DESTINOS_PERMITIDOS=teste1@seudominio.com,teste2@seudominio.com` (restrito a endereços autorizados em homologação; vazio bloqueia envio real)
   - `LEMBRETE_ANTECEDENCIA_MINUTOS=1440` (24 h no modo normal; 1–1439 em demonstração)
   - `RESEND_WEBHOOK_SECRET=whsec_...`
3. No painel do Resend (**Webhooks**), cadastre a URL pública:
   - `https://<endereço-da-recepção>/api/notificacao/resend/webhook`
   - Eventos recomendados: `email.sent`, `email.delivered`, `email.delivery_delayed`, `email.bounced`, `email.failed`, `email.complained`.

## 2. Comportamento garantido

- **Horário local da clínica**: as datas do e-mail e dos filtros do painel usam `America/Recife` (UTC-3).
- **Idempotência**: toda chamada a `POST https://api.resend.com/emails` envia o cabeçalho `Idempotency-Key` derivado do lembrete, da programação atual, do e-mail de destino e do ciclo de reenvio. Novas tentativas do mesmo envio reutilizam a mesma chave (evitando duplicidade); remarcações, alterações de e-mail e reenvios explícitos após falha/devolução geram uma nova chave.
- **Webhook assinado (Svix)**: valida `svix-id`, `svix-timestamp` (janela de 5 min) e `svix-signature` (`v1`, HMAC-SHA256 com `timingSafeEqual`), de forma idempotente por `svix-id`. Sem `RESEND_WEBHOOK_SECRET`, o endpoint responde `404`.
- **Visibilidade e ação na recepção**: a aba **Lembretes** exibe *Programado*, *Aceito pelo Resend*, *Entregue* e *Devolvido*, destaca devoluções e falhas e oferece a ação **Resolver falha** -> **Reenviar lembrete** (`POST /lembretes/:idConsulta/reenviar`).
