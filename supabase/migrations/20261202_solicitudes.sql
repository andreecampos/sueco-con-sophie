-- ════════════════════════════════════════════════════════════════
--  Solicitudes de inscripción (flujo de pago de la web)
--  El alumno rellena el formulario en la web → se crea una solicitud
--  → Sophie la ve en su dashboard (sección "Solicitudes").
--  No toca webhooks. Se escribe SOLO vía la edge function admin-ops
--  (service key); el cliente nunca escribe directo (RLS sin policies).
--  Seguro de re-ejecutar: todo es IF NOT EXISTS.
-- ════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS solicitudes (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre        text NOT NULL,
  email         text NOT NULL,
  telefono      text,
  horario       text,            -- título del horario elegido (ej. "Sábados 18:00–19:00")
  nivel         text,            -- nivel del horario (ej. "Intermedio")
  plan          text,            -- plan tentativo si se eligió (ej. "3m" / "1m")
  estado        text NOT NULL DEFAULT 'nueva',       -- gestión de Sophie: nueva | contactado | agregado
  estado_pago   text NOT NULL DEFAULT 'pendiente',   -- pago real: pendiente | pagado (lo marca el webhook de Stripe)
  stripe_customer text,          -- id de cliente Stripe (lo rellena el webhook)
  paid_at       timestamptz,     -- cuándo se confirmó el pago
  nota          text,            -- notas internas de Sophie
  created_at    timestamptz DEFAULT now()
);

-- Por si la tabla ya existía de una versión anterior (añade columnas de pago):
ALTER TABLE solicitudes ADD COLUMN IF NOT EXISTS estado_pago     text NOT NULL DEFAULT 'pendiente';
ALTER TABLE solicitudes ADD COLUMN IF NOT EXISTS stripe_customer text;
ALTER TABLE solicitudes ADD COLUMN IF NOT EXISTS paid_at         timestamptz;

CREATE INDEX IF NOT EXISTS idx_solicitudes_estado      ON solicitudes (estado);
CREATE INDEX IF NOT EXISTS idx_solicitudes_pago        ON solicitudes (estado_pago);
CREATE INDEX IF NOT EXISTS idx_solicitudes_created_at  ON solicitudes (created_at DESC);

-- RLS activado SIN policies ⇒ el cliente no puede leer ni escribir directo.
-- Todo pasa por admin-ops con la service role key.
ALTER TABLE solicitudes ENABLE ROW LEVEL SECURITY;
