-- Permissões individuais por funcionário, delegação ao gerente e trilha de auditoria (docs/matriz-acesso.md).

CREATE TABLE "excecoes_acesso" (
  "usuario_id" TEXT NOT NULL,
  "acao" TEXT NOT NULL,
  "ajuste" TEXT NOT NULL,
  "atualizado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "excecoes_acesso_pkey" PRIMARY KEY ("usuario_id", "acao"),
  CONSTRAINT "excecoes_acesso_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "excecoes_acesso_ajuste" CHECK ("ajuste" IN ('equipe', 'proprios', 'negado'))
);

CREATE TABLE "acoes_delegaveis" (
  "acao" TEXT NOT NULL PRIMARY KEY,
  "definida_por" TEXT,
  "definida_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "auditoria_acesso" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "ocorrido_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "autor_id" TEXT,
  "autor_nome" TEXT NOT NULL,
  "usuario_id" TEXT,
  "usuario_nome" TEXT,
  "tipo" TEXT NOT NULL,
  "acao" TEXT,
  "antes" TEXT,
  "depois" TEXT
);
CREATE INDEX "auditoria_acesso_usuario_id_ocorrido_em_idx" ON "auditoria_acesso"("usuario_id", "ocorrido_em");
CREATE INDEX "auditoria_acesso_ocorrido_em_idx" ON "auditoria_acesso"("ocorrido_em");

-- Ponto de partida da delegação: o gerente pode ajustar as ações sobre consultas. O administrador muda a lista na tela.
INSERT INTO "acoes_delegaveis" ("acao") VALUES
  ('consulta.agendar'), ('consulta.remarcar'), ('consulta.cancelar'), ('consulta.confirmar'), ('consulta.registrarAtendimento');

-- Migração das contas atuais: cada funcionário fica com o modelo do próprio perfil e nenhuma exceção, que é
-- exatamente o acesso que tinha. A trilha registra o modelo atribuído a cada conta.
INSERT INTO "auditoria_acesso" ("id", "autor_nome", "usuario_id", "usuario_nome", "tipo", "depois")
SELECT gen_random_uuid()::text, 'Migração', "id", "nome", 'conta_migrada',
       CASE "perfil"::text WHEN 'recepcionista' THEN 'recepcao' ELSE "perfil"::text END
FROM "usuarios" WHERE "perfil"::text <> 'paciente';
