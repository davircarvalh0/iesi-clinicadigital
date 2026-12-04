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
- **Webhook assinado (Svix) e resiliente a ordem**: valida `svix-id`, `svix-timestamp` (janela de 5 min) e `svix-signature` (`v1`, HMAC-SHA256 com `timingSafeEqual`), de forma idempotente por `svix-id`. Se o webhook chegar antes da gravação do `idExterno` do envio, o evento fica salvo como pendente (`aplicado_em = null`) e é reaplicado automaticamente na mesma transação em que o aceite é gravado. Sem `RESEND_WEBHOOK_SECRET`, o endpoint responde `404`.
- **Visibilidade e ação na recepção**: a aba **Lembretes** exibe *Programado*, *Aceito pelo Resend*, *Entregue* e *Devolvido*, destaca devoluções e falhas e oferece a ação **Resolver falha** -> **Reenviar lembrete** (`POST /lembretes/:idConsulta/reenviar`). Se a consulta tiver sido cancelada após o envio, a devolução permanece na trilha mas o reenvio é bloqueado (`409`) na API e ocultado na tela.

## 3. Teste em localhost com túnel temporário

1. Configure `.env` com `CANAL_ENVIO=email`, `RESEND_API_KEY`, `LEMBRETE_EMAIL_REMETENTE=onboarding@resend.dev` (ou remetente do domínio verificado), seu e-mail em `LEMBRETE_EMAIL_DESTINOS_PERMITIDOS` e `LEMBRETE_ANTECEDENCIA_MINUTOS=1`.
2. Com a Notificação rodando na porta `3002`, exponha o webhook com `cloudflared tunnel --url http://127.0.0.1:3002`.
3. No painel do Resend, cadastre `<url-do-tunel>/resend/webhook` com os eventos `email.delivered` e `email.bounced`, copie o `whsec_...` para `RESEND_WEBHOOK_SECRET` e reinicie a Notificação.
4. Cadastre um paciente fictício com o seu e-mail, autorize o canal de e-mail, agende uma consulta para alguns minutos à frente e acompanhe **Programado → Aceito pelo Resend → Entregue** na aba **Lembretes** (conferindo 1 único e-mail na caixa de entrada).
5. Para validar devolução, repita com `bounced@resend.dev` na lista permitida (caso a conta sem domínio próprio retorne `403`, valide a devolução via teste automatizado ou após verificar o domínio).
