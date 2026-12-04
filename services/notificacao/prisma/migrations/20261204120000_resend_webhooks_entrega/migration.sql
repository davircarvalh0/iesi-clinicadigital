ALTER TYPE "StatusLembrete" ADD VALUE 'entregue';
ALTER TYPE "StatusLembrete" ADD VALUE 'devolvido';

ALTER TABLE "lembretes"
  ADD COLUMN "entregue_em" TIMESTAMPTZ(3),
  ADD COLUMN "devolvido_em" TIMESTAMPTZ(3),
  ADD COLUMN "ciclo_reenvio" INTEGER NOT NULL DEFAULT 0;

CREATE INDEX "lembretes_id_externo_idx" ON "lembretes"("id_externo");

CREATE TABLE "eventos_webhook_email" (
  "id_evento" TEXT NOT NULL,
  "id_externo" TEXT NOT NULL,
  "tipo" TEXT NOT NULL,
  "id_consulta" TEXT,
  "ocorrido_em" TIMESTAMPTZ(3) NOT NULL,
  "recebido_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "eventos_webhook_email_pkey" PRIMARY KEY ("id_evento")
);

CREATE INDEX "eventos_webhook_email_id_externo_idx" ON "eventos_webhook_email"("id_externo");
CREATE INDEX "eventos_webhook_email_id_consulta_idx" ON "eventos_webhook_email"("id_consulta");
