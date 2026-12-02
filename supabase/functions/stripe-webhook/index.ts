import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import Stripe from 'https://esm.sh/stripe@14'

// ── Soporte de DOS cuentas de Stripe a la vez (transición de cuenta bancaria) ──
// Cuenta vieja: STRIPE_SECRET_KEY + STRIPE_WEBHOOK_SECRET (ya configuradas).
// Cuenta nueva: STRIPE_SECRET_KEY_NEW + STRIPE_WEBHOOK_SECRET_NEW (opcionales).
// Mientras existan suscriptores en la cuenta vieja, ambas siguen funcionando.
const stripeOld = new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!, {
  apiVersion: '2023-10-16',
  httpClient: Stripe.createFetchHttpClient(),
  maxNetworkRetries: 3, // reintenta errores de red automáticamente
})
const _newKey = Deno.env.get('STRIPE_SECRET_KEY_NEW')
const stripeNew = _newKey
  ? new Stripe(_newKey, { apiVersion: '2023-10-16', httpClient: Stripe.createFetchHttpClient(), maxNetworkRetries: 3 })
  : null

const sb = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { autoRefreshToken: false, persistSession: false } }
)

// Envía el email de bienvenida usando Resend (requiere dominio verificado en Resend)
// Si no tienes dominio aún, Supabase envía el email de invitación automáticamente
async function sendWelcomeEmail(email: string, actionLink: string): Promise<boolean> {
  const resendKey = Deno.env.get('RESEND_API_KEY')
  if (!resendKey) {
    console.log('No RESEND_API_KEY — skipping custom email (Supabase invite already sent)')
    return true
  }

  const html = `<!DOCTYPE html>
<html lang="es">
<head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1.0"/></head>
<body style="margin:0;padding:0;background-color:#f0f4f8;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#f0f4f8;padding:40px 0;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.10);">
        <tr>
          <td style="padding:0;margin:0;">
            <img src="https://nblxzqdtczitpzxdqexz.supabase.co/storage/v1/object/public/assets/logosophie.jpg" alt="Sueco con Sofi" width="600" style="width:100%;max-width:600px;display:block;border:0;"/>
          </td>
        </tr>
        <tr>
          <td style="padding:48px 48px 40px;">
            <h1 style="margin:0 0 20px;color:#003f6b;font-size:26px;font-weight:800;line-height:1.3;">
              ¡Bienvenido/a a Sueco con Sophie! 🇸🇪
            </h1>
            <p style="margin:0 0 20px;color:#2d3748;font-size:16px;line-height:1.8;">
              Imagina que, dentro de unos meses, puedas hablar sueco con confianza sin miedo en una entrevista, en el trabajo o en tu día a día. Ese cambio empieza hoy.
            </p>
            <p style="margin:0 0 20px;color:#2d3748;font-size:16px;line-height:1.8;">
              Has llegado a una plataforma creada especialmente para hispanos que quieren aprender sueco de forma práctica y natural. Aquí no solo aprenderás el idioma: lo practicarás hasta hacerlo parte de tu vida.
            </p>
            <p style="margin:0 0 36px;color:#2d3748;font-size:16px;line-height:1.8;">
              Tu próximo paso es muy sencillo: crea tu contraseña y comienza esta nueva etapa.
            </p>
            <table width="100%" cellpadding="0" cellspacing="0">
              <tr>
                <td align="center" style="padding-bottom:16px;">
                  <a href="${actionLink}" style="display:inline-block;background:linear-gradient(135deg,#006AA7 0%,#003f6b 100%);color:#ffffff;text-decoration:none;font-size:18px;font-weight:800;padding:18px 48px;border-radius:50px;letter-spacing:0.3px;box-shadow:0 6px 20px rgba(0,106,167,0.45);">
                    🔑 Crear mi contraseña
                  </a>
                </td>
              </tr>
            </table>
            <p style="margin:0 0 32px;text-align:center;color:#a0aec0;font-size:13px;">
              Este enlace expira en 24 horas · Si no funciona el botón, copia el link de abajo
            </p>
            <div style="background:#f7fafc;border-radius:10px;padding:16px 20px;">
              <p style="margin:0;color:#718096;font-size:12px;line-height:1.6;word-break:break-all;">${actionLink}</p>
            </div>
          </td>
        </tr>
        <tr>
          <td style="background:#003f6b;padding:28px 48px;text-align:center;">
            <p style="margin:0 0 6px;color:#FECC02;font-size:15px;font-weight:700;letter-spacing:0.5px;">SUECO CON SOFI</p>
            <p style="margin:0 0 12px;color:#90cdf4;font-size:13px;">Aprende sueco. Conéctate. Expande tu mundo.</p>
            <p style="margin:0;color:#4a7fa5;font-size:11px;">Si no creaste esta cuenta, puedes ignorar este email.<br/>© 2025 Sueco con Sofi · Todos los derechos reservados</p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${resendKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: 'Sueco con Sophie <hola@suecoconsophie.com>',
      to: email,
      subject: '¡Bienvenido/a a Sueco con Sophie! 🇸🇪 Crea tu contraseña',
      html,
    }),
  })

  const result = await res.json()
  console.log('Resend response:', JSON.stringify(result))
  return res.ok
}

Deno.serve(async (req) => {
  const sig  = req.headers.get('stripe-signature')
  const body = await req.text()

  // Verifica la firma contra la cuenta VIEJA y, si no coincide, contra la NUEVA.
  // Usa la clave (stripe) de la cuenta que haya verificado, para las llamadas a la API.
  let event: Stripe.Event | null = null
  let stripe = stripeOld
  const candidates = [
    { secret: Deno.env.get('STRIPE_WEBHOOK_SECRET'),     client: stripeOld },
    { secret: Deno.env.get('STRIPE_WEBHOOK_SECRET_NEW'), client: stripeNew },
  ]
  for (const c of candidates) {
    if (!c.secret || !c.client) continue
    try {
      event = await c.client.webhooks.constructEventAsync(body, sig!, c.secret)
      stripe = c.client
      break
    } catch (_err) { /* prueba la siguiente cuenta */ }
  }
  if (!event) {
    console.error('Stripe signature error: no coincide con ninguna cuenta')
    return new Response(JSON.stringify({ error: 'Invalid signature' }), { status: 400 })
  }

  try {

    // ── Nuevo pago completado ────────────────────────────────
    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as Stripe.Checkout.Session

      // ── Filtro de producto: SOLO crear alumno si el pago es del curso "Vamos Svenska".
      //    Evita que pagos de OTROS productos (p. ej. un link de hosting web) creen un
      //    alumno y le envíen el correo de acceso por error.
      //    Configura en las variables de entorno de la función (una u otra, separadas por coma):
      //      COURSE_PRODUCT_IDS = prod_xxx           (recomendado: el producto del curso)
      //      COURSE_PRICE_IDS   = price_xxx,price_yyy (los precios del curso)
      // Precios del curso "Vamos Svenska" (por defecto). Puedes añadir más vía la variable
      // de entorno COURSE_PRICE_IDS (se suman a estos). Si creas un precio nuevo en Stripe,
      // agrégalo aquí o en esa variable.
      const DEFAULT_COURSE_PRICES = [
        // Cuenta vieja
        'price_1TqSjdFwjkCNpHaAduKUfEiw', // 399 SEK / mes
        'price_1TrFu1FwjkCNpHaA2lsxbHZB', // 339 SEK / mes
        'price_1TuE0zFwjkCNpHaA0HMakdcc', // 357 x3 meses (1071 SEK)
        // Cuenta nueva
        'price_1UTkDFGhmgeIxkayVgCy4XLA', // 399 SEK / mes (cuenta nueva)
        'price_1UTkDoGhmgeIxkaybTbAKXZj', // 1071 SEK / 3 meses (cuenta nueva)
      ]
      const allowProducts = (Deno.env.get('COURSE_PRODUCT_IDS') || '').split(',').map(s => s.trim()).filter(Boolean)
      const allowPrices   = [...DEFAULT_COURSE_PRICES, ...(Deno.env.get('COURSE_PRICE_IDS') || '').split(',').map(s => s.trim()).filter(Boolean)]
      if (allowProducts.length || allowPrices.length) {
        let isCourse = false
        let checkFailed = false
        try {
          const li = await stripe.checkout.sessions.listLineItems(session.id, { limit: 100, expand: ['data.price.product'] })
          for (const item of (li.data || [])) {
            const priceId = (item.price?.id) || ''
            const prod = item.price?.product as any
            const productId = typeof prod === 'string' ? prod : (prod?.id || '')
            if ((priceId && allowPrices.includes(priceId)) || (productId && allowProducts.includes(productId))) { isCourse = true; break }
          }
        } catch (e) {
          checkFailed = true
          console.error('No se pudieron leer los line items del checkout:', (e as any)?.message)
        }
        // Si NO pudimos verificar el producto vía API (p. ej. Stripe/red inalcanzable):
        // usamos una señal de RESPALDO que NO necesita salir a internet.
        // El curso se vende como SUSCRIPCIÓN → si la sesión es de suscripción, la aceptamos.
        // Si no es suscripción y no pudimos verificar, devolvemos 503 para que Stripe reintente
        // (así nunca se pierde un pago legítimo).
        if (checkFailed) {
          if (session.mode === 'subscription') {
            isCourse = true
            console.warn('Verificación API no disponible; aceptado por ser SUSCRIPCIÓN (modo degradado). session:', session.id)
          } else {
            console.error('Verificación falló y no es suscripción — se pide reintento a Stripe. session:', session.id)
            return new Response(JSON.stringify({ error: 'verification_unavailable_retry' }), { status: 503 })
          }
        }
        if (!isCourse) {
          console.log('Pago IGNORADO — no es del curso Vamos Svenska. session:', session.id)
          return new Response(JSON.stringify({ ok: true, ignored: 'not_course_product' }), { status: 200 })
        }
      } else {
        console.warn('⚠️ COURSE_PRODUCT_IDS / COURSE_PRICE_IDS NO configurados: se procesan TODOS los pagos. Configúralos para no crear alumnos por pagos ajenos (hosting, etc.).')
      }

      // El correo del ALUMNO puede venir en un campo personalizado del checkout
      // (para cuando alguien paga por otra persona: pareja, mamá, etc.).
      // Así, un mismo pagador puede comprar varias suscripciones para correos distintos.
      const payerEmail = (session.customer_details?.email ?? session.customer_email ?? '').trim().toLowerCase()
      let studentEmail = ''
      const cf = (session.custom_fields || []).find((f: any) =>
        ['studentemail','student_email','correoalumno','correo_alumno','emailalumno','email_alumno'].includes(String(f.key || '').toLowerCase()) ||
        String(f.label?.custom || '').toLowerCase().includes('alumno'))
      if (cf?.text?.value) studentEmail = String(cf.text.value).trim().toLowerCase()

      // Si hay correo del alumno válido, esa es la cuenta; si no, la del pagador.
      const email = (studentEmail && studentEmail.includes('@')) ? studentEmail : payerEmail
      const name  = session.customer_details?.name ?? ''
      console.log('Checkout emails → pagador:', payerEmail, '| alumno:', studentEmail || '(mismo)', '| cuenta:', email)

      if (!email || !email.includes('@')) {
        return new Response(JSON.stringify({ error: 'No email in session' }), { status: 400 })
      }

      // Detectar precio real pagado (Stripe lo da en öre: 33900 = 339 SEK)
      const pricePaid = session.amount_total ? Math.round(session.amount_total / 100) : 339
      console.log('New checkout:', email, '| price paid:', pricePaid, 'SEK')

      // 1. Crear u obtener el usuario — SIN depender del correo (así no falla aunque
      //    Resend esté al límite). createUser NO envía correo.
      const { data: existingUsers } = await sb.auth.admin.listUsers()
      const existing = existingUsers?.users?.find(u => u.email === email)
      let userId: string | null = existing?.id ?? null

      if (!existing) {
        const { data: created, error: createErr } = await sb.auth.admin.createUser({
          email,
          email_confirm: true,
          user_metadata: { name },
        })
        if (createErr || !created?.user?.id) {
          console.error('createUser error:', createErr?.message)
          return new Response(JSON.stringify({ error: createErr?.message || 'no user' }), { status: 500 })
        }
        userId = created.user.id
        console.log('User created:', email)
      } else {
        console.log('User already exists:', email)
      }

      // 2. Guardar en students PRIMERO (esto es lo crítico para el acceso).
      //    Reintento resistente: si falta alguna columna nueva, guarda lo esencial igual.
      if (userId) {
        const base = {
          id: userId,
          name: name || email.split('@')[0],
          email,
          active: true,
          status: 'active',
          price: pricePaid,
          payment_method: 'stripe',
          stripe_customer_id: typeof session.customer === 'string' ? session.customer : null,
          stripe_subscription_id: typeof session.subscription === 'string' ? session.subscription : null,
          created_at: new Date().toISOString(),
        }
        const fullRow = { ...base, cancels_at: null, payer_email: (studentEmail && studentEmail !== payerEmail) ? payerEmail : null }
        const { error: upErr } = await sb.from('students').upsert(fullRow, { onConflict: 'id' })
        if (upErr) {
          console.error('Upsert error, reintento con lo esencial:', upErr.message)
          const { error: up2 } = await sb.from('students').upsert(base, { onConflict: 'id' })
          if (up2) console.error('Upsert esencial también falló:', up2.message)
        }
      }

      // 3. Enviar el correo de acceso — NO crítico: si falla, la cuenta YA existe.
      try {
        const { data: linkData } = await sb.auth.admin.generateLink({
          type: 'recovery',
          email,
          options: { redirectTo: 'https://suecoconsophie.com/alumnos' },
        })
        const actionLink = linkData?.properties?.action_link
        if (actionLink) await sendWelcomeEmail(email, actionLink)
      } catch (mailErr) {
        console.error('Correo no enviado (no crítico):', (mailErr as any)?.message)
      }

      // 4. Marcar la SOLICITUD como pagada (si vino amarrada con client_reference_id).
      //    No es crítico para el acceso; solo alimenta el panel "Solicitudes" de Sophie.
      try {
        const solId = (session.client_reference_id || '').trim()
        if (solId) {
          const { error: solErr } = await sb.from('solicitudes').update({
            estado_pago: 'pagado',
            paid_at: new Date().toISOString(),
            stripe_customer: typeof session.customer === 'string' ? session.customer : null,
          }).eq('id', solId)
          if (solErr) console.error('No se pudo marcar la solicitud pagada (no crítico):', solErr.message)
          else console.log('Solicitud marcada como pagada:', solId)
        }
      } catch (solCatch) {
        console.error('Error marcando solicitud (no crítico):', (solCatch as any)?.message)
      }

      return new Response(JSON.stringify({ ok: true, email }), { status: 200 })
    }

    // ── Suscripción actualizada ──────────────────────────────
    if (event.type === 'customer.subscription.updated') {
      const sub = event.data.object as Stripe.Subscription

      if (sub.cancel_at_period_end && sub.cancel_at) {
        const cancelsAt = new Date(sub.cancel_at * 1000).toISOString()
        console.log('Subscription cancelling at period end:', sub.id, cancelsAt)
        await sb.from('students').update({
          active:     true,
          status:     'cancelling',
          cancels_at: cancelsAt,
        }).eq('stripe_subscription_id', sub.id)

      } else if (sub.status === 'active' && !sub.cancel_at_period_end) {
        console.log('Subscription active/updated:', sub.id)
        const priceNow = sub.items?.data?.[0]?.price?.unit_amount
        await sb.from('students').update({
          active:     true,
          status:     'active',
          cancels_at: null,
          ...(priceNow ? { price: Math.round(priceNow / 100) } : {}),
        }).eq('stripe_subscription_id', sub.id)

      } else if (sub.status === 'past_due') {
        console.log('Subscription past due:', sub.id)
        await sb.from('students').update({
          active: true,
          status: 'failed',
        }).eq('stripe_subscription_id', sub.id)

      } else if (sub.status !== 'active') {
        console.log('Subscription inactive:', sub.id, sub.status)
        await sb.from('students').update({
          active: false,
          status: 'inactive',
        }).eq('stripe_subscription_id', sub.id)
      }

      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }

    // ── Suscripción eliminada definitivamente ────────────────
    if (event.type === 'customer.subscription.deleted') {
      const sub = event.data.object as Stripe.Subscription
      console.log('Subscription deleted:', sub.id)
      await sb.from('students').update({
        active:     false,
        status:     'cancelled',
        cancels_at: null,
      }).eq('stripe_subscription_id', sub.id)
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }

    return new Response(JSON.stringify({ ok: true, ignored: event.type }), { status: 200 })

  } catch (err) {
    console.error('Handler error:', err)
    return new Response(JSON.stringify({ error: err.message }), { status: 500 })
  }
})
