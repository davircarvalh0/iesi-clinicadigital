-- US-31: check-in na recepção e fila de espera.
ALTER TABLE "consultas" ADD COLUMN "chegada_em" TIMESTAMPTZ(3);

CREATE TYPE "SituacaoEspera" AS ENUM ('aguardando', 'agendada', 'removida');

CREATE TABLE "fila_espera" (
    "id" TEXT NOT NULL,
    "id_paciente" TEXT,
    "paciente_nome" TEXT NOT NULL,
    "paciente_cpf" TEXT NOT NULL,
    "paciente_telefone" TEXT NOT NULL,
    "especialidade" TEXT NOT NULL,
    "profissional_id" TEXT,
    "desde" TEXT NOT NULL,
    "ate" TEXT NOT NULL,
    "observacao" TEXT,
    "situacao" "SituacaoEspera" NOT NULL DEFAULT 'aguardando',
    "id_consulta" TEXT,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fila_espera_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "fila_espera_situacao_especialidade_idx" ON "fila_espera"("situacao", "especialidade");
