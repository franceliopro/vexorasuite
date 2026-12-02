-- Suporta chamada perdida e motivo normalizado do provedor.
-- Sem envio, sem discagem, sem IA: apenas contrato/auditoria.
BEGIN;

ALTER TABLE call_events
  ADD COLUMN IF NOT EXISTS reason TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conname = 'call_events_reason_length_check'
       AND conrelid = 'call_events'::regclass
  ) THEN
    ALTER TABLE call_events
      ADD CONSTRAINT call_events_reason_length_check
      CHECK (reason IS NULL OR length(reason) <= 120);
  END IF;
END $$;

ALTER TABLE call_events DROP CONSTRAINT IF EXISTS call_events_event_type_check;
ALTER TABLE call_events
  ADD CONSTRAINT call_events_event_type_check
  CHECK (event_type IN (
    'call.started', 'call.answered', 'call.missed', 'call.ended',
    'call.failed', 'recording.ready', 'transcript.ready'
  ));

COMMIT;
