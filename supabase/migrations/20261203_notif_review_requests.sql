-- ════════════════════════════════════════════════════════════════
--  Fase 2 — Notificaciones con botón de acción + solicitudes de reseña
--  Reutiliza las tablas existentes (notifications, notification_reads).
--  Solo AÑADE columnas. No destructivo. Seguro de re-ejecutar.
-- ════════════════════════════════════════════════════════════════

-- Columnas nuevas en notifications (botón de acción + tipo + emoji).
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS emoji        text;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS type         text NOT NULL DEFAULT 'announce';   -- announce | review_request
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS action_label text;        -- texto del botón principal
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS action_url   text;        -- destino del botón
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS dismissible  boolean DEFAULT true;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS expires_at   timestamptz;

-- target_type admite: all | group | user | noreview | new | active
-- (el filtrado real por alumno se resuelve en la edge function admin-ops).

-- notification_reads: distinguir "cerrado/leído" de "quizás más tarde".
ALTER TABLE notification_reads ADD COLUMN IF NOT EXISTS dismissed_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_notifications_type_status ON notifications (type, status);
