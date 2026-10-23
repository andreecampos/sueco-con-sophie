# Nota de traspaso + estado del proyecto

Resumen para retomar el trabajo (por ejemplo, desde el Mac nuevo o un chat nuevo de Claude).

## Cómo trabajar con Claude en este proyecto
- Abre Claude, entra al proyecto y **conecta la carpeta `repo-sueco`** (botón "Proyecto o carpeta" / "Projekt eller mapp").
- Di: "estoy retomando el proyecto Sueco con Sophie, lee esta nota en `docs/traspaso-mac-y-estado.md`".
- Trabaja en **un solo Mac a la vez**. Antes de empezar: `git pull`. Al terminar cambios: Claude hace el commit y tú haces `git push`.

## Cómo se construye el sitio (IMPORTANTE)
- Es una app de un solo archivo en JS puro. **Nunca editar `index.html` directamente.**
- Se edita `src/template.html` + los módulos en `src/*.js`, y luego un script arma `index.html` incrustando los módulos en este orden: data.js, talaSituations.js, vocabData.js, medborgarData.js, progress.js, achievements.js, app.js.
- Validar siempre tras construir: 0 errores de sintaxis por bloque `<script>` y balance de `<div>` (diferencia = 0).
- Publicación: `main` se despliega en Cloudflare Pages con `git push origin main`.

## Infraestructura (todo en la nube, por cuenta)
- **GitHub**: git@github.com:andreecampos/sueco-con-sophie.git
- **Supabase** (plan Free): base de datos, auth, storage (bucket `assets`), edge functions (`admin-ops`, `stripe-webhook`).
- **Cloudflare Pages**: hosting del sitio.
- **Stripe**: pagos. **Resend**: correos.
- Seguridad: nunca exponer claves `sk_live`. No borrar datos de alumnos ni su progreso.

## Hecho recientemente
- **Rediseño del landing** (menú superior, páginas Membresía/Plataforma/Sobre nosotros/Programas Intensivos, login split-screen, SEO en español) → publicado en `main`.
- **Optimización de egress de Supabase**: el logo (2,2 MB) y las fotos de "Sobre nosotros" (3,2 MB + 7,6 MB) se servían desde Supabase en cada visita y dispararon el egress. Se optimizaron y se movieron al repo (Cloudflare):
  - `assets/logosophie.jpg` = banner nítido (1942px, ~400 KB) + `assets/logo-icon.jpg` para el favicon.
  - `assets/sophie-about.jpg` (~150 KB) y `assets/andree-about.jpg` (~166 KB).
  - Se añadió `?v=2` a las imágenes para evitar problemas de caché.
- Pendiente opcional: borrar de Supabase Storage el `logosophie.jpg` gigante (y las fotos about), ya no se usan desde ahí.

## Pendiente (roadmap resumido — ver `docs/roadmap.md`)
1. **Correo de recuperar contraseña**: no llega. Es config de Resend (dominio `suecoconsophie.com` verificado + `RESEND_API_KEY` en secrets de Supabase + redirect URL `https://suecoconsophie.com/alumnos` permitida). No es bug de código.
2. **Sección de Videos (clases grabadas)**: biblioteca en la plataforma con videos de YouTube (título + "qué aprenderás"), con *drip release* (1 video se desbloquea cada 7 días desde que el alumno empieza) como estrategia de retención. Falta: los ~10 links de YouTube y confirmar la mecánica exacta.
3. **Integrar Auth nativa de Supabase** (evaluar más adelante).
4. **Juanita**: añadir audios (comprensión auditiva).
5. **Webhook de Stripe**: redesplegar con el filtro de precios de curso y borrar el alumno "Sandy".

## Ramas
- `main` (producción), `feature/landing-nuevo`, `feature/juanita`, `desarrollo`, `feature/unified-progress-system`, `juanita`, `hotfix/progress-sync`.
