-- Bloco de cabeçalho configurável do modelo de documento (colunas,
-- logotipo redimensionável, dados da empresa e número do documento).
ALTER TABLE "document_templates" ADD COLUMN IF NOT EXISTS "header" JSONB;
