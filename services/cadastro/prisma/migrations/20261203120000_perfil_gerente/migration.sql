-- Matriz de acesso: perfil de login do gerente (modelo "gerente", docs/matriz-acesso.md).
-- Só acrescenta o valor; nenhuma conta existente muda de perfil.
ALTER TYPE "PerfilUsuario" ADD VALUE IF NOT EXISTS 'gerente' BEFORE 'recepcionista';
