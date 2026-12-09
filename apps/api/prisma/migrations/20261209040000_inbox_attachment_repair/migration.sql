-- Reparo: canais ativos que já recebem conversas mas ficaram com o anexo
-- INBOX desligado escondiam as conversas de Novas/Minhas/Equipes (contadores
-- de supervisão mostravam, a fila não). Liga Atendimento nesses canais;
-- IA/Chatbot/Site continuam opt-in e nenhum dado é apagado.
INSERT INTO "channel_attachments" ("channel_connection_id", "service", "attached")
SELECT DISTINCT c."channel_connection_id", 'INBOX', true
FROM "conversations" c
JOIN "channel_connections" cc ON cc."id" = c."channel_connection_id" AND cc."is_active" = true
WHERE c."channel_connection_id" IS NOT NULL
ON CONFLICT ("channel_connection_id", "service") DO UPDATE SET "attached" = true;
