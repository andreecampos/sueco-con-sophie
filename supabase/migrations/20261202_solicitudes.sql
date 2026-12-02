-- ════════════════════════════════════════════════════════════════
--  Solicitudes de inscripción (flujo de pago de la web)
--  El alumno rellena el formulario en la web → se crea una solicitud
--  → Sophie la ve en su dashboard (sección "Solicitudes").
--  No toca webhooks. Se escribe SOLO vía la edge function admin-ops
--  (service key); el cliente nunca escribe directo (RLS sin policies).
--  Seguro de re-ejecutar: todo es IF NOT EXISTS.
-- ════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS solicitudes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre      text NOT NULL,
  email       text NOT NULL,
  telefono    text,
  horario     text,            -- título del horario elegido (ej. "Sábados 18:00–19:00")
  nivel       text,            -- nivel del horario (ej. "Intermedio")
  plan        text,            -- plan tentativo si se eligió (ej. "3m" / "1m")
  estado      text NOT NULL DEFAULT 'nueva',   -- nueva | contactado | agregado
  nota        text,            -- notas internas de Sophie
  created_at  timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_solicitudes_estado     ON solicitudes (estado);
CREATE INDEX IF NOT EXISTS idx_solicitudes_created_at ON solicitudes (created_at DESC);

-- RLS activado SIN policies ⇒ el cliente no puede leer ni escribir directo.
-- Todo pasa por admin-ops con la service role key.
ALTER TABLE solicitudes ENABLE ROW LEVEL SECURITY;
