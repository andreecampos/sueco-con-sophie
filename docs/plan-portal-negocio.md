# Plan de proyecto — Portal de negocio de Sophie (Business Dashboard)

Empresa: **AS Coaching Group AB** · Plataforma: **Sueco con Sophie**
Rama de trabajo: `feature/dashboard-admin` (NO toca `main` / producción)
Estado: **PLAN — pendiente de tu aprobación antes de implementar.**

> Idioma: el **panel de Sophie va en sueco** (correcto y natural). Los **mensajes a alumnos en español**. Nombre siempre **Sophie**. Este documento de plan está en español para que lo entiendas tú.

---

## 0. Principio rector (muy importante)
Minimalista y **usable por una persona mayor**: pocas opciones, botones grandes y claros, nada que no se use, textos legibles, un flujo evidente ("¿qué hago hoy?"). Preferimos **pocas funciones muy bien hechas** antes que muchas a medias. Estilo limpio tipo Apple/Stripe/Notion: mucho espacio en blanco, blanco + gris claro + azul marino, un acento discreto.

---

## 1. Análisis del proyecto actual

**Arquitectura hoy:**
- App de **un solo archivo** en JS puro (vanilla). Un script de build inserta `src/*.js` dentro de `src/template.html` → genera `index.html`. **Nunca se edita `index.html` a mano.**
- **Hosting:** Cloudflare Pages (sitio estático), deploy automático desde `main` en GitHub.
- **Backend:** Supabase (PostgreSQL + Auth + Storage + Edge Functions).
- **Pagos:** Stripe (payment links + webhook `stripe-webhook` que ya soporta 2 cuentas).
- **Admin actual:** ya existe un panel (`view-admin-v2`, `renderAdminDashboard`) y una edge function **`admin-ops`** que verifica administrador en el servidor y hace: listar/crear/editar/borrar alumnos, set_password, cambiar email, reset de dispositivos, reenviar acceso, moderar reseñas, config, portal de cliente de Stripe, reporte de alumno.

**Esquema de base de datos relevante (ya existe):**
- `students` — con `name, email, phone, status, active, price, payment_method, stripe_customer_id, stripe_subscription_id, group_id, type, notes, archived_at, created_at, join_date, next_payment_date, cancels_at, payer_email`.
- `groups` (id, name, description) · `products` (name, stripe_price_id, stripe_payment_link, price, currency, interval, active).
- `user_products`, `notifications`, `notification_templates`, `notification_reads`, `admin_audit_log`.
- Progreso del alumno: `user_progress`, `exam_progress`, `vocabulary_progress`, `medborgarskap_progress`, etc.
- **RLS activo:** el alumno solo ve lo suyo; las tablas de admin no tienen policies de cliente → solo la *service key* (edge functions) puede tocarlas. Esto es seguro.

**Seguridad actual (buena base):** admin por correo (`ADMIN_EMAILS`) + verificación en el servidor (`admin-ops`), RLS por alumno, auditoría (`admin_audit_log`). Las claves secretas (Stripe, service role) viven solo en Supabase, nunca en el frontend.

---

## 2. Arquitectura recomendada (mi opinión como CTO)

**Recomendación: construir ENCIMA de lo existente, NO una app nueva.** El prompt lo pide y es lo correcto: evita duplicar alumnos, pagos y usuarios.

- **Reutilizar:** `admin-ops` (patrón de acción segura servidor-side), `groups`, `products`, `notifications`, `admin_audit_log`, y toda la tabla `students`.
- **Organización del código:** aunque la app es "un solo archivo" al final, el build ya inserta **varios `src/*.js`**. Propongo que cada módulo del dashboard viva en **su propio archivo** (ej. `src/admin/overview.js`, `src/admin/tasks.js`, `src/admin/economy.js`). Así cumplimos "nada de archivos gigantes" sin romper el build actual.
- **Opinión honesta a largo plazo:** si esto algún día se vuelve un SaaS para muchos coaches, lo ideal sería migrar el panel a un framework de componentes (React/Next). **Hoy NO lo recomiendo** — reescribir un producto que ya funciona y da dinero es arriesgado. Lo dejamos modular para poder migrar más adelante sin dolor.
- **Acciones de escritura:** TODO cambio (crear tarea, registrar ingreso/gasto, mover alumno, etc.) pasa por `admin-ops` (nuevas "acciones"), nunca escritura directa desde el navegador. Mantiene la seguridad y la auditoría.

---

## 3. Qué se REUTILIZA vs qué es NUEVO

**Se reutiliza (ya está):** panel admin, `admin-ops`, `students` (+columnas), `groups`, `products`, `notifications`, `admin_audit_log`, webhook de Stripe, portal de cliente.

**Tablas NUEVAS a crear (migración no destructiva, `IF NOT EXISTS`):**
- `tasks` — sistema central de "Att göra" (tareas): `id, title, description, priority, due_date, status, related_type, related_id, source (auto/manual), completed_at, created_at`.
- `applications` — "Ansökningar" (nuevos alumnos que piden grupo): `id, student_id, course, group_id, payment_status, whatsapp_status, amount, notes, created_at`.
- `economy_income` — ingresos mensuales (registro manual): `id, month, year, category, amount, currency, vat_included, comment, created_at`.
- `economy_expense` — **GASTOS de la empresa** (lo que pediste): `id, month, year, category, vendor, amount, currency, recurring, comment, created_at`. Ejemplos de categoría/vendor: Zoom, Metricool, Canva Pro, Stripe fees, dominio, etc.
- `economy_goals` — metas de ingresos (mensual/anual) que define Sophie.
- `lesson_plans` — "Lektionsplanering" (futuro, cuando mandes tu Google Sheet).
- `whatsapp_groups` — enlaces privados de grupos de WhatsApp (solo admin): `id, group_id, name, invite_link, active`.
- (CMS y Coachakademin usan tablas propias en fases posteriores.)

**Acciones nuevas en `admin-ops`:** `tasks_list/create/update`, `applications_list/update`, `economy_*`, `check_payment` (verificar pago real en Stripe), `whatsapp_*`.

---

## 4. Módulos del portal (12) — priorizados y minimalistas

Menú lateral en escritorio, navegación simple en móvil. **No construimos los 12 a la vez.** Mi recomendación de prioridad (valor diario para Sophie):

**NÚCLEO (lo que de verdad ahorra tiempo cada día):**
1. **Översikt** (Resumen/portada) — "God morgon, Sophie!" + tarjetas con datos reales (alumnos activos, nuevos del mes, pagos a revisar, clases de hoy, ingresos del mes). Cada tarjeta lleva a su sección.
2. **Att göra** (Tareas) — lista central. Se crean solas cuando: nuevo pago, alumno pide grupo, pago a verificar, suscripción cancelada, alumno a quitar de WhatsApp. Sophie también crea tareas propias. Sin duplicados.
3. **Ansökningar + WhatsApp** (Solicitudes) — flujo semi-manual: ver alumno + pago + grupo → botón "Abrir grupo de WhatsApp" + "Copiar número" → Sophie agrega manual → "Confirmar que se agregó" → "Enviar mensaje de bienvenida" (wa.me con texto en español editable). Nada automático ilegal.
4. **Betalningar** (Pagos) — lista + botón **"Kontrollera betalning i Stripe"** que verifica el estado REAL en Stripe (no confía en el redirect). Maneja reembolsos, fallos, cancelaciones.
5. **Ekonomi** (Economía) — **ingresos Y gastos**. Registro manual mensual. Recordatorio el día 1. Ver: ingresos del mes, gastos del mes, **neto**, comparación con mes anterior, metas y progreso, gráfico. Mensajes motivadores ("¡Bra jobbat, Sophie!"). Reglas claras: separar ventas / payouts de Stripe / ingreso contable; indicar si incluye IVA; no mezclar monedas; no mezclar con Andree Fitness.

**MÁS ADELANTE (cuando el núcleo esté probado):**
6. **Elever** (Alumnos) — administración tipo Google Sheet (colores + etiquetas). *Esperamos tu Google Sheet real para modelar bien.*
7. **Grupper och scheman** (Grupos y horarios) — crear/editar grupos, días/horas, cupos, precios, enlazar a Stripe, visibilidad en la web. Zona horaria Europe/Stockholm. Reserva de cupo segura (sin sobrecupo).
8. **Lektionsplanering** (Planeación de clases) — *esperamos tu Google Sheet real.*
9. **Redigera hemsidan** (CMS) — que Sophie edite textos/precios/horarios/fotos de la web sin tocar código.
10. **Coachakademin** — formación interna (ventas, hooks, lives, manejo de objeciones, pedagogía, metas).
11. **Notifikationer** — campana central (empezar in-app; email/push después).
12. **Inställningar** (Ajustes) — plantillas de mensajes, categorías de economía, metas, etc.

---

## 5. Plan de pagos robusto (Stripe)
- Verificar firma del webhook + **idempotencia** por `event.id` (no procesar dos veces).
- **No depender solo del webhook:** verificación directa desde backend y **reconciliación periódica** (un job revisa pagos "pendientes de verificar").
- Botón **"Kontrollera betalning i Stripe"** → `admin-ops` consulta el estado real del pago contra la cuenta y transacción correctas.
- El redirect de Stripe NUNCA es prueba de pago por sí solo.
- Manejar: pagos demorados, reembolsos, fallos de suscripción, cancelaciones y fin de periodo pagado.
- Nunca exponer claves secretas en el frontend ni en logs.

---

## 6. Flujo WhatsApp (semi-manual, sin automatizaciones prohibidas)
Sophie mantiene el control. Pasos: ver solicitud → confirmar/elegir grupo → "Abrir grupo de WhatsApp" (enlace guardado) + "Copiar número" → agregar manual → "Confirmar que se agregó" (guarda fecha/hora/admin) → "Enviar bienvenida" (wa.me, mensaje en español editable) → "Marcar como completado". El sistema NO asume que algo pasó solo porque se abrió un enlace. Estados de pago y de WhatsApp van **separados**.

---

## 7. Seguridad y GDPR
- Toda escritura por `admin-ops` (verifica admin en servidor). RLS mantiene a cada alumno aislado.
- Enlaces privados de WhatsApp: solo admin.
- Auditoría de acciones admin (`admin_audit_log`).
- Datos personales: minimización, y preparar export/borrado bajo pedido (GDPR).
- Nunca guardar datos completos de tarjeta; nunca claves en frontend/logs.

---

## 8. Diseño (minimalista, para persona mayor)
Blanco + gris claro + azul marino + un acento. Tipografía grande y legible. Botones grandes con etiqueta clara (no solo íconos). Máximo 1–2 clics por acción. En la portada, lo primero es "¿Qué tengo que hacer hoy?". Nada de pantallas recargadas.

---

## 9. Fases de desarrollo (entregas pequeñas, con tu aprobación entre cada una)
- **Fase 1 — Base:** estructura/navegación del panel, permisos, Översikt, Att göra, Notifikationer, migración de tablas nuevas.
- **Fase 2 — Inscripciones/Stripe/WhatsApp:** Ansökningar, verificación robusta de pagos, flujo WhatsApp, bienvenidas, bajas, tareas automáticas.
- **Fase 3 — Ekonomi:** ingresos + **gastos** + metas + recordatorios + gráfico.
- **Fase 4 — CMS:** editar la web sin código.
- **Fase 5 — Google Sheets:** Elever + Lektionsplanering (tras recibir tus documentos reales).
- **Fase 6 — Coachakademin** y, más adelante, IA (solo con tu aprobación y sin conectar APIs de pago sin permiso).

Después de cada fase: resumen de lo hecho, archivos cambiados, cambios de BD, pruebas realizadas, cómo probarlo tú, y esperar tu OK antes de pasar a producción.

---

## 10. Costos / servicios externos
- Supabase y Cloudflare: **plan gratis alcanza** por ahora (con el egress ya corregido).
- Stripe: sus comisiones normales.
- Email (Resend): para notificaciones por correo (fase futura; ya lo tienes).
- IA (opcional, futuro): tendría costo de API — **no se conecta sin tu aprobación**.
- WhatsApp: **manual** (sin costo de API, sin automatizaciones prohibidas).

---

## 11. Plan de pruebas y reversa (rollback)
- Todo en la rama `feature/dashboard-admin`; se prueba en **preview de Cloudflare** antes de tocar `main`.
- Migraciones **no destructivas** (`IF NOT EXISTS`, solo agregar) → no se toca el progreso ni los pagos de alumnos.
- Validación tras cada build (0 errores de sintaxis + balance de divs).
- Rollback: como no se borra ni modifica nada existente, revertir = no publicar / `git revert`.

---

## 12. Preguntas que necesito que me respondas antes de la Fase 1
1. **Alcance inicial:** ¿arrancamos solo con el **NÚCLEO** (Översikt + Att göra + Ansökningar/WhatsApp + Pagos + Ekonomi con gastos), y lo demás después? (lo recomiendo).
2. **Gastos:** ¿qué categorías fijas quieres de entrada? (ej. Zoom, Metricool, Canva Pro, Stripe, dominio/web, otros). ¿Y las monedas: solo SEK o también otras?
3. **Grupos/WhatsApp:** ¿me puedes dar la lista de grupos actuales y sus enlaces de WhatsApp? (van cifrados, solo admin).
4. **Google Sheets:** cuando puedas, mándame el de alumnos y el de planeación de clases (los analizo antes de modelar).
5. **El panel de Sophie:** ¿lo hacemos **100% en sueco** desde ya (como pide el prompt)?

> Nada se implementa hasta que apruebes este plan y el alcance de la Fase 1.
