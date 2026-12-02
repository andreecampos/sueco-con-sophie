# Roadmap — Sueco con Sophie

Estado al 2 dic 2026. Ordenado por prioridad.

## ✅ Hecho y publicado
- **Landing rediseñada** — menú superior, páginas Membresía / Plataforma / Sobre nosotros / Programas Intensivos, login split-screen, SEO en español.
- **Egress de Supabase corregido** — logo (2,2 MB → ~11 KB) y fotos de "Sobre nosotros" optimizados y servidos desde Cloudflare. El plan Free ahora alcanza.
- **Cambio a la cuenta nueva de Stripe** — links nuevos (399/mes y 1 071/3 meses), price IDs nuevos, webhook que acepta las DOS cuentas a la vez, secretos nuevos en Supabase, y el webhook blindado (reintento 503 + respaldo por suscripción si no puede verificar). Probado con cupón 100%.
- **Sección de Videos** — tarjeta "🎬 Videos" (después de Logros). Secciones "Desde cero" (siempre disponibles) y "Básico" (drip: 1 video por semana desde que empieza el alumno). Tarjetas desplegables (título → descripción + "Ver video" → se reproduce inline). Admins ven todo desbloqueado.

## 🔜 Pendiente (lo que falta)

### 1. Correo de "olvidé mi contraseña" (lo más importante)
No llega el correo de recuperación. Es configuración de **Resend**, no de código:
- ¿Dominio `suecoconsophie.com` verificado en Resend?
- ¿`RESEND_API_KEY` bien puesta en los secrets de Supabase?
- ¿`https://suecoconsophie.com/alumnos` está en las Redirect URLs permitidas de Supabase Auth?

### 2. Confirmar el flujo de pago en condiciones normales
- Hacer un **pago real pequeño** con el link nuevo y **reembolsarlo**, para confirmar que crea al alumno y le da acceso (la prueba del cupón se hizo durante un incidente de Supabase).
- Borrar el alumno de prueba **"Sandy"** si sigue en la base.

### 3. Juanita (herramienta de práctica)
- Está en la rama `feature/juanita`, **sin publicar**. Decidir si se termina y se publica.
- Más adelante: añadir **audios** (comprensión auditiva / listening).

### 4. Auth nativa de Supabase (opcional, futuro)
Evaluar usar los flujos nativos de Supabase Auth (magic link, recuperación, verificación de email) para simplificar el sistema actual de `admin-ops` + Resend.

### 5. Mantenimiento
- Revisar el **uso de Supabase** una vez al mes (que no se exceda el plan Free).
- Nota: los correos (bienvenida/recuperación) aún usan el logo desde Supabase Storage, así que **no borres** `logosophie.jpg` del bucket, o se rompería la imagen de esos correos.

## Ramas
- `main` (producción, al día), `feature/juanita` (Juanita sin publicar), y otras ramas viejas: `feature/landing-nuevo`, `desarrollo`, `feature/unified-progress-system`, `juanita`, `hotfix/progress-sync`, `feature/videos`.
