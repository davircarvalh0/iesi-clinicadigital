ALTER TABLE "eventos_webhook_email"
  ADD COLUMN "motivo" TEXT,
  ADD COLUMN "aplicado_em" TIMESTAMPTZ(3);

UPDATE "eventos_webhook_email"
SET "aplicado_em" = "recebido_em"
WHERE "id_consulta" IS NOT NULL;

DROP INDEX IF EXISTS "eventos_webhook_email_id_externo_idx";
CREATE INDEX "eventos_webhook_email_id_externo_aplicado_em_idx" ON "eventos_webhook_email"("id_externo", "aplicado_em");
