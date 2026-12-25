// ═══════════════════════════════════════════════════════════
//  SUECO CON SOFI — Lógica de la aplicación
// ═══════════════════════════════════════════════════════════

// ── State ───────────────────────────────────────────────────
const state = {
  level: null,
  mode: null,
  // Listen
  currentAudio: null,
  currentQIndex: 0,
  listenAnswers: [],
  audioPlaying: false,
  audioSpeed: 1.0,
  // Read
  currentText: null,
  readQIndex: 0,
  readAnswers: [],
  // Write
  currentWrite: null,
  writeIndex: 0,
  // Speak
  currentSpeak: null,
  speakIndex: 0,
  // Test
  testQuestions: [],
  testIndex: 0,
  testScore: 0,
  testAnswered: false,
  // Stats
  stats: { sessions: 0, correct: 0, streak: 0 },
  // Admin
  adminLoggedIn: false,
  adminTab: 'listen',
  adminLevel: 'A',
};

// ── Supabase ──────────────────────────────────────────────────
const SUPABASE_URL  = 'https://nblxzqdtczitpzxdqexz.supabase.co';
const SUPABASE_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5ibHh6cWR0Y3ppdHB6eGRxZXh6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODI3MDEyOTAsImV4cCI6MjA5ODI3NzI5MH0.RGIoLkVc3ITLG6P_6obxz77dXClBtABb0J3rGTSbJL8';
const EDGE_FN       = SUPABASE_URL + '/functions/v1/admin-ops';
const sb            = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON);

const ADMIN_EMAILS = ['sophie.sahlin@hotmail.com', 'orlandoandree1998@gmail.com'];
let _wantAdmin = false;
function _adminLoginMode() {
  const b = document.getElementById('admin-mode-badge'); if (b) b.style.display = 'block';
  const c = document.getElementById('enroll-cta'); if (c) c.style.display = 'none';
  const d = document.getElementById('enroll-divider'); if (d) d.style.display = 'none';
}
function isAdminUser() { const e = (window._sbSession?.email || '').toLowerCase(); return ADMIN_EMAILS.includes(e); }

// Helper: calls the admin Edge Function.
// Auto-repara la sesión: si el token caducó (401), lo refresca y reintenta 1 vez.
async function adminOps(action, data = {}, _retry = true) {
  try {
    let _token = SUPABASE_ANON;
    try { const { data: { session } } = await sb.auth.getSession(); if (session?.access_token) _token = session.access_token; } catch (e) {}
    const res = await fetch(EDGE_FN, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': SUPABASE_ANON,
        'Authorization': `Bearer ${_token}`
      },
      body: JSON.stringify({ action, data })
    });
    // Sesión caducada → refresca el token una vez y reintenta automáticamente
    if (res.status === 401 && _retry) {
      try { await sb.auth.refreshSession(); } catch (e) {}
      return await adminOps(action, data, false);
    }
    if (res.status === 401) return { error: 'sesion_expirada' };
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.json();
  } catch(e) {
    console.error('adminOps error:', action, e);
    return { error: e.message };
  }
}

// Cache for student list (set by getStudents, used by filterDashStudents)
let _cachedStudents = null;

// ── Init ─────────────────────────────────────────────────────
window.addEventListener('load', () => {
  loadStats();
  updateStats();
  renderHomeDashboard();
  stopSpeech();
  initAnnounce();
  // Pre-cargar config de Stripe para que el botón "Inscríbete" funcione instantáneamente
  getStripeConfig();
  // Render horarios dinámicos del formulario de inscripción
  try { renderEnrollHorarios(); } catch (e) {}
});

window.addEventListener('beforeunload', () => stopSpeech());

// ── Navigation ───────────────────────────────────────────────
const VIEW_URLS = { home: '/plataforma', login: '/alumnos', alumnos: '/', resenas: '/reseñas', videos: '/clases', 'admin-v2': '/admin', adminlogin: '/admin', programas: '/intensivos', membresia: '/membresia', nosotros: '/sobre-nosotros', plataforma: '/plataforma' };

// Login del panel profesional (/admin) — self-contained, con su propio manejo de error.
// NOTA: nombre único (adminPanelLogin) para NO colisionar con la adminLogin() clásica.
async function adminPanelLogin() {
  const email = (document.getElementById('adm-email')?.value || '').trim().toLowerCase();
  const pass = (document.getElementById('adm-password')?.value || '').trim();
  const err = document.getElementById('adm-error');
  const btn = document.getElementById('adm-btn');
  const showErr = m => { if (err) { err.textContent = m; err.classList.remove('hidden'); } if (btn) { btn.disabled = false; btn.textContent = 'Ingresar'; } };
  if (!email || !pass) { showErr('Ingresa tu correo y contraseña.'); return; }
  if (typeof ADMIN_EMAILS !== 'undefined' && !ADMIN_EMAILS.includes(email)) { showErr('Esta cuenta no tiene acceso de administrador.'); return; }
  if (btn) { btn.disabled = true; btn.textContent = 'Verificando…'; }
  try {
    const { data, error } = await sb.auth.signInWithPassword({ email, password: pass });
    if (error) { showErr('Correo o contraseña incorrectos.'); return; }
    window._sbSession = { email: data.user.email, id: data.user.id, name: data.user.user_metadata?.name || 'Admin', active: true, status: 'active' };
    if (err) err.classList.add('hidden');
    if (btn) { btn.disabled = false; btn.textContent = 'Ingresar'; }
    goDashboardV2();
  } catch (e) { showErr('No se pudo iniciar sesión. Reintenta.'); }
}
async function adminGoogleLogin() {
  try { await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin + '/admin' } }); }
  catch (e) { const err = document.getElementById('adm-error'); if (err) { err.textContent = 'No se pudo iniciar con Google.'; err.classList.remove('hidden'); } }
}
function showView(id) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  const v = document.getElementById('view-' + id);
  if (v) v.classList.add('active');
  window.scrollTo(0, 0);
  try { _updateBottomNav(id); } catch (e) {}
  try { if (VIEW_URLS[id]) history.replaceState(null, '', VIEW_URLS[id]); } catch (e) {}
  try { const T = { programas: 'Programas intensivos de sueco · Sueco con Sophie', membresia: 'Membresía · Sueco con Sophie', nosotros: 'Sobre nosotros · Sueco con Sophie', plataforma: 'Plataforma · Sueco con Sophie' }; if (T[id]) document.title = T[id]; } catch (e) {}
  try { if (id === 'membresia' && typeof initMembresiaReviews === 'function') initMembresiaReviews(); } catch (e) {}
  try { if (id === 'membresia' && typeof renderEnrollHorarios === 'function') renderEnrollHorarios(); } catch (e) {}
  try { if (id === 'programas' && typeof renderIntensivos === 'function') renderIntensivos(); } catch (e) {}
  try { if (id === 'login' && typeof _renderLoginPhrase === 'function') _renderLoginPhrase(); } catch (e) {}
  try { if (id === 'videos' && typeof _renderVideos === 'function') _renderVideos(); } catch (e) {}
}

// Frases suecas motivadoras del login (rotan cada día). Fáciles de entender.
const LOGIN_PHRASES = [
  { sv: 'Steg för steg.', es: 'Paso a paso.' },
  { sv: 'Du klarar det!', es: '¡Tú puedes!' },
  { sv: 'Öva lite varje dag.', es: 'Practica un poco cada día.' },
  { sv: 'Ge inte upp!', es: '¡No te rindas!' },
  { sv: 'Var inte rädd att prata.', es: 'No tengas miedo de hablar.' },
  { sv: 'Idag lär du dig något nytt.', es: 'Hoy aprendes algo nuevo.' },
  { sv: 'Sakta men säkert.', es: 'Despacio pero seguro.' },
  { sv: 'Fel hjälper dig att lära.', es: 'Equivocarse te ayuda a aprender.' },
  { sv: 'Ett ord i taget.', es: 'Una palabra a la vez.' },
  { sv: 'Din framtid talar svenska.', es: 'Tu futuro habla sueco.' },
  { sv: 'Fortsätt kämpa!', es: '¡Sigue adelante!' },
  { sv: 'Lycka till idag!', es: '¡Mucha suerte hoy!' },
  { sv: 'Varje dag blir du bättre.', es: 'Cada día eres mejor.' },
  { sv: 'Tro på dig själv.', es: 'Cree en ti.' },
  { sv: 'Du är starkare än du tror.', es: 'Eres más fuerte de lo que crees.' }
];
function _renderLoginPhrase() {
  const el1 = document.getElementById('login-phrase-sv'); if (!el1) return;
  const el2 = document.getElementById('login-phrase-es');
  const p = LOGIN_PHRASES[Math.floor(Date.now() / 86400000) % LOGIN_PHRASES.length]; // cambia cada día
  el1.textContent = '"' + p.sv + '"';
  if (el2) el2.textContent = p.es;
}
try { _renderLoginPhrase(); } catch (e) {}

// Ir a la landing y (opcional) desplazarse a una sección — usado por el menú desde otras páginas.
function landingGo(anchor) {
  showView('alumnos');
  if (anchor) { setTimeout(() => { const el = document.getElementById(anchor); if (el) el.scrollIntoView({ behavior: 'smooth' }); }, 80); }
}

// Reseñas en la página de Membresía (entre el texto y los precios). Reusa _landingReviews.
// Misma mecánica que el landing: 2 por página con flechas ‹ ›.
let _membresiaRevPage = 0;
let _membresiaRevTimer = null;
async function initMembresiaReviews() {
  if (!_landingReviews || !_landingReviews.length) {
    try { const { data } = await sb.from('reviews').select('*').eq('status', 'approved').order('created_at', { ascending: false }).limit(8); _landingReviews = data || []; } catch (e) {}
  }
  _membresiaRevPage = 0;
  _renderMembresiaReviews();
  // Carrusel automático: un testimonio a la vez, gira solo.
  if (_membresiaRevTimer) { clearInterval(_membresiaRevTimer); _membresiaRevTimer = null; }
  if ((_landingReviews || []).length > 1) {
    _membresiaRevTimer = setInterval(() => {
      const el = document.getElementById('membresia-reviews');
      // Solo rota si la página de Membresía está visible.
      if (el && el.offsetParent !== null) membresiaReviewsPage(1);
    }, 4000);
  }
}
function membresiaReviewsPage(dir) {
  const per = 1; const pages = Math.max(1, Math.ceil((_landingReviews || []).length / per));
  _membresiaRevPage = ((_membresiaRevPage + dir) % pages + pages) % pages;
  _renderMembresiaReviews();
}
function _renderMembresiaReviews() {
  const box = document.getElementById('membresia-reviews');
  if (!box) return;
  const wrap = document.getElementById('membresia-reviews-wrap');
  const nav = document.getElementById('membresia-reviews-nav');
  // Prioriza las reseñas con foto de perfil (avatar) al inicio; conserva el orden por fecha dentro de cada grupo.
  const sorted = (_landingReviews || []).map((r, i) => ({ r, i }))
    .sort((a, b) => ((b.r && b.r.avatar_url ? 1 : 0) - (a.r && a.r.avatar_url ? 1 : 0)) || (a.i - b.i))
    .map(x => x.r);
  const total = sorted.length;
  if (!total) { box.innerHTML = ''; if (wrap) wrap.style.display = 'none'; return; }
  if (wrap) wrap.style.display = '';
  const per = 1; const pages = Math.max(1, Math.ceil(total / per));
  if (_membresiaRevPage >= pages) _membresiaRevPage = 0;
  const slice = sorted.slice(_membresiaRevPage * per, _membresiaRevPage * per + per);
  box.innerHTML = slice.map(rv => `<div class="bg-white rounded-2xl p-4 shadow-sm border border-gray-100">
    <div class="flex items-center gap-2 mb-1.5">${(typeof reviewAvatarHtml === 'function') ? reviewAvatarHtml(rv, 'w-9 h-9 text-sm') : ''}<div class="min-w-0"><div class="font-bold text-gray-800 text-sm truncate">${escHtml(rv.name || '')}</div><div class="text-swe-yellow text-xs leading-none">${'★'.repeat(Math.max(1, Math.min(5, rv.rating || 5)))}</div></div></div>
    <p class="text-gray-600 text-sm leading-relaxed" style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${escHtml(rv.comment || '')}</p>
    <div class="text-[11px] text-gray-400 mt-1.5 font-medium">${(typeof fmtReviewDate === 'function') ? fmtReviewDate(rv.created_at) : ''}${(typeof reviewCountryLabel === 'function') ? reviewCountryLabel(rv) : ''}</div>
  </div>`).join('');
  const dots = document.getElementById('membresia-reviews-dots'); if (dots) dots.textContent = (_membresiaRevPage + 1) + ' / ' + pages;
  if (nav) { if (pages > 1) { nav.classList.remove('hidden'); nav.classList.add('flex'); } else { nav.classList.add('hidden'); nav.classList.remove('flex'); } }
}

// La barra inferior se ve en las secciones principales; se oculta durante actividades
// que requieren concentración (lecciones, quizzes, prueba de nivel, Tala, etc.).
const NAV_VIEWS = { home: 'home', aprender: 'aprender', miviaje: 'miviaje', progreso: 'progreso', menu: 'aprender', vocab: 'aprender' };
function _updateBottomNav(id) {
  const nav = document.getElementById('bottom-nav');
  if (!nav) return;
  const show = Object.prototype.hasOwnProperty.call(NAV_VIEWS, id);
  nav.classList.toggle('hidden', !show);
  if (show) {
    const active = NAV_VIEWS[id];
    document.querySelectorAll('#bottom-nav .nav-btn').forEach(b => {
      const on = b.getAttribute('data-nav') === active;
      b.classList.toggle('text-swe-blue', on);
      b.classList.toggle('font-bold', on);
      b.classList.toggle('bg-blue-50', on);
      b.classList.toggle('text-gray-400', !on);
    });
  }
}
// Navegación entre secciones principales.
function navGo(section) {
  if (section === 'home') { goHome(); return; }
  if (section === 'aprender') { if (!requireAccess()) return; stopSpeech(); showView('aprender'); renderDashboardProgress(); return; }
  if (section === 'miviaje') { if (!requireAccess()) return; stopSpeech(); showView('miviaje'); return; }
  if (section === 'progreso') { if (!requireAccess()) return; stopSpeech(); showView('progreso'); try { renderLogros(); } catch (e) {} return; }
}

// Modal genérico "próximamente".
function openComingSoon(icon, title, text, btn) {
  const set = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
  const iconEl = document.getElementById('coming-icon');
  if (iconEl) {
    if (icon && icon.indexOf('/') === 0) iconEl.innerHTML = `<img src="${icon}" class="w-20 h-20 rounded-full object-cover mx-auto" alt="" onerror="this.parentNode.textContent='👵'">`;
    else iconEl.textContent = icon || '🔜';
  }
  set('coming-title', title || 'Próximamente'); set('coming-text', text || 'Muy pronto disponible.');
  const b = document.getElementById('coming-btn'); if (b) b.textContent = btn || 'Entendido';
  const m = document.getElementById('coming-modal'); if (m) m.classList.remove('hidden');
}
function closeComingSoon() { const m = document.getElementById('coming-modal'); if (m) m.classList.add('hidden'); }

function goHome() {
  const session = getSession();
  if (!session) { showView('login'); return; }
  stopSpeech();
  state.level = null;
  showView('home');  renderHomeDashboard();
}

function goMenu() {
  stopSpeech();
  showView('menu');
  renderLevelMenu();
}

// Barra de progreso con relleno de color a medida.
function _colorBar(pct, color, h) {
  const w = Math.max(0, Math.min(100, Number(pct) || 0));
  return '<div class="w-full bg-gray-200 rounded-full overflow-hidden" style="height:' + (h || 8) + 'px"><div class="h-full rounded-full" style="width:' + w + '%;background:' + color + ';transition:width .4s ease"></div></div>';
}

// Pantalla de nivel rediseñada: cabecera + fila de categorías + tarjetas grandes + examen.
function renderLevelMenu() {
  const el = document.getElementById('level-menu-body');
  if (!el || typeof skillProgress !== 'function') return;
  const lv = (state && state.level) || 'A';
  const LBL = { A: 'Principiante', B: 'Básico', C: 'Intermedio', D: 'Avanzado' };
  const SUB = { A: 'Nybörjare — Grundläggande svenska', B: 'Grundläggande — Vardagssvenska', C: 'Medelnivå — Samhälle och arbete', D: 'Avancerad — Arbetsliv och samhälle' };
  const COL = { A: '#10B981', B: '#3B82F6', C: '#F59E0B', D: '#8B5CF6' };
  const col = COL[lv] || '#10B981';
  const ta = (moduleProgress('tala').byLevel[lv]) || { done: 0, total: 0, pct: 0 };
  const cats = [
    { label: 'Läsa', icon: '📖', desc: 'Comprende textos reales del día a día.', c: '#10B981', p: skillProgress('reading', lv), onclick: "selectMode('read')" },
    { label: 'Skriva', icon: '✍️', desc: 'Aprende a escribir como en Suecia.', c: '#8B5CF6', p: skillProgress('writing', lv), onclick: "selectMode('write')" },
    { label: 'Tala', icon: '🗣️', desc: 'Practica conversaciones reales.', c: '#F59E0B', p: ta, onclick: "showTala()" },
    { label: 'Vokabulär', icon: '📚', desc: 'Aprende las palabras que realmente usarás.', c: '#3B82F6', p: vocabProgress(lv), onclick: "showVocab('" + lv + "')" }
  ];
  let d = 0, t = 0; cats.forEach(c => { d += c.p.done; t += c.p.total; });
  const overall = pctClamp(d, t);
  const doneCats = cats.filter(c => c.p.total > 0 && c.p.done >= c.p.total).length;
  const examOpen = doneCats >= cats.length && cats.length > 0;
  const catChip = (icon, label, color, valueHtml, isLast) => `<div class="flex flex-col items-center gap-1.5 flex-1 px-0.5 ${isLast ? '' : 'border-r border-gray-100'}">
      <div class="w-11 h-11 rounded-2xl flex items-center justify-center text-xl shadow-sm" style="background:linear-gradient(135deg, ${color}30, ${color}1a)">${icon}</div>
      <span class="text-[11px] font-bold text-gray-600">${label}</span>${valueHtml}</div>`;
  const bigCard = c => `<button onclick="${c.onclick}" class="w-full flex items-center gap-4 rounded-2xl p-4 shadow-sm border hover:shadow-md transition-all text-left" style="background:${c.c}14; border-color:${c.c}33">
      <span class="w-14 h-14 rounded-2xl flex items-center justify-center text-2xl flex-shrink-0" style="background:${c.c}2e">${c.icon}</span>
      <div class="flex-1 min-w-0"><div class="font-black text-gray-800">${c.label}</div><div class="text-xs text-gray-500 mb-1.5">${c.desc}</div>
        <div class="flex items-center gap-2"><div class="flex-1">${_colorBar(c.p.pct, c.c, 8)}</div><span class="text-xs font-black" style="color:${c.c}">${fmtPct(c.p.pct)}</span></div></div>
      <span class="text-gray-300 text-lg flex-shrink-0">›</span></button>`;
  const ex = (typeof examStatus === 'function') ? examStatus(lv) : { medal: false, passes: 0, required: 4, locked: false, isAdmin: false, nextAt: null, bestScore: 0 };
  const canAttempt = ex.isAdmin || (!ex.medal && !ex.locked);   // disponible (no depende de completar categorías)
  const examInfo = "openExamInfo('" + lv + "')";
  el.innerHTML = `
    <div class="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 mb-4 flex items-start gap-4">
      <div class="w-16 h-16 rounded-2xl flex items-center justify-center text-white text-3xl font-black flex-shrink-0 shadow" style="background:${col}">${lv}</div>
      <div class="flex-1 min-w-0">
        <div class="text-2xl font-black text-gray-800 leading-tight">${LBL[lv]}</div>
        <div class="text-sm font-bold" style="color:${col}">🏅 Medalla SFI ${lv}</div>
        <div class="text-xs text-gray-400 mb-2">${SUB[lv]}</div>
        <div class="flex items-center gap-2"><div class="flex-1">${progressBar(overall, lv)}</div><span class="text-sm font-black" style="color:${col}">${fmtPct(overall)}</span></div>
      </div>
    </div>
    <div class="bg-white rounded-2xl shadow-sm border border-gray-100 p-4 mb-4 flex items-start justify-between">
      ${cats.map(c => catChip(c.icon, c.label, c.c, `<span class="text-[11px] font-black" style="color:${c.c}">${fmtPct(c.p.pct)}</span>`, false)).join('')}
      ${catChip('🏆', 'Examen', '#F59E0B', `<span class="text-[11px] font-black ${ex.medal ? 'text-green-600' : 'text-gray-400'}">${ex.medal ? '🏅' : (canAttempt ? 'Abierto' : 'Pendiente')}</span>`, true)}
    </div>
    <div class="space-y-3 mb-4">${cats.map(bigCard).join('')}</div>
    <div class="rounded-2xl p-4 mb-3 border-2" style="border-color:#FDE68A; background:#FFFBEB;">
      <div class="flex items-center gap-4">
        <span class="w-14 h-14 rounded-2xl flex items-center justify-center text-2xl flex-shrink-0 bg-amber-100">🏆</span>
        <div class="flex-1 min-w-0"><div class="font-black text-gray-800">Examen Final SFI ${lv}</div><div class="text-xs text-gray-500">Demuestra tus conocimientos y consigue la Medalla SFI ${lv}. <button onclick="${examInfo}" class="text-swe-blue font-semibold underline">ℹ️ Información</button></div></div>
        <span class="text-2xl">${ex.medal ? '🏅' : (canAttempt ? '🔓' : '🔒')}</span>
      </div>
      ${ex.medal
        ? `<div class="mt-3 text-center bg-green-50 text-green-700 font-bold rounded-xl px-3 py-2 text-sm">🏅 Medalla SFI ${lv} conseguida (mejor: ${fmtPct(ex.bestScore)})</div>`
        : `<div class="mt-3 flex items-center justify-between bg-white/70 rounded-xl px-3 py-2">
             <span class="text-xs text-amber-700 font-semibold">${ex.locked ? 'Bloqueado. Próximo intento: ' + _fmtDate(ex.nextAt) : 'Aprueba ' + ex.required + ' exámenes para la medalla.'}</span>
             <span class="text-xs font-black text-amber-600 whitespace-nowrap">${ex.passes} de ${ex.required} aprobados</span>
           </div>`}
      <button onclick="${ex.medal ? examInfo : (canAttempt ? "startExam('" + lv + "')" : examInfo)}" class="w-full mt-3 py-2.5 rounded-xl font-bold text-sm ${(canAttempt && !ex.medal) ? 'bg-amber-500 text-white hover:bg-amber-600' : 'bg-gray-200 text-gray-600'}">${ex.medal ? '🏅 Medalla conseguida' : (canAttempt ? (ex.passes > 0 ? '🏆 Siguiente examen (35 min)' : '🏆 Presentar examen (35 min)') : 'ℹ️ Cómo funciona')}</button>
    </div>
    <div class="flex items-center gap-3 bg-blue-50 rounded-2xl p-4"><span class="text-2xl">⭐</span><div class="text-xs text-gray-600">Practica Läsa, Skriva, Tala y Vokabulär, y aprueba el <strong>Examen Final ${ex.required} veces</strong> para conseguir tu <strong>Medalla SFI ${lv}</strong>.</div></div>`;
}

/* ═══════════════════════════════════════════════════════════════════
   TALA — Conversaciones interactivas (ordenar palabras tocando)
   Desbloqueo por nivel: hay que completar TODAS las situaciones de un
   nivel para abrir el siguiente (A → B → C → D).
   Progreso en Supabase (tabla tala_progress): 1 fila por alumno+situación.
   ═══════════════════════════════════════════════════════════════════ */
let talaState = null;
let talaProgressMap = {};
const TALA_LEVELS = ['A', 'B', 'C', 'D'];

async function loadTalaProgress() {
  talaProgressMap = {};
  const s = window._sbSession; if (!s?.id) return;
  try {
    const { data } = await sb.from('tala_progress').select('*').eq('user_id', s.id);
    (data || []).forEach(r => { talaProgressMap[r.situation_id] = r; });
  } catch (e) {}
}
async function saveTalaProgress(situationId, fields) {
  talaProgressMap[situationId] = { ...(talaProgressMap[situationId] || {}), situation_id: situationId, ...fields };
  const s = window._sbSession; if (!s?.id) return;
  const row = { user_id: s.id, situation_id: situationId, updated_at: new Date().toISOString(), ...fields };
  try { await sb.from('tala_progress').upsert(row, { onConflict: 'user_id,situation_id' }); } catch (e) {}
}

// Estado de desbloqueo: un nivel se abre solo si TODOS los del nivel anterior están completos.
function talaLevelStatus() {
  const sits = window.TALA_SITUATIONS || [];
  const byLevel = { A: [], B: [], C: [], D: [] };
  sits.forEach(s => { if (byLevel[s.level]) byLevel[s.level].push(s); });
  const levelDone = lv => byLevel[lv].length > 0 && byLevel[lv].every(s => talaProgressMap[s.id]?.completed);
  // Disponibilidad = nivel asignado por la prueba ∪ progresión (completar el nivel anterior).
  // Un alumno asignado a SFI C entra directo a C; A y B quedan de repaso; D bloqueado hasta completar C.
  const assignedIdx = (typeof assignedLevel === 'function') ? TALA_LEVELS.indexOf(assignedLevel()) : 0;
  let progIdx = 0;
  for (let i = 0; i < TALA_LEVELS.length; i++) { if (levelDone(TALA_LEVELS[i])) progIdx = i + 1; else break; }
  const maxIdx = Math.max(assignedIdx < 0 ? 0 : assignedIdx, Math.min(progIdx, TALA_LEVELS.length - 1));
  const unlocked = {};
  TALA_LEVELS.forEach((lv, i) => { unlocked[lv] = i <= maxIdx; });
  return { byLevel, unlocked, levelDone };
}

// ¿Situación desbloqueada? (nivel disponible + secuencial dentro del nivel)
function talaSituationUnlocked(sit) {
  const { unlocked, byLevel } = talaLevelStatus();
  if (!unlocked[sit.level]) return false;
  const arr = byLevel[sit.level] || [];
  const idx = arr.findIndex(s => s.id === sit.id);
  if (idx <= 0) return true;                     // primera del nivel siempre abierta
  return !!(talaProgressMap[arr[idx - 1].id] && talaProgressMap[arr[idx - 1].id].completed);
}

// Se abre DENTRO del nivel elegido (state.level) → muestra SOLO las situaciones de ese nivel.
async function showTala() {
  if (!requireAccess()) return;
  stopSpeech();
  const lvl = (state && state.level) || 'A';
  showView('tala');
  await loadTalaProgress();
  renderTalaList(lvl);
}

function talaLevelName(lv) {
  const L = (typeof LEVEL_LABEL !== 'undefined' && LEVEL_LABEL[lv]) ? LEVEL_LABEL[lv] : lv;
  return `${L} (SFI ${lv})`;
}

function renderTalaList(lvl) {
  const list = document.getElementById('tala-list');
  if (!list) return;
  lvl = lvl || (state && state.level) || 'A';
  const { byLevel, unlocked } = talaLevelStatus();
  const sits = byLevel[lvl] || [];
  // Subtítulo del encabezado con el nivel actual
  const sub = document.getElementById('tala-sub');
  if (sub) sub.textContent = `${talaLevelName(lvl)} · arma frases tocando las palabras`;

  if (!sits.length) { list.innerHTML = '<div class="text-center text-gray-400 text-sm py-8">Aún no hay conversaciones para este nivel.</div>'; return; }

  const open = unlocked[lvl];
  const doneCount = sits.filter(s => talaProgressMap[s.id]?.completed).length;
  let html = `<div class="flex items-center justify-between mb-1">
      <div class="font-black text-gray-700">${talaLevelName(lvl)} <span class="text-xs font-semibold text-gray-400">· ${doneCount}/${sits.length} completadas</span></div>
    </div>`;

  if (!open) {
    const idx = TALA_LEVELS.indexOf(lvl);
    const prev = talaLevelName(TALA_LEVELS[idx - 1]);
    html += `<div class="bg-amber-50 border border-amber-200 rounded-2xl p-4 mb-3 text-sm text-amber-800 font-semibold">
      🔒 Desbloquea <strong>${prev}</strong> para poder seguir aquí.
      <div class="text-xs font-normal text-amber-600 mt-1">Completa todas las situaciones de ${prev} y este nivel se abrirá.</div>
    </div>`;
  }

  let prevCompleted = true; // la primera situación del nivel abierto siempre está disponible
  html += '<div class="space-y-2">' + sits.map((sit, idx) => {
    const prog = talaProgressMap[sit.id] || {};
    const done = !!prog.completed;
    const totalSteps = (sit.steps || []).length;
    const inProgress = !done && prog && prog.current_step > 0 && prog.current_step < totalSteps;
    const sitUnlocked = open && (idx === 0 || prevCompleted);
    prevCompleted = done; // la siguiente depende de que ÉSTA esté completa

    // Estado visual + acción
    let right, cardCls, iconCls = '', clickable = sitUnlocked, sub = sit.context;
    if (!open) {
      right = ''; cardCls = 'bg-gray-50 border-gray-100 opacity-50'; iconCls = 'grayscale'; clickable = false;
    } else if (done) {
      right = `<span class="text-[10px] bg-green-100 text-green-700 px-2 py-0.5 rounded-full font-bold">✓ Completada · ${prog.best_score || 0}%</span><span class="text-gray-300 ml-1">↻</span>`;
      cardCls = 'bg-white border-green-200 hover:border-green-400';
    } else if (inProgress) {
      right = `<span class="text-[10px] bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full font-bold">▷ Continuar · paso ${prog.current_step + 1}/${totalSteps}</span>`;
      cardCls = 'bg-white border-amber-200 hover:border-amber-400';
    } else if (sitUnlocked) {
      right = `<span class="text-[10px] bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full font-bold">Comenzar</span><span class="text-gray-300 ml-1">›</span>`;
      cardCls = 'bg-white border-blue-200 hover:border-blue-400';
    } else {
      right = '<span class="text-gray-400 text-lg">🔒</span>';
      cardCls = 'bg-gray-50 border-gray-100 opacity-60'; iconCls = 'grayscale'; clickable = false;
      sub = 'Completa la situación anterior para desbloquearla';
    }
    return `<button ${clickable ? `onclick="startTalaSituation('${sit.id}')"` : 'disabled'}
      class="w-full flex items-center gap-3 rounded-2xl p-4 shadow-sm border-2 text-left transition-colors ${cardCls}">
      <span class="text-2xl flex-shrink-0 ${iconCls}">${sit.icon}</span>
      <div class="flex-1 min-w-0">
        <div class="font-bold text-gray-800">${sit.title}</div>
        <div class="text-xs text-gray-500">${sub}</div>
      </div>
      <div class="flex items-center gap-1 flex-shrink-0">${right}</div>
    </button>`;
  }).join('') + '</div>';
  list.innerHTML = html;
}

function startTalaSituation(id) {
  const sit = (window.TALA_SITUATIONS || []).find(s => s.id === id);
  if (!sit || !sit.steps || !sit.steps.length) return;
  if (!talaSituationUnlocked(sit)) { showToast('Completa la situación anterior primero 🔒', 'info'); return; }
  // Reanudar donde quedó si estaba en progreso (no completada)
  const prog = talaProgressMap[sit.id] || {};
  const resumeStep = (!prog.completed && prog.current_step > 0 && prog.current_step < sit.steps.length) ? prog.current_step : 0;
  talaState = { sit, stepIdx: resumeStep, bank: [], built: [], answered: false, stepWrong: false, stepHint: false, firstTry: 0, errors: 0, hints: 0 };
  showView('tala-play');
  document.getElementById('tp-title').textContent = `${sit.icon} ${sit.title}`;
  document.getElementById('tp-level').textContent = sit.level;
  renderTalaStep();
}

function renderTalaStep() {
  const st = talaState; if (!st) return;
  const step = st.sit.steps[st.stepIdx];
  const total = st.sit.steps.length;
  const showEs = st.sit.level === 'A' || st.sit.level === 'B';
  st.answered = false; st.stepWrong = false; st.stepHint = false; st.built = [];
  document.getElementById('tp-bar').style.width = Math.round((st.stepIdx / total) * 100) + '%';
  document.getElementById('tp-num').textContent = `${st.stepIdx + 1} / ${total}`;
  document.getElementById('tp-npc').textContent = step.npc;
  const npcEs = document.getElementById('tp-npc-es');
  npcEs.textContent = showEs ? step.npcEs : '';
  npcEs.style.display = showEs ? '' : 'none';
  document.getElementById('tp-consigna').innerHTML = showEs
    ? `Traduce y ordena: <span class="font-semibold text-gray-700">${step.answerEs}</span>`
    : 'Ordna orden och svara på svenska 👇';
  const words = [...step.answer, ...(step.distractors || [])];
  for (let i = words.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [words[i], words[j]] = [words[j], words[i]]; }
  st.bank = words.map((w, i) => ({ w, id: i }));
  document.getElementById('tp-feedback').classList.add('hidden');
  document.getElementById('tp-check').classList.remove('hidden');
  document.getElementById('tp-continue').classList.add('hidden');
  document.getElementById('tp-check').disabled = true;
  renderTalaUI();
}

function renderTalaUI() {
  const st = talaState; if (!st) return;
  const ans = document.getElementById('tp-answer');
  const bank = document.getElementById('tp-bank');
  ans.innerHTML = st.built.length
    ? st.built.map((bi, pos) => `<button onclick="talaRemove(${pos})" class="bg-swe-blue text-white px-3 py-2 rounded-xl text-sm font-semibold shadow-sm">${st.bank[bi].w}</button>`).join('')
    : '<span class="text-gray-300 text-sm">Toca las palabras para armar tu respuesta…</span>';
  bank.innerHTML = st.bank.map((it, i) => st.built.includes(i)
    ? `<span class="px-3 py-2 rounded-xl text-sm bg-gray-100 text-transparent select-none">${it.w}</span>`
    : `<button onclick="talaPick(${i})" class="px-3 py-2 rounded-xl text-sm font-semibold bg-white border-2 border-gray-200 text-gray-700 hover:border-swe-blue shadow-sm">${it.w}</button>`
  ).join('');
  document.getElementById('tp-check').disabled = st.built.length === 0 || st.answered;
}

function talaPick(i) { const st = talaState; if (!st || st.answered || st.built.includes(i)) return; st.built.push(i); renderTalaUI(); }
function talaRemove(pos) { const st = talaState; if (!st || st.answered) return; st.built.splice(pos, 1); renderTalaUI(); }
function talaUndo() { const st = talaState; if (!st || st.answered) return; st.built.pop(); renderTalaUI(); }
function talaReset() { const st = talaState; if (!st || st.answered) return; st.built = []; renderTalaUI(); }

function talaHint() {
  const st = talaState; if (!st || st.answered) return;
  const step = st.sit.steps[st.stepIdx];
  if (!st.stepHint) { st.stepHint = true; st.hints++; }
  const fb = document.getElementById('tp-feedback');
  fb.className = 'rounded-2xl p-4 mb-3 text-sm bg-amber-50 border border-amber-200 text-amber-800';
  fb.innerHTML = `💡 ${step.hint || 'Piensa en el orden Sujeto + Verbo.'}`;
  fb.classList.remove('hidden');
}

function _talaMistake(step, sit) {
  const correct = step.answer.join(' ');
  const opts = [correct];
  let tries = 0;
  while (opts.length < 4 && tries < 40) {
    tries++;
    const sh = [...step.answer].sort(() => Math.random() - 0.5).join(' ');
    if (!opts.includes(sh)) opts.push(sh);
  }
  const shuffled = opts.map((o, i) => ({ o, c: i === 0 })).sort(() => Math.random() - 0.5);
  return {
    text: `🗣️ Tala — ${sit.title}: di en sueco "${step.answerEs || correct}"`,
    options: shuffled.map(x => x.o),
    correct: shuffled.findIndex(x => x.c),
    explanation: (step.explain || '') + `  ✅ ${correct}`
  };
}

function talaCheck() {
  const st = talaState; if (!st || st.answered || !st.built.length) return;
  const step = st.sit.steps[st.stepIdx];
  const showEs = st.sit.level === 'A' || st.sit.level === 'B';
  const built = st.built.map(i => st.bank[i].w).join(' ');
  const fb = document.getElementById('tp-feedback');
  if (built === step.answer.join(' ')) {
    st.answered = true;
    if (!st.stepWrong && !st.stepHint) st.firstTry++;
    fb.className = 'rounded-2xl p-4 mb-3 text-sm bg-green-50 border border-green-200 text-green-800';
    fb.innerHTML = `✅ <strong>¡Correcto!</strong> ${step.answer.join(' ')}` + (showEs ? `<div class="text-green-600 text-xs mt-1">${step.answerEs}</div>` : '');
    fb.classList.remove('hidden');
    document.getElementById('tp-check').classList.add('hidden');
    document.getElementById('tp-continue').classList.remove('hidden');
    renderTalaUI();
  } else {
    if (!st.stepWrong) { st.stepWrong = true; st.errors++; try { addMistake(_talaMistake(step, st.sit)); } catch (e) {} }
    fb.className = 'rounded-2xl p-4 mb-3 text-sm bg-red-50 border border-red-200 text-red-800';
    fb.innerHTML = `❌ Casi. La forma correcta es:<div class="font-bold text-red-900 mt-1">${step.answer.join(' ')}</div><div class="text-red-600 text-xs mt-1">${step.explain || ''}</div><div class="text-gray-500 text-xs mt-1">Inténtalo de nuevo 👇</div>`;
    fb.classList.remove('hidden');
    st.built = [];
    renderTalaUI();
  }
}

function talaNext() {
  const st = talaState; if (!st) return;
  st.stepIdx++;
  if (st.stepIdx >= st.sit.steps.length) { finishTala(); return; }
  // Guarda "en progreso" (paso actual) para poder Continuar después.
  try { saveTalaProgress(st.sit.id, { current_step: st.stepIdx }); } catch (e) {}
  renderTalaStep();
}

async function finishTala() {
  const st = talaState; if (!st) return;
  const total = st.sit.steps.length;
  const score = Math.round((st.firstTry / total) * 100);
  const prev = talaProgressMap[st.sit.id] || {};
  const best = Math.max(prev.best_score || 0, score);
  await saveTalaProgress(st.sit.id, {
    current_step: total,
    completed: true,
    correct_answers: st.firstTry,
    error_count: (prev.error_count || 0) + st.errors,
    attempts_count: (prev.attempts_count || 0) + 1,
    hints_used: (prev.hints_used || 0) + st.hints,
    best_score: best,
    completed_at: new Date().toISOString()
  });
  showView('tala-result');
  document.getElementById('tr-score').textContent = score + '%';
  document.getElementById('tr-ok').textContent = st.firstTry;
  document.getElementById('tr-err').textContent = st.errors;
  document.getElementById('tr-hints').textContent = st.hints;
  const msg = score >= 90 ? '¡Excelente! Hablaste como un local 🇸🇪'
    : score >= 60 ? '¡Muy bien! Cada conversación te suelta más 💪'
    : '¡Buen intento! Repite para afianzarlo 🌱';
  document.getElementById('tr-msg').textContent = msg;
}

function talaRetry() { if (talaState) startTalaSituation(talaState.sit.id); }
function talaExit() { showTala(); }

/* ═══════════════════════════════════════════════════════════════════
   VOKABULÄR — motor de ejercicios (palabras y verbos por nivel)
   Progreso en Supabase (vocabulary_progress): 1 fila por alumno+elemento.
   Dominado = 3 aciertos en sesiones distintas. El % se calcula solo.
   ═══════════════════════════════════════════════════════════════════ */
let _vocabLevel = 'A';
let vocabState = null;
function _vShuffle(a) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function _vPick(a) { return a[Math.floor(Math.random() * a.length)]; }
function _vocabPool(level, cat) { return (window.VOCAB || []).filter(it => it.lvl === level && it.active !== false && (cat === 'all' || !cat || it.cat === cat)); }

async function showVocab(level) {
  if (!requireAccess()) return;
  stopSpeech();
  _vocabLevel = level || (state && state.level) || 'A';
  showView('vocab');
  renderVocabHome();
  try { await loadVocabProgress(); } catch (e) {}
  renderVocabHome();
}
function renderVocabHome() {
  const lv = _vocabLevel;
  const set = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
  const setBar = (id, pct) => { const e = document.getElementById(id); if (e && typeof progressBar === 'function') e.innerHTML = progressBar(pct, lv); };
  set('vocab-title', `📚 Vokabulär — SFI ${lv}`);
  const tot = vocabProgress(lv), w = vocabProgress(lv, 'word'), v = vocabProgress(lv, 'verb');
  set('vocab-total-pct', fmtPct(tot.pct)); set('vocab-total-count', `${tot.done} de ${tot.total} completadas`); setBar('vocab-total-bar', tot.pct);
  set('vocab-pct-word', fmtPct(w.pct)); set('vocab-count-word', `${w.done} de ${w.total}`); setBar('vocab-bar-word', w.pct);
  set('vocab-pct-verb', fmtPct(v.pct)); set('vocab-count-verb', `${v.done} de ${v.total}`); setBar('vocab-bar-verb', v.pct);
}

function startVocabSession(level, cat) {
  if (!requireAccess()) return;
  level = level || _vocabLevel; _vocabLevel = level; cat = cat || 'all';
  const pool = _vocabPool(level, cat);
  if (!pool.length) { showToast('Aún no hay contenido para este nivel', 'info'); return; }
  // Priorizar no dominados, luego repaso; todo aleatorio.
  const notM = _vShuffle(pool.filter(it => !isCompleted('vocabulary', it.id)));
  const mast = _vShuffle(pool.filter(it => isCompleted('vocabulary', it.id)));
  const items = notM.concat(mast).slice(0, Math.min(10, pool.length));
  vocabState = { level, cat, items, i: 0, correct: 0, wrong: 0, newMastered: 0, credited: {}, answered: false, sel: null, q: null };
  showView('vocab-quiz');
  document.getElementById('vq-level').textContent = 'SFI ' + level;
  renderVocabQuestion();
}

function _vf(it, field) { return field === 'es' ? it.es : field === 'sv' ? it.sv : field === 'pret' ? it.pret : field === 'pres' ? it.pres : ''; }
function _vDistractors(pool, item, field, n) {
  const out = [], used = { [_vf(item, field)]: 1 };
  for (const c of _vShuffle(pool.filter(x => x.id !== item.id))) {
    const val = _vf(c, field);
    if (val && !used[val]) { used[val] = 1; out.push(val); if (out.length >= n) break; }
  }
  return out;
}
function buildVocabQuestion(item, pool) {
  const isVerb = item.cat === 'verb';
  const swedish = item.lvl === 'C' || item.lvl === 'D';   // C/D: todo en sueco
  let text, answer, field, type;
  if (swedish) {
    const clozeV = item.ex && item.pres && item.ex.indexOf(item.pres) >= 0;
    const clozeW = item.ex && item.sv && item.ex.indexOf(item.sv) >= 0;
    if (isVerb) type = _vPick(clozeV ? ['clozeV', 'past'] : ['past']);
    else type = clozeW ? 'clozeW' : 'defSv';
    if (type === 'clozeV') { text = 'Fyll i luckan:\n' + item.ex.replace(item.pres, '_____'); answer = item.pres; field = 'pres'; }
    else if (type === 'past') { text = `Vad är preteritum (dåtid) av "${item.sv}"?`; answer = item.pret; field = 'pret'; }
    else if (type === 'clozeW') { text = 'Fyll i luckan:\n' + item.ex.replace(item.sv, '_____'); answer = item.sv; field = 'sv'; }
    else { text = `Vilket ord betyder "${item.es}"?`; answer = item.sv; field = 'sv'; }
  } else {
    type = isVerb ? _vPick(['es2sv', 'past', 'present']) : _vPick(['sv2es', 'es2sv']);
    if (type === 'sv2es') { text = `¿Qué significa "${item.sv}"?`; answer = item.es; field = 'es'; }
    else if (type === 'es2sv') { text = `¿Cómo se dice "${item.es}" en sueco?`; answer = item.sv; field = 'sv'; }
    else if (type === 'past') { text = `¿Cuál es el pasado (preteritum) de "${item.sv}"?`; answer = item.pret; field = 'pret'; }
    else {
      if (item.ex && item.pres && item.ex.indexOf(item.pres) >= 0) { text = 'Completa la oración:\n' + item.ex.replace(item.pres, '_____'); answer = item.pres; field = 'pres'; }
      else { text = `¿Cuál es el presente de "${item.sv}"?`; answer = item.pres; field = 'pres'; }
    }
  }
  let options = [answer, ..._vDistractors(pool, item, field, 3)];
  while (options.length < 4) options.push('—');
  options = _vShuffle(options.slice(0, 4));
  if (options.indexOf(answer) < 0) options[0] = answer;
  return { text, options, correct: options.indexOf(answer), item, type };
}

function renderVocabQuestion() {
  const st = vocabState; if (!st) return;
  const item = st.items[st.i];
  st.q = buildVocabQuestion(item, _vocabPool(st.level, st.cat));
  st.answered = false; st.sel = null;
  const total = st.items.length;
  document.getElementById('vq-bar').style.width = Math.round(st.i / total * 100) + '%';
  document.getElementById('vq-num').textContent = `${st.i + 1} / ${total}`;
  document.getElementById('vq-cat').textContent = item.cat === 'verb' ? 'Verbos' : 'Palabras';
  document.getElementById('vq-question').textContent = st.q.text;
  document.getElementById('vq-options').innerHTML = st.q.options.map((o, i) =>
    `<button id="vo-${i}" onclick="vocabPick(${i})" class="w-full text-left rounded-2xl border-2 border-gray-200 bg-white px-4 py-3 font-semibold text-gray-800 hover:border-swe-blue transition-colors" style="min-height:52px; font-size:18px;">${o}</button>`).join('');
  document.getElementById('vq-feedback').classList.add('hidden');
  const chk = document.getElementById('vq-check'); chk.classList.remove('hidden'); chk.disabled = true;
  document.getElementById('vq-next').classList.add('hidden');
}
function vocabPick(i) {
  const st = vocabState; if (!st || st.answered) return;
  st.sel = i;
  document.querySelectorAll('#vq-options button').forEach((b, idx) => { b.classList.toggle('border-swe-blue', idx === i); b.classList.toggle('bg-blue-50', idx === i); });
  document.getElementById('vq-check').disabled = false;
}
function _vocabForms(item) {
  if (item.cat === 'verb') return `<div class="text-sm text-gray-500 mt-1">${item.inf} · ${item.pres} · ${item.pret} · ${item.sup}</div>`;
  if (item.g) return `<div class="text-sm text-gray-500 mt-1">${item.g} ${item.sv} · ${item.def}${item.pl ? ' · ' + item.pl : ''}</div>`;
  return '';
}
function _vocabMistake(item, q) {
  return { text: `📚 Vokabulär: ${q.text}`, options: q.options, correct: q.correct, explanation: `${item.sv} = ${item.es}. ${item.ex} — ${item.exEs}` };
}
function vocabCheck() {
  const st = vocabState; if (!st || st.answered || st.sel == null) return;
  st.answered = true;
  const q = st.q, item = q.item, ok = st.sel === q.correct;
  document.querySelectorAll('#vq-options button').forEach((b, idx) => {
    b.disabled = true;
    if (idx === q.correct) { b.classList.add('border-green-500', 'bg-green-50'); b.innerHTML = '✓ ' + b.innerHTML; }
    else if (idx === st.sel) { b.classList.add('border-red-500', 'bg-red-50'); b.innerHTML = '✗ ' + b.innerHTML; }
  });
  const fb = document.getElementById('vq-feedback');
  const forms = _vocabForms(item);
  if (ok) {
    st.correct++;
    fb.className = 'rounded-2xl p-4 mb-4 bg-green-50 border border-green-200 text-green-800';
    fb.innerHTML = `<strong>¡Correcto!</strong> ${item.sv} = ${item.es}<div class="mt-1">${item.ex} — <span class="text-green-600">${item.exEs}</span></div>${forms}`;
  } else {
    st.wrong++;
    fb.className = 'rounded-2xl p-4 mb-4 bg-red-50 border border-red-200 text-red-800';
    fb.innerHTML = `<strong>Respuesta incorrecta.</strong> La correcta es <strong>${q.options[q.correct]}</strong>.<div class="mt-1">${item.sv} = ${item.es}. ${item.ex} — ${item.exEs}</div>${forms}${item.note ? `<div class="text-sm mt-1">💡 ${item.note}</div>` : ''}`;
    try { addMistake(_vocabMistake(item, q)); } catch (e) {}
  }
  _vocabRecord(item, ok);
  fb.classList.remove('hidden');
  document.getElementById('vq-check').classList.add('hidden');
  const nx = document.getElementById('vq-next'); nx.classList.remove('hidden');
  nx.textContent = (st.i >= st.items.length - 1) ? 'Ver resultado 🎉' : 'Siguiente →';
}
async function _vocabRecord(item, correct) {
  const st = vocabState;
  const prev = vocabProgressMap[item.id] || { correct_count: 0, incorrect_count: 0, successful_sessions: 0, status: 'learning' };
  const row = { correct_count: prev.correct_count || 0, incorrect_count: prev.incorrect_count || 0, successful_sessions: prev.successful_sessions || 0, status: prev.status || 'learning' };
  if (correct) {
    row.correct_count++;
    if (!st.credited[item.id]) { st.credited[item.id] = true; row.successful_sessions++; }   // máx +1 por sesión
    const was = row.status === 'mastered';
    if (row.successful_sessions >= 3) { row.status = 'mastered'; if (!was) st.newMastered++; }
  } else {
    row.incorrect_count++;
    if (row.status === 'mastered') row.status = 'learning';   // dominada que falla → learning
  }
  row.updated_at = new Date().toISOString();
  vocabProgressMap[item.id] = { ...prev, vocabulary_id: item.id, ...row };
  const s = window._sbSession;
  if (!s || !s.id || typeof sb === 'undefined') return;
  try { await sb.from('vocabulary_progress').upsert({ user_id: s.id, vocabulary_id: item.id, ...row }, { onConflict: 'user_id,vocabulary_id' }); } catch (e) {}
}
function vocabNext() {
  const st = vocabState; if (!st) return;
  st.i++;
  if (st.i >= st.items.length) { finishVocabSession(); return; }
  renderVocabQuestion();
}
function finishVocabSession() {
  const st = vocabState; if (!st) return;
  const total = st.correct + st.wrong;
  const pct = total ? Math.round(st.correct / total * 100) : 0;
  showView('vocab-result');
  document.getElementById('vr-pct').textContent = fmtPct(pct);
  document.getElementById('vr-ok').textContent = st.correct;
  document.getElementById('vr-bad').textContent = st.wrong;
  document.getElementById('vr-new').textContent = st.newMastered;
}
function vocabExit() { showVocab(_vocabLevel); }
function vocabRetry() { startVocabSession(_vocabLevel, vocabState ? vocabState.cat : 'all'); }

/* ═══════════════════════════════════════════════════════════════════
   EXAMEN FINAL por nivel — 35 min, 80 % para la Medalla, preguntas al azar.
   Reintento cada 7 días (el administrador no tiene ese límite).
   ═══════════════════════════════════════════════════════════════════ */
let examState = null;
function _fmtDate(d) { try { return new Date(d).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' }); } catch (e) { return ''; } }

function openExamInfo(lv) {
  const req = (typeof EXAM_REQUIRED !== 'undefined' && EXAM_REQUIRED[lv]) ? EXAM_REQUIRED[lv] : 4;
  const lines = [
    'Debes <strong>aprobar el examen ' + req + ' veces</strong> (cada vez con preguntas diferentes) para conseguir la <strong>Medalla SFI ' + lv + '</strong>.',
    'Cada examen se aprueba con al menos <strong>80 %</strong>.',
    'Tienes <strong>35 minutos</strong> por examen.',
    'Si <strong>apruebas</strong>, puedes continuar de inmediato con el siguiente intento.',
    'Si <strong>no apruebas</strong>, podrás volver a intentarlo dentro de <strong>7 días</strong>.',
    'Cada intento usa <strong>preguntas al azar</strong>, así no te memorizas el examen.'
  ];
  const ic = document.getElementById('coming-icon'); if (ic) ic.textContent = '🏆';
  const t = document.getElementById('coming-title'); if (t) t.textContent = '¿Cómo funciona el Examen Final?';
  const tx = document.getElementById('coming-text');
  if (tx) tx.innerHTML = '<ul style="text-align:left;list-style:none;padding:0;margin:0;">' + lines.map(l => '<li style="display:flex;gap:8px;margin-bottom:10px;"><span style="color:#006AA7;font-weight:900;">•</span><span>' + l + '</span></li>').join('') + '</ul><p style="margin-top:12px;font-size:12px;color:#9ca3af;line-height:1.5;">La Medalla SFI ' + lv + ' es un reconocimiento interno de Sueco con Sophie y no constituye una certificación oficial.</p>';
  const b = document.getElementById('coming-btn'); if (b) b.textContent = 'Entendido';
  const m = document.getElementById('coming-modal'); if (m) m.classList.remove('hidden');
}

function buildExamPool(level) {
  const pool = [];
  try { ((DB[level] && DB[level].test) || []).forEach(q => { if (q.options && q.correct != null) pool.push({ text: q.text, options: q.options.slice(), correct: q.correct }); }); } catch (e) {}
  try { ((typeof GRAMMAR_DATA !== 'undefined' && GRAMMAR_DATA.topics) || []).filter(t => t.level === level).forEach(t => (t.questions || []).forEach(q => { if (q.options && q.correct != null) pool.push({ text: q.text, options: q.options.slice(), correct: q.correct }); })); } catch (e) {}
  try { const vl = (window.VOCAB || []).filter(v => v.lvl === level); vl.forEach(v => { const q = buildVocabQuestion(v, vl); if (q && q.options) pool.push({ text: q.text.replace(/\n/g, ' '), options: q.options, correct: q.correct }); }); } catch (e) {}
  return pool;
}

function startExam(level) {
  if (!requireAccess()) return;
  const st = examStatus(level);
  if (st.locked) { showToast('Examen bloqueado. Próximo intento: ' + _fmtDate(st.nextAt), 'info'); return; }
  let pool = buildExamPool(level);
  if (pool.length < 5) { showToast('Aún no hay suficientes preguntas para este examen.', 'info'); return; }
  pool = _vShuffle(pool).slice(0, Math.min(25, pool.length)).map(q => shuffleOptions({ ...q }));
  examState = { level, qs: pool, i: 0, correct: 0, sel: null, endsAt: Date.now() + 35 * 60000, timer: null };
  showView('exam');
  document.getElementById('ex-level').textContent = level;
  _examTick();
  examState.timer = setInterval(_examTick, 1000);
  renderExamQuestion();
}
function _examTick() {
  const st = examState; if (!st) return;
  const left = Math.max(0, Math.round((st.endsAt - Date.now()) / 1000));
  const mm = String(Math.floor(left / 60)).padStart(2, '0'), ss = String(left % 60).padStart(2, '0');
  const el = document.getElementById('ex-timer');
  if (el) { el.textContent = mm + ':' + ss; el.classList.toggle('text-red-600', left <= 60); el.classList.toggle('text-amber-600', left > 60); }
  if (left <= 0) finishExam(true);
}
function renderExamQuestion() {
  const st = examState; if (!st) return;
  const q = st.qs[st.i]; st.sel = null;
  const total = st.qs.length;
  document.getElementById('ex-bar').style.width = Math.round(st.i / total * 100) + '%';
  document.getElementById('ex-num').textContent = (st.i + 1) + ' / ' + total;
  document.getElementById('ex-question').textContent = q.text;
  document.getElementById('ex-options').innerHTML = q.options.map((o, i) =>
    `<button id="exo-${i}" onclick="examPick(${i})" class="w-full text-left rounded-2xl border-2 border-gray-200 bg-white px-4 py-3 font-semibold text-gray-800 hover:border-swe-blue transition-colors" style="min-height:52px;font-size:18px;">${o}</button>`).join('');
  const nx = document.getElementById('ex-next'); nx.disabled = true; nx.textContent = (st.i >= total - 1) ? 'Finalizar examen' : 'Siguiente →';
}
function examPick(i) {
  const st = examState; if (!st) return;
  st.sel = i;
  document.querySelectorAll('#ex-options button').forEach((b, idx) => { b.classList.toggle('border-swe-blue', idx === i); b.classList.toggle('bg-blue-50', idx === i); });
  document.getElementById('ex-next').disabled = false;
}
function examNext() {
  const st = examState; if (!st || st.sel == null) return;
  if (st.sel === st.qs[st.i].correct) st.correct++;
  st.i++;
  if (st.i >= st.qs.length) { finishExam(false); return; }
  renderExamQuestion();
}
async function finishExam(timedOut) {
  const st = examState; if (!st) return;
  if (st.timer) clearInterval(st.timer);
  const total = st.qs.length;
  const pct = Math.round(st.correct / total * 100);
  const approved = pct >= 80;
  await saveExamResult(st.level, approved, pct);
  const ex = examStatus(st.level);
  const set = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
  showView('exam-result');
  set('er-pct', pct + ' %');
  document.getElementById('er-pct').style.color = approved ? '#16a34a' : '#dc2626';
  set('er-detail', st.correct + ' de ' + total + ' correctas · necesitas 80 %');
  const medal = document.getElementById('er-medal'), retry = document.getElementById('er-retry-note');
  const nextBtn = document.getElementById('er-next-attempt');
  const lastNote = document.getElementById('er-last-note'), motiv = document.getElementById('er-motiv');
  medal.classList.add('hidden'); retry.classList.add('hidden');
  if (nextBtn) nextBtn.classList.add('hidden');
  if (lastNote) lastNote.classList.add('hidden');
  if (motiv) motiv.classList.add('hidden');
  const _medalNow = (typeof medalEarned === 'function') ? medalEarned(st.level) : ex.medal;
  const _minContent = (typeof ACH_MEDAL_MIN_CONTENT !== 'undefined') ? ACH_MEDAL_MIN_CONTENT : 50;
  if (approved && ex.medal && _medalNow) {
    set('er-emoji', '🎉'); set('er-title', '¡Felicidades!');
    set('er-sub', '¡Aprobaste las ' + ex.required + ' pruebas y conseguiste la Medalla SFI ' + st.level + '! Dominas este nivel.');
    medal.classList.remove('hidden'); set('er-medal-txt', 'Medalla SFI ' + st.level);
    // Celebración a pantalla completa (una sola vez, con descarga para redes)
    try { setTimeout(() => celebrateMedalNow(st.level), 500); } catch (e) {}
  } else if (approved && ex.medal) {
    // Aprobó todos los exámenes pero le falta contenido para desbloquear la medalla.
    set('er-emoji', '🎯'); set('er-title', '¡Exámenes aprobados!');
    set('er-sub', 'Aprobaste los ' + ex.required + ' exámenes. Completa el ' + _minContent + '% del contenido de SFI ' + st.level + ' para desbloquear tu Medalla.');
  } else if (approved) {
    const nextNum = ex.passes + 1;               // siguiente prueba a rendir
    const isLast = nextNum >= ex.required;
    set('er-emoji', '✅'); set('er-title', '¡Aprobado!');
    set('er-sub', 'Aprobaste la prueba ' + ex.passes + ' de ' + ex.required + '. Puedes seguir de inmediato con la siguiente.');
    if (nextBtn) {
      nextBtn.classList.remove('hidden'); nextBtn.setAttribute('data-lvl', st.level);
      nextBtn.textContent = isLast ? '🏆 Seguir última prueba (35 min)' : ('🏆 Seguir Prueba número ' + nextNum + ' (35 min)');
    }
    if (isLast && lastNote) { lastNote.classList.remove('hidden'); set('er-last-lvl', st.level); }
    if (motiv) {
      motiv.classList.remove('hidden');
      // Reutiliza las fotos reales de Sophie y Andree de la sección "Nuestro equipo".
      try {
        const fA = document.getElementById('founder-andree'), fS = document.getElementById('founder-sophie');
        const eA = document.getElementById('er-andree-img'), eS = document.getElementById('er-sophie-img');
        if (fA && eA && fA.src) eA.src = fA.src;
        if (fS && eS && fS.src) eS.src = fS.src;
      } catch (e) {}
    }
  } else {
    set('er-emoji', '💪'); set('er-title', 'Todavía no');
    set('er-sub', 'No alcanzaste el 80 % para este intento.' + (timedOut ? ' Se acabó el tiempo.' : ''));
    retry.classList.remove('hidden');
    retry.innerHTML = ex.isAdmin ? 'Como administrador puedes reintentar cuando quieras.' : 'Podrás volver a intentarlo en 7 días. Mientras tanto, practica Läsa, Skriva, Tala y Vokabulär para mejorar.';
  }
}
async function saveExamResult(level, approved, pct) {
  const req = (typeof EXAM_REQUIRED !== 'undefined' && EXAM_REQUIRED[level]) ? EXAM_REQUIRED[level] : 4;
  const prev = examProgressMap[level] || {};
  const isAdmin = (typeof isAdminUser === 'function') && isAdminUser();
  let passes = prev.passes_count || 0;
  let locked_until = prev.locked_until || null;
  if (approved) { passes = Math.min(req, passes + 1); locked_until = null; }
  else if (!isAdmin) { locked_until = new Date(Date.now() + 7 * 864e5).toISOString(); }
  const row = {
    passes_count: passes,
    passed: passes >= req,
    best_score: Math.max(prev.best_score || 0, pct),
    locked_until,
    last_attempt_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };
  examProgressMap[level] = { ...prev, level, ...row };
  const s = window._sbSession; if (!s || !s.id || typeof sb === 'undefined') return;
  try { await sb.from('exam_progress').upsert({ user_id: s.id, level, ...row }, { onConflict: 'user_id,level' }); } catch (e) {}
}
function examNextAttempt(btn) { const lv = btn.getAttribute('data-lvl'); examState = null; startExam(lv); }
function examExit() { if (examState && examState.timer) clearInterval(examState.timer); const lv = examState ? examState.level : (state && state.level); examState = null; if (lv) state.level = lv; goMenu(); }
function examBackToLevel() { const lv = examState ? examState.level : (state && state.level); examState = null; if (lv) state.level = lv; goMenu(); }

/* ═══════════════════════════════════════════════════════════════════
   MEDBORGARSKAPSPROVET — sección independiente (tabla medborgarskap_progress).
   No afecta el progreso general de Aprender.
   ═══════════════════════════════════════════════════════════════════ */
let medbProgressMap = {};
let medbState = null;
function _medbModules() { return (window.MEDBORGAR && window.MEDBORGAR.modules) || []; }
function _medbActive() { return _medbModules().filter(m => m.active !== false && m.questions && m.questions.length); }
function _medbBold(t) { return (t || '').replace(/\*\*(.+?)\*\*/g, '<strong class="text-indigo-700">$1</strong>'); }
async function loadMedborgarProgress() {
  medbProgressMap = {};
  const s = window._sbSession; if (!s || !s.id || typeof sb === 'undefined') return;
  try { const { data } = await sb.from('medborgarskap_progress').select('*').eq('user_id', s.id); (data || []).forEach(r => { medbProgressMap[r.module_id] = r; }); } catch (e) {}
}
function medbProgress() {
  const mods = _medbModules(); const total = mods.length;
  const done = mods.filter(m => medbProgressMap[m.id] && medbProgressMap[m.id].completed).length;
  return { done, total, pct: total ? Math.min(100, Math.round(done / total * 100)) : 0 };
}
function renderMedborgarPct() {
  const p = medbProgress();
  const pe = document.getElementById('pct-medborgar'); if (pe) pe.textContent = (typeof fmtPct === 'function' ? fmtPct(p.pct) : p.pct + ' %');
  const be = document.getElementById('bar-medborgar'); if (be && typeof _colorBar === 'function') be.innerHTML = _colorBar(p.pct, '#4f46e5', 8);
}
const MEDB_PASS = 70;         // % mínimo para aprobar un módulo
const MEDB_SIM_PASS = 75;     // % mínimo para aprobar el simulacro final (prueba real, exigente)
let _medbIntroSeen = false;   // ya se mostró en esta sesión (evita que reaparezca al salir)
let _medbOfficialSeen = false;// modal de preguntas oficiales ya mostrado esta sesión

// Preguntas ya reveladas oficialmente por las autoridades suecas (respuesta fija conocida)
const MEDB_OFFICIAL = [
  { q: 'Vad är den offentliga sektorns främsta uppgift?', options: ['Att driva företag med vinst', 'Att ordna välfärdstjänster som vård och utbildning', 'Att formulera och stifta nya lagar', 'Att representera Sverige internationellt'], correct: 1, es: '¿Cuál es la tarea principal del sector público? → Organizar servicios de bienestar como sanidad y educación.' },
  { q: 'Vilken titel har Sveriges statschef?', options: ['Talman', 'Kung', 'Landshövding', 'Statsminister'], correct: 1, es: '¿Qué título tiene el jefe de Estado de Suecia? → Rey (Kung). Suecia es una monarquía.' },
  { q: 'Vilken svensk naturresurs har under lång tid haft stor betydelse för Sveriges ekonomi?', options: ['Naturgas', 'Olja', 'Skog', 'Uran'], correct: 2, es: '¿Qué recurso natural ha sido clave para la economía sueca? → El bosque (Skog).' },
  { q: 'Vilket land var under nästan 700 år, fram till år 1809, en del av Sverige?', options: ['Norge', 'Finland', 'Danmark', 'Estland'], correct: 1, es: '¿Qué país fue parte de Suecia durante casi 700 años, hasta 1809? → Finlandia.' },
  { q: 'En person skriver ett inlägg på sociala medier där hen kritiserar ett politiskt förslag. Vilket alternativ beskriver bäst hur yttrandefriheten fungerar?', options: ['Personen får bara uttrycka positiva åsikter om politiska förslag', 'Personen får uttrycka sin åsikt så länge det skrivna inte bryter mot lagen', 'Personen måste först be om tillstånd att skriva inlägget', 'Personen får inte namnge politikerna som lagt förslaget'], correct: 1, es: 'Libertad de expresión: se puede opinar mientras lo escrito no infrinja la ley.' }
];
function _renderMedbOfficial() {
  const body = document.getElementById('medb-official-body');
  if (!body) return;
  body.innerHTML = MEDB_OFFICIAL.map((item, n) => {
    const opts = item.options.map((o, i) => {
      const ok = i === item.correct;
      return '<div class="flex items-start gap-2 rounded-xl px-3 py-2 ' + (ok ? 'bg-green-50 border border-green-300' : 'bg-gray-50 border border-gray-100') + '">'
        + '<span class="' + (ok ? 'text-green-600' : 'text-gray-300') + ' font-bold flex-shrink-0">' + (ok ? '✓' : '·') + '</span>'
        + '<span class="' + (ok ? 'text-green-800 font-semibold' : 'text-gray-600') + '" style="font-size:15px">' + o + '</span></div>';
    }).join('');
    return '<div class="rounded-2xl border border-gray-100 p-3 shadow-sm">'
      + '<div class="font-bold text-gray-800 mb-2" style="font-size:16px">' + (n + 1) + '. ' + item.q + '</div>'
      + '<div class="space-y-1.5">' + opts + '</div>'
      + '<div class="text-xs text-gray-500 mt-2 italic">' + item.es + '</div></div>';
  }).join('');
}
function openMedbOfficial() { _medbOfficialSeen = true; _renderMedbOfficial(); const m = document.getElementById('medb-official'); if (m) m.classList.remove('hidden'); }
function closeMedbOfficial() {
  const cb = document.getElementById('medb-official-hide');
  if (cb && cb.checked) { try { localStorage.setItem('sc_medb_official', '1'); } catch (e) {} }
  const m = document.getElementById('medb-official'); if (m) m.classList.add('hidden');
}
function _maybeShowMedbOfficial() {
  let hide = false; try { hide = localStorage.getItem('sc_medb_official') === '1'; } catch (e) {}
  if (!hide && !_medbOfficialSeen) openMedbOfficial();
}
async function showMedborgar() {
  if (!requireAccess()) return;
  stopSpeech();
  let hide = false; try { hide = localStorage.getItem('sc_medb_intro') === '1'; } catch (e) {}
  let introOpened = false;
  if (!hide && !_medbIntroSeen) { _medbIntroSeen = true; introOpened = true; const m = document.getElementById('medb-intro'); if (m) m.classList.remove('hidden'); }
  showView('medborgar');
  renderMedborgarHome();
  await loadMedborgarProgress();
  renderMedborgarHome();
  // Si el aviso no se mostró (ya oculto), enseña directamente las preguntas oficiales
  if (!introOpened) _maybeShowMedbOfficial();
}
function closeMedbIntro() {
  const cb = document.getElementById('medb-intro-hide');
  if (cb && cb.checked) { try { localStorage.setItem('sc_medb_intro', '1'); } catch (e) {} }
  const m = document.getElementById('medb-intro'); if (m) m.classList.add('hidden');
  // Tras cerrar el aviso, muestra las preguntas oficiales reveladas
  _maybeShowMedbOfficial();
}
function showAprender() { if (!requireAccess()) return; stopSpeech(); showView('aprender'); renderDashboardProgress(); }
function renderMedborgarHome() {
  const p = medbProgress();
  const set = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
  set('medb-total-pct', (typeof fmtPct === 'function' ? fmtPct(p.pct) : p.pct + ' %'));
  set('medb-total-count', p.done + ' de ' + p.total + ' módulos');
  const tb = document.getElementById('medb-total-bar'); if (tb && typeof _colorBar === 'function') tb.innerHTML = _colorBar(p.pct, '#2563eb', 8);
  const list = document.getElementById('medb-list');
  if (list) {
    list.innerHTML = _medbModules().map((m, i) => {
      const pr = medbProgressMap[m.id] || {}; const done = !!pr.completed;
      const avail = m.active !== false && m.questions && m.questions.length;
      const num = String(i + 1).padStart(2, '0');
      if (!avail) return `<div class="flex items-center gap-3 bg-white/60 rounded-2xl p-4 border border-gray-100 opacity-70"><span class="w-9 h-9 rounded-xl bg-gray-100 text-gray-400 flex items-center justify-center font-black text-sm">${num}</span><div class="flex-1"><div class="font-bold text-gray-500">${m.title}</div><div class="text-xs text-gray-400">Próximamente 🔜</div></div></div>`;
      return `<button onclick="startMedborgarModule('${m.id}')" class="w-full flex items-center gap-3 bg-white rounded-2xl p-4 shadow-sm border-2 ${done ? 'border-green-200' : 'border-indigo-100 hover:border-indigo-300'} transition-colors text-left">
        <span class="w-9 h-9 rounded-xl ${done ? 'bg-green-500' : 'bg-indigo-500'} text-white flex items-center justify-center font-black text-sm">${done ? '✓' : num}</span>
        <div class="flex-1 min-w-0"><div class="font-bold text-gray-800">${m.title}</div><div class="text-xs text-gray-500">${m.questions.length} preguntas</div></div>
        ${done ? `<span class="text-[10px] bg-green-100 text-green-700 px-2 py-0.5 rounded-full font-bold">✓ ${pr.score || 0}%</span>` : '<span class="text-gray-300">›</span>'}</button>`;
    }).join('');
  }
  const sim = document.getElementById('medb-simulacro');
  if (sim) {
    const all = []; _medbActive().forEach(m => (m.questions || []).forEach(q => all.push(q)));
    const nQ = Math.min(60, all.length);
    sim.innerHTML = `<div class="rounded-2xl p-4 border-2 border-amber-300 bg-amber-50">
      <div class="flex items-center gap-3"><span class="text-2xl">🏅</span><div class="flex-1"><div class="font-black text-gray-800">Prueba final — Medborgarskapsprovet</div><div class="text-xs text-gray-500">La prueba de verdad: ${nQ} preguntas en sueco de todos los temas. Necesitas ${MEDB_SIM_PASS}% para aprobar.</div></div>🔓</div>
      <button onclick="startMedbSimulacro()" class="w-full mt-3 py-2.5 rounded-xl font-bold text-sm bg-amber-500 text-white hover:bg-amber-600">🏅 Empezar la prueba</button></div>`;
  }
  renderMedborgarPct();
}
function startMedborgarModule(id) {
  const m = _medbModules().find(x => x.id === id);
  if (!m || !m.questions || !m.questions.length) return;
  medbState = { module: m, qs: m.questions.slice(), i: 0, correct: 0, wrong: 0, wrongList: [], sel: null, answered: false, sim: false };
  showView('medborgar-lesson');
  renderMedbAprende();
}
function renderMedbAprende() {
  const st = medbState, m = st.module;
  document.getElementById('medb-num').textContent = 'Aprende';
  document.getElementById('medb-bar').style.width = '5%';
  document.getElementById('medb-body').innerHTML =
    '<div class="bg-white rounded-2xl p-5 shadow-sm border border-gray-100 mb-4"><div class="font-black text-gray-800 text-lg mb-2">📖 ' + m.title + '</div><div class="text-gray-700 leading-relaxed" style="font-size:17px">' + _medbBold(m.aprende) + '</div></div>'
    + '<div class="bg-white rounded-2xl p-4 shadow-sm border border-gray-100 mb-4"><div class="font-bold text-gray-700 mb-2">🔑 Palabras importantes</div><div class="space-y-1.5">' + (m.palabras || []).map(p => '<div class="flex items-center justify-between text-sm"><span class="font-bold text-indigo-700">' + p.sv + '</span><span class="text-gray-300">→</span><span class="text-gray-600">' + p.es + '</span></div>').join('') + '</div></div>'
    + '<button onclick="medbStartQuiz()" class="w-full bg-swe-blue text-white rounded-2xl font-bold hover:bg-swe-dark" style="min-height:54px;font-size:18px">Comenzar preguntas →</button>';
}
function medbStartQuiz() { medbState.i = 0; renderMedbQuestion(); }
function renderMedbQuestion() {
  const st = medbState, q = st.qs[st.i]; st.sel = null; st.answered = false;
  const total = st.qs.length;
  document.getElementById('medb-bar').style.width = Math.round((st.i / total) * 100) + '%';
  document.getElementById('medb-num').textContent = (st.i + 1) + ' / ' + total;
  const opts = q.options.map((o, i) => '<button id="mo-' + i + '" onclick="medbPick(' + i + ')" class="w-full text-left rounded-2xl border-2 border-gray-200 bg-white px-4 py-3 font-semibold text-gray-800 hover:border-swe-blue" style="min-height:52px;font-size:18px">' + o + '</button>').join('');
  document.getElementById('medb-body').innerHTML =
    '<div class="bg-white rounded-2xl p-5 shadow-sm border border-gray-100 mb-3">' + (q.isCase ? '<div class="text-[11px] font-bold text-amber-600 mb-1">🗣️ CASO REAL</div>' : '')
    + '<p class="font-bold text-gray-800 mb-2" style="font-size:19px;line-height:1.5">' + q.q + '</p>'
    + '<div id="medb-qtr" class="hidden text-sm text-gray-500 mb-2 italic"></div>'
    + '<button onclick="medbTranslate()" class="text-xs font-semibold text-swe-blue mb-3">🌐 Traducir pregunta</button>'
    + '<div id="medb-opts" class="space-y-2.5">' + opts + '</div></div>'
    + '<div id="medb-fb" class="hidden rounded-2xl p-4 mb-3" style="font-size:16px"></div>'
    + '<button id="medb-check" onclick="medbCheck()" class="w-full bg-swe-blue text-white rounded-2xl font-bold hover:bg-swe-dark disabled:opacity-40" style="min-height:54px;font-size:18px" disabled>Comprobar</button>'
    + '<button id="medb-next" onclick="medbNext()" class="hidden w-full bg-green-600 text-white rounded-2xl font-bold hover:bg-green-700" style="min-height:54px;font-size:18px">Siguiente →</button>';
}
function medbTranslate() { const q = medbState.qs[medbState.i], e = document.getElementById('medb-qtr'); if (e) { e.textContent = q.qEs || '(traducción no disponible)'; e.classList.remove('hidden'); } }
function medbPick(i) { const st = medbState; if (st.answered) return; st.sel = i; document.querySelectorAll('#medb-opts button').forEach((b, idx) => { b.classList.toggle('border-swe-blue', idx === i); b.classList.toggle('bg-blue-50', idx === i); }); document.getElementById('medb-check').disabled = false; }
function medbCheck() {
  const st = medbState; if (st.answered || st.sel == null) return; st.answered = true;
  const q = st.qs[st.i], ok = st.sel === q.correct;
  document.querySelectorAll('#medb-opts button').forEach((b, idx) => { b.disabled = true; if (idx === q.correct) b.classList.add('border-green-500', 'bg-green-50'); else if (idx === st.sel) b.classList.add('border-red-500', 'bg-red-50'); });
  const fb = document.getElementById('medb-fb');
  if (ok) { st.correct++; fb.className = 'rounded-2xl p-4 mb-3 bg-green-50 border border-green-200 text-green-800'; fb.innerHTML = '<strong>✅ Correcto</strong><div class="mt-1">' + q.exp + '</div><div class="mt-1 font-semibold">' + q.phrase + '</div>'; }
  else { st.wrong++; st.wrongList.push(q); fb.className = 'rounded-2xl p-4 mb-3 bg-red-50 border border-red-200 text-red-800'; fb.innerHTML = '<strong>❌ Incorrecto.</strong> Correcta: <strong>' + q.options[q.correct] + '</strong><div class="mt-1">' + q.exp + '</div><div class="mt-1 font-semibold">' + q.phrase + '</div>'; }
  if (q.why) fb.innerHTML += '<button onclick="medbWhy(this)" class="mt-2 text-xs font-bold text-swe-blue underline">¿Por qué?</button><div class="medb-why hidden mt-1 text-gray-600">' + q.why + '</div>';
  fb.classList.remove('hidden');
  document.getElementById('medb-check').classList.add('hidden');
  const nx = document.getElementById('medb-next'); nx.classList.remove('hidden'); nx.textContent = (st.i >= st.qs.length - 1) ? 'Ver resultado 🎉' : 'Siguiente →';
}
function medbWhy(btn) { const w = btn.parentNode.querySelector('.medb-why'); if (w) w.classList.toggle('hidden'); }
function medbNext() { const st = medbState; st.i++; if (st.i >= st.qs.length) { finishMedbLesson(); return; } renderMedbQuestion(); }
async function finishMedbLesson() {
  const st = medbState, total = st.correct + st.wrong, pct = total ? Math.round(st.correct / total * 100) : 0;
  const pass = st.sim ? MEDB_SIM_PASS : MEDB_PASS;
  const passed = pct >= pass;
  if (!st.sim && st.module && st.module.id !== 'sim') { await saveMedbProgress(st.module.id, pct, passed); }
  else if (st.sim) { const seen = _medbSimSeen(); (st.qs || []).forEach(q => { if (seen.indexOf(q.q) < 0) seen.push(q.q); }); _medbSimSaveSeen(seen); }   // marca vistas para no repetir
  showView('medborgar-result');
  const set = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
  set('medr-title', passed ? (st.sim ? '🎉 ¡Aprobaste el simulacro!' : '✅ ¡Módulo aprobado!') : (st.sim ? 'No aprobaste esta vez' : 'Aún no lo apruebas'));
  set('medr-pct', pct + ' %'); set('medr-ok', st.correct); set('medr-bad', st.wrong);
  // Mensaje de aprobación/reprobación
  const msg = document.getElementById('medr-msg');
  if (msg) {
    if (passed) { msg.className = 'text-center text-sm font-semibold text-green-700 mb-4'; msg.textContent = st.sim ? '¡Felicidades! Dominas los temas de Suecia. 🇸🇪' : 'Necesitabas ' + pass + '% para aprobar. ¡Bien hecho!'; }
    else { msg.className = 'text-center text-sm font-semibold text-red-600 mb-4'; msg.textContent = 'Necesitas al menos ' + pass + '% para aprobar. Repasa y vuelve a intentarlo. 💪'; }
    msg.classList.remove('hidden');
  }
  const fix = document.getElementById('medr-fix'); if (fix) fix.classList.toggle('hidden', st.wrongList.length === 0);
}
async function saveMedbProgress(moduleId, pct, passed) {
  const prev = medbProgressMap[moduleId] || {};
  const nowCompleted = !!(prev.completed || passed);   // no se "des-aprueba" un módulo ya aprobado
  const row = { completed: nowCompleted, score: Math.max(prev.score || 0, pct), updated_at: new Date().toISOString() };
  medbProgressMap[moduleId] = { ...prev, module_id: moduleId, ...row };
  const s = window._sbSession; if (!s || !s.id || typeof sb === 'undefined') return;
  try { await sb.from('medborgarskap_progress').upsert({ user_id: s.id, module_id: moduleId, ...row }, { onConflict: 'user_id,module_id' }); } catch (e) {}
}
function medbPracticeErrors() { const st = medbState; if (!st || !st.wrongList.length) { showMedborgar(); return; } medbState = { ...st, qs: st.wrongList.slice(), i: 0, correct: 0, wrong: 0, wrongList: [], sim: st.sim }; showView('medborgar-lesson'); renderMedbQuestion(); }
function medbExit() { showMedborgar(); }
function _medbSimSeen() { try { return JSON.parse(localStorage.getItem('sc_medb_sim_seen') || '[]'); } catch (e) { return []; } }
function _medbSimSaveSeen(a) { try { localStorage.setItem('sc_medb_sim_seen', JSON.stringify(a)); } catch (e) {} }
function startMedbSimulacro() {
  const all = []; _medbActive().forEach(m => (m.questions || []).forEach(q => all.push(q)));
  if (all.length < 3) { showMini('Aún no hay suficientes preguntas para el simulacro.', '🔒'); return; }
  // No repetir: prioriza preguntas que el alumno NO ha visto en simulacros previos.
  let seen = _medbSimSeen();
  let unseen = all.filter(q => seen.indexOf(q.q) < 0);
  if (unseen.length === 0) { seen = []; _medbSimSaveSeen([]); unseen = all.slice(); }   // ya las vio todas → reinicia el ciclo
  const seenQ = all.filter(q => seen.indexOf(q.q) >= 0);
  const qs = _vShuffle(unseen).concat(_vShuffle(seenQ)).slice(0, Math.min(60, all.length));
  medbState = { module: { id: 'sim', title: 'Simulacro' }, qs, i: 0, correct: 0, wrong: 0, wrongList: [], sel: null, answered: false, sim: true };
  showView('medborgar-lesson');
  renderMedbQuestion();
}

function selectLevel(level) {
  if (!requireAccess()) return;
  const available = ['A','B','C','D'];
  if (!available.includes(level)) {
    showToast('¡Próximamente! Este nivel estará disponible pronto.', 'info');
    return;
  }
  state.level = level;
  updateMenuUI();
  showView('menu');
  renderLevelMenu();
  state.stats.sessions++;
  saveStats();
  updateStats();
}

function updateMenuUI() {
  const L = state.level;
  const labels = { A: 'Nybörjare — Grundläggande svenska', B: 'Grundläggande — Mer komplex svenska', C: 'Mellannivå', D: 'Avancerad nivå' };
  const titles = { A: 'Principiante', B: 'Básico', C: 'Intermedio', D: 'Avanzado' };
  const classes = { A: 'level-a', B: 'level-b', C: 'level-c', D: 'level-d' };
  document.getElementById('menu-subtitle').textContent = `${titles[L]} — Välj övning`;
  document.getElementById('menu-level-title').textContent = titles[L];
  document.getElementById('menu-level-desc').textContent = labels[L];
  const badge = document.getElementById('menu-level-badge');
  badge.className = `${classes[L]} w-20 h-20 rounded-3xl flex items-center justify-center text-white text-4xl font-black mx-auto mb-3 shadow-xl`;
  badge.textContent = L;
}

function selectMode(mode) {
  state.mode = mode;
  stopSpeech();
  if (mode === 'listen') initListen();
  else if (mode === 'read') initRead();
  else if (mode === 'write') initWrite();
  else if (mode === 'speak') initSpeak();
  else if (mode === 'test') initTest();
}

// ── SPEECH SYNTHESIS ─────────────────────────────────────────
let currentUtterance = null;

function speak(text, onEnd) {
  stopSpeech();
  if (!window.speechSynthesis) {
    showToast('Tu navegador no soporta síntesis de voz. Prueba Chrome.', 'error');
    if (onEnd) onEnd();
    return;
  }
  currentUtterance = new SpeechSynthesisUtterance(text);
  currentUtterance.lang = 'sv-SE';
  currentUtterance.rate = state.audioSpeed;
  currentUtterance.pitch = 1.0;
  // Pick the best available Swedish voice
  const voices = speechSynthesis.getVoices();
  const svVoices = voices.filter(v => v.lang.startsWith('sv'));
  const preferred = ['Alva', 'Nora', 'Svante', 'Microsoft Bengt', 'Enhanced', 'Natural'];
  let bestVoice = null;
  for (const name of preferred) {
    bestVoice = svVoices.find(v => v.name.includes(name));
    if (bestVoice) break;
  }
  if (!bestVoice) bestVoice = svVoices.find(v => !v.localService) || svVoices[0];
  if (bestVoice) currentUtterance.voice = bestVoice;
  currentUtterance.onend = () => {
    state.audioPlaying = false;
    updatePlayButton(false);
    if (onEnd) onEnd();
  };
  currentUtterance.onerror = () => {
    state.audioPlaying = false;
    updatePlayButton(false);
  };
  speechSynthesis.speak(currentUtterance);
  state.audioPlaying = true;
  updatePlayButton(true);
}

function stopSpeech() {
  if (window.speechSynthesis) speechSynthesis.cancel();
  state.audioPlaying = false;
  updatePlayButton(false);
}

function updatePlayButton(playing) {
  const pi = document.getElementById('play-icon');
  const pa = document.getElementById('pause-icon');
  const bars = document.querySelectorAll('.wave-bar');
  if (!pi || !pa) return;
  if (playing) {
    pi.classList.add('hidden');
    pa.classList.remove('hidden');
    document.getElementById('audio-status').textContent = 'Reproduciendo en sueco...';
    bars.forEach(b => b.style.animation = '');
  } else {
    pi.classList.remove('hidden');
    pa.classList.add('hidden');
    const stat = document.getElementById('audio-status');
    if (stat) stat.textContent = 'Haz clic en ▶ para escuchar';
    bars.forEach(b => b.style.animation = 'none');
  }
}

function speakText(ctx) {
  if (ctx === 'read') {
    const t = document.getElementById('read-text-content');
    if (t) speak(t.innerText);
  }
}

// ── LISTEN MODE ──────────────────────────────────────────────
function initListen() {
  const items = DB[state.level].listen || [];
  document.getElementById('listen-header-sub').textContent = `${LEVEL_LABEL[state.level]||state.level} — Comprensión auditiva`;
  document.getElementById('audio-player-area').classList.add('hidden');
  const grid = document.getElementById('listen-grid');
  grid.innerHTML = '';
  if (items.length === 0) {
    grid.innerHTML = '<div class="col-span-2 text-center py-12 text-gray-400"><div class="text-4xl mb-2">📭</div><p>No hay audios disponibles.<br>¡Agrega contenido desde el panel Admin!</p></div>';
    showView('listen');
    return;
  }
  items.forEach((item, i) => {
    grid.innerHTML += `
      <div class="card-hover glass rounded-2xl p-5 shadow border border-blue-100 cursor-pointer" onclick="openAudio(${i})">
        <div class="flex items-center gap-3 mb-3">
          <div class="w-12 h-12 bg-blue-100 rounded-xl flex items-center justify-center text-xl flex-shrink-0">${item.icon || '🎧'}</div>
          <div class="flex-1 min-w-0">
            <div class="font-bold text-gray-800 truncate">${item.title}</div>
            <div class="text-xs text-gray-500">${item.topic || ''}</div>
          </div>
        </div>
        <div class="flex items-center justify-between text-xs text-gray-400">
          <span>⏱ ${item.duration || '~45s'}</span>
          <span class="text-blue-500 font-medium">${item.questions?.length || 0} preguntas →</span>
        </div>
      </div>`;
  });
  showView('listen');
}

function openAudio(index) {
  const items = DB[state.level].listen || [];
  state.currentAudio = items[index];
  state.currentQIndex = 0;
  state.listenAnswers = [];
  stopSpeech();

  const area = document.getElementById('audio-player-area');
  area.classList.remove('hidden');
  area.scrollIntoView({ behavior: 'smooth', block: 'start' });

  document.getElementById('audio-title').textContent = state.currentAudio.title;
  document.getElementById('audio-topic').textContent = state.currentAudio.topic || '';
  document.getElementById('audio-icon').textContent = state.currentAudio.icon || '🎧';
  document.getElementById('audio-duration').textContent = state.currentAudio.duration || '~45s';
  document.getElementById('audio-status').textContent = 'Haz clic en ▶ para escuchar';
  document.getElementById('questions-area').classList.add('hidden');
  document.getElementById('show-questions-btn').classList.remove('hidden');
  document.getElementById('listen-result').classList.add('hidden');
  document.getElementById('next-question-btn').classList.add('hidden');
  document.getElementById('questions-container').innerHTML = '';
  updatePlayButton(false);
}

function randomAudio() {
  const items = DB[state.level].listen || [];
  if (items.length === 0) { showToast('No hay audios disponibles', 'info'); return; }
  const idx = Math.floor(Math.random() * items.length);
  openAudio(idx);
}

function toggleAudio() {
  if (!state.currentAudio) return;
  if (state.audioPlaying) {
    stopSpeech();
  } else {
    speak(state.currentAudio.text, () => {
      document.getElementById('show-questions-btn').innerHTML = `
        <button onclick="showQuestions()" class="w-full bg-swe-blue text-white py-3 rounded-xl font-semibold hover:bg-swe-dark transition-colors mt-2 pulse-ring">
          ✅ Ver preguntas
        </button>`;
    });
  }
}

function setSpeed(speed) {
  state.audioSpeed = speed;
  document.querySelectorAll('.speed-btn').forEach(b => {
    b.classList.toggle('border-2', parseFloat(b.dataset.speed) === speed);
    b.classList.toggle('border-swe-blue', parseFloat(b.dataset.speed) === speed);
    b.classList.toggle('bg-blue-50', parseFloat(b.dataset.speed) === speed);
    b.classList.toggle('text-swe-blue', parseFloat(b.dataset.speed) === speed);
    b.classList.toggle('font-medium', parseFloat(b.dataset.speed) === speed);
    b.classList.toggle('border', parseFloat(b.dataset.speed) !== speed);
    b.classList.toggle('border-gray-200', parseFloat(b.dataset.speed) !== speed);
  });
}

function showQuestions() {
  if (!state.currentAudio) return;
  document.getElementById('show-questions-btn').classList.add('hidden');
  document.getElementById('questions-area').classList.remove('hidden');
  renderListenQuestion();
}

function renderListenQuestion() {
  const qs = state.currentAudio.questions || [];
  if (state.currentQIndex >= qs.length) {
    showListenResult();
    return;
  }
  const q = qs[state.currentQIndex];
  const total = qs.length;
  document.getElementById('q-progress-listen').textContent = `${state.currentQIndex + 1} / ${total}`;
  document.getElementById('next-question-btn').classList.add('hidden');

  const container = document.getElementById('questions-container');
  container.innerHTML = `
    <div class="mb-4">
      <p class="font-semibold text-gray-800 mb-3 text-base">${state.currentQIndex + 1}. ${q.text}</p>
      <div class="space-y-2" id="options-listen">
        ${q.options.map((opt, i) => `
          <button onclick="answerListen(${i})" class="option-btn w-full text-left px-4 py-3 border-2 border-gray-200 rounded-xl text-sm font-medium text-gray-700 flex items-center gap-3">
            <span class="w-7 h-7 rounded-lg bg-gray-100 flex items-center justify-center font-bold text-gray-500 flex-shrink-0 text-xs">${'ABCD'[i]}</span>
            ${opt}
          </button>`).join('')}
      </div>
    </div>`;
}

function answerListen(idx) {
  const q = state.currentAudio.questions[state.currentQIndex];
  const btns = document.querySelectorAll('#options-listen .option-btn');
  btns.forEach(b => b.classList.add('disabled'));
  btns.forEach((b, i) => {
    if (i === q.correct) b.classList.add('correct');
    else if (i === idx && idx !== q.correct) b.classList.add('wrong');
  });

  const isCorrect = idx === q.correct;
  if (isCorrect) {
    state.stats.correct++;
    saveStats();
    updateStats();
  }
  state.listenAnswers.push(isCorrect);

  // Show explanation
  const container = document.getElementById('questions-container');
  container.innerHTML += `
    <div class="mt-3 p-3 rounded-xl ${isCorrect ? 'bg-green-50 border border-green-200' : 'bg-red-50 border border-red-200'}">
      <div class="text-sm font-semibold ${isCorrect ? 'text-green-700' : 'text-red-700'}">${isCorrect ? '✅ ¡Correcto!' : '❌ Incorrecto'}</div>
      <div class="text-xs text-gray-600 mt-1">${q.explanation}</div>
    </div>`;

  document.getElementById('next-question-btn').classList.remove('hidden');
}

function nextQuestion() {
  state.currentQIndex++;
  renderListenQuestion();
}

function showListenResult() {
  const correct = state.listenAnswers.filter(Boolean).length;
  const total = state.listenAnswers.length;
  const pct = Math.round((correct / total) * 100);
  document.getElementById('questions-container').innerHTML = '';
  document.getElementById('next-question-btn').classList.add('hidden');
  const res = document.getElementById('listen-result');
  res.classList.remove('hidden');
  document.getElementById('listen-result-emoji').textContent = pct >= 75 ? '🎉' : pct >= 50 ? '💪' : '📚';
  document.getElementById('listen-result-score').textContent = `${correct} / ${total}`;
  document.getElementById('listen-result-msg').textContent = pct >= 75 ? '¡Excelente comprensión!' : pct >= 50 ? 'Buen trabajo, ¡sigue practicando!' : 'Escucha de nuevo y vuelve a intentarlo.';
}

function nextAudio() {
  const items = DB[state.level].listen || [];
  const idx = Math.floor(Math.random() * items.length);
  openAudio(idx);
}

// ── READ MODE ─────────────────────────────────────────────────
function initRead() {
  const items = DB[state.level].read || [];
  document.getElementById('read-header-sub').textContent = `${LEVEL_LABEL[state.level]||state.level} — Comprensión lectora`;
  document.getElementById('read-area').classList.add('hidden');
  const grid = document.getElementById('read-grid');
  grid.innerHTML = '';
  if (items.length === 0) {
    grid.innerHTML = '<div class="col-span-2 text-center py-12 text-gray-400"><div class="text-4xl mb-2">📭</div><p>No hay textos disponibles.</p></div>';
    showView('read');
    return;
  }
  // Si las lecturas están organizadas por unidad, se muestran agrupadas.
  const hasUnits = items.some(it => it.unit != null);
  const cardHTML = (item, i) => {
    const done = (typeof isCompleted === 'function' && item.id) ? isCompleted('reading', state.level + ':read:' + item.id) : false;
    return `
      <div class="card-hover glass rounded-2xl p-5 shadow border ${done ? 'border-green-200' : 'border-blue-100'} cursor-pointer" onclick="openText(${i})">
        <div class="flex items-center gap-3 mb-3">
          <div class="w-12 h-12 bg-green-100 rounded-xl flex items-center justify-center text-xl">${item.icon || '📖'}</div>
          <div class="min-w-0">
            <div class="font-bold text-gray-800">${item.title}</div>
            <span class="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full">${item.kind || item.tag || ''}</span>
          </div>
          ${done ? '<span class="ml-auto text-green-500 flex-shrink-0" title="Completada">✓</span>' : ''}
        </div>
        <div class="text-xs text-gray-500 line-clamp-2">${item.text?.substring(0, 80) || ''}...</div>
        <div class="mt-2 text-xs text-green-500 font-medium">${item.questions?.length || 0} preguntas →</div>
      </div>`;
  };
  if (hasUnits) {
    const units = [];
    items.forEach((it, i) => {
      const u = it.unit || 0;
      let g = units.find(x => x.u === u);
      if (!g) { g = { u, title: it.unitTitle || ('Unidad ' + u), items: [] }; units.push(g); }
      g.items.push({ it, i });
    });
    grid.className = 'space-y-6';
    grid.innerHTML = units.map(g => {
      const doneN = g.items.filter(x => x.it.id && isCompleted('reading', state.level + ':read:' + x.it.id)).length;
      return `
      <div>
        <div class="flex items-center gap-2 mb-3">
          <span class="w-7 h-7 rounded-lg bg-swe-blue text-white flex items-center justify-center font-black text-sm flex-shrink-0">${g.u}</span>
          <div class="font-black text-gray-800">${g.title}</div>
          <span class="ml-auto text-xs font-bold ${doneN === g.items.length ? 'text-green-600' : 'text-gray-400'}">${doneN}/${g.items.length}</span>
        </div>
        <div class="grid md:grid-cols-2 gap-3">${g.items.map(x => cardHTML(x.it, x.i)).join('')}</div>
      </div>`;
    }).join('');
  } else {
    grid.innerHTML = items.map((item, i) => cardHTML(item, i)).join('');
  }
  showView('read');
}

function openText(index) {
  const items = DB[state.level].read || [];
  const _t = items[index];
  // Orden variado en cada intento + opciones barajadas; se muestran hasta 10 preguntas.
  let qs = _t ? (_t.questions || []).map(q => (q.type && q.type !== 'mc') ? { ...q } : shuffleOptions({ ...q })) : [];
  qs = qs.sort(() => Math.random() - 0.5).slice(0, 10);
  state.currentText = _t ? { ..._t, questions: qs } : _t;
  state.readItemIndex = index;
  state.readQIndex = 0;
  state.readAnswers = [];
  state.readLocked = false;

  // Abrir la lectura arriba: se oculta la lista y se sube al inicio (mejor UX).
  const _grid = document.getElementById('read-grid'); if (_grid) _grid.classList.add('hidden');
  document.getElementById('read-area').classList.remove('hidden');
  window.scrollTo({ top: 0, behavior: 'smooth' });

  document.getElementById('read-title').textContent = state.currentText.title;
  document.getElementById('read-tag').textContent = state.currentText.tag || '';
  document.getElementById('read-icon').textContent = state.currentText.icon || '📖';
  document.getElementById('read-text-content').innerHTML = (state.currentText.text || '').replace(/\n/g, '<br>');
  document.getElementById('read-result').classList.add('hidden');
  renderReadQuestion();
}

function randomText() {
  const items = DB[state.level].read || [];
  if (items.length === 0) { showToast('No hay textos disponibles', 'info'); return; }
  openText(Math.floor(Math.random() * items.length));
}

// Volver a la lista de lecturas (refresca las palomitas de completado).
function backToReadList() {
  document.getElementById('read-area').classList.add('hidden');
  try { initRead(); } catch (e) { const g = document.getElementById('read-grid'); if (g) g.classList.remove('hidden'); }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderReadQuestion() {
  const qs = state.currentText.questions || [];
  if (state.readQIndex >= qs.length) {
    showReadResult();
    return;
  }
  const q = qs[state.readQIndex];
  const type = q.type || 'mc';
  state.readLocked = false; // nueva pregunta: se puede responder
  document.getElementById('q-progress-read').textContent = `${state.readQIndex + 1} / ${qs.length}`;
  document.getElementById('read-next-btn').classList.add('hidden');
  let body = `<p class="font-semibold text-gray-800 mb-3">${state.readQIndex + 1}. ${q.text}</p>`;
  if (type === 'tf') {
    body += `<div class="space-y-2" id="options-read">
      <button onclick="answerReadTF(true)" class="option-btn w-full text-left px-4 py-3 border-2 border-gray-200 rounded-xl text-sm font-medium text-gray-700 flex items-center gap-3"><span class="w-7 h-7 rounded-lg bg-gray-100 flex items-center justify-center flex-shrink-0">✔️</span>Sant (Verdadero)</button>
      <button onclick="answerReadTF(false)" class="option-btn w-full text-left px-4 py-3 border-2 border-gray-200 rounded-xl text-sm font-medium text-gray-700 flex items-center gap-3"><span class="w-7 h-7 rounded-lg bg-gray-100 flex items-center justify-center flex-shrink-0">❌</span>Falskt (Falso)</button>
    </div>`;
  } else if (type === 'short') {
    body += `<div class="flex gap-2">
      <input id="read-short-input" type="text" name="lasa-svar" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-1p-ignore="true" class="flex-1 border-2 border-gray-200 rounded-xl px-4 py-3 text-sm outline-none focus:border-green-400" placeholder="Escribe tu respuesta en sueco" onkeydown="if(event.key==='Enter')answerReadShort()">
      <button onclick="answerReadShort()" class="bg-green-500 text-white px-4 py-3 rounded-xl font-bold text-sm flex-shrink-0">Comprobar</button>
    </div>`;
  } else {
    body += `<div class="space-y-2" id="options-read">
      ${(q.options || []).map((opt, i) => `
        <button onclick="answerRead(${i})" class="option-btn w-full text-left px-4 py-3 border-2 border-gray-200 rounded-xl text-sm font-medium text-gray-700 flex items-center gap-3">
          <span class="w-7 h-7 rounded-lg bg-gray-100 flex items-center justify-center font-bold text-gray-500 flex-shrink-0 text-xs">${'ABCD'[i]}</span>
          ${opt}
        </button>`).join('')}
    </div>`;
  }
  document.getElementById('read-questions-container').innerHTML = body;
  const inp = document.getElementById('read-short-input'); if (inp) inp.focus();
}

// Feedback + registro común para todos los tipos de pregunta.
function _readReveal(isCorrect, explanation) {
  if (isCorrect) { state.stats.correct++; saveStats(); updateStats(); }
  state.readAnswers.push(isCorrect);
  document.getElementById('read-questions-container').innerHTML += `
    <div class="mt-3 p-3 rounded-xl ${isCorrect ? 'bg-green-50 border border-green-200' : 'bg-red-50 border border-red-200'}">
      <div class="text-sm font-semibold ${isCorrect ? 'text-green-700' : 'text-red-700'}">${isCorrect ? '✅ ¡Correcto!' : '❌ Incorrecto'}</div>
      <div class="text-xs text-gray-600 mt-1">${explanation || ''}</div>
    </div>`;
  document.getElementById('read-next-btn').classList.remove('hidden');
}

function _norm(s) {
  return String(s || '').toLowerCase().trim().replace(/[.,;:!?¿¡"'()]/g, '').replace(/\s+/g, ' ');
}

function answerRead(idx) {
  if (state.readLocked) return; state.readLocked = true;
  const q = state.currentText.questions[state.readQIndex];
  const btns = document.querySelectorAll('#options-read .option-btn');
  btns.forEach(b => b.classList.add('disabled'));
  btns.forEach((b, i) => {
    if (i === q.correct) b.classList.add('correct');
    else if (i === idx && idx !== q.correct) b.classList.add('wrong');
  });
  _readReveal(idx === q.correct, q.explanation);
}

function answerReadTF(val) {
  if (state.readLocked) return; state.readLocked = true;
  const q = state.currentText.questions[state.readQIndex];
  const btns = document.querySelectorAll('#options-read .option-btn');
  btns.forEach(b => b.classList.add('disabled'));
  // btn[0]=Sant(true), btn[1]=Falskt(false)
  const correctIdx = q.answer ? 0 : 1, chosenIdx = val ? 0 : 1;
  btns.forEach((b, i) => {
    if (i === correctIdx) b.classList.add('correct');
    else if (i === chosenIdx) b.classList.add('wrong');
  });
  _readReveal(val === q.answer, q.explanation);
}

function answerReadShort() {
  if (state.readLocked) return;
  const q = state.currentText.questions[state.readQIndex];
  const inp = document.getElementById('read-short-input');
  if (!inp) return;
  const val = _norm(inp.value);
  if (!val) return;
  state.readLocked = true;
  const accepted = [q.answer].concat(q.accept || []).map(_norm);
  const isCorrect = accepted.includes(val);
  inp.disabled = true;
  inp.classList.add(isCorrect ? 'border-green-400' : 'border-red-400');
  const btn = inp.nextElementSibling; if (btn) btn.disabled = true;
  const exp = (q.explanation || '') + (isCorrect ? '' : ` <b>Respuesta:</b> ${q.answer}`);
  _readReveal(isCorrect, exp);
}

function nextReadQuestion() {
  state.readQIndex++;
  renderReadQuestion();
}

function showReadResult() {
  const correct = state.readAnswers.filter(Boolean).length;
  const total = state.readAnswers.length;
  const pct = Math.round((correct / total) * 100);
  document.getElementById('read-questions-container').innerHTML = '';
  document.getElementById('read-next-btn').classList.add('hidden');
  const res = document.getElementById('read-result');
  res.classList.remove('hidden');
  const passed = pct >= 60; // se necesita 60% para dar la lectura por dominada
  document.getElementById('read-result-emoji').textContent = pct >= 80 ? '🎉' : passed ? '💪' : '📚';
  document.getElementById('read-result-score').textContent = `${correct} / ${total}`;
  document.getElementById('read-result-msg').textContent = passed
    ? '¡Bien hecho! Lectura completada.'
    : 'Necesitas al menos 60% para completarla. ¡Inténtalo de nuevo!';
  // Solo se marca como completada si APROBÓ (≥60%). Si falló, no cuenta.
  try {
    if (passed && typeof markCompleted === 'function' && state.currentText) {
      const cid = state.currentText.id || state.readItemIndex;
      markCompleted('reading', state.level + ':read:' + cid, state.level, pct);
    }
  } catch (e) {}
}

function nextText() {
  const items = DB[state.level].read || [];
  openText(Math.floor(Math.random() * items.length));
}

// ── WRITE MODE ────────────────────────────────────────────────
function initWrite() {
  const items = DB[state.level].write || [];
  document.getElementById('write-header-sub').textContent = `${LEVEL_LABEL[state.level]||state.level} — Producción escrita`;
  document.getElementById('write-area').classList.add('hidden');
  const grid = document.getElementById('write-grid');
  grid.classList.remove('hidden'); // vuelve a mostrar la lista (fix pantalla en blanco)
  grid.innerHTML = '';
  if (items.length === 0) {
    grid.innerHTML = '<div class="text-center py-12 text-gray-400"><div class="text-4xl mb-2">📭</div><p>No hay tareas disponibles.</p></div>';
    showView('write');
    return;
  }
  items.forEach((item, i) => {
    grid.innerHTML += `
      <div class="card-hover glass rounded-2xl p-5 shadow border border-blue-100 cursor-pointer flex items-center gap-4" onclick="openWrite(${i})">
        <div class="w-12 h-12 bg-purple-100 rounded-xl flex items-center justify-center text-xl flex-shrink-0">${item.icon || '✍️'}</div>
        <div class="flex-1">
          <div class="font-bold text-gray-800">${item.title}</div>
          <div class="text-xs text-gray-400 mt-0.5">${item.words || ''}</div>
        </div>
        <div class="text-gray-300">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"/></svg>
        </div>
      </div>`;
  });
  showView('write');
}

function openWrite(index) {
  const items = DB[state.level].write || [];
  state.currentWrite = items[index];
  state.writeIndex = index;
  state.writeSubmitted = false;
  state.hintIndex = 0;

  const _wg = document.getElementById('write-grid'); if (_wg) _wg.classList.add('hidden');
  document.getElementById('write-area').classList.remove('hidden');
  window.scrollTo({ top: 0, behavior: 'smooth' });

  const t = state.currentWrite;
  document.getElementById('write-title').textContent = t.title;
  document.getElementById('write-words').textContent = t.words || '';
  document.getElementById('write-icon').textContent = t.icon || '✍️';
  document.getElementById('write-prompt').innerHTML = (t.prompt || '').replace(/\n/g, '<br>');
  // Requisitos de la tarea (guía, no la respuesta)
  const reqLines = (t.criteria && t.criteria.length) ? t.criteria : (t.selfCheck || []);
  document.getElementById('write-reqs').innerHTML = reqLines.map(r =>
    `<div class="flex items-start gap-2 text-sm text-gray-600"><span class="text-swe-blue mt-0.5">•</span>${r}</div>`).join('');
  // Restaura borrador local (localStorage, no ocupa base de datos)
  const ta = document.getElementById('write-textarea');
  ta.value = _loadWriteDraft(t.id) || '';
  countWords();
  document.getElementById('write-hint').classList.add('hidden');
  document.getElementById('write-useful').classList.add('hidden');
  const fb = document.getElementById('write-feedback'); fb.classList.add('hidden'); fb.innerHTML = '';
}

function randomWrite() {
  const items = DB[state.level].write || [];
  if (items.length === 0) return;
  openWrite(Math.floor(Math.random() * items.length));
}

function backToWriteList() {
  document.getElementById('write-area').classList.add('hidden');
  try { initWrite(); } catch (e) { const g = document.getElementById('write-grid'); if (g) g.classList.remove('hidden'); }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ── Borrador local (por alumno+ejercicio) — NO se guarda en la base de datos ──
function _writeDraftKey(id) { return 'scs_wdraft_' + state.level + '_' + id; }
function _saveWriteDraft(id, txt) { try { localStorage.setItem(_writeDraftKey(id), txt || ''); } catch (e) {} }
function _loadWriteDraft(id) { try { return localStorage.getItem(_writeDraftKey(id)) || ''; } catch (e) { return ''; } }

function countWords() {
  const ta = document.getElementById('write-textarea');
  const txt = (ta.value || '').trim();
  const words = txt ? txt.split(/\s+/).length : 0;
  document.getElementById('word-counter').textContent = `${words} ord`;
  if (state.currentWrite) _saveWriteDraft(state.currentWrite.id, ta.value);
}

// ── Botones de ayuda ──
function toggleHint() {
  const el = document.getElementById('write-hint');
  const hints = (state.currentWrite && state.currentWrite.hints) || [];
  if (!hints.length) { el.innerHTML = 'No hay pistas para esta tarea.'; el.classList.remove('hidden'); return; }
  if (el.classList.contains('hidden')) { el.classList.remove('hidden'); state.hintIndex = 0; }
  else { state.hintIndex = (state.hintIndex + 1) % hints.length; }
  el.innerHTML = '💡 ' + hints[state.hintIndex] + (hints.length > 1 ? ` <span class="text-[11px] text-amber-500">(${state.hintIndex + 1}/${hints.length} — toca para otra)</span>` : '');
}
function toggleUseful() {
  const el = document.getElementById('write-useful');
  if (!el.classList.contains('hidden')) { el.classList.add('hidden'); return; }
  const words = (state.currentWrite && state.currentWrite.useful) || [];
  el.innerHTML = '<div class="text-xs font-bold text-blue-700 mb-2">Palabras útiles (no es la respuesta)</div><div class="flex flex-wrap gap-2">' +
    words.map(w => `<span class="bg-white border border-blue-200 text-blue-800 text-sm px-2.5 py-1 rounded-full">${w}</span>`).join('') + '</div>';
  el.classList.remove('hidden');
}

// ── Comprobaciones OBJETIVAS (sin IA) ──
function _wCount(t) { t = (t || '').trim(); return t ? t.split(/\s+/).length : 0; }
function _wGreet(t) { return /(^|\W)(hej|hallå|hejsan|god\s?morgon|goddag|tjena|tja)\b/i.test(t || ''); }
function _wClose(t) { return /(hälsningar|mvh|kram|vi ses|ha det bra|vänliga hälsningar|hej då)/i.test(t || ''); }
function _wKey(t, k) { return (t || '').toLowerCase().includes(String(k).toLowerCase()); }
function _writeChecks(task, text) {
  const req = task.req || {}, n = _wCount(text), checks = [];
  if (req.min != null || req.max != null) {
    const okLen = (req.min == null || n >= req.min) && (req.max == null || n <= req.max);
    const range = (req.min != null && req.max != null) ? (req.min + '–' + req.max) : (req.min != null ? ('mín. ' + req.min) : ('máx. ' + req.max));
    checks.push({ label: `Extensión: ${range} palabras (llevas ${n})`, ok: okLen });
  }
  if (req.greeting) checks.push({ label: 'Empezar con un saludo (Hej…)', ok: _wGreet(text) });
  if (req.closing) checks.push({ label: 'Terminar con una despedida (Hälsningar…)', ok: _wClose(text) });
  if (req.question) checks.push({ label: 'Incluir una pregunta (con «?»)', ok: /\?/.test(text) });
  (req.keywords || []).forEach(k => checks.push({ label: `Incluir la palabra «${k}»`, ok: _wKey(text, k) }));
  return checks;
}

function submitWrite() {
  const ta = document.getElementById('write-textarea');
  const text = (ta.value || '').trim();
  if (!text) { showToast('Escribe tu respuesta antes de enviar.', 'info'); ta.focus(); return; }
  const t = state.currentWrite;
  _saveWriteDraft(t.id, text);
  const checks = _writeChecks(t, text);
  const met = checks.filter(c => c.ok).length, total = checks.length;
  const allOk = total === 0 ? true : met === total;
  state.writeSubmitted = true;
  // Guarda SOLO estado + puntuación objetiva (reutiliza user_progress, UPDATE del mismo registro).
  try {
    if (typeof progressMark === 'function') {
      progressMark('writing', state.level + ':write:' + t.id, {
        status: allOk ? 'completed' : 'in_progress',
        level: state.level,
        progress_value: total ? Math.round(met / total * 100) : 100,
        score: met, countAttempt: true
      });
    }
  } catch (e) {}
  _renderWriteFeedback(text, checks, allOk);
}

function _esc(s) { return String(s || '').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function _renderWriteFeedback(text, checks, allOk) {
  const t = state.currentWrite;
  const fb = document.getElementById('write-feedback');
  const reqHtml = checks.map(c => `<div class="flex items-start gap-2 text-sm ${c.ok ? 'text-green-700' : 'text-gray-500'}"><span>${c.ok ? '✅' : '⬜'}</span><span>${c.label}</span></div>`).join('');
  const selfHtml = (t.selfCheck || []).map(q => `<label class="flex items-start gap-2 text-sm text-gray-700 cursor-pointer"><input type="checkbox" class="mt-1 flex-shrink-0"><span>${q}</span></label>`).join('');
  const banner = allOk
    ? '<div class="bg-green-50 border border-green-200 text-green-800 rounded-xl p-3 text-sm font-bold">✅ Cumpliste los requisitos objetivos. ¡Tarea completada!</div>'
    : '<div class="bg-amber-50 border border-amber-200 text-amber-800 rounded-xl p-3 text-sm font-semibold">Aún faltan requisitos. Revísalos, edita tu texto y vuelve a enviar.</div>';
  fb.innerHTML = `
    <div class="glass rounded-2xl p-6 shadow border border-blue-100 mb-4">
      ${banner}
      <div class="mt-4">
        <div class="text-xs font-black text-gray-500 uppercase tracking-wide mb-1">Tu respuesta</div>
        <div class="bg-gray-50 rounded-xl p-3 text-sm text-gray-700" style="white-space:pre-wrap">${_esc(text)}</div>
      </div>
      <div class="mt-4">
        <div class="text-xs font-black text-gray-500 uppercase tracking-wide mb-1">Requisitos objetivos</div>
        ${reqHtml}
        <div class="text-[11px] text-gray-400 mt-1">Solo comprobamos elementos objetivos. La gramática la revisas tú abajo.</div>
      </div>
      ${(t.selfCheck && t.selfCheck.length) ? `<div class="mt-4">
        <div class="text-xs font-black text-gray-500 uppercase tracking-wide mb-1">Revisa tu texto (autoevaluación)</div>
        <div class="space-y-1.5">${selfHtml}</div>
      </div>` : ''}
      <div class="flex flex-wrap gap-2 mt-5">
        <button onclick="editWrite()" class="flex-1 border-2 border-swe-blue text-swe-blue py-2.5 rounded-xl font-bold text-sm hover:bg-blue-50">✏️ Editar y reenviar</button>
        <button onclick="compareExample()" class="flex-1 border border-gray-300 text-gray-600 py-2.5 rounded-xl font-bold text-sm hover:bg-gray-50">📄 Comparar con un ejemplo</button>
      </div>
      <div id="write-example" class="hidden mt-4"></div>
      <button onclick="nextWrite()" class="w-full ${allOk ? 'bg-swe-blue text-white hover:bg-swe-dark' : 'bg-gray-200 text-gray-600'} py-3 rounded-xl font-bold text-sm mt-3">Siguiente tarea →</button>
    </div>`;
  fb.classList.remove('hidden');
  fb.scrollIntoView({ behavior: 'smooth' });
}

function editWrite() {
  const ta = document.getElementById('write-textarea');
  document.getElementById('write-editor').scrollIntoView({ behavior: 'smooth' });
  ta.focus();
}

// El ejemplo SOLO está disponible tras enviar (el botón vive en el panel de feedback).
function compareExample() {
  const t = state.currentWrite;
  const el = document.getElementById('write-example');
  el.innerHTML = `<div class="bg-blue-50 border border-blue-200 rounded-xl p-4">
    <div class="text-xs font-bold text-blue-700 mb-1">Un ejemplo (hay muchas respuestas correctas)</div>
    <div class="text-sm text-gray-700 leading-relaxed italic" style="white-space:pre-wrap">${_esc(t.example || '')}</div>
  </div>`;
  el.classList.remove('hidden');
  el.scrollIntoView({ behavior: 'smooth' });
}

function clearWrite() {
  const ta = document.getElementById('write-textarea'); ta.value = '';
  document.getElementById('word-counter').textContent = '0 ord';
  if (state.currentWrite) _saveWriteDraft(state.currentWrite.id, '');
  const fb = document.getElementById('write-feedback'); fb.classList.add('hidden');
}

function nextWrite() {
  const items = DB[state.level].write || [];
  const nextIdx = (state.writeIndex + 1) % items.length;
  openWrite(nextIdx);
}

// ── SPEAK MODE ────────────────────────────────────────────────
function initSpeak() {
  const items = DB[state.level].speak || [];
  document.getElementById('speak-header-sub').textContent = `${LEVEL_LABEL[state.level]||state.level} — Expresión oral`;
  document.getElementById('speak-area').classList.add('hidden');
  const grid = document.getElementById('speak-grid');
  grid.innerHTML = '';
  if (items.length === 0) {
    grid.innerHTML = '<div class="col-span-2 text-center py-12 text-gray-400"><div class="text-4xl mb-2">📭</div><p>No hay situaciones disponibles.</p></div>';
    showView('speak');
    return;
  }
  items.forEach((item, i) => {
    grid.innerHTML += `
      <div class="card-hover glass rounded-2xl p-5 shadow border border-orange-100 cursor-pointer" onclick="openSpeak(${i})">
        <div class="flex items-center gap-3 mb-2">
          <span class="text-2xl">${item.icon || '🗣️'}</span>
          <div>
            <div class="font-bold text-gray-800">${item.title}</div>
            <div class="text-xs text-gray-500">${item.context || ''}</div>
          </div>
        </div>
        <div class="text-xs text-orange-500 font-medium mt-2">${item.teacherQuestions?.length || 0} preguntas del prof →</div>
      </div>`;
  });
  showView('speak');
}

function openSpeak(index) {
  const items = DB[state.level].speak || [];
  state.currentSpeak = items[index];
  state.speakIndex = index;

  document.getElementById('speak-area').classList.remove('hidden');
  document.getElementById('speak-area').scrollIntoView({ behavior: 'smooth' });

  document.getElementById('speak-icon').textContent = state.currentSpeak.icon || '🗣️';
  document.getElementById('speak-title').textContent = state.currentSpeak.title;
  document.getElementById('speak-context').textContent = state.currentSpeak.context || '';
  document.getElementById('card-a').innerHTML = (state.currentSpeak.cardA || '').replace(/\n/g, '<br>');
  document.getElementById('card-b').innerHTML = (state.currentSpeak.cardB || '').replace(/\n/g, '<br>');

  const tq = document.getElementById('teacher-questions');
  tq.innerHTML = (state.currentSpeak.teacherQuestions || []).map(q =>
    `<div class="flex items-start gap-2 text-sm text-gray-700">
      <span class="text-purple-400 mt-0.5 flex-shrink-0">❓</span>
      <span>${q}</span>
    </div>`
  ).join('');

  const ph = document.getElementById('useful-phrases');
  ph.innerHTML = (state.currentSpeak.phrases || []).map(p =>
    `<span class="text-xs bg-white border border-green-200 text-green-700 px-3 py-1.5 rounded-full cursor-pointer hover:bg-green-100 transition-colors" onclick="speak('${p.replace(/'/g, "\\'")}')">🔊 ${p}</span>`
  ).join('');
}

function randomSpeak() {
  const items = DB[state.level].speak || [];
  if (items.length === 0) return;
  openSpeak(Math.floor(Math.random() * items.length));
}

function nextSpeak() {
  const items = DB[state.level].speak || [];
  const nextIdx = (state.speakIndex + 1) % items.length;
  openSpeak(nextIdx);
}

// ── TEST MODE ─────────────────────────────────────────────────
function initTest() {
  const questions = DB[state.level].test || [];
  document.getElementById('test-header-sub').textContent = `${LEVEL_LABEL[state.level]||state.level} — Prueba completa`;
  document.getElementById('test-intro-title').textContent = `Prueba ${LEVEL_LABEL[state.level]||state.level}`;
  document.getElementById('test-q-count').textContent = `${questions.length} preguntas`;
  document.getElementById('test-intro').classList.remove('hidden');
  document.getElementById('test-questions').classList.add('hidden');
  document.getElementById('test-results').classList.add('hidden');
  showView('test');
}

function startTest() {
  const all = [...(DB[state.level].test || [])];
  // Shuffle
  state.testQuestions = all.sort(() => Math.random() - 0.5).map(shuffleOptions);
  state.testIndex = 0;
  state.testScore = 0;
  state.testAnswered = false;

  document.getElementById('test-intro').classList.add('hidden');
  document.getElementById('test-questions').classList.remove('hidden');
  document.getElementById('test-results').classList.add('hidden');
  renderTestQuestion();
}

function renderTestQuestion() {
  const q = state.testQuestions[state.testIndex];
  const total = state.testQuestions.length;
  const pct = (state.testIndex / total) * 100;

  document.getElementById('test-q-label').textContent = `Pregunta ${state.testIndex + 1} de ${total}`;
  document.getElementById('test-score-live').textContent = `${state.testScore} ✓`;
  document.getElementById('test-progress-bar').style.width = pct + '%';
  document.getElementById('test-q-category').textContent = q.category || '';
  document.getElementById('test-q-text').textContent = q.text;
  document.getElementById('test-feedback').classList.add('hidden');
  document.getElementById('test-next-btn').classList.add('hidden');
  state.testAnswered = false;

  const opts = document.getElementById('test-options');
  opts.innerHTML = q.options.map((opt, i) => `
    <button onclick="answerTest(${i})" class="option-btn w-full text-left px-4 py-3.5 border-2 border-gray-200 rounded-xl text-sm font-medium text-gray-700 flex items-center gap-3">
      <span class="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center font-bold text-gray-500 flex-shrink-0">${'ABCD'[i]}</span>
      ${opt}
    </button>`).join('');
}

function answerTest(idx) {
  if (state.testAnswered) return;
  state.testAnswered = true;
  const q = state.testQuestions[state.testIndex];
  const btns = document.querySelectorAll('#test-options .option-btn');
  btns.forEach(b => b.classList.add('disabled'));
  btns.forEach((b, i) => {
    if (i === q.correct) b.classList.add('correct');
    else if (i === idx && idx !== q.correct) b.classList.add('wrong');
  });

  const isCorrect = idx === q.correct;
  if (isCorrect) { state.testScore++; state.stats.correct++; saveStats(); updateStats(); }

  const fb = document.getElementById('test-feedback');
  fb.classList.remove('hidden');
  fb.className = `mt-4 p-4 rounded-xl ${isCorrect ? 'bg-green-50 border border-green-200' : 'bg-red-50 border border-red-200'}`;
  document.getElementById('test-feedback-text').textContent = isCorrect ? '✅ ¡Correcto!' : `❌ Incorrecto — La respuesta correcta es: ${q.options[q.correct]}`;
  document.getElementById('test-feedback-text').className = `font-semibold text-sm ${isCorrect ? 'text-green-700' : 'text-red-700'}`;
  document.getElementById('test-feedback-explain').textContent = q.explanation || '';
  document.getElementById('test-next-btn').classList.remove('hidden');
}

function nextTestQuestion() {
  state.testIndex++;
  if (state.testIndex >= state.testQuestions.length) {
    finishTest();
  } else {
    renderTestQuestion();
  }
}

function finishTest() {
  const total = state.testQuestions.length;
  const score = state.testScore;
  const pct = Math.round((score / total) * 100);
  const passed = pct >= 70;

  document.getElementById('test-questions').classList.add('hidden');
  document.getElementById('test-results').classList.remove('hidden');

  document.getElementById('result-emoji').textContent = passed ? '🎉' : '📚';
  const badge = document.getElementById('result-passed-badge');
  badge.textContent = passed ? '✅ GODKÄND — Aprobado' : '❌ UNDERKÄND — Reprobado';
  badge.className = `inline-flex items-center gap-2 px-5 py-2 rounded-full font-bold text-lg mb-3 ${passed ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-700'}`;
  document.getElementById('result-score').textContent = `${score} / ${total}`;
  document.getElementById('result-pct').textContent = `${pct}%`;
  document.getElementById('result-msg').textContent = passed
    ? '¡Excelente! Estás preparado para el examen SFI.'
    : `Necesitas el 70% para aprobar. ¡Sigue practicando, tú puedes!`;

  const bar = document.getElementById('result-bar');
  setTimeout(() => {
    bar.style.width = pct + '%';
    bar.className = `h-5 rounded-full transition-all duration-1000 ${passed ? 'bg-green-500' : 'bg-red-400'}`;
  }, 100);
}

function restartTest() {
  initTest();
}

// ── STATS ─────────────────────────────────────────────────────
function loadStats() {
  try {
    const s = JSON.parse(localStorage.getItem('scs_stats') || '{}');
    state.stats = { sessions: s.sessions || 0, correct: s.correct || 0, streak: s.streak || 0 };
  } catch(e) {}
}

function saveStats() {
  localStorage.setItem('scs_stats', JSON.stringify(state.stats));
  // Cross-device: guarda también en Supabase (fila meta) para que el avance siga al alumno.
  try {
    if (typeof progressMark === 'function' && window._sbSession && window._sbSession.id) {
      progressMark('meta', 'stats', { status: 'in_progress', score: state.stats.correct || 0, progress_value: state.stats.sessions || 0 });
    }
  } catch (e) {}
}

function updateStats() {
  document.getElementById('stat-sessions').textContent = state.stats.sessions;
  document.getElementById('stat-correct').textContent = state.stats.correct;
  document.getElementById('stat-streak').textContent = `${state.stats.streak}🔥`;
}

// ── TOAST ─────────────────────────────────────────────────────
function showToast(msg, type = 'info') {
  const t = document.getElementById('toast');
  const colors = { info: '#006AA7', success: '#16A34A', error: '#DC2626', warning: '#D97706' };
  t.style.background = colors[type] || colors.info;
  t.textContent = msg;
  t.classList.remove('hidden');
  setTimeout(() => t.classList.add('hidden'), 3000);
}

// ── Mezclar las opciones de una pregunta (para que la correcta no sea siempre la A) ──
// Solo aplica a opción múltiple (options + correct numérico). No toca 'ordenar palabras'.
function shuffleOptions(q) {
  if (!q || !Array.isArray(q.options) || typeof q.correct !== 'number') return q;
  if (q.type === 'order') return q;
  const paired = q.options.map((opt, i) => ({ opt, ok: i === q.correct }));
  for (let i = paired.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [paired[i], paired[j]] = [paired[j], paired[i]];
  }
  return { ...q, options: paired.map(p => p.opt), correct: paired.findIndex(p => p.ok) };
}

// ── ADMIN ─────────────────────────────────────────────────────
function goAdmin() {
  stopSpeech();
  // Panel antiguo retirado: cualquier acceso lleva al dashboard nuevo (único panel).
  if (isAdminUser() && typeof goDashboardV2 === 'function') { goDashboardV2(); return; }
  if (!isAdminUser()) {
    if (window._sbSession) { showToast('No tienes acceso de administrador.', 'error'); return; }
    _wantAdmin = true;
    _adminLoginMode();
    showView('login');
    showToast('Inicia sesión con tu cuenta de administrador', 'info');
    return;
  }
  state.adminLoggedIn = true;
  const lg = document.getElementById('admin-login'); if (lg) lg.classList.add('hidden');
  const pn = document.getElementById('admin-panel'); if (pn) pn.classList.remove('hidden');
  adminTab('dashboard');
  showView('admin');
}

function adminLogin() {
  if (isAdminUser()) {
    state.adminLoggedIn = true;
    document.getElementById('admin-login')?.classList.add('hidden');
    document.getElementById('admin-panel')?.classList.remove('hidden');
    adminTab('dashboard');
    showToast('¡Bienvenida! 👋', 'success');
  } else {
    showToast('No tienes acceso de administrador.', 'error');
  }
}

function adminLogout() {
  state.adminLoggedIn = false;
  showToast('Sesión cerrada', 'info');
  goHome();
}

function adminTab(tab) {
  state.adminTab = tab;
  document.querySelectorAll('.admin-tab-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });

  const dashSection     = document.getElementById('admin-dashboard-section');
  const studentsSection = document.getElementById('admin-students-section');
  const configSection   = document.getElementById('admin-config-section');
  const reviewsSection  = document.getElementById('admin-reviews-section');
  const cobrosSection   = document.getElementById('admin-cobros-section');
  const contentList     = document.getElementById('admin-content-list');
  const levelSelector   = document.querySelector('.admin-level-selector');

  // Hide all special sections first
  if (dashSection)     dashSection.classList.add('hidden');
  if (studentsSection) studentsSection.classList.add('hidden');
  if (configSection)   configSection.classList.add('hidden');
  if (reviewsSection)  reviewsSection.classList.add('hidden');
  if (cobrosSection)   cobrosSection.classList.add('hidden');
  if (contentList)     contentList.classList.remove('hidden');
  document.querySelectorAll('#admin-panel .glass').forEach(el => {
    if (el.querySelector('#admin-form') || el.querySelector('#import-file')) el.classList.remove('hidden');
  });

  if (tab === 'dashboard') {
    if (dashSection) dashSection.classList.remove('hidden');
    if (contentList) contentList.classList.add('hidden');
    document.querySelectorAll('#admin-panel .glass').forEach(el => {
      if (el.querySelector('#admin-form') || el.querySelector('#import-file')) el.classList.add('hidden');
    });
    renderAdminDashboard();
  } else if (tab === 'students') {
    if (studentsSection) studentsSection.classList.remove('hidden');
    if (contentList) contentList.classList.add('hidden');
    document.querySelectorAll('#admin-panel .glass').forEach(el => {
      if (el.querySelector('#admin-form') || el.querySelector('#import-file')) el.classList.add('hidden');
    });
    renderStudents();
  } else if (tab === 'config') {
    if (configSection) configSection.classList.remove('hidden');
    if (contentList) contentList.classList.add('hidden');
    document.querySelectorAll('#admin-panel .glass').forEach(el => {
      if (el.querySelector('#admin-form') || el.querySelector('#import-file')) el.classList.add('hidden');
    });
    loadStripeConfigUI();
  } else if (tab === 'reviews') {
    if (reviewsSection) reviewsSection.classList.remove('hidden');
    if (contentList) contentList.classList.add('hidden');
    document.querySelectorAll('#admin-panel .glass').forEach(el => {
      if (el.querySelector('#admin-form') || el.querySelector('#import-file')) el.classList.add('hidden');
    });
    renderAdminReviews();
  } else if (tab === 'cobros') {
    if (cobrosSection) cobrosSection.classList.remove('hidden');
    if (contentList) contentList.classList.add('hidden');
    document.querySelectorAll('#admin-panel .glass').forEach(el => {
      if (el.querySelector('#admin-form') || el.querySelector('#import-file')) el.classList.add('hidden');
    });
    renderCashPayments();
  } else {
    renderAdminContent();
    renderAdminForm();
  }
}

function adminLevel(level) {
  state.adminLevel = level;
  document.querySelectorAll('.admin-level-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.level === level);
  });
  renderAdminContent();
  renderAdminForm();
}

function renderAdminContent() {
  const items = DB[state.adminLevel]?.[state.adminTab] || [];
  const container = document.getElementById('admin-content-list');
  if (items.length === 0) {
    container.innerHTML = `<div class="text-center py-6 text-gray-400 text-sm">No hay contenido. Usa el formulario de abajo para agregar.</div>`;
    renderAdminForm();
    return;
  }
  container.innerHTML = items.map((item, i) => `
    <div class="glass rounded-xl p-4 border border-gray-200 flex items-start justify-between gap-3">
      <div class="flex-1 min-w-0">
        <div class="font-semibold text-gray-800 text-sm">${item.title || item.text?.substring(0,50) || 'Sin título'}</div>
        <div class="text-xs text-gray-400 mt-0.5">${item.topic || item.tag || item.category || ''} ${item.questions ? '· ' + item.questions.length + ' preguntas' : ''}</div>
      </div>
      <button onclick="deleteAdminItem(${i})" class="text-red-400 hover:text-red-600 transition-colors flex-shrink-0 text-sm">🗑️</button>
    </div>`).join('');
  renderAdminForm();
}

function renderAdminForm() {
  const form = document.getElementById('admin-form');
  const tab = state.adminTab;

  if (tab === 'listen') {
    form.innerHTML = `
      <div class="space-y-3">
        <div><label class="text-sm font-medium text-gray-700 block mb-1">Título del audio *</label>
          <input id="f-title" class="w-full border-2 border-gray-200 rounded-xl px-3 py-2 text-sm focus:border-swe-blue focus:outline-none" placeholder="Ej: I butiken"></div>
        <div><label class="text-sm font-medium text-gray-700 block mb-1">Tema</label>
          <input id="f-topic" class="w-full border-2 border-gray-200 rounded-xl px-3 py-2 text-sm focus:border-swe-blue focus:outline-none" placeholder="Ej: Supermercado"></div>
        <div><label class="text-sm font-medium text-gray-700 block mb-1">Texto del audio en sueco *</label>
          <textarea id="f-text" rows="4" class="w-full border-2 border-gray-200 rounded-xl px-3 py-2 text-sm focus:border-swe-blue focus:outline-none resize-none" placeholder="Escribe el diálogo o texto en sueco que se leerá en voz alta..."></textarea></div>
        <div><label class="text-sm font-medium text-gray-700 block mb-1">Pregunta 1</label>
          <input id="f-q1" class="w-full border-2 border-gray-200 rounded-xl px-3 py-2 text-sm focus:border-swe-blue focus:outline-none" placeholder="Texto de la pregunta">
          <div class="grid grid-cols-2 gap-2 mt-2">
            <input id="f-q1a" class="border border-gray-200 rounded-lg px-2 py-1.5 text-xs" placeholder="Opción A">
            <input id="f-q1b" class="border border-gray-200 rounded-lg px-2 py-1.5 text-xs" placeholder="Opción B">
            <input id="f-q1c" class="border border-gray-200 rounded-lg px-2 py-1.5 text-xs" placeholder="Opción C">
            <input id="f-q1d" class="border border-gray-200 rounded-lg px-2 py-1.5 text-xs" placeholder="Opción D">
          </div>
          <select id="f-q1c-idx" class="mt-2 w-full border border-gray-200 rounded-lg px-2 py-1.5 text-xs">
            <option value="0">Correcta: A</option><option value="1">Correcta: B</option>
            <option value="2">Correcta: C</option><option value="3">Correcta: D</option>
          </select>
          <input id="f-q1ex" class="mt-1 w-full border border-gray-200 rounded-lg px-2 py-1.5 text-xs" placeholder="Explicación de la respuesta correcta">
        </div>
      </div>`;
  } else if (tab === 'read') {
    form.innerHTML = `
      <div class="space-y-3">
        <input id="f-title" class="w-full border-2 border-gray-200 rounded-xl px-3 py-2 text-sm focus:border-swe-blue focus:outline-none" placeholder="Título del texto *">
        <input id="f-tag" class="w-full border-2 border-gray-200 rounded-xl px-3 py-2 text-sm focus:border-swe-blue focus:outline-none" placeholder="Etiqueta temática (ej: Familia)">
        <textarea id="f-text" rows="5" class="w-full border-2 border-gray-200 rounded-xl px-3 py-2 text-sm focus:border-swe-blue focus:outline-none resize-none" placeholder="Texto en sueco para leer *"></textarea>
        <div class="text-xs text-gray-500">Agrega las preguntas desde el editor JSON o contacta a soporte para más opciones.</div>
      </div>`;
  } else if (tab === 'write') {
    form.innerHTML = `
      <div class="space-y-3">
        <input id="f-title" class="w-full border-2 border-gray-200 rounded-xl px-3 py-2 text-sm focus:border-swe-blue focus:outline-none" placeholder="Título de la tarea de escritura *">
        <input id="f-words" class="w-full border-2 border-gray-200 rounded-xl px-3 py-2 text-sm focus:border-swe-blue focus:outline-none" placeholder="Número de palabras (ej: 30-50 ord)">
        <textarea id="f-prompt" rows="4" class="w-full border-2 border-gray-200 rounded-xl px-3 py-2 text-sm focus:border-swe-blue focus:outline-none resize-none" placeholder="Instrucciones / consigna para el alumno *"></textarea>
        <textarea id="f-example" rows="4" class="w-full border-2 border-gray-200 rounded-xl px-3 py-2 text-sm focus:border-swe-blue focus:outline-none resize-none" placeholder="Ejemplo de respuesta excelente (opcional)"></textarea>
      </div>`;
  } else if (tab === 'speak') {
    form.innerHTML = `
      <div class="space-y-3">
        <input id="f-title" class="w-full border-2 border-gray-200 rounded-xl px-3 py-2 text-sm focus:border-swe-blue focus:outline-none" placeholder="Título de la situación *">
        <input id="f-context" class="w-full border-2 border-gray-200 rounded-xl px-3 py-2 text-sm focus:border-swe-blue focus:outline-none" placeholder="Contexto (ej: En el médico)">
        <textarea id="f-cardA" rows="3" class="w-full border-2 border-gray-200 rounded-xl px-3 py-2 text-sm focus:border-swe-blue focus:outline-none resize-none" placeholder="Tarjeta Estudiante A (instrucciones para A) *"></textarea>
        <textarea id="f-cardB" rows="3" class="w-full border-2 border-gray-200 rounded-xl px-3 py-2 text-sm focus:border-swe-blue focus:outline-none resize-none" placeholder="Tarjeta Estudiante B (instrucciones para B) *"></textarea>
        <textarea id="f-phrases" rows="2" class="w-full border-2 border-gray-200 rounded-xl px-3 py-2 text-sm focus:border-swe-blue focus:outline-none resize-none" placeholder="Frases útiles (separadas por punto y coma ; )"></textarea>
      </div>`;
  } else if (tab === 'test') {
    form.innerHTML = `
      <div class="space-y-3">
        <select id="f-category" class="w-full border-2 border-gray-200 rounded-xl px-3 py-2 text-sm focus:border-swe-blue focus:outline-none">
          <option>Gramática</option><option>Vocabulario</option><option>Comprensión</option><option>Pronunciación</option>
        </select>
        <input id="f-qtext" class="w-full border-2 border-gray-200 rounded-xl px-3 py-2 text-sm focus:border-swe-blue focus:outline-none" placeholder="Texto de la pregunta *">
        <div class="grid grid-cols-2 gap-2">
          <input id="f-o0" class="border border-gray-200 rounded-lg px-2 py-1.5 text-xs" placeholder="Opción A *">
          <input id="f-o1" class="border border-gray-200 rounded-lg px-2 py-1.5 text-xs" placeholder="Opción B *">
          <input id="f-o2" class="border border-gray-200 rounded-lg px-2 py-1.5 text-xs" placeholder="Opción C *">
          <input id="f-o3" class="border border-gray-200 rounded-lg px-2 py-1.5 text-xs" placeholder="Opción D *">
        </div>
        <select id="f-correct" class="w-full border-2 border-gray-200 rounded-xl px-3 py-2 text-sm focus:border-swe-blue focus:outline-none">
          <option value="0">Respuesta correcta: A</option><option value="1">Respuesta correcta: B</option>
          <option value="2">Respuesta correcta: C</option><option value="3">Respuesta correcta: D</option>
        </select>
        <input id="f-explain" class="w-full border-2 border-gray-200 rounded-xl px-3 py-2 text-sm focus:border-swe-blue focus:outline-none" placeholder="Explicación de la respuesta">
      </div>`;
  }
}

function adminSave() {
  const tab = state.adminTab;
  const level = state.adminLevel;
  let item = null;

  if (tab === 'listen') {
    const title = document.getElementById('f-title')?.value.trim();
    const text = document.getElementById('f-text')?.value.trim();
    if (!title || !text) { showToast('Título y texto son obligatorios', 'error'); return; }
    const q1 = document.getElementById('f-q1')?.value.trim();
    const questions = [];
    if (q1) {
      questions.push({
        text: q1,
        options: [
          document.getElementById('f-q1a')?.value || 'A',
          document.getElementById('f-q1b')?.value || 'B',
          document.getElementById('f-q1c')?.value || 'C',
          document.getElementById('f-q1d')?.value || 'D',
        ],
        correct: parseInt(document.getElementById('f-q1c-idx')?.value || '0'),
        explanation: document.getElementById('f-q1ex')?.value || '',
      });
    }
    item = { id: 'custom-' + Date.now(), title, topic: document.getElementById('f-topic')?.value || '', text, icon: '🎧', duration: '~45s', questions };
  } else if (tab === 'read') {
    const title = document.getElementById('f-title')?.value.trim();
    const text = document.getElementById('f-text')?.value.trim();
    if (!title || !text) { showToast('Título y texto son obligatorios', 'error'); return; }
    item = { id: 'custom-' + Date.now(), title, tag: document.getElementById('f-tag')?.value || '', text, icon: '📖', questions: [] };
  } else if (tab === 'write') {
    const title = document.getElementById('f-title')?.value.trim();
    const prompt = document.getElementById('f-prompt')?.value.trim();
    if (!title || !prompt) { showToast('Título y consigna son obligatorios', 'error'); return; }
    item = { id: 'custom-' + Date.now(), title, words: document.getElementById('f-words')?.value || '', prompt, icon: '✍️', example: document.getElementById('f-example')?.value || '', checklist: [], criteria: [] };
  } else if (tab === 'speak') {
    const title = document.getElementById('f-title')?.value.trim();
    const cardA = document.getElementById('f-cardA')?.value.trim();
    const cardB = document.getElementById('f-cardB')?.value.trim();
    if (!title || !cardA) { showToast('Título y Tarjeta A son obligatorios', 'error'); return; }
    const phrasesRaw = document.getElementById('f-phrases')?.value || '';
    item = { id: 'custom-' + Date.now(), title, context: document.getElementById('f-context')?.value || '', cardA, cardB, icon: '🗣️', teacherQuestions: [], phrases: phrasesRaw.split(';').map(p => p.trim()).filter(Boolean) };
  } else if (tab === 'test') {
    const qtext = document.getElementById('f-qtext')?.value.trim();
    const o0 = document.getElementById('f-o0')?.value.trim();
    const o1 = document.getElementById('f-o1')?.value.trim();
    if (!qtext || !o0 || !o1) { showToast('Pregunta y al menos 2 opciones son obligatorias', 'error'); return; }
    item = {
      category: document.getElementById('f-category')?.value || 'Gramática',
      text: qtext,
      options: [o0, o1, document.getElementById('f-o2')?.value || 'C', document.getElementById('f-o3')?.value || 'D'],
      correct: parseInt(document.getElementById('f-correct')?.value || '0'),
      explanation: document.getElementById('f-explain')?.value || '',
    };
  }

  if (item) {
    saveCustomContent(level, tab, item);
    showToast('¡Guardado correctamente! ✅', 'success');
    renderAdminContent();
  }
}

function deleteAdminItem(index) {
  const items = DB[state.adminLevel]?.[state.adminTab];
  if (!items) return;
  items.splice(index, 1);
  // Also update localStorage
  const saved = JSON.parse(localStorage.getItem('scs_data') || '{}');
  if (saved[state.adminLevel]?.[state.adminTab]) {
    saved[state.adminLevel][state.adminTab].splice(index, 1);
    localStorage.setItem('scs_data', JSON.stringify(saved));
  }
  renderAdminContent();
  showToast('Elemento eliminado', 'info');
}

function exportData() {
  const data = JSON.stringify(DB, null, 2);
  const blob = new Blob([data], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'scs-data.json';
  a.click();
  showToast('Datos exportados', 'success');
}

function importData(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const data = JSON.parse(e.target.result);
      localStorage.setItem('scs_data', JSON.stringify(data));
      showToast('Datos importados. Recarga la página.', 'success');
    } catch(err) {
      showToast('Error al importar el archivo JSON', 'error');
    }
  };
  reader.readAsText(file);
}

// ═══════════════════════════════════════════════════════════
//  SISTEMA DE LOGIN Y GESTIÓN DE ALUMNOS
// ═══════════════════════════════════════════════════════════

// ── Device Fingerprint ────────────────────────────────────
function getDeviceKey() {
  const data = [
    navigator.userAgent,
    screen.width + 'x' + screen.height,
    Intl.DateTimeFormat().resolvedOptions().timeZone,
    navigator.language,
    screen.colorDepth
  ].join('|');
  let hash = 0;
  for (let i = 0; i < data.length; i++) {
    const char = data.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return 'dk_' + Math.abs(hash).toString(36);
}

const DEVICE_KEY = getDeviceKey();
const MAX_DEVICES = 2;

// ── Student Storage (Supabase) ────────────────────────────
let _lastStudentsError = null;
async function getStudents() {
  const result = await adminOps('list_students');
  // Si hubo error (sesión/permiso), NO borres los datos que ya tenías: solo marca el error
  if (result.error || !result.students) {
    _lastStudentsError = result.error || 'sin_datos';
    if (!_cachedStudents) _cachedStudents = [];
    return _cachedStudents;
  }
  _lastStudentsError = null;
  // Map snake_case DB columns → camelCase for existing UI code
  _cachedStudents = (result.students || []).map(s => ({
    id: s.id,
    name: s.name,
    email: s.email,
    active: s.active,
    status: s.status,
    price: s.price,
    paymentMethod: s.payment_method,
    stripeCustomerId: s.stripe_customer_id,
    stripeSubscriptionId: s.stripe_subscription_id,
    joinDate: s.join_date,
    nextPaymentDate: s.next_payment_date,
    deviceKeys: s.device_keys || [],
    createdAt: s.created_at,
    lastLogin: s.last_login,
    cancelsAt: s.cancels_at || null,
    level: s.level || null,
    grupo: s.grupo || null,
    phone: s.phone || null,
    lastPaymentDate: s.last_payment_date || null,
    payerEmail: s.payer_email || null,
  }));
  return _cachedStudents;
}

function saveStudents() { /* deprecated — use adminOps directly */ }

// ── Session (Supabase Auth) ───────────────────────────────
function getSession() {
  // Returns cached session (set on login or DOMContentLoaded check)
  return window._sbSession || null;
}

function clearSession() {
  window._sbSession = null;
  sb.auth.signOut();
}

// ── Login (Supabase Auth) ─────────────────────────────────
async function loginStudent() {
  const email    = (document.getElementById('login-email')?.value || '').trim().toLowerCase();
  const password = (document.getElementById('login-password')?.value || '').trim();
  const errEl    = document.getElementById('login-error');
  const btn      = document.getElementById('login-btn');

  const showErr = msg => {
    if (errEl) { errEl.textContent = msg; errEl.classList.remove('hidden'); }
    if (btn) { btn.disabled = false; btn.textContent = 'Entrar'; }
  };

  if (!email || !password) { showErr('Por favor ingresa tu correo y contraseña.'); return; }
  if (btn) { btn.disabled = true; btn.textContent = 'Verificando...'; }

  // 1. Auth via Supabase
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) { showErr('Correo o contraseña incorrectos. Verifica tus datos.'); return; }

  // 2. Check student record (RLS: student reads own row only)
  const { data: student, error: dbErr } = await sb
    .from('students')
    .select('active, status, name, device_keys')
    .eq('id', data.user.id)
    .single();

  const _isAdmin = ADMIN_EMAILS.includes((email || '').toLowerCase());

  if ((dbErr || !student) && !_isAdmin) {
    await sb.auth.signOut();
    showErr('Error al verificar tu cuenta. Contacta a Sophie.');
    return;
  }

  // Admin: entra siempre (aunque no tenga fila de alumno). Alumno inactivo: entra en modo bloqueado.
  const blocked = student ? !student.active : false;

  if (student && !blocked && !_isAdmin) {
    const deviceKeys = student.device_keys || [];
    const alreadyRegistered = deviceKeys.includes(DEVICE_KEY);
    if (!alreadyRegistered && deviceKeys.length >= MAX_DEVICES) {
      await sb.auth.signOut();
      showErr(`Límite de ${MAX_DEVICES} dispositivos alcanzado. Contacta a Sophie.`);
      return;
    }
    const updFields = alreadyRegistered
      ? { last_login: new Date().toISOString() }
      : { device_keys: [...deviceKeys, DEVICE_KEY], last_login: new Date().toISOString() };
    await sb.from('students').update(updFields).eq('id', data.user.id);
  }

  window._sbSession = {
    email: data.user.email, id: data.user.id,
    name: data.user.user_metadata?.name || data.user.user_metadata?.full_name || (student && student.name) || (_isAdmin ? 'Admin' : (email || '')),
    active: student ? student.active : true,
    status: student ? student.status : 'active',
  };
  errEl?.classList.add('hidden');
  if (btn) { btn.disabled = false; btn.textContent = 'Entrar'; }
  const adminBtn = document.getElementById('admin-btn-home');
  if (adminBtn) adminBtn.style.display = isAdminUser() ? '' : 'none';
  // Si el alumno venía desde /reseñas a dejar una reseña, lo devolvemos ahí.
  if (_returnToResenas) {
    _returnToResenas = false;
    showView('resenas'); initResenasPage();
    showToast('¡Listo! Ya puedes dejar tu reseña ⭐', 'success');
    return;
  }
  showView('home');
  renderHomeDashboard();
  initUnifiedProgress();
  showToast(_isAdmin ? '¡Bienvenida! Tienes acceso de administrador 👋' : (blocked ? `Hej ${student.name}. Tu suscripción está inactiva.` : `¡Välkommen, ${student.name}! 🇸🇪`), 'success');
  if (isAdminUser() && _wantAdmin) { _wantAdmin = false; goDashboardV2(); }
}

async function logoutStudent() {
  try { closeAccountModal(); } catch (e) {}
  try { closeMini(); closeComingSoon(); document.body.style.overflow = ''; } catch (e) {}
  // Libera ESTE dispositivo del límite: al salir ya no cuenta (así no se "queda guardado").
  try {
    const s = window._sbSession;
    if (s && s.id && typeof DEVICE_KEY !== 'undefined') {
      const { data: st } = await sb.from('students').select('device_keys').eq('id', s.id).single();
      if (st && Array.isArray(st.device_keys)) {
        const nk = st.device_keys.filter(k => k !== DEVICE_KEY);
        await sb.from('students').update({ device_keys: nk }).eq('id', s.id);
      }
    }
  } catch (e) {}
  window._sbSession = null;
  await sb.auth.signOut();
  // Limpia campos y muestra el login con correo/contraseña
  try { const em = document.getElementById('login-email'); if (em) em.value = ''; const pw = document.getElementById('login-password'); if (pw) pw.value = ''; } catch (e) {}
  showView('login');
  showToast('Utloggad', 'info');
}

async function manageSubscription() {
  showToast('Cargando portal...', 'info');
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { showToast('Debes iniciar sesión primero', 'error'); return; }

    // Obtener stripe_customer_id del alumno
    const { data: student } = await sb
      .from('students')
      .select('stripe_customer_id')
      .eq('id', session.user.id)
      .single();

    if (!student?.stripe_customer_id) {
      showToast('No tienes una suscripción activa de Stripe. Contacta a Sophie.', 'info');
      return;
    }

    // Pedir al Edge Function que cree una sesión del portal
    const res = await fetch(EDGE_FN, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': SUPABASE_ANON,
        'Authorization': `Bearer ${session.access_token}`
      },
      body: JSON.stringify({
        action: 'create_portal_session',
        data: {
          customer_id: student.stripe_customer_id,
          return_url: window.location.href
        }
      })
    });
    const result = await res.json();
    if (result.url) {
      window.location.href = result.url;
    } else {
      // Diagnóstico: registrar y mostrar el mensaje real de Stripe
      console.error('create_portal_session →', 'status', res.status, '| error:', result.error, '| code:', result.stripe_code, '| type:', result.stripe_type);
      showToast('Portal Stripe: ' + (result.error || 'error desconocido'), 'error');
    }
  } catch(e) {
    console.error('manageSubscription error:', e);
    showToast('Error al cargar el portal. Intenta de nuevo.', 'error');
  }
}

// ── Check session on load (Supabase Auth) ────────────────
document.addEventListener('DOMContentLoaded', async () => {
  // Detect password recovery link (from "forgot password" email)
  const hash = window.location.hash;
  if (hash.includes('type=recovery') || hash.includes('type=invite')) {
    showView('newpass');
    return;
  }
  if (new URLSearchParams(window.location.search).has('bienvenido')) { showView('welcome'); return; }
  // Rutas: "/" = landing de venta (público) · "/alumnos" = login · "/plataforma" = plataforma · "/reseñas" = reseñas
  const _rpath = (() => { try { return decodeURIComponent(window.location.pathname || ''); } catch (e) { return window.location.pathname || ''; } })();
  // Página pública de reseñas (no requiere iniciar sesión). Acepta /reseñas y /resenas.
  if (/\/rese[nñ]as\/?$/i.test(_rpath) || hash === '#resenas' || hash === '#reseñas') {
    showView('resenas'); initResenasPage(); return;
  }
  // Rutas públicas comerciales (no requieren sesión).
  if (/\/intensivos\/?$/i.test(_rpath)) { showView('programas'); return; }
  if (/\/membresia\/?$/i.test(_rpath) || /\/registro\/?$/i.test(_rpath)) { showView('membresia'); return; }
  if (/\/sobre-nosotros\/?$/i.test(_rpath)) { showView('nosotros'); return; }
  if (hash === '#admin' || /\/admin\/?$/i.test(_rpath)) _wantAdmin = true;
  const _isLoginPath = /\/alumnos\/?$/i.test(_rpath) || hash === '#login';
  const _isPlatformPath = /\/plataforma\/?$/i.test(_rpath) || _wantAdmin;

  const { data: { session } } = await sb.auth.getSession();
  if (session) {
    const _adm = ADMIN_EMAILS.includes((session.user.email || '').toLowerCase());
    const { data: student } = await sb
      .from('students').select('active, status').eq('id', session.user.id).single();
    if (student || _adm) {
      window._sbSession = { email: session.user.email, id: session.user.id, name: session.user.user_metadata?.name || session.user.user_metadata?.full_name || (student ? student.name : (session.user.email || '')), active: student ? student.active : true, status: student ? student.status : 'active' };
      const adminBtn = document.getElementById('admin-btn-home');
      if (adminBtn) adminBtn.style.display = isAdminUser() ? '' : 'none';
      // "/admin" → dashboard profesional
      if (_wantAdmin && isAdminUser()) { _wantAdmin = false; goDashboardV2(); return; }
      // "/plataforma" o "/alumnos" → plataforma del alumno
      if (_isPlatformPath || _isLoginPath) {
        showView('home');
        renderHomeDashboard();
        initUnifiedProgress();
        return;
      }
      // Raíz "/" u otra ruta pública → mostrar la landing AUNQUE haya sesión
      showView('alumnos');
      initAlumnosPage();
      return;
    }
    await sb.auth.signOut();
  }
  // Sin sesión válida:
  if (_wantAdmin) {
    // "/admin" sin sesión → pantalla de acceso profesional dedicada
    showView('adminlogin');
    return;
  }
  if (_isLoginPath || _isPlatformPath) {
    // "/alumnos" (login) o "/plataforma" sin sesión → pantalla de inicio de sesión
    showView('login');
    return;
  }
  // Raíz "/" o cualquier otra ruta pública → landing de venta
  showView('alumnos'); initAlumnosPage();
});

// ── Forgot password ───────────────────────────────────────
function goToLoginFromWelcome() {
  try { window.history.replaceState(null, '', window.location.pathname); } catch (e) {}
  showView('login');
}

// ── Aviso superior (se puede cerrar; cambia 'v1' si actualizas el mensaje) ──
const _ANNOUNCE_KEY = 'sc_banner_v1';
function _todayStr() { return new Date().toISOString().slice(0, 10); }
function dismissAnnounce() {
  const el = document.getElementById('announce-banner');
  if (el) el.style.display = 'none';
  // Se oculta solo por HOY; vuelve a aparecer mañana.
  try { localStorage.setItem(_ANNOUNCE_KEY, _todayStr()); } catch (e) {}
}
function initAnnounce() {
  try {
    if (localStorage.getItem(_ANNOUNCE_KEY) === _todayStr()) {
      const el = document.getElementById('announce-banner');
      if (el) el.style.display = 'none';
    }
  } catch (e) {}
}

// ═══════════════════════════════════════════════════════════
//  RESEÑAS (públicas) + SOPORTE
// ═══════════════════════════════════════════════════════════
const _AVATAR_COLORS = ['#006AA7','#10B981','#F59E0B','#8B5CF6','#EF4444','#EC4899','#0EA5E9','#14B8A6'];
function reviewAvatar(name) {
  const n = (name || '?').trim();
  const initial = (n.charAt(0) || '?').toUpperCase();
  let h = 0; for (let i=0;i<n.length;i++) h = (h*31 + n.charCodeAt(i)) & 0xffff;
  return { initial, color: _AVATAR_COLORS[h % _AVATAR_COLORS.length] };
}
// Muestra la foto de Google si existe; si no, un avatar con inicial y color.
function reviewAvatarHtml(rv, cls) {
  if (rv.avatar_url) return `<img src="${escHtml(rv.avatar_url)}" class="${cls} rounded-full object-cover flex-shrink-0" alt="" referrerpolicy="no-referrer">`;
  const av = reviewAvatar(rv.name);
  return `<div class="${cls} rounded-full flex items-center justify-center text-white font-bold flex-shrink-0" style="background:${av.color}">${av.initial}</div>`;
}
function starsHtml(n) {
  n = Math.round(n||0); let s = '';
  for (let i=1;i<=5;i++) s += `<span style="color:${i<=n?'#F59E0B':'#D1D5DB'}">★</span>`;
  return s;
}
function escHtml(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function fmtReviewDate(iso){ try { return new Date(iso).toLocaleDateString('es-ES',{day:'numeric',month:'long',year:'numeric'}); } catch(e){ return ''; } }

let _publicReviews = [];
let _reviewRating = 0;
let _reviewsPage = 0;

const REVIEW_COUNTRIES = [
  {c:'SE',n:'Suecia',f:'🇸🇪'},{c:'PE',n:'Perú',f:'🇵🇪'},{c:'MX',n:'México',f:'🇲🇽'},
  {c:'CO',n:'Colombia',f:'🇨🇴'},{c:'AR',n:'Argentina',f:'🇦🇷'},{c:'CL',n:'Chile',f:'🇨🇱'},
  {c:'EC',n:'Ecuador',f:'🇪🇨'},{c:'VE',n:'Venezuela',f:'🇻🇪'},{c:'ES',n:'España',f:'🇪🇸'},
  {c:'BO',n:'Bolivia',f:'🇧🇴'},{c:'GT',n:'Guatemala',f:'🇬🇹'},{c:'DO',n:'Rep. Dominicana',f:'🇩🇴'},
  {c:'HN',n:'Honduras',f:'🇭🇳'},{c:'PY',n:'Paraguay',f:'🇵🇾'},{c:'SV',n:'El Salvador',f:'🇸🇻'},
  {c:'NI',n:'Nicaragua',f:'🇳🇮'},{c:'CR',n:'Costa Rica',f:'🇨🇷'},{c:'PA',n:'Panamá',f:'🇵🇦'},
  {c:'UY',n:'Uruguay',f:'🇺🇾'},{c:'CU',n:'Cuba',f:'🇨🇺'},{c:'PR',n:'Puerto Rico',f:'🇵🇷'},
  {c:'US',n:'Estados Unidos',f:'🇺🇸'},{c:'OT',n:'Otro país',f:'🌎'},
];
const REVIEW_COUNTRY_MAP = {};
REVIEW_COUNTRIES.forEach(x => { REVIEW_COUNTRY_MAP[x.c] = x; });
function reviewFlag(rv) { const co = REVIEW_COUNTRY_MAP[rv && rv.country]; return co ? co.f : ''; }
function reviewCountryLabel(rv) { const co = REVIEW_COUNTRY_MAP[rv && rv.country]; return co ? ` · ${co.f} ${co.n}` : ''; }
// Comentario con "Ver más" si es largo (se recorta a 5 líneas y se expande al hacer clic)
function reviewCommentHtml(rv) {
  const c = escHtml(rv.comment);
  if ((rv.comment || '').length > 220) {
    return `<p class="text-gray-600 text-sm leading-relaxed" style="display:-webkit-box;-webkit-line-clamp:5;-webkit-box-orient:vertical;overflow:hidden;">${c}</p>
      <button onclick="toggleReviewText(this)" class="text-swe-blue text-xs font-bold mt-1">Ver más ▾</button>`;
  }
  return `<p class="text-gray-600 text-sm leading-relaxed">${c}</p>`;
}
function toggleReviewText(btn) {
  const p = btn.previousElementSibling;
  if (!p) return;
  if (p.dataset.exp === '1') {
    p.style.display = '-webkit-box';
    p.style.webkitLineClamp = '5';
    p.dataset.exp = '0';
    btn.textContent = 'Ver más ▾';
  } else {
    p.style.display = 'block';
    p.style.webkitLineClamp = '';
    p.dataset.exp = '1';
    btn.textContent = 'Ver menos ▴';
  }
}
function populateCountrySelect() {
  const sel = document.getElementById('review-country');
  if (!sel || sel.dataset.filled) return;
  sel.innerHTML = '<option value="">🌎 ¿De qué país eres? (opcional)</option>' +
    REVIEW_COUNTRIES.map(x => `<option value="${x.c}">${x.f} ${x.n}</option>`).join('');
  sel.dataset.filled = '1';
}

let _returnToResenas = false;
function goLoginFromResenas() { _returnToResenas = true; showView('login'); }

// ── Planes de suscripción (landing) ──
// Payment link de 3 MESES (total 1 071 kr) de Stripe:
const ENROLL_LINK_3M = 'https://buy.stripe.com/dRm7sLetQfPb4VL0w3efC01';
const PLANS = {
  '3m': { perMonth: 357, total: 1071, totalLabel: '1 071 kr' },
  '1m': { perMonth: 399, total: 399, totalLabel: '399 kr/mes' }
};
let _selectedPlan = '3m';
// Horarios por defecto (los reales). Aparecen aunque Sophie no haya tocado nada.
// Ella puede editarlos/añadir desde el dashboard → Horarios.
const DEFAULT_HORARIOS = [
  { id: 'def-sab', titulo: 'Sábados', hora: '18:00–19:00 (hora de Suecia)', nivel: 'Intermedio', activo: true },
  { id: 'def-dom', titulo: 'Domingos', hora: '16:30–17:30 (hora de Suecia)', nivel: 'Básico', activo: true }
];
const DEFAULT_HORARIOS_NOTA = '¿Empiezas desde cero? La plataforma tiene videos «Desde cero». Al terminarlos pasas al grupo Básico.';
function selectPlan(id) { if (PLANS[id]) _selectedPlan = id; _renderPlanSelection(); }
function _renderPlanSelection() {
  document.querySelectorAll('.plan-card').forEach(c => {
    const on = c.getAttribute('data-plan') === _selectedPlan;
    // Seleccionado: borde + fondo amarillo + halo, para que se note claramente.
    c.classList.toggle('border-yellow-400', on);
    c.classList.toggle('bg-yellow-50', on);
    c.classList.toggle('ring-2', on);
    c.classList.toggle('ring-yellow-300', on);
    c.classList.toggle('shadow-md', on);
    c.classList.toggle('bg-white', !on);
    c.classList.toggle('border-gray-200', !on);
    c.classList.toggle('shadow-none', !on);
  });
}
async function startCheckout() {
  // Antes de pagar hay que registrarse (así la solicitud se amarra al pago).
  if (!_enrollSolId) {
    enrollPopup('Primero completa tus datos arriba y pulsa «Registrarme». Luego podrás pagar.');
    const form = document.getElementById('enroll-nombre');
    if (form) setTimeout(() => form.scrollIntoView({ behavior: 'smooth', block: 'center' }), 300);
    return;
  }
  if (_selectedPlan === '1m') { openEnrollLink(); return; }
  // 3 meses
  if (ENROLL_LINK_3M) { window.open(_stripeUrlWith(ENROLL_LINK_3M), '_blank'); }
  else { showToast('El plan de 3 meses estará disponible en breve. Escríbenos por WhatsApp. 🙂', 'info'); }
}
// Compatibilidad: cualquier CTA antiguo lleva a la sección de precios
function openStartModal() { const b = document.getElementById('precios-box'); if (b) b.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
function closeStartModal() {}

// ── Inscripción: horarios dinámicos + formulario → solicitud → pago ──
let _enrollHorarios = [];
let _enrollSel = -1;
let _enrollSolId = '';   // id de la solicitud creada (se amarra al pago de Stripe)
let _enrollEmail = '';   // correo del alumno (prellenado en Stripe)
// Añade client_reference_id + correo al link de pago para que el webhook
// marque ESA solicitud como pagada (en vez de adivinar por correo).
function _stripeUrlWith(url) {
  if (!url) return url;
  try {
    const u = new URL(url);
    if (_enrollSolId) u.searchParams.set('client_reference_id', _enrollSolId);
    if (_enrollEmail) u.searchParams.set('prefilled_email', _enrollEmail);
    return u.toString();
  } catch (e) { return url; }
}
async function renderEnrollHorarios() {
  const box = document.getElementById('enroll-horarios');
  if (!box) return;
  let cfg = {};
  try { cfg = await getStripeConfig(); } catch (e) {}
  _enrollHorarios = (cfg.horarios || []).filter(h => h && h.activo !== false && ((h.titulo||'').trim() || (h.hora||'').trim()));
  const nota = document.getElementById('enroll-nota');
  if (nota) {
    if ((cfg.horariosNota || '').trim()) { nota.textContent = '💡 ' + cfg.horariosNota; nota.classList.remove('hidden'); }
    else nota.classList.add('hidden');
  }
  if (!_enrollHorarios.length) {
    box.innerHTML = '<div class="rounded-xl bg-blue-50 px-3.5 py-3 text-sm text-gray-600">Escríbenos por WhatsApp para ver los horarios disponibles. 🙂</div>';
    return;
  }
  box.innerHTML = _enrollHorarios.map((h, i) => {
    const on = i === _enrollSel;
    const nivel = (h.nivel || '').trim();
    return `<button type="button" onclick="selectHorario(${i})" class="w-full text-left rounded-xl p-3.5 flex items-center justify-between transition-all ${on ? 'bg-yellow-50 ring-2 ring-yellow-300 border-2 border-yellow-400' : 'bg-gray-50 border-2 border-gray-200 hover:border-swe-blue/40'}">
      <div>
        <div class="font-black text-base text-gray-800">${_esc(h.titulo || '')}${h.hora ? ' · ' + _esc(h.hora) : ''}</div>
        ${nivel ? `<div class="text-sm text-gray-500 mt-0.5">Nivel ${_esc(nivel)}</div>` : ''}
      </div>
      <span class="flex-shrink-0 w-6 h-6 rounded-full border-2 ${on ? 'border-yellow-400 bg-yellow-400' : 'border-gray-300'} flex items-center justify-center text-xs text-gray-800 font-black">${on ? '✓' : ''}</span>
    </button>`;
  }).join('');
}
function selectHorario(i) { _enrollSel = i; renderEnrollHorarios(); }
function openTerms() { const m = document.getElementById('terms-modal'); if (m) { m.classList.remove('hidden'); m.style.display = 'flex'; } }
function closeTerms() { const m = document.getElementById('terms-modal'); if (m) { m.classList.add('hidden'); m.style.display = 'none'; } }

// Popup de aviso — grande, claro y legible (también para personas mayores).
function enrollPopup(msg, ok) {
  let ov = document.getElementById('enroll-popup');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'enroll-popup';
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,30,55,.55);z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px;';
    ov.innerHTML = '<div style="background:#fff;border-radius:20px;max-width:380px;width:100%;padding:28px 24px;text-align:center;box-shadow:0 25px 60px rgba(0,0,0,.35);">'
      + '<div id="enroll-popup-ico" style="font-size:2.6rem;margin-bottom:8px;">⚠️</div>'
      + '<div id="enroll-popup-msg" style="font-size:1.05rem;line-height:1.5;color:#1f2937;font-weight:600;margin-bottom:20px;"></div>'
      + '<button onclick="document.getElementById(\'enroll-popup\').style.display=\'none\'" style="width:100%;background:#006AA7;color:#fff;border:none;border-radius:12px;padding:13px;font-size:1rem;font-weight:800;cursor:pointer;font-family:inherit;">Entendido</button>'
      + '</div>';
    document.body.appendChild(ov);
  }
  document.getElementById('enroll-popup-ico').textContent = ok ? '✅' : '⚠️';
  document.getElementById('enroll-popup-msg').textContent = msg;
  ov.style.display = 'flex';
}

// Valida que el WhatsApp tenga formato internacional real (código de país + número).
// No comprueba que exista en WhatsApp, pero sí descarta números falsos o incompletos.
function _validWhatsApp(tel) {
  const raw = (tel || '').trim();
  const nospace = raw.replace(/\s/g, '');
  // Código de país obligatorio: debe empezar con + o con 00.
  const hasCC = nospace.startsWith('+') || nospace.startsWith('00');
  if (!hasCC) return false;
  let digits = raw.replace(/[^0-9]/g, '');
  if (nospace.startsWith('00')) digits = digits.replace(/^00/, '');
  // Número internacional real: entre 8 y 15 dígitos (estándar E.164).
  return digits.length >= 8 && digits.length <= 15;
}

async function enrollSubmit() {
  const nombre = (document.getElementById('enroll-nombre') || {}).value || '';
  const email = (document.getElementById('enroll-email') || {}).value || '';
  const tel = (document.getElementById('enroll-tel') || {}).value || '';
  if (_enrollHorarios.length && _enrollSel < 0) { enrollPopup('Elige tu horario para continuar.'); return; }
  if (nombre.trim().length < 2) { enrollPopup('Escribe tu nombre y apellido.'); return; }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) { enrollPopup('Tu correo no parece válido. Revísalo, por ejemplo: nombre@correo.com'); return; }
  if (!_validWhatsApp(tel)) { enrollPopup('Tu número de WhatsApp no es válido. Escríbelo con el código de tu país, por ejemplo: +46 70 123 45 67'); return; }
  const h = _enrollHorarios[_enrollSel] || {};
  const horarioTxt = [(h.titulo || '').trim(), (h.hora || '').trim()].filter(Boolean).join(' · ');
  const btn = document.getElementById('enroll-send');
  if (btn) { btn.disabled = true; btn.textContent = 'Registrando…'; }
  const r = await adminOps('create_solicitud', {
    nombre: nombre.trim(), email: email.trim(), telefono: tel.trim(),
    horario: horarioTxt, nivel: (h.nivel || '').trim()
  });
  if (btn) { btn.disabled = false; btn.textContent = 'Registrarme →'; }
  if (!r || r.error) { enrollPopup('No se pudo registrar. Revisa tu conexión e inténtalo de nuevo.'); return; }
  // Guardamos id + correo para amarrarlos al pago de Stripe (client_reference_id).
  _enrollSolId = r.id || '';
  _enrollEmail = email.trim();
  // Éxito → mostrar confirmación y bajar a los precios.
  const done = document.getElementById('enroll-done'); if (done) done.classList.remove('hidden');
  if (btn) { btn.textContent = '✓ Registrado'; btn.style.background = '#16a34a'; btn.disabled = true; }
  // El borde guía amarillo pasa del formulario a los precios.
  const card = document.getElementById('enroll-card');
  if (card) { card.classList.remove('border-yellow-400','scs-glow'); card.classList.add('border-gray-100'); }
  const ring = document.getElementById('precios-ring');
  if (ring) { ring.classList.remove('border-transparent'); ring.classList.add('border-yellow-400','scs-glow'); }
  const precios = document.getElementById('membresia-precios');
  if (precios) setTimeout(() => (document.getElementById('precios-ring')||precios).scrollIntoView({ behavior: 'smooth', block: 'center' }), 400);
}

// ═══════════════════════════════════════════════════════════
//  PROGRAMAS INTENSIVOS — landing comercial (/intensivos)
//  Datos en config.intensivos (sin tabla nueva). Editable desde el dashboard.
// ═══════════════════════════════════════════════════════════
const INTENSIVOS_WA = '46769184251';
const INTENSIVOS_DEFAULT = {
  convocatoria: { mes: 'Marzo', anio: '2027' },
  hero: {
    sub: 'En 8 semanas no solo aprenderás sueco: vas a perder el miedo a hablarlo con los métodos de Sophie. Tienes acceso al programa intensivo y a las clases grupales. Todo en uno.',
    videoId: 'Yr4r2opFdFY'
  },
  precio: { total: 4000, semanas: 8, clasesInt: 16, clasesGrupo: 8, minutos: 60 },
  grupos: [
    { id: 'g1', nivel: 'cero',  titulo: 'Desde cero a básico',  dias: 'Lunes y jueves',    horario: '18:30–19:30', cap: 6, ocup: 6, orden: 1, visible: true },
    { id: 'g2', nivel: 'inter', titulo: 'Básico a intermedio',  dias: 'Lunes y jueves',    horario: '20:00–21:00', cap: 6, ocup: 6, orden: 2, visible: true },
    { id: 'g3', nivel: 'cero',  titulo: 'Desde cero a básico',  dias: 'Martes y viernes',  horario: '18:00–19:00', cap: 6, ocup: 0, orden: 3, visible: true },
    { id: 'g4', nivel: 'inter', titulo: 'Básico a intermedio',  dias: 'Martes y viernes',  horario: '19:30–20:30', cap: 6, ocup: 0, orden: 4, visible: true }
  ]
};
function _intCfg() {
  const c = (_stripeConfigCache && _stripeConfigCache.intensivos) || null;
  return c && c.grupos ? c : INTENSIVOS_DEFAULT;
}
// Estado comercial de un grupo según plazas libres.
function _intEstado(cap, ocup) {
  cap = +cap || 6;
  if (ocup === null || ocup === undefined || ocup === '') return { txt: 'Consultar disponibilidad', free: null, full: false, red: false, cfg: false, color: '#64748b' };
  const GREEN = '#16883E', ORANGE = '#ea580c', RED = '#E30613', GRAY = '#6b7280';
  const free = Math.max(0, cap - (+ocup || 0));
  if (free <= 0) return { txt: 'Grupo completo', free: 0, full: true, red: false, cfg: true, color: GRAY };
  if (free === 1) return { txt: 'Última plaza', free, full: false, red: true, cfg: true, color: RED };
  if (free === 2) return { txt: 'Últimas 2 plazas', free, full: false, red: false, cfg: true, color: ORANGE };
  if (free === 3) return { txt: 'Solo quedan 3 plazas', free, full: false, red: false, cfg: true, color: GREEN };
  if (free >= cap) return { txt: '¡DISPONIBLE!', free, full: false, red: false, cfg: true, color: GREEN };
  return { txt: free + ' plazas disponibles', free, full: false, red: false, cfg: true, color: GREEN };
}
function _intWaMsg(g, mes) {
  if (!g) return 'Hola Sophie, estoy interesado en los programas intensivos de sueco. ¿Podrías enviarme información sobre las plazas disponibles?';
  const m = (mes || '').toLowerCase();
  return 'Hola Sophie, estoy interesado en reservar una plaza para el intensivo de ' + m + ', ' + (g.titulo || '').toLowerCase() + ', los ' + (g.dias || '').toLowerCase() + ' de ' + (g.horario || '') + '. ¿Cómo puedo inscribirme?';
}
function _intWaUrl(g, mes) { return 'https://wa.me/' + INTENSIVOS_WA + '?text=' + encodeURIComponent(_intWaMsg(g, mes)); }
function _intPeople(cap, ocup) {
  cap = +cap || 6; const o = (ocup === null || ocup === undefined || ocup === '') ? 0 : (+ocup || 0);
  const person = c => '<svg width="26" height="26" viewBox="0 0 24 24" fill="' + c + '"><path d="M12 12a5 5 0 1 0-5-5 5 5 0 0 0 5 5Zm0 2c-4.42 0-8 2.24-8 5v1h16v-1c0-2.76-3.58-5-8-5Z"/></svg>';
  let s = '';
  for (let i = 0; i < cap; i++) s += person(i < o ? '#006AA7' : '#cbd5e1');
  return '<div style="display:flex;gap:3px;flex-wrap:wrap">' + s + '</div>';
}
// Barra superior de urgencia (estado automático).
function _intMes(cfg) { const c = cfg.convocatoria || {}; return ((c.mes || '') + ' ' + (c.anio || '')).trim(); }
function _intBarra(cfg) {
  const mes = _intMes(cfg);
  const open = (cfg.grupos || []).filter(g => g.visible && g.ocup !== null && g.ocup !== undefined && g.ocup !== '');
  const anyFree = open.some(g => (g.cap - g.ocup) > 0);
  const low = open.some(g => { const f = g.cap - g.ocup; return f > 0 && f <= 2; });
  let tag;
  if (!open.length) tag = 'INSCRIPCIONES ABIERTAS';
  else if (!anyFree) tag = 'GRUPOS COMPLETOS';
  else if (low) tag = 'POCAS PLAZAS DISPONIBLES';
  else tag = 'INSCRIPCIONES ABIERTAS';
  return { mes, tag, full: open.length > 0 && !anyFree };
}
const _INT_WA_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" style="display:inline;vertical-align:-3px;margin-right:6px"><path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.096 3.2 5.077 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/></svg>';
// Iconos vectoriales (estilo Lucide, sin emojis). _icn(nombre, color, tamaño).
const _INT_ICONS = {
  cal: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
  play: 'M3 5h18v11H3zM8 21h8M12 16v5M10 8l5 2.5-5 2.5z',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  laptop: 'M3 5h18v11H3zM2 20h20',
  book: 'M12 7v14M3 18V4a1 1 0 0 1 1-1h5a3 3 0 0 1 3 3 3 3 0 0 1 3-3h5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-6a2 2 0 0 0-2 2 2 2 0 0 0-2-2H4a1 1 0 0 1-1-1z',
  chat: 'M21 11.5a8.38 8.38 0 0 1-8.5 8.5 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7A8.38 8.38 0 0 1 4 11.5 8.5 8.5 0 0 1 21 11.5z',
  headset: 'M4 14v-2a8 8 0 0 1 16 0v2M4 14a2 2 0 0 0 2 2h1v-5H6a2 2 0 0 0-2 2zM20 14a2 2 0 0 1-2 2h-1v-5h1a2 2 0 0 1 2 2zM18 16v1a3 3 0 0 1-3 3h-3',
  sprout: 'M7 20h10M12 20V9M12 9C12 6 9 3 4 4c0 4 3 6 8 5zM12 11c0-2 2-5 7-4 0 3-2 5-7 4z',
  chart: 'M3 21h18M7 21V10M12 21V4M17 21v-7',
  target: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  lock: 'M5 11h14a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1zM8 11V7a4 4 0 0 1 8 0v4'
};
function _icn(name, color, size) {
  const p = _INT_ICONS[name] || ''; size = size || 24;
  return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="' + (color || 'currentColor') + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline;vertical-align:-3px">' + '<path d="' + p + '"/></svg>';
}
async function renderIntensivos() {
  const root = document.getElementById('intensivos-root'); if (!root) return;
  try { await getStripeConfig(); } catch (e) {}
  const cfg = _intCfg();
  const esc = (typeof escHtml === 'function') ? escHtml : (x => String(x == null ? '' : x));
  const mes = _intMes(cfg);
  const barra = _intBarra(cfg);
  const h = cfg.hero || {}; const pr = cfg.precio || {};
  const grupos = (cfg.grupos || []).filter(g => g.visible !== false).slice().sort((a, b) => (a.orden || 0) - (b.orden || 0));
  const cero = grupos.filter(g => g.nivel === 'cero');
  const inter = grupos.filter(g => g.nivel === 'inter');
  const card = (g, idx) => {
    const st = _intEstado(g.cap, g.ocup);
    const num = idx + 1;
    const tint = g.nivel === 'cero' ? '#e7f6ec' : '#eee9fb';
    const icon = g.nivel === 'cero' ? _icn('sprout', '#16a34a', 28) : _icn('chart', '#7c3aed', 28);
    const full = st.full;
    const badge = full
      ? `<span style="display:inline-flex;align-items:center;gap:6px;background:#e5e7eb;color:#4b5563;font-weight:800;font-size:12px;padding:7px 14px;border-radius:999px">${_icn('lock', '#4b5563', 14)} GRUPO COMPLETO</span>`
      : (st.cfg
        ? `<span style="background:${st.color};color:#fff;font-weight:800;font-size:13px;padding:7px 16px;border-radius:999px">${st.txt}</span>`
        : `<span style="background:#e5e7eb;color:#6b7280;font-weight:800;font-size:12px;padding:7px 14px;border-radius:999px">Consultar disponibilidad</span>`);
    const plazas = full ? '6 de 6 plazas reservadas' : (st.cfg ? (st.free + ' de ' + (g.cap || 6) + ' plazas disponibles') : 'Capacidad: ' + (g.cap || 6) + ' alumnos');
    return `<div style="background:${full ? '#f3f4f6' : '#fff'};border:1px solid ${full ? '#e5e7eb' : '#eef1f5'};border-radius:20px;padding:20px;margin-bottom:18px;box-shadow:0 6px 20px rgba(10,40,70,.06)">
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px">
        <div style="width:50px;height:50px;border-radius:14px;background:${tint};display:flex;align-items:center;justify-content:center;flex-shrink:0">${icon}</div>
        <div><div style="font-size:20px;font-weight:800;color:#052D49;line-height:1.1">${esc(g.titulo)}</div><div style="font-size:14px;color:#64748b;margin-top:2px">Grupo ${num}</div></div>
      </div>
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px">${_icn('cal', '#052D49', 22)}<span style="font-size:19px;font-weight:700;color:#052D49">${esc(g.dias)}</span></div>
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:16px">${_icn('clock', '#052D49', 22)}<span style="font-size:21px;font-weight:800;color:#052D49">${esc(g.horario)}</span><span style="font-size:12px;color:#94a3b8">hora de Suecia</span></div>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
        ${_intPeople(g.cap, g.ocup)}
        ${badge}
      </div>
      <div style="font-size:13px;color:#64748b;margin-top:10px;font-weight:600">${plazas}</div>
      ${full ? '' : `<a href="${_intWaUrl(g, mes)}" target="_blank" rel="noopener" style="display:block;width:100%;margin-top:14px;border-radius:14px;padding:14px;font-weight:800;text-align:center;background:#FECC02;color:#00335A;text-decoration:none;font-size:16px">${_INT_WA_SVG}Reservar mi plaza →</a>`}
    </div>`;
  };
  const totalClases = ((+pr.clasesInt || 16) + (+pr.clasesGrupo || 8));
  const waGeneral = 'https://wa.me/' + INTENSIVOS_WA + '?text=' + encodeURIComponent(_intWaMsg(null));
  root.innerHTML = `
    <div style="background:#e11d2b;color:#fff;padding:12px 16px;text-align:center;font-weight:800;font-size:15px;letter-spacing:.3px">
      <span style="opacity:.55">«</span> ${_icn('cal','#fff',17)} PRÓXIMO INTENSIVO: ${esc((barra.mes||'').toUpperCase())} · ${esc(barra.tag)} <span style="opacity:.55">»</span>
    </div>
    <style>
      .int-hero-grid{display:grid;gap:18px 32px;grid-template-columns:1fr;grid-template-areas:'txt' 'vid' 'act'}
      .int-h1{font-size:clamp(27px,6.6vw,46px);line-height:1.1;font-weight:900;margin-bottom:12px}
      .int-sub{color:#dbe7f2;font-size:clamp(14px,3.6vw,17px);line-height:1.45;margin-bottom:10px;max-width:480px}
      .int-obj{display:flex;align-items:flex-start;gap:8px;color:#cfe0ef;font-size:13px;line-height:1.4;max-width:480px}
      .int-video{position:relative;padding-bottom:56.25%;height:0;border-radius:16px;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,.4);background:#06203a}
      .int-ind{display:flex;gap:12px;margin:16px 0;flex-wrap:wrap}
      @media(min-width:1024px){.int-hero-grid{grid-template-columns:1.05fr 1.2fr;grid-template-areas:'txt vid' 'act vid';align-items:center}.int-obj{margin-bottom:6px}}
    </style>
    <div style="background:linear-gradient(120deg,rgba(5,45,73,.90) 0%,rgba(5,45,73,.72) 45%,rgba(3,30,53,.80) 100%),url('assets/hero-bg.jpg');background-size:cover;background-position:center;color:#fff;padding:26px 18px 30px">
      <div class="max-w-6xl mx-auto int-hero-grid">
        <div style="grid-area:txt">
          <h1 class="int-h1">Aprende sueco y <span style="color:#FECC02">pierde el miedo</span> a hablarlo.</h1>
          <p class="int-sub">${esc(h.sub)}</p>
          <div class="int-obj">${_icn('target', '#FECC02', 18)}<span>Nuestro objetivo: darte las herramientas para aprender sueco con confianza.</span></div>
        </div>
        <div style="grid-area:vid">
          <div class="int-video"><iframe src="https://www.youtube-nocookie.com/embed/${esc(h.videoId)}" title="Sueco con Sophie" frameborder="0" allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen style="position:absolute;inset:0;width:100%;height:100%"></iframe></div>
        </div>
        <div style="grid-area:act">
          <div class="int-ind">
            ${[['cal', pr.semanas || 8, 'semanas'], ['play', totalClases, 'clases'], ['users', 'Máx. 6', 'por grupo']].map(x => `<div style="text-align:center">${_icn(x[0], '#FECC02', 28)}<div style="font-size:20px;font-weight:900;color:#FECC02;margin-top:2px">${x[1]}</div><div style="font-size:12px;color:#cfe0ef">${x[2]}</div></div>`).join('<div style="width:1px;background:rgba(255,255,255,.2)"></div>')}
          </div>
          <a href="${waGeneral}" target="_blank" rel="noopener" style="display:inline-block;background:#FECC02;color:#00335A;border-radius:14px;padding:14px 24px;font-weight:900;font-size:16px;text-decoration:none">${_INT_WA_SVG}Inscríbete ahora por WhatsApp →</a>
        </div>
      </div>
    </div>
    <div class="max-w-5xl mx-auto px-4 pt-10 pb-2">
      <h2 style="text-align:center;font-size:30px;font-weight:900;color:#0b2a45;margin-bottom:26px">Elige tu grupo intensivo — ${esc(mes)}</h2>
      <div class="grid md:grid-cols-2 gap-6">
        <div>${cero.map((g,i)=>card(g,i)).join('') || '<div style="color:#94a3b8">Sin grupos.</div>'}</div>
        <div>${inter.map((g,i)=>card(g,i)).join('') || '<div style="color:#94a3b8">Sin grupos.</div>'}</div>
      </div>
    </div>
    <div class="max-w-5xl mx-auto px-4 py-8">
      <h2 style="text-align:center;font-size:28px;font-weight:900;color:#052D49;margin-bottom:6px">Mucho más que un intensivo</h2>
      <div style="text-align:center;font-size:18px;font-weight:800;color:#075985;margin-bottom:20px">${pr.clasesInt || 16} clases intensivas + ${pr.clasesGrupo || 8} clases grupales = <span style="color:#16883E">${totalClases} clases en total</span></div>
      <div style="background:#eef4fb;border-radius:22px;padding:24px 18px;display:grid;grid-template-columns:repeat(2,1fr);gap:16px" class="int-benefits">
        ${[['laptop','Acceso completo a la plataforma durante 8 semanas'],['users','Membresía incluida'],['cal','Clases grupales semanales'],['book','Material de estudio en PDF'],['chat','Práctica real y correcciones personalizadas'],['headset','Acompañamiento por WhatsApp']].map(b=>`<div style="text-align:center">${_icn(b[0],'#052D49',28)}<div style="font-size:13px;color:#334155;font-weight:600;margin-top:6px;line-height:1.3">${b[1]}</div></div>`).join('')}
      </div>
      <div style="text-align:center;margin-top:22px">
        <span style="display:inline-block;background:#052D49;color:#fff;border-radius:16px;padding:16px 28px;font-size:18px;font-weight:800">Programa completo: <span style="color:#FECC02">4.000 SEK</span> · Todo incluido</span>
      </div>
    </div>
    <style>@media(min-width:768px){.int-benefits{grid-template-columns:repeat(6,1fr)!important}}</style>
    <div id="intensivos-testimonios" class="max-w-5xl mx-auto px-4 py-6"></div>
    <div style="background:linear-gradient(140deg,#0a4f86,#01233c);color:#fff;padding:52px 20px">
      <div class="max-w-5xl mx-auto flex items-center justify-between gap-6 flex-wrap">
        <div style="flex:1;min-width:260px">
          <h2 style="font-size:36px;font-weight:900;line-height:1.1">Reserva tu plaza hoy<br>y empieza <span style="color:#FECC02">en ${esc((mes.split(' ')[0]||mes).toLowerCase())}</span>.</h2>
        </div>
        <a href="${waGeneral}" target="_blank" rel="noopener" style="background:#FECC02;color:#00335A;border-radius:14px;padding:16px 28px;font-weight:900;font-size:18px;text-decoration:none;flex-shrink:0">${_INT_WA_SVG}Inscríbete ahora por WhatsApp →</a>
      </div>
    </div>
    <a href="${waGeneral}" target="_blank" rel="noopener" class="md:hidden" style="position:fixed;bottom:16px;left:16px;right:16px;z-index:40;background:#25D366;color:#fff;text-align:center;border-radius:14px;padding:14px;font-weight:800;box-shadow:0 8px 24px rgba(0,0,0,.25);text-decoration:none">${_INT_WA_SVG}Inscríbete por WhatsApp</a>
  `;
  try { renderIntensivosTestimonios(); } catch (e) {}
}

function renderIntensivosTestimonios() {
  const box = document.getElementById('intensivos-testimonios'); if (!box) return;
  const cfg = _intCfg();
  const vids = (cfg.testimonios || []).filter(t => t && t.youtubeId && t.visible !== false);
  if (!vids.length) { box.innerHTML = ''; return; }
  const esc = (typeof escHtml === 'function') ? escHtml : (x => String(x == null ? '' : x));
  box.innerHTML = `<h2 class="text-2xl font-black text-center text-gray-900 mb-5">Lo que dicen nuestros alumnos</h2>
    <div class="grid sm:grid-cols-2 md:grid-cols-3 gap-4">${vids.map(t => `
      <div class="bg-white rounded-xl border border-gray-100 overflow-hidden">
        <div style="position:relative;padding-bottom:56.25%;height:0"><iframe src="https://www.youtube-nocookie.com/embed/${esc(t.youtubeId)}" frameborder="0" allowfullscreen style="position:absolute;inset:0;width:100%;height:100%"></iframe></div>
        <div class="p-3"><div class="font-bold text-gray-800 text-sm">${esc(t.nombre || '')}${t.pais ? ' · ' + esc(t.pais) : ''}</div>${t.frase ? `<div class="text-xs text-gray-500 mt-0.5">"${esc(t.frase)}"</div>` : ''}</div>
      </div>`).join('')}</div>`;
}

// ── Landing /alumnos: precio mensual dinámico + reseñas reales ──
// ── Testimonios en video (carrusel) — añade más IDs de YouTube aquí ──
const TESTI_VIDEOS = ['DTjvtkb_BMM', '0YSHeVmUYWs', 'J0F4I8byc7c'];
function initTestimonios() {
  const track = document.getElementById('testi-track');
  const dots = document.getElementById('testi-dots');
  if (!track) return;
  track.innerHTML = TESTI_VIDEOS.map((id, i) => `
    <div class="testi-card">
      <div class="testi-video" data-yt="${id}" onclick="testiPlay('${id}', this)">
        <img src="https://img.youtube.com/vi/${id}/hqdefault.jpg" alt="Testimonio ${i + 1}" loading="lazy">
        <div class="testi-play"><span><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg></span></div>
      </div>
    </div>`).join('');
  if (dots) {
    dots.innerHTML = TESTI_VIDEOS.map((_, i) => `<button type="button" class="testi-dot${i === 0 ? ' active' : ''}" onclick="testiGoTo(${i})" aria-label="Video ${i + 1}"></button>`).join('');
    track.onscroll = () => {
      const cards = track.querySelectorAll('.testi-card');
      if (!cards.length) return;
      const cw = cards[0].offsetWidth + 16;
      const idx = Math.round(track.scrollLeft / cw);
      dots.querySelectorAll('.testi-dot').forEach((d, i) => d.classList.toggle('active', i === idx));
    };
  }
  // Empujoncito inicial (solo móvil): se asoma el siguiente y vuelve, para indicar que se desliza.
  try {
    if (window.innerWidth < 768 && TESTI_VIDEOS.length > 1) {
      setTimeout(() => { track.scrollTo({ left: 42, behavior: 'smooth' }); setTimeout(() => track.scrollTo({ left: 0, behavior: 'smooth' }), 650); }, 900);
    }
  } catch (e) {}
}
function testiPlay(id, el) {
  el.innerHTML = `<iframe src="https://www.youtube.com/embed/${id}?autoplay=1&rel=0&modestbranding=1" allow="accelerated-motion; autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>`;
  el.style.cursor = 'default';
  el.onclick = null;
}
function testiScroll(dir) {
  const track = document.getElementById('testi-track');
  if (!track) return;
  const card = track.querySelector('.testi-card');
  const cw = card ? card.offsetWidth + 16 : track.clientWidth;
  track.scrollBy({ left: dir * cw, behavior: 'smooth' });
}
function testiGoTo(i) {
  const track = document.getElementById('testi-track');
  if (!track) return;
  const card = track.querySelector('.testi-card');
  const cw = card ? card.offsetWidth + 16 : 0;
  track.scrollTo({ left: i * cw, behavior: 'smooth' });
}

async function initAlumnosPage() {
  _selectedPlan = '3m';
  _renderPlanSelection();
  try { initTestimonios(); } catch (e) {}
  try {
    const cfg = _stripeConfigCache || await getStripeConfig();
    const p = (cfg && cfg.priceNew) || 399;
    PLANS['1m'].perMonth = p; PLANS['1m'].total = p; PLANS['1m'].totalLabel = p + ' kr/mes';
    const lp = document.getElementById('landing-price-1m'); if (lp) lp.textContent = p;
  } catch (e) {}
  // Reseñas reales aprobadas (carrusel: 2 a la vez, hasta 8)
  await _loadLandingReviews();
}

// ── Carrusel de reseñas en la landing (2 por página, máx 8) ──
let _landingReviews = [];
let _landingRevPage = 0;
async function _loadLandingReviews() {
  try {
    const { data } = await sb.from('reviews').select('*').eq('status', 'approved').order('created_at', { ascending: false }).limit(8);
    _landingReviews = data || [];
  } catch (e) { _landingReviews = []; }
  _landingRevPage = 0;
  _renderLandingReviews();
}
function landingReviewsPage(dir) {
  const per = 2; const pages = Math.max(1, Math.ceil(_landingReviews.length / per));
  _landingRevPage = ((_landingRevPage + dir) % pages + pages) % pages;
  _renderLandingReviews();
}
function _renderLandingReviews() {
  const box = document.getElementById('landing-reviews'); if (!box) return;
  const per = 2, total = _landingReviews.length;
  const nav = document.getElementById('landing-reviews-nav');
  if (!total) {
    box.innerHTML = '<div class="sm:col-span-2 bg-white rounded-2xl p-4 shadow-sm border border-gray-100 text-center text-gray-400 text-sm">Pronto verás aquí las reseñas de nuestros alumnos. 🙌</div>';
    if (nav) { nav.classList.add('hidden'); nav.classList.remove('flex'); }
    return;
  }
  const pages = Math.max(1, Math.ceil(total / per));
  if (_landingRevPage >= pages) _landingRevPage = 0;
  const slice = _landingReviews.slice(_landingRevPage * per, _landingRevPage * per + per);
  box.innerHTML = slice.map(rv => `<div class="bg-white rounded-2xl p-4 shadow-sm border border-gray-100">
    <div class="flex items-center gap-2 mb-1.5">${reviewAvatarHtml(rv, 'w-10 h-10 text-sm')}<div class="min-w-0"><div class="font-bold text-gray-800 text-sm truncate">${escHtml(rv.name)}${rv.verified ? ' <span class="text-emerald-600 text-[10px]">✔</span>' : ''}</div><div class="text-xs">${starsHtml(rv.rating)}</div></div></div>
    <p class="text-gray-600 text-sm leading-relaxed" style="display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden;">${escHtml(rv.comment)}</p>
    <div class="text-[11px] text-gray-400 mt-1.5 font-medium">${fmtReviewDate(rv.created_at)}${reviewCountryLabel(rv)}</div>
  </div>`).join('');
  if (nav) {
    if (pages > 1) { nav.classList.remove('hidden'); nav.classList.add('flex'); }
    else { nav.classList.add('hidden'); nav.classList.remove('flex'); }
  }
  const dots = document.getElementById('landing-reviews-dots'); if (dots) dots.textContent = (_landingRevPage + 1) + ' / ' + pages;
}

// Ir a la página de reseñas desde la landing (recuerda volver a la landing)
function goResenasFromLanding() { showView('resenas'); initResenasPage(); try { history.replaceState(null, '', '/reseñas'); } catch (e) {} }
// Botón "‹ Volver" de la página de reseñas: alumno → plataforma; público → landing ("/")
function resenasBack() {
  if (_resenaIsStudent) { goHome(); }
  else { showView('alumnos'); initAlumnosPage(); try { history.replaceState(null, '', '/'); } catch (e) {} }
}

async function signInWithGoogle() {
  try {
    const { error } = await sb.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin + '/reseñas' }
    });
    if (error) showToast('No se pudo iniciar con Google: ' + error.message, 'error');
  } catch (e) { showToast('Error al iniciar con Google', 'error'); }
}

// ── Foto de perfil del alumno (esquina del home + reseñas) ──
async function renderProfileWidget() {
  let name = 'Alumno', avatar = null;
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (session) {
      const u = session.user;
      avatar = u.user_metadata?.avatar_url || u.user_metadata?.picture || null;
      name = u.user_metadata?.full_name || u.user_metadata?.name || (u.email || '').split('@')[0];
    }
  } catch (e) {}
  const nameEl = document.getElementById('profile-name');
  const avEl = document.getElementById('profile-avatar');
  if (nameEl) nameEl.textContent = name;
  if (avEl) {
    if (avatar) avEl.innerHTML = `<img src="${avatar}" class="w-16 h-16 rounded-full object-cover border-2 border-white shadow-md" referrerpolicy="no-referrer" alt="">`;
    else { const a = reviewAvatar(name); avEl.innerHTML = `<div class="w-16 h-16 rounded-full flex items-center justify-center text-white font-bold text-xl shadow-md" style="background:${a.color}">${a.initial}</div>`; }
  }
  // Aviso: si no tiene foto, invitarlo a subirla
  const btnEl = document.getElementById('profile-photo-btn');
  if (btnEl) {
    if (avatar) { btnEl.textContent = '📷 Cambiar foto'; btnEl.className = 'text-xs text-swe-blue font-semibold'; }
    else { btnEl.textContent = '📷 ¡Sube tu foto de perfil!'; btnEl.className = 'text-xs text-amber-600 font-bold'; }
  }
}

// El alumno cambia su nombre visible (solo en la plataforma). Se guarda en su propia
// cuenta (metadata), no toca el registro del admin ni el correo de pago.
async function editProfileName() {
  let current = window._sbSession?.name || '';
  try { const { data: { session } } = await sb.auth.getSession(); if (session) current = session.user.user_metadata?.name || session.user.user_metadata?.full_name || current; } catch (e) {}
  const val = prompt('Escribe tu nombre y apellido (así aparecerá en la plataforma):', current || '');
  if (val === null) return;
  const name = val.trim();
  if (!name) { showToast('Escribe tu nombre', 'info'); return; }
  showToast('Guardando...', 'info');
  try {
    await sb.auth.updateUser({ data: { name, full_name: name } });
    if (window._sbSession) window._sbSession.name = name;
    renderProfileWidget();
    showToast('✅ Nombre actualizado', 'success');
  } catch (e) { showToast('No se pudo guardar: ' + (e.message || ''), 'error'); }
}

// Comprime la imagen a máx 400px y JPEG → la foto guardada pesa ~50–100 KB.
function _compressImage(file, maxSize = 400, quality = 0.85) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let { width, height } = img;
      if (width >= height && width > maxSize) { height = Math.round(height * maxSize / width); width = maxSize; }
      else if (height > width && height > maxSize) { width = Math.round(width * maxSize / height); height = maxSize; }
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      canvas.getContext('2d').drawImage(img, 0, 0, width, height);
      canvas.toBlob(b => b ? resolve(b) : reject(new Error('No se pudo procesar la imagen')), 'image/jpeg', quality);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Imagen inválida')); };
    img.src = url;
  });
}

async function uploadProfilePhoto(file) {
  if (!file) return;
  if (!/^image\//.test(file.type)) { showToast('Elige una imagen', 'error'); return; }
  if (file.size > 12 * 1024 * 1024) { showToast('La imagen es demasiado grande (máx 12 MB)', 'error'); return; }
  showToast('Subiendo foto...', 'info');
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { showToast('Inicia sesión primero', 'error'); return; }
    const blob = await _compressImage(file); // siempre queda pequeña
    const path = `${session.user.id}/avatar.jpg`;
    const { error: upErr } = await sb.storage.from('avatars').upload(path, blob, { upsert: true, contentType: 'image/jpeg' });
    if (upErr) throw upErr;
    const { data: pub } = sb.storage.from('avatars').getPublicUrl(path);
    const url = (pub?.publicUrl || '') + '?t=' + Date.now();
    await sb.auth.updateUser({ data: { avatar_url: url } });
    if (window._sbSession) window._sbSession.avatar = url;
    renderProfileWidget();
    showToast('✅ Foto de perfil actualizada', 'success');
  } catch (e) {
    showToast('No se pudo subir: ' + (e.message || 'error'), 'error');
  }
}

let _resenaIsStudent = false;
async function initResenasPage() {
  _resenaIsStudent = false;
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (session) {
      const u = session.user;
      window._sbSession = {
        email: u.email, id: u.id,
        avatar: u.user_metadata?.avatar_url || u.user_metadata?.picture || null,
        gname: u.user_metadata?.full_name || u.user_metadata?.name || null,
      };
      // ¿Es alumno de verdad? Solo si tiene fila en students. Un login de Google
      // (solo para reseña) NO es alumno y NO debe poder entrar a la plataforma.
      try { const { data: st } = await sb.from('students').select('id').eq('id', u.id).maybeSingle(); _resenaIsStudent = !!st; } catch (e) {}
    }
  } catch (e) {}
  populateCountrySelect();
  updateReviewFormVisibility();
  // Prellenar el nombre con el de Google si existe
  const nameInput = document.getElementById('review-name');
  if (nameInput && !nameInput.value && window._sbSession?.gname) nameInput.value = window._sbSession.gname;
  // El botón "Volver a la plataforma" SOLO para alumnos reales
  const backBtn = document.getElementById('resenas-back-btn');
  if (backBtn) backBtn.style.display = _resenaIsStudent ? '' : 'none';
  await loadPublicReviews();
}

async function loadPublicReviews() {
  try {
    const { data, error } = await sb.from('reviews').select('*').eq('status','approved').order('created_at',{ascending:false});
    if (error) throw error;
    _publicReviews = data || [];
  } catch (e) { _publicReviews = []; }
  renderResenasPage();
}

function renderResenasPage() {
  const r = _publicReviews;
  const barsEl = document.getElementById('resenas-bars');
  const avgEl = document.getElementById('resenas-average');
  if (r.length === 0) {
    if (barsEl) barsEl.innerHTML = '<div class="text-gray-400 text-sm text-center py-4">Aún no hay reseñas. ¡Sé el primero! 🙌</div>';
    if (avgEl) avgEl.innerHTML = '<div class="text-5xl font-black" style="color:#006AA7">–</div><div class="text-sm text-gray-400 mt-2">Sin reseñas todavía</div>';
  } else {
    const avg = r.reduce((a,x)=>a+(x.rating||0),0)/r.length;
    const bars = [5,4,3,2,1].map(st => {
      const c = r.filter(x=>x.rating===st).length, pct = Math.round(c/r.length*100);
      return `<div class="flex items-center gap-2 text-xs mb-1.5">
        <span class="w-3 text-gray-600 font-semibold">${st}</span>
        <span style="color:#F5B301">★</span>
        <div class="flex-1 h-2.5 bg-gray-100 rounded-full overflow-hidden"><div class="h-full rounded-full" style="width:${pct}%;background:#F5B301"></div></div>
        <span class="w-8 text-right text-gray-400">${c}</span>
      </div>`;
    }).join('');
    if (barsEl) barsEl.innerHTML = bars;
    if (avgEl) avgEl.innerHTML = `
      <div class="text-5xl font-black" style="color:#006AA7">${avg.toFixed(1)}</div>
      <div class="text-2xl my-1">${starsHtml(avg)}</div>
      <div class="text-sm text-gray-500 font-semibold">${r.length} reseña${r.length!==1?'s':''}</div>`;
  }
  const list = document.getElementById('resenas-list');
  const pag = document.getElementById('resenas-pagination');
  const perPage = 5;
  const pages = Math.max(1, Math.ceil(r.length / perPage));
  if (_reviewsPage >= pages) _reviewsPage = 0;
  const slice = r.slice(_reviewsPage * perPage, _reviewsPage * perPage + perPage);
  if (list) {
    list.innerHTML = slice.map(rv => {
      const av = reviewAvatar(rv.name);
      return `<div class="bg-white rounded-2xl p-4 shadow-sm border border-gray-100 hover:shadow-md transition-shadow">
        <div class="flex gap-3">
          ${reviewAvatarHtml(rv, 'w-12 h-12 text-lg')}
          <div class="min-w-0 flex-1">
            <div class="flex items-center justify-between gap-2">
              <div class="font-bold text-gray-800 text-sm truncate">${escHtml(rv.name)}</div>
              <div class="text-sm flex-shrink-0">${starsHtml(rv.rating)}</div>
            </div>
            ${rv.verified ? '<div class="text-[11px] text-emerald-600 font-semibold mb-1">✔ Alumno verificado</div>' : '<div class="text-[11px] text-gray-400 mb-1">Reseña</div>'}
            ${reviewCommentHtml(rv)}
            <div class="text-[12px] text-gray-500 mt-1.5 font-medium">${fmtReviewDate(rv.created_at)}${reviewCountryLabel(rv)}</div>
          </div>
        </div>
      </div>`;
    }).join('');
  }
  if (pag) {
    if (pages <= 1) { pag.innerHTML = ''; }
    else {
      const btn = 'px-4 py-2 rounded-xl text-sm font-bold transition-colors';
      pag.innerHTML = `
        <button onclick="reviewsGoPage(${_reviewsPage-1})" ${_reviewsPage===0?'disabled style=\"opacity:.4;cursor:default\"':''} class="${btn} bg-white border border-gray-200 text-swe-blue hover:bg-blue-50">‹ Anterior</button>
        <span class="text-sm text-gray-500 font-semibold">Página ${_reviewsPage+1} de ${pages}</span>
        <button onclick="reviewsGoPage(${_reviewsPage+1})" ${_reviewsPage>=pages-1?'disabled style=\"opacity:.4;cursor:default\"':''} class="${btn} bg-white border border-gray-200 text-swe-blue hover:bg-blue-50">Siguiente ›</button>`;
    }
  }
}

function reviewsGoPage(n) {
  const pages = Math.max(1, Math.ceil(_publicReviews.length / 5));
  _reviewsPage = Math.min(Math.max(0, n), pages - 1);
  renderResenasPage();
  const top = document.getElementById('resenas-summary');
  if (top) top.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function updateReviewFormVisibility() {
  const logged = !!(window._sbSession && window._sbSession.id);
  const formBox = document.getElementById('review-form-box');
  const loginBox = document.getElementById('review-login-box');
  if (formBox) formBox.classList.toggle('hidden', !logged);
  if (loginBox) loginBox.classList.toggle('hidden', logged);
}

function setReviewRating(n) {
  _reviewRating = n;
  document.querySelectorAll('#review-stars .rv-star').forEach((el,i) => { el.style.color = (i < n) ? '#F59E0B' : '#D1D5DB'; });
}

async function submitReview() {
  if (!(window._sbSession && window._sbSession.id)) { showToast('Inicia sesión para dejar tu reseña', 'info'); return; }
  if (_reviewRating < 1) { showToast('Elige cuántas estrellas ⭐', 'info'); return; }
  const comment = (document.getElementById('review-comment')?.value || '').trim();
  const nameInput = (document.getElementById('review-name')?.value || '').trim();
  const name = nameInput || (window._sbSession.email || 'Alumno').split('@')[0];
  const country = (document.getElementById('review-country')?.value || '') || null;
  const btn = document.getElementById('review-submit-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Enviando...'; }
  try {
    const { error } = await sb.from('reviews').insert({ user_id: window._sbSession.id, name, rating: _reviewRating, comment, country, verified: true, status: 'pending', avatar_url: window._sbSession.avatar || null });
    if (error) throw error;
    const fb = document.getElementById('review-form-box');
    if (fb) fb.innerHTML = '<div class="text-center py-6"><div class="text-4xl mb-2">🙏</div><p class="font-bold text-gray-800">¡Gracias por tu reseña!</p><p class="text-gray-500 text-sm mt-1">La revisaremos y aparecerá pronto.</p></div>';
  } catch (e) {
    showToast('No se pudo enviar: ' + (e.message||''), 'error');
    if (btn) { btn.disabled = false; btn.textContent = 'Publicar reseña'; }
  }
}

async function submitSupport() {
  const name = (document.getElementById('sup-name')?.value || '').trim();
  const email = (document.getElementById('sup-email')?.value || '').trim();
  const tipo = (document.getElementById('sup-tipo')?.value || 'Mensaje');
  const message = (document.getElementById('sup-msg')?.value || '').trim();
  if (!email || !message) { showToast('Escribe tu correo y tu mensaje', 'info'); return; }
  const btn = document.getElementById('sup-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Enviando...'; }
  const result = await adminOps('send_support', { name, email, tipo, message });
  if (result.error || result.ok === false) {
    showToast('No se pudo enviar. Intenta de nuevo.', 'error');
    if (btn) { btn.disabled = false; btn.textContent = 'Enviar mensaje'; }
    return;
  }
  const box = document.getElementById('support-box');
  if (box) box.innerHTML = '<div class="text-center py-4"><div class="text-3xl mb-2">✅</div><p class="font-bold text-gray-800">¡Mensaje enviado!</p><p class="text-gray-500 text-sm mt-1">Te responderemos a tu correo pronto.</p></div>';
}

// ── Cobros en efectivo / manual (recordatorios) ──
function _plusMonth(dateStr) {
  const d = dateStr ? new Date(dateStr) : new Date();
  d.setMonth(d.getMonth() + 1);
  return d.toISOString().slice(0, 10);
}
function _fmtDate(s) { if (!s) return '—'; try { return new Date(s).toLocaleDateString('es-ES', { day:'numeric', month:'short', year:'numeric' }); } catch(e){ return s; } }

async function renderCashPayments() {
  const container = document.getElementById('admin-cobros-list');
  if (!container) return;
  container.innerHTML = '<div class="text-center py-8 text-gray-400 text-sm">⏳ Cargando...</div>';
  await getStudents();
  if (_lastStudentsError) { container.innerHTML = '<div class="text-center py-8 text-sm text-gray-500">No se pudieron cargar. Vuelve a iniciar sesión.</div>'; return; }
  const manual = (_cachedStudents || []).filter(s => s.paymentMethod === 'manual' || s.status === 'manual');
  const cnt = document.getElementById('admin-cobros-count');
  const vencidos = manual.filter(s => s.nextPaymentDate && (new Date(s.nextPaymentDate) - Date.now()) < 0).length;
  if (cnt) cnt.innerHTML = `${manual.length} alumno${manual.length!==1?'s':''} de pago manual · <span class="text-red-600 font-bold">🔴 ${vencidos} vencido${vencidos!==1?'s':''}</span>`;
  if (!manual.length) { container.innerHTML = '<div class="text-center py-8 text-gray-400 text-sm">No hay alumnos de pago manual/efectivo.</div>'; return; }
  // Ordenar: los que cobran antes primero (vencidos arriba)
  manual.sort((a, b) => (a.nextPaymentDate || '9999-12-31') < (b.nextPaymentDate || '9999-12-31') ? -1 : 1);
  container.innerHTML = manual.map(s => {
    let badge = '<span class="text-gray-400 text-xs">Sin fecha registrada</span>';
    let border = 'border-gray-200';
    if (s.nextPaymentDate) {
      const days = Math.ceil((new Date(s.nextPaymentDate) - Date.now()) / 86400000);
      if (days < 0) { badge = `<span class="text-red-600 font-bold text-xs">🔴 Vencido hace ${-days} día${-days!==1?'s':''}</span>`; border = 'border-red-200'; }
      else if (days <= 5) { badge = `<span class="text-amber-600 font-bold text-xs">🟡 Cobra en ${days} día${days!==1?'s':''}</span>`; border = 'border-amber-200'; }
      else { badge = `<span class="text-emerald-600 font-semibold text-xs">🟢 Cobra en ${days} días</span>`; border = 'border-emerald-200'; }
    }
    return `<div class="bg-white rounded-2xl p-4 shadow-sm border ${border}">
      <div class="flex items-start justify-between gap-2 mb-2">
        <div><div class="font-bold text-gray-800 text-sm">${escHtml(s.name)}</div><div class="text-xs text-gray-500">${escHtml(s.email)}</div></div>
        <div>${badge}</div>
      </div>
      <div class="text-xs text-gray-500 mb-3">💵 Último pago: <b>${_fmtDate(s.lastPaymentDate)}</b> · 📅 Próximo cobro: <b>${_fmtDate(s.nextPaymentDate)}</b></div>
      <div class="flex gap-2 flex-wrap items-center">
        <button onclick="registerCashPayment('${s.id}')" class="py-1.5 px-3 rounded-xl text-xs font-semibold bg-emerald-50 text-emerald-600 border border-emerald-200 hover:bg-emerald-100">✅ Registrar pago (hoy)</button>
        <label class="text-xs text-gray-400">Próximo:</label>
        <input type="date" value="${s.nextPaymentDate || ''}" onchange="setNextPaymentDate('${s.id}', this.value)" class="py-1 px-2 rounded-lg text-xs border border-gray-200 focus:outline-none focus:border-swe-blue">
      </div>
    </div>`;
  }).join('');
}

async function registerCashPayment(id) {
  const today = new Date().toISOString().slice(0, 10);
  const next = _plusMonth(today);
  const r = await adminOps('update_student', { id, fields: { last_payment_date: today, next_payment_date: next } });
  if (r.error) { showToast('Error: ' + r.error, 'error'); return; }
  const s = (_cachedStudents || []).find(x => x.id === id);
  if (s) { s.lastPaymentDate = today; s.nextPaymentDate = next; }
  showToast('💵 Pago registrado. Próximo cobro: ' + _fmtDate(next), 'success');
  renderCashPayments();
}

async function setNextPaymentDate(id, val) {
  const r = await adminOps('update_student', { id, fields: { next_payment_date: val || null } });
  if (r.error) { showToast('Error: ' + r.error, 'error'); return; }
  const s = (_cachedStudents || []).find(x => x.id === id);
  if (s) s.nextPaymentDate = val || null;
  showToast('📅 Próximo cobro actualizado', 'success');
  renderCashPayments();
}

// ── Reseñas: panel admin ──
let _adminReviews = [];
async function renderAdminReviews() {
  const container = document.getElementById('admin-reviews-list');
  if (!container) return;
  container.innerHTML = '<div class="text-center py-8 text-gray-400 text-sm">⏳ Cargando reseñas...</div>';
  const result = await adminOps('list_reviews');
  if (result.error) { container.innerHTML = '<div class="text-center py-8 text-sm text-gray-500">No se pudieron cargar las reseñas.</div>'; return; }
  _adminReviews = result.reviews || [];
  paintAdminReviews();
}

function paintAdminReviews() {
  const container = document.getElementById('admin-reviews-list');
  if (!container) return;
  const r = _adminReviews;
  const cnt = document.getElementById('admin-reviews-counts');
  if (cnt) {
    const pend = r.filter(x=>x.status==='pending').length, appr = r.filter(x=>x.status==='approved').length, hid = r.filter(x=>x.status==='hidden').length;
    cnt.innerHTML = `<span class="text-amber-600 font-semibold">⏳ ${pend} pendientes</span> · <span class="text-emerald-600">✔ ${appr} publicadas</span> · <span class="text-gray-400">🚫 ${hid} ocultas</span>`;
  }
  if (r.length === 0) { container.innerHTML = '<div class="text-center py-8 text-gray-400 text-sm">Aún no hay reseñas.</div>'; return; }
  container.innerHTML = r.map(rv => {
    const av = reviewAvatar(rv.name);
    const badge = rv.status==='approved' ? '<span class="text-emerald-600 font-semibold">✔ Publicada</span>' : rv.status==='hidden' ? '<span class="text-gray-400">🚫 Oculta</span>' : '<span class="text-amber-600 font-semibold">⏳ Pendiente</span>';
    const border = rv.status==='pending' ? 'border-amber-200' : rv.status==='approved' ? 'border-emerald-200' : 'border-gray-200';
    return `<div class="bg-white rounded-2xl p-4 shadow border ${border}">
      <div class="flex items-start justify-between gap-2 mb-2">
        <div class="flex items-center gap-2">
          ${reviewAvatarHtml(rv, 'w-8 h-8 text-xs')}
          <div><div class="font-bold text-gray-800 text-sm">${escHtml(rv.name)} ${rv.verified?'<span class="text-emerald-600 text-[10px]">✔</span>':''}</div><div class="text-sm">${starsHtml(rv.rating)}</div></div>
        </div>
        <div class="text-[11px]">${badge}</div>
      </div>
      <p class="text-gray-700 text-sm mb-2">${escHtml(rv.comment)}</p>
      <div class="text-[11px] text-gray-400 mb-3">${fmtReviewDate(rv.created_at)}${reviewCountryLabel(rv)}</div>
      <div class="flex gap-2 flex-wrap">
        ${rv.status!=='approved' ? `<button onclick="moderateReview('${rv.id}','approved')" class="py-1.5 px-3 rounded-xl text-xs font-semibold bg-emerald-50 text-emerald-600 border border-emerald-200 hover:bg-emerald-100">✔ Aprobar</button>`:''}
        ${rv.status!=='hidden' ? `<button onclick="moderateReview('${rv.id}','hidden')" class="py-1.5 px-3 rounded-xl text-xs font-semibold bg-gray-50 text-gray-500 border border-gray-200 hover:bg-gray-100">🚫 Ocultar</button>`:''}
        <button onclick="deleteReview('${rv.id}')" class="py-1.5 px-3 rounded-xl text-xs font-semibold bg-gray-50 text-gray-400 hover:text-red-500 border border-gray-200">🗑️</button>
      </div>
    </div>`;
  }).join('');
}

async function moderateReview(id, status) {
  const result = await adminOps('moderate_review', { id, status });
  if (result.error) { showToast('Error: '+result.error,'error'); return; }
  const rv = _adminReviews.find(x=>x.id===id); if (rv) rv.status = status;
  paintAdminReviews();
  showToast(status==='approved'?'✔ Reseña publicada':'Reseña actualizada','success');
}

async function deleteReview(id) {
  if (!confirm('¿Eliminar esta reseña? No se puede deshacer.')) return;
  const result = await adminOps('delete_review', { id });
  if (result.error) { showToast('Error: '+result.error,'error'); return; }
  _adminReviews = _adminReviews.filter(x=>x.id!==id);
  paintAdminReviews();
  showToast('Reseña eliminada','info');
}

function showForgotPassword() {
  document.getElementById('forgot-email').value = '';
  document.getElementById('forgot-error').classList.add('hidden');
  document.getElementById('forgot-success').classList.add('hidden');
  showView('forgot');
}

async function sendResetEmail() {
  const email = (document.getElementById('forgot-email')?.value || '').trim().toLowerCase();
  const errEl = document.getElementById('forgot-error');
  const okEl  = document.getElementById('forgot-success');
  const btn   = document.getElementById('forgot-btn');

  if (!email) {
    errEl.textContent = 'Ingresa tu correo electrónico.';
    errEl.classList.remove('hidden');
    return;
  }

  btn.disabled = true; btn.textContent = 'Enviando...';
  errEl.classList.add('hidden');

  // Enviamos el enlace por Resend (dominio verificado) a través de admin-ops.
  // Es más fiable que el correo por defecto de Supabase.
  let ok = false;
  try {
    const r = await adminOps('public_reset', { email });
    ok = !!(r && r.ok);
  } catch (e) { ok = false; }

  // Respaldo: si por algo falla la función, intenta el método nativo de Supabase.
  if (!ok) {
    try {
      const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: 'https://suecoconsophie.com' });
      ok = !error;
    } catch (e) { ok = false; }
  }

  btn.disabled = false; btn.textContent = 'Enviar link →';

  if (ok) {
    if (okEl) { okEl.textContent = 'Si el correo existe, te enviamos un enlace para crear tu nueva contraseña. Revisa tu bandeja (y spam).'; okEl.classList.remove('hidden'); }
  } else {
    errEl.textContent = 'No se pudo enviar. Verifica el correo e inténtalo de nuevo.';
    errEl.classList.remove('hidden');
  }
}

// ── Save new password (desde el link del email) ───────────
async function saveNewPassword() {
  const password = (document.getElementById('newpass-input')?.value || '').trim();
  const errEl    = document.getElementById('newpass-error');
  const btn      = document.getElementById('newpass-btn');

  if (password.length < 6) {
    errEl.textContent = 'La contraseña debe tener al menos 6 caracteres.';
    errEl.classList.remove('hidden');
    return;
  }

  btn.disabled = true; btn.textContent = 'Guardando...';

  const { error } = await sb.auth.updateUser({ password });

  if (error) {
    errEl.textContent = 'Error: ' + error.message;
    errEl.classList.remove('hidden');
    btn.disabled = false; btn.textContent = 'Guardar contraseña →';
    return;
  }

  showToast('✅ ¡Contraseña actualizada! Ya puedes entrar.', 'success');
  // Clean URL hash
  window.history.replaceState(null, '', window.location.pathname);
  showView('login');
}

// goHome already includes session check (see top of file)

// ── Student management (Admin) ────────────────────────────
async function addStudent() {
  const name     = (document.getElementById('s-name')?.value || '').trim();
  const email    = (document.getElementById('s-email')?.value || '').trim().toLowerCase();
  const password = (document.getElementById('s-password')?.value || '').trim();

  if (!name || !email || !password) { showToast('Nombre, correo y contraseña son obligatorios', 'error'); return; }
  if (password.length < 6) { showToast('La contraseña debe tener al menos 6 caracteres', 'error'); return; }

  const priceVal  = parseInt(document.getElementById('s-price')?.value || '0') || 0;
  const paymethod = document.getElementById('s-paymethod')?.value || 'manual';
  const statusVal = document.getElementById('s-status')?.value || 'active';

  const addBtn = document.querySelector('[onclick="addStudent()"]');
  if (addBtn) { addBtn.disabled = true; addBtn.textContent = 'Guardando...'; }

  const result = await adminOps('create_student', {
    name, email, studentPassword: password,
    status: statusVal, price: priceVal, paymentMethod: paymethod
  });

  if (addBtn) { addBtn.disabled = false; addBtn.textContent = '+ Agregar Alumno'; }

  if (result.error) {
    showToast('Error: ' + result.error, 'error');
    return;
  }

  document.getElementById('s-name').value = '';
  document.getElementById('s-email').value = '';
  document.getElementById('s-password').value = '';
  if (document.getElementById('s-price')) document.getElementById('s-price').value = '';
  showToast(`✅ Alumno "${name}" agregado en Supabase`, 'success');
  renderStudents();
}

async function toggleStudent(id) {
  const s = (_cachedStudents || []).find(st => st.id === id);
  const newActive = !(s?.active);
  const result = await adminOps('update_student', {
    id, fields: { active: newActive, status: newActive ? 'active' : 'cancelled' }
  });
  if (result.error) { showToast('Error: ' + result.error, 'error'); return; }
  showToast(newActive ? `✅ Acceso activado` : `🔒 Acceso desactivado`, newActive ? 'success' : 'info');
  renderStudents();
}

const GRUPOS = ['Vamos svenska 1', 'Vamos svenska 2', 'Vamos svenska 3', 'Vamos svenska 4'];

async function updateStudentGroup(id, grupo) {
  const result = await adminOps('update_student', { id, fields: { grupo: grupo || null } });
  if (result.error) { showToast('Error: ' + result.error, 'error'); return; }
  const s = (_cachedStudents || []).find(st => st.id === id);
  if (s) s.grupo = grupo || null;
  paintGroupChips();
  showToast(grupo ? `👥 Grupo asignado: ${grupo}` : '👥 Grupo quitado', grupo ? 'success' : 'info');
}

async function setStudentPassword(id) {
  const s = (_cachedStudents || []).find(x => x.id === id);
  const pw = prompt(`Ponle una contraseña a "${s?.name || s?.email || 'este alumno'}" (mínimo 6 caracteres).\n\nEl alumno entrará con ella y después podrá cambiarla él mismo.`, '');
  if (pw === null) return;
  const pass = pw.trim();
  if (pass.length < 6) { showToast('Mínimo 6 caracteres', 'error'); return; }
  showToast('Guardando contraseña...', 'info');
  const r = await adminOps('set_password', { id, password: pass });
  if (r.error) { showToast('Error: ' + r.error, 'error'); return; }
  showToast('🔑 Contraseña actualizada. Compártela con el alumno.', 'success');
}

// El alumno cambia su propia contraseña (estando dentro de la plataforma)
async function changeMyPassword() {
  const pw = prompt('Escribe tu nueva contraseña (mínimo 6 caracteres):', '');
  if (pw === null) return;
  const pass = pw.trim();
  if (pass.length < 6) { showToast('Mínimo 6 caracteres', 'info'); return; }
  showToast('Guardando...', 'info');
  try { const { error } = await sb.auth.updateUser({ password: pass }); if (error) throw error; showToast('✅ Contraseña actualizada', 'success'); }
  catch (e) { showToast('No se pudo: ' + (e.message || ''), 'error'); }
}

/* ═══════════════════════════════════════════════════════════════════
   MODAL "Mi cuenta" — foto / nombre / contraseña
   Seguridad: cada alumno solo edita SU cuenta (sb.auth.updateUser actúa
   sobre la sesión actual; el Storage usa su propio user.id). Sin service key.
   ═══════════════════════════════════════════════════════════════════ */
let _accPhotoBlob = null;
function _accMsg(id, text, kind) {
  const e = document.getElementById(id); if (!e) return;
  const col = kind === 'error' ? 'text-red-600' : (kind === 'ok' ? 'text-green-600' : 'text-gray-500');
  e.className = 'text-xs mt-2 ' + col; e.textContent = text || '';
}
function _accBusy(btnId, busy, label) {
  const b = document.getElementById(btnId); if (!b) return;
  if (busy) { b.dataset._t = b.textContent; b.disabled = true; b.textContent = '⏳ Guardando…'; }
  else { b.disabled = false; b.textContent = label || b.dataset._t || 'Guardar'; }
}
function _accCurrent() {
  const s = window._sbSession || {};
  return { name: s.name || '', avatar: s.avatar || null };
}
function openAccountModal() {
  const m = document.getElementById('account-modal');
  if (m) { m.classList.remove('hidden'); document.body.style.overflow = 'hidden'; }
  accShow('menu');
}
function closeAccountModal() {
  const m = document.getElementById('account-modal');
  if (m) m.classList.add('hidden');
  document.body.style.overflow = '';
  _accPhotoBlob = null;
}
// Navegación menú ↔ paneles (una sección a la vez, estilo panel de ajustes moderno).
function accShow(view) {
  const panels = { menu: 'acc-menu', photo: 'acc-panel-photo', name: 'acc-panel-name', pass: 'acc-panel-pass', notiser: 'acc-panel-notiser', support: 'acc-panel-support', sub: 'acc-panel-sub' };
  Object.values(panels).forEach(id => { const e = document.getElementById(id); if (e) e.classList.add('hidden'); });
  const target = document.getElementById(panels[view] || 'acc-menu'); if (target) target.classList.remove('hidden');
  const titles = { menu: '⚙️ Mitt konto', photo: '👤 Profilbild', name: '✏️ Byt namn', pass: '🔒 Byt lösenord', notiser: '🔔 Notiser', support: '💬 Support', sub: '💳 Min prenumeration' };
  const t = document.getElementById('acc-title'); if (t) t.textContent = titles[view] || titles.menu;
  const back = document.getElementById('acc-back'); if (back) back.classList.toggle('hidden', view === 'menu');
  // Poblar al entrar (datos frescos, sin mensajes previos)
  if (view === 'photo') accInitPhoto();
  if (view === 'name') { const ni = document.getElementById('acc-name-input'); if (ni) ni.value = _accCurrent().name || ''; _accMsg('acc-name-msg', ''); }
  if (view === 'pass') accResetPass();
  if (view === 'support') accInitSupport();
  if (view === 'sub') accLoadSubscription();
  if (view === 'notiser') accLoadNotis();
}
// Notiser (guardadas en localStorage por ahora; sin coste en la BD).
function accLoadNotis() {
  let n = {}; try { n = JSON.parse(localStorage.getItem('sc_notis') || '{}'); } catch (e) {}
  const r = document.getElementById('noti-reminders'), c = document.getElementById('noti-content');
  if (r) r.checked = n.reminders !== false;   // por defecto activadas
  if (c) c.checked = n.content !== false;
}
function accSaveNotis() {
  const r = document.getElementById('noti-reminders'), c = document.getElementById('noti-content');
  try { localStorage.setItem('sc_notis', JSON.stringify({ reminders: !!(r && r.checked), content: !!(c && c.checked) })); } catch (e) {}
  showMini('Sparat!', '✅');
}
function accInitSupport() {
  const cur = _accCurrent();
  const s = window._sbSession || {};
  const setV = (id, v) => { const e = document.getElementById(id); if (e) e.value = v; };
  setV('acc-sup-name', cur.name || '');
  setV('acc-sup-email', s.email || '');
  setV('acc-sup-msg', '');
  const st = document.getElementById('acc-sup-status'); if (st) st.textContent = '';
}
async function accSendSupport() {
  const val = id => (document.getElementById(id)?.value || '').trim();
  const name = val('acc-sup-name'), email = val('acc-sup-email'), message = val('acc-sup-msg');
  const st = document.getElementById('acc-sup-status');
  if (!email || !message) { if (st) { st.className = 'text-xs mb-2 text-red-600'; st.textContent = 'Escribe tu correo y tu mensaje.'; } return; }
  const btn = document.getElementById('acc-sup-send'); if (btn) { btn.disabled = true; btn.textContent = '⏳ Enviando…'; }
  try {
    const r = await adminOps('send_support', { name, email, message, tipo: 'Soporte (Mi cuenta)' });
    if (btn) { btn.disabled = false; btn.textContent = 'Enviar mensaje'; }
    if (r && r.ok) { accShow('menu'); showMini('Meddelande skickat! Vi svarar via e-post. 💛', '📨'); }
    else { if (st) { st.className = 'text-xs mb-2 text-red-600'; st.textContent = 'No se pudo enviar. Intenta por WhatsApp.'; } }
  } catch (e) {
    if (btn) { btn.disabled = false; btn.textContent = 'Enviar mensaje'; }
    if (st) { st.className = 'text-xs mb-2 text-red-600'; st.textContent = 'No se pudo enviar. Intenta por WhatsApp.'; }
  }
}
async function accLoadSubscription() {
  const priceEl = document.getElementById('acc-sub-price'), statusEl = document.getElementById('acc-sub-status');
  if (priceEl) priceEl.textContent = 'Laddar…';
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return;
    const { data: st } = await sb.from('students').select('price, status, cancels_at').eq('id', session.user.id).single();
    if (priceEl) priceEl.textContent = st && st.price ? (st.price + ' kr / mån') : 'Månadsplan';
    const cancelled = !!(st && st.cancels_at);
    if (statusEl) {
      if (cancelled) { statusEl.className = 'text-xs mt-0.5 text-amber-600 font-semibold'; statusEl.textContent = '⏳ Avslutas i slutet av perioden'; }
      else if (st && (st.status === 'active' || st.active)) { statusEl.className = 'text-xs mt-0.5 text-green-600 font-semibold'; statusEl.textContent = '✅ Aktiv'; }
      else { statusEl.className = 'text-xs mt-0.5 text-gray-400'; statusEl.textContent = ''; }
    }
    // Si ya canceló: mostrar "Renovar" (azul) y ocultar "Cancelar".
    const renew = document.getElementById('acc-sub-renew'), cancel = document.getElementById('acc-sub-cancel');
    if (renew) renew.classList.toggle('hidden', !cancelled);
    if (cancel) cancel.classList.toggle('hidden', cancelled);
  } catch (e) { if (priceEl) priceEl.textContent = 'Plan mensual'; }
}
// Mini-modal centrado para confirmaciones (encima de cualquier modal).
function showMini(text, icon) {
  const i = document.getElementById('mini-icon'); if (i) i.textContent = icon || '✅';
  const t = document.getElementById('mini-text'); if (t) t.textContent = text || '';
  const m = document.getElementById('mini-modal'); if (m) m.classList.remove('hidden');
}
function closeMini() { const m = document.getElementById('mini-modal'); if (m) m.classList.add('hidden'); }

function openJuanitaGoodbye() { const m = document.getElementById('juanita-goodbye'); if (m) m.classList.remove('hidden'); }
function closeJuanitaGoodbye() { const m = document.getElementById('juanita-goodbye'); if (m) m.classList.add('hidden'); }
function proceedCancelSubscription() { closeJuanitaGoodbye(); manageSubscription(); }
function accInitPhoto() {
  _accPhotoBlob = null;
  const cur = _accCurrent();
  const pv = document.getElementById('acc-photo-preview');
  if (pv) {
    if (cur.avatar) pv.innerHTML = `<img src="${cur.avatar}" class="w-20 h-20 object-cover" referrerpolicy="no-referrer" alt="">`;
    else { const a = (typeof reviewAvatar === 'function') ? reviewAvatar(cur.name || 'A') : { initial: '🙂', color: '#94a3b8' }; pv.innerHTML = `<div class="w-20 h-20 flex items-center justify-center text-white text-2xl font-bold" style="background:${a.color}">${a.initial}</div>`; }
  }
  const ps = document.getElementById('acc-photo-save'); if (ps) ps.disabled = true;
  _accMsg('acc-photo-msg', '');
}

// ── Foto ──
async function accPhotoPick(file) {
  if (!file) return;
  if (!/^image\//.test(file.type)) { _accMsg('acc-photo-msg', 'Ese archivo no es una imagen.', 'error'); return; }
  if (file.size > 12 * 1024 * 1024) { _accMsg('acc-photo-msg', 'La imagen es muy grande (máx 12 MB).', 'error'); return; }
  try {
    _accMsg('acc-photo-msg', 'Procesando…');
    _accPhotoBlob = await _compressImage(file);
    const url = URL.createObjectURL(_accPhotoBlob);
    const pv = document.getElementById('acc-photo-preview');
    if (pv) pv.innerHTML = `<img src="${url}" class="w-16 h-16 object-cover" alt="">`;
    const ps = document.getElementById('acc-photo-save'); if (ps) ps.disabled = false;
    _accMsg('acc-photo-msg', 'Vista previa lista. Pulsa “Guardar foto”.', 'ok');
  } catch (e) { _accMsg('acc-photo-msg', 'No se pudo procesar la imagen.', 'error'); }
}
function accPhotoCancel() {
  _accPhotoBlob = null;
  const ps = document.getElementById('acc-photo-save'); if (ps) ps.disabled = true;
  const cur = _accCurrent();
  const pv = document.getElementById('acc-photo-preview');
  if (pv) { if (cur.avatar) pv.innerHTML = `<img src="${cur.avatar}" class="w-16 h-16 object-cover" referrerpolicy="no-referrer" alt="">`; else pv.innerHTML = ''; }
  _accMsg('acc-photo-msg', '');
}
async function accSavePhoto() {
  if (!_accPhotoBlob) { _accMsg('acc-photo-msg', 'Primero elige una imagen.', 'error'); return; }
  _accBusy('acc-photo-save', true);
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) throw new Error('Inicia sesión de nuevo');
    const path = `${session.user.id}/avatar.jpg`;
    const { error: upErr } = await sb.storage.from('avatars').upload(path, _accPhotoBlob, { upsert: true, contentType: 'image/jpeg' });
    if (upErr) throw upErr;
    const { data: pub } = sb.storage.from('avatars').getPublicUrl(path);
    const url = (pub?.publicUrl || '') + '?t=' + Date.now();
    await sb.auth.updateUser({ data: { avatar_url: url } });
    if (window._sbSession) window._sbSession.avatar = url;
    _accPhotoBlob = null;
    renderProfileWidget();
    _accBusy('acc-photo-save', false, 'Guardar');
    showMini('Sparat!', '✅');
    accShow('menu');
  } catch (e) {
    _accBusy('acc-photo-save', false, 'Guardar');
    _accMsg('acc-photo-msg', 'No se pudo subir: ' + (e.message || 'error'), 'error');
  }
}

// ── Nombre ──
function accResetName() { const ni = document.getElementById('acc-name-input'); if (ni) ni.value = _accCurrent().name || ''; _accMsg('acc-name-msg', ''); }
async function accSaveName() {
  const ni = document.getElementById('acc-name-input');
  const name = (ni ? ni.value : '').trim();
  if (!name) { _accMsg('acc-name-msg', 'El nombre no puede estar vacío.', 'error'); return; }
  _accBusy('acc-name-save', true);
  try {
    const { error } = await sb.auth.updateUser({ data: { name, full_name: name } });
    if (error) throw error;
    if (window._sbSession) window._sbSession.name = name;
    renderProfileWidget();
    _accBusy('acc-name-save', false, 'Guardar');
    showMini('Sparat!', '✅');
    accShow('menu');
  } catch (e) {
    _accBusy('acc-name-save', false, 'Guardar');
    _accMsg('acc-name-msg', 'No se pudo guardar: ' + (e.message || ''), 'error');
  }
}

// ── Contraseña ──
function accTogglePass() {
  const p1 = document.getElementById('acc-pass1'), p2 = document.getElementById('acc-pass2'), t = document.getElementById('acc-pass-toggle');
  const show = p1 && p1.type === 'password';
  if (p1) p1.type = show ? 'text' : 'password';
  if (p2) p2.type = show ? 'text' : 'password';
  if (t) t.textContent = show ? '🙈 Dölj' : '👁 Visa';
}
function accResetPass() { const p1 = document.getElementById('acc-pass1'), p2 = document.getElementById('acc-pass2'); if (p1) p1.value = ''; if (p2) p2.value = ''; _accMsg('acc-pass-msg', ''); }
async function accSavePassword() {
  const p1 = document.getElementById('acc-pass1'), p2 = document.getElementById('acc-pass2');
  const a = p1 ? p1.value : '', b = p2 ? p2.value : '';
  if (a.length < 6) { _accMsg('acc-pass-msg', 'La contraseña debe tener al menos 6 caracteres.', 'error'); return; }
  if (a !== b) { _accMsg('acc-pass-msg', 'Las dos contraseñas no coinciden.', 'error'); return; }
  _accBusy('acc-pass-save', true);
  try {
    // Asegura una sesión válida ANTES de cambiar la contraseña (evita el error 400
    // por token expirado, que fue lo que salió la vez pasada).
    let sess = null;
    try { const g = await sb.auth.getSession(); sess = g.data && g.data.session; } catch (e) {}
    if (!sess) { try { const r = await sb.auth.refreshSession(); sess = r.data && r.data.session; } catch (e) {} }
    if (!sess) throw new Error('Tu sesión expiró. Cierra sesión e inicia de nuevo para cambiar la contraseña.');
    const { error } = await sb.auth.updateUser({ password: a });
    if (error) throw error;
    accResetPass();
    _accBusy('acc-pass-save', false, 'Guardar');
    showMini('Sparat!', '✅');
    accShow('menu');
  } catch (e) {
    _accBusy('acc-pass-save', false, 'Guardar');
    let msg = (e && e.message) ? e.message : 'No se pudo actualizar';
    if (/different|should be|same/i.test(msg)) msg = 'La nueva contraseña debe ser distinta de la actual.';
    else if (/session|expired|missing|jwt/i.test(msg)) msg = 'Tu sesión expiró. Cierra sesión e inicia de nuevo.';
    _accMsg('acc-pass-msg', msg, 'error');
  }
}

async function changeStudentEmail(id) {
  const s = (_cachedStudents || []).find(x => x.id === id);
  const oldEmail = s?.email || '';
  const newEmail = prompt(`Cambiar el correo de "${s?.name || 'este alumno'}" (actual: ${oldEmail}).\n\nEscribe el correo de la persona que USARÁ esta cuenta:`, '');
  if (!newEmail) return;
  const email = newEmail.trim().toLowerCase();
  if (!email.includes('@')) { showToast('Correo no válido', 'error'); return; }
  if (!confirm(`¿Cambiar el correo a "${email}"?\n\nLa cuenta pasará a esa persona y le llegará su enlace de acceso.`)) return;
  showToast('Cambiando correo...', 'info');
  const r = await adminOps('change_email', { id, newEmail: email });
  if (r.error) { showToast('Error: ' + r.error, 'error'); return; }
  const st = (_cachedStudents || []).find(x => x.id === id);
  if (st) st.email = r.email;
  // Guardar el correo anterior como "quién paga" (el que estaba pagando)
  if (oldEmail && oldEmail !== email && !(st && st.payerEmail)) {
    await adminOps('update_student', { id, fields: { payer_email: oldEmail } });
    if (st) st.payerEmail = oldEmail;
  }
  showAccessLinkModal(r.email, r.link || '', r.sent);
  renderStudents();
}

async function editPayerEmail(id) {
  const s = (_cachedStudents || []).find(x => x.id === id);
  const val = prompt(`¿Quién PAGA por "${s?.name || 'este alumno'}"?\nEscribe el correo de quien paga (déjalo vacío para quitar):`, s?.payerEmail || '');
  if (val === null) return;
  const payer = val.trim().toLowerCase() || null;
  const r = await adminOps('update_student', { id, fields: { payer_email: payer } });
  if (r.error) { showToast('Error: ' + r.error, 'error'); return; }
  const st = (_cachedStudents || []).find(x => x.id === id);
  if (st) st.payerEmail = payer;
  paintStudents();
  showToast(payer ? '💳 Pagador guardado' : 'Pagador quitado', payer ? 'success' : 'info');
}

async function resetStudentDevices(id) {
  const result = await adminOps('reset_devices', { id });
  if (result.error) { showToast('Error: ' + result.error, 'error'); return; }
  showToast(`🔄 Dispositivos reseteados`, 'success');
  renderStudents();
}

async function resendAccess(id) {
  const s = (_cachedStudents || []).find(st => st.id === id);
  if (!confirm(`¿Reenviar el correo de acceso a ${s?.email || 'este alumno'}?\n\nRecibirá un enlace para crear su contraseña y entrar.`)) return;
  showToast('📧 Generando enlace de acceso...', 'info');
  const result = await adminOps('resend_access', { id });
  if (result.error) { showToast('Error: ' + result.error, 'error'); return; }
  showAccessLinkModal(result.email || s?.email || '', result.link || '', result.sent);
}

function showAccessLinkModal(email, link, sent) {
  const old = document.getElementById('access-link-modal');
  if (old) old.remove();
  const wrap = document.createElement('div');
  wrap.id = 'access-link-modal';
  wrap.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.5);z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px;';
  wrap.innerHTML = `
    <div style="background:#fff;border-radius:18px;max-width:460px;width:100%;padding:26px 24px;box-shadow:0 20px 60px rgba(0,0,0,0.3);">
      <div style="font-size:1.05rem;font-weight:800;color:#003f6b;margin-bottom:10px;">📧 Enlace de acceso</div>
      <div style="font-size:0.85rem;line-height:1.6;color:${sent ? '#059669' : '#b45309'};margin-bottom:16px;">
        ${sent
          ? '✅ Correo enviado a <b>' + email + '</b>.<br>Si no le llega, también puedes copiar el enlace de abajo y mandárselo tú mismo.'
          : '⚠️ El correo no salió por Resend. Copia el enlace de abajo y mándaselo tú (WhatsApp, tu correo, etc.).'}
      </div>
      <div style="font-size:0.72rem;color:#6b7280;margin-bottom:6px;">Enlace para crear su contraseña (válido 24 h):</div>
      <textarea readonly id="access-link-text" onclick="this.select()" style="width:100%;height:78px;font-size:0.72rem;padding:10px;border:1px solid #d1d5db;border-radius:10px;color:#374151;resize:none;font-family:monospace;box-sizing:border-box;">${link || '(no se pudo generar el enlace)'}</textarea>
      <div style="display:flex;gap:8px;margin-top:14px;">
        <button onclick="copyAccessLink()" style="flex:1;background:#006AA7;color:#fff;border:none;border-radius:10px;padding:11px;font-size:0.9rem;font-weight:700;cursor:pointer;">📋 Copiar enlace</button>
        <button onclick="document.getElementById('access-link-modal').remove()" style="background:#f3f4f6;color:#374151;border:none;border-radius:10px;padding:11px 18px;font-size:0.9rem;font-weight:700;cursor:pointer;">Cerrar</button>
      </div>
    </div>`;
  document.body.appendChild(wrap);
  wrap.addEventListener('click', (e) => { if (e.target === wrap) wrap.remove(); });
}

function copyAccessLink() {
  const ta = document.getElementById('access-link-text');
  if (!ta) return;
  ta.select();
  try { navigator.clipboard.writeText(ta.value); } catch (e) { try { document.execCommand('copy'); } catch (_e) {} }
  showToast('📋 Enlace copiado al portapapeles', 'success');
}

async function deleteStudent(id) {
  const s = (_cachedStudents || []).find(st => st.id === id);
  if (!confirm(`¿Eliminar a ${s?.name || 'este alumno'}? Esta acción no se puede deshacer.`)) return;
  const result = await adminOps('delete_student', { id });
  if (result.error) { showToast('Error: ' + result.error, 'error'); return; }
  showToast(`🗑️ Alumno eliminado`, 'info');
  renderStudents();
}

/* ═══════════════════════════════════════════════════════════════════
   PROGRESO DEL ALUMNO (vista admin) — REUTILIZA la misma lógica y datos
   que ve el estudiante. NO crea cálculos nuevos ni tablas nuevas.
   Técnica: "swap" temporal de los globales de progreso por los del
   alumno consultado (vía edge function student_report, service key),
   se computa con las funciones existentes y se restauran los globales.
   ═══════════════════════════════════════════════════════════════════ */
let _spOpen = false;
function closeStudentProgress() {
  _spOpen = false;
  const m = document.getElementById('sp-modal');
  if (m) m.classList.add('hidden');
}
function _spEsc(s) { return (typeof escHtml === 'function') ? escHtml(s) : String(s == null ? '' : s); }
function _spTs(r) { return r ? (Date.parse(r.updated_at || r.completed_at || r.started_at || r.created_at || 0) || 0) : 0; }
function _spMaxTs(arr) { let mx = 0; (arr || []).forEach(r => { const t = _spTs(r); if (t > mx) mx = t; }); return mx; }
function _spDate(ts) { if (!ts) return '—'; try { return new Date(ts).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { return '—'; } }
function _spPct(p) { return (typeof fmtPct === 'function') ? fmtPct(p) : (Math.round(p || 0) + ' %'); }

async function openStudentProgress(id, name) {
  _spOpen = true;
  const modal = document.getElementById('sp-modal');
  const body = document.getElementById('sp-body');
  const title = document.getElementById('sp-title');
  if (title) title.textContent = 'Progreso — ' + (name || 'alumno');
  if (body) body.innerHTML = '<div class="text-center py-12 text-gray-400 text-sm">⏳ Cargando el estado del alumno…</div>';
  if (modal) modal.classList.remove('hidden');

  const rep = await adminOps('student_report', { id });
  if (!_spOpen) return; // el admin cerró mientras cargaba
  if (!rep || rep.error) {
    // Sin el edge desplegado igual mostramos la ficha (cuenta + acciones) desde datos cacheados.
    const cs = (_cachedStudents || []).find(x => x.id === id);
    const stuFallback = cs ? { id: cs.id, name: cs.name, email: cs.email, status: cs.status, active: cs.active, price: cs.price, payment_method: cs.paymentMethod, stripe_customer_id: cs.stripeCustomerId, next_payment_date: cs.nextPaymentDate, last_payment_date: cs.lastPaymentDate, join_date: cs.joinDate, created_at: cs.createdAt, device_keys: cs.deviceKeys, grupo: cs.grupo, payer_email: cs.payerEmail } : null;
    if (body) body.innerHTML = (stuFallback ? _av2FichaHeader(stuFallback) : '') +
      '<div class="text-center py-6 text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-2xl">El <b>progreso detallado</b> requiere desplegar la edge function <b>admin-ops</b> (acción student_report).' + (rep && rep.error ? '<br><span class="text-xs text-amber-600">' + _spEsc(rep.error) + '</span>' : '') + '</div>';
    return;
  }

  // ── SWAP: guardamos los globales del admin y ponemos los del alumno ──
  const _bak = {
    UP: UNIFIED_PROGRESS, VOCAB: vocabProgressMap, TALA: talaProgressMap,
    EXAM: examProgressMap, MEDB: medbProgressMap, ASSIGNED: _assignedDB,
    getLast: (typeof getLastNivel === 'function') ? getLastNivel : null,
    gramAll: (typeof _gramMasterAll === 'function') ? _gramMasterAll : null
  };
  let html = '';
  try {
    // user_progress → clave "module_type|content_id" (misma que usa la plataforma)
    const up = {};
    (rep.user_progress || []).forEach(r => { up[r.module_type + '|' + r.content_id] = r; });
    UNIFIED_PROGRESS = up;
    const vmap = {}; (rep.vocabulary_progress || []).forEach(r => { vmap[r.vocabulary_id] = r; }); vocabProgressMap = vmap;
    const tmap = {}; (rep.tala_progress || []).forEach(r => { tmap[r.situation_id] = r; }); talaProgressMap = tmap;
    const emap = {}; (rep.exam_progress || []).forEach(r => { emap[r.level] = r; }); examProgressMap = emap;
    const mmap = {}; (rep.medborgarskap_progress || []).forEach(r => { mmap[r.module_id] = r; }); medbProgressMap = mmap;

    // Prueba de nivel (nivel_resultados) — nivel asignado del alumno
    const nr = (rep.nivel_resultados || [])[0] || null;
    let nivelLast = null;
    if (nr) {
      const pct = nr.total ? Math.round((nr.puntaje / nr.total) * 100) : (nr.pct || 0);
      nivelLast = { nivel: nr.nivel, pct, puntaje: nr.puntaje, total: nr.total, ts: Date.parse(nr.created_at) || 0, raw: nr };
    }
    _assignedDB = null;
    if (nivelLast && typeof setAssignedLevelDB === 'function') setAssignedLevelDB(nivelLast.nivel);
    // Neutralizamos lecturas locales del ADMIN (para no contaminar la vista)
    getLastNivel = function () { return nivelLast; };
    if (_bak.gramAll) _gramMasterAll = function () { return {}; };

    html = _buildStudentProgressHTML(rep, nivelLast);
  } catch (e) {
    html = '<div class="text-center py-10 text-sm text-red-500">Error al calcular el progreso: ' + _spEsc(e.message || e) + '</div>';
  } finally {
    // ── Restauramos SIEMPRE los globales del admin ──
    UNIFIED_PROGRESS = _bak.UP; vocabProgressMap = _bak.VOCAB; talaProgressMap = _bak.TALA;
    examProgressMap = _bak.EXAM; medbProgressMap = _bak.MEDB; _assignedDB = _bak.ASSIGNED;
    if (_bak.getLast) getLastNivel = _bak.getLast;
    if (_bak.gramAll) _gramMasterAll = _bak.gramAll;
  }
  if (_spOpen && body) body.innerHTML = html;
}

function _spModuleActLabel(mt) {
  return ({ theory: 'Completó una teoría', grammar: 'Practicó gramática', reading: 'Completó una lectura (Läsa)', writing: 'Completó escritura (Skriva)', listening: 'Completó comprensión auditiva (Hörförståelse)', achievement: 'Desbloqueó un logro' })[mt] || 'Actividad';
}

// Cierra el modal, elimina y refresca (usa la función clásica).
async function av2DeleteStudent(id) {
  if (!confirm('¿Eliminar este alumno definitivamente? Esta acción no se puede deshacer.')) return;
  await deleteStudent(id);
  try { closeStudentProgress(); } catch (e) {}
  _cachedStudents = null;
  if (_av2Section === 'usuarios') renderAv2Users();
}
// Cabecera de ficha: cuenta + pagos/suscripción + acciones (reutiliza funciones clásicas).
// Avatar con foto real (storage) y fallback a iniciales si no existe.
function _av2Avatar(id, name, cls) {
  const ini = ((name || '?')[0] || '?').toUpperCase();
  const base = (typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : '');
  const url = base + '/storage/v1/object/public/avatars/' + id + '/avatar.jpg';
  return `<div class="${cls} rounded-full bg-swe-blue/10 text-swe-blue flex items-center justify-center font-black overflow-hidden shrink-0 relative"><span>${ini}</span><img src="${url}" alt="" class="absolute inset-0 w-full h-full object-cover" onerror="this.remove()" referrerpolicy="no-referrer"></div>`;
}
function _av2FichaHeader(stu) {
  if (!stu || !stu.id) return '';
  const id = stu.id;
  const esc = (typeof escHtml === 'function') ? escHtml : (x => String(x == null ? '' : x));
  const nameJs = (stu.name || '').replace(/'/g, "\\'").replace(/</g, '');
  const status = stu.status || (stu.active ? 'active' : 'cancelled');
  const chip = ({ active: ['✅ Activo', 'bg-green-100 text-green-700'], manual: ['💵 Manual', 'bg-violet-100 text-violet-700'], failed: ['⚠️ Pago fallido', 'bg-red-100 text-red-700'], cancelling: ['🔶 Cancelando', 'bg-orange-100 text-orange-700'], cancelled: ['❌ Cancelado', 'bg-gray-100 text-gray-500'], pending: ['⏳ Pendiente', 'bg-amber-100 text-amber-700'] })[status] || [status, 'bg-gray-100 text-gray-500'];
  const statusOpts = ['active', 'manual', 'pending', 'failed', 'cancelling', 'cancelled'].map(v => `<option value="${v}" ${v === status ? 'selected' : ''}>${({ active: 'Activo', manual: 'Manual', pending: 'Pendiente', failed: 'Pago fallido', cancelling: 'Cancelando', cancelled: 'Cancelado' })[v]}</option>`).join('');
  const grupos = (typeof GRUPOS !== 'undefined') ? GRUPOS : [];
  const groupOpts = ['<option value="">— Sin grupo —</option>'].concat(grupos.map(g => `<option value="${esc(g)}" ${stu.grupo === g ? 'selected' : ''}>${esc(g)}</option>`)).join('');
  const link = (typeof _stripeConfigCache !== 'undefined' && _stripeConfigCache && _stripeConfigCache.link) || '';
  const maxDev = (typeof MAX_DEVICES !== 'undefined') ? MAX_DEVICES : 2;
  const dev = (stu.device_keys || []).length;
  const dt = (d) => d ? _spDate(Date.parse(d)) : '—';
  const btn = 'text-xs font-semibold px-3 py-1.5 rounded-xl border transition-colors';
  // Nivel SFI (de la prueba de nivel, adjuntado en la lista)
  const cs = (_cachedStudents || []).find(x => x.id === id);
  const lvl = (cs && cs.level) ? String(cs.level).toUpperCase()[0] : '';
  const lvlChip = lvl ? `<span class="text-[10px] font-bold px-2 py-1 rounded-full" style="background:${({ A: '#dcfce7', B: '#dbeafe', C: '#ffedd5', D: '#f3e8ff' })[lvl] || '#f1f5f9'};color:${({ A: '#15803d', B: '#1d4ed8', C: '#c2410c', D: '#7e22ce' })[lvl] || '#475569'}">SFI ${lvl}</span>` : '<span class="text-[10px] font-semibold px-2 py-1 rounded-full bg-gray-100 text-gray-400">sin nivel</span>';
  const row = (ic, label, val, cls) => `<div class="flex items-center gap-2 min-w-0"><span class="w-5 text-center">${ic}</span><span class="text-gray-400">${label}:</span> <b class="truncate ${cls || 'text-gray-700'}">${val}</b></div>`;
  return `
    <div class="bg-white border border-gray-100 rounded-2xl p-4 mb-4 av2-shadow">
      <div class="flex items-center gap-3 mb-4">
        ${_av2Avatar(id, stu.name || stu.email, 'w-12 h-12 text-lg')}
        <div class="flex-1 min-w-0"><div class="font-black text-gray-800 truncate">${esc(stu.name || '—')}</div><div class="text-xs text-gray-400 truncate">✉️ ${esc(stu.email || '')}</div></div>
        <div class="flex flex-col items-end gap-1">${lvlChip}<span class="text-[10px] font-bold px-2 py-1 rounded-full ${chip[1]}">${chip[0]}</span></div>
      </div>
      <!-- Cuenta -->
      <div class="text-[11px] font-bold uppercase tracking-wide text-gray-400 mb-1.5">💳 Pagos y suscripción</div>
      <div class="grid sm:grid-cols-2 gap-y-1.5 gap-x-4 text-sm bg-gray-50 rounded-xl p-3 mb-3">
        ${row('💰', 'Precio', stu.price != null ? stu.price + ' SEK/mes' : '—')}
        ${row('🏦', 'Forma de pago', esc(stu.payment_method || '—'))}
        ${row('📅', 'Próximo cobro', dt(stu.next_payment_date), 'text-gray-800')}
        ${row('✅', 'Último pago', dt(stu.last_payment_date))}
        ${row('🗓️', 'Alta', dt(stu.join_date || stu.created_at))}
        ${row('📱', 'Dispositivos', dev + '/' + maxDev)}
        ${row('📱', 'Teléfono', stu.phone ? esc(stu.phone) : '<span class="text-gray-300 font-normal">— sin registrar</span>')}
        ${row('💳', 'Correo pagador', stu.payer_email ? esc(stu.payer_email) : '<span class="text-gray-300 font-normal">— sin registrar</span>')}
        ${stu.stripe_customer_id ? `<div class="flex items-center gap-2 min-w-0"><span class="w-5 text-center">🆔</span><span class="text-gray-400">Stripe:</span> <b class="font-mono text-[11px] truncate">${esc(stu.stripe_customer_id)}</b></div>` : ''}
        ${link ? `<div class="sm:col-span-2 flex items-center gap-2 min-w-0"><span class="w-5 text-center">🔗</span><span class="text-gray-400">Payment Link:</span> <a href="${link}" target="_blank" class="text-swe-blue font-semibold hover:underline truncate">${link}</a></div>` : ''}
      </div>
      <!-- Estado + grupo -->
      <div class="flex flex-wrap items-center gap-2 mb-3">
        <select onchange="updateStudentStatus('${id}', this.value)" class="text-xs font-semibold px-2.5 py-1.5 rounded-xl border border-gray-200 bg-white">${statusOpts}</select>
        <select onchange="updateStudentGroup('${id}', this.value)" class="text-xs font-semibold px-2.5 py-1.5 rounded-xl border border-gray-200 bg-white">${groupOpts}</select>
      </div>
      <!-- Acciones -->
      <div class="flex flex-wrap gap-2">
        <button onclick="resendAccess('${id}')" class="${btn} bg-green-50 text-green-700 border-green-200 hover:bg-green-100">📧 Reenviar acceso</button>
        <button onclick="changeStudentEmail('${id}')" class="${btn} bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100">✏️ Cambiar correo</button>
        <button onclick="av2EditPhone('${id}')" class="${btn} bg-lime-50 text-lime-700 border-lime-200 hover:bg-lime-100">📱 Teléfono</button>
        <button onclick="editPayerEmail('${id}')" class="${btn} bg-teal-50 text-teal-700 border-teal-200 hover:bg-teal-100">💳 Correo pagador</button>
        <button onclick="setStudentPassword('${id}')" class="${btn} bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100">🔑 Contraseña</button>
        <button onclick="resetStudentDevices('${id}')" class="${btn} bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100">📱 Dispositivos</button>
        <button onclick="av2NotifyStudent('${id}','${nameJs}')" class="${btn} bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200 hover:bg-fuchsia-100">🔔 Notificar</button>
        <button onclick="av2DeleteStudent('${id}')" class="${btn} bg-gray-50 text-gray-400 border-gray-200 hover:text-red-500 hover:border-red-200">🗑️ Eliminar</button>
      </div>
    </div>`;
}
// Registrar/editar el teléfono (WhatsApp) del alumno.
async function av2EditPhone(id) {
  const s = (_cachedStudents || []).find(x => x.id === id);
  const val = prompt('📱 Teléfono / WhatsApp de ' + (s?.name || 'este alumno') + ' (déjalo vacío para quitar):', s?.phone || '');
  if (val === null) return;
  const phone = val.trim();
  const r = await adminOps('update_student', { id, fields: { phone: phone || null } });
  if (r && r.error) { showToast('Error: ' + r.error + ' (¿aplicaste la migración con la columna phone?)', 'error'); return; }
  if (s) s.phone = phone || null;
  showToast(phone ? '📱 Teléfono guardado' : 'Teléfono quitado', 'success');
  if (_spOpen) openStudentProgress(id, s?.name || '');
}
// Notificación individual a un alumno (guardada en config.student_notifs; el alumno la ve 1 vez).
async function av2NotifyStudent(id, name) {
  const title = prompt('Título del aviso para ' + (name || 'este alumno') + ':', '');
  if (title === null) return;
  const body = prompt('Mensaje:', '');
  if (body === null) return;
  if (!title.trim() && !body.trim()) { showToast('Escribe un título o mensaje', 'error'); return; }
  const raw = await _av2RawConfig();
  const map = raw.student_notifs || {};
  map[id] = { id: 'sn' + Date.now().toString(36), emoji: '🔔', title: title.trim(), body: body.trim() };
  const r = await _av2SaveRawConfig({ student_notifs: map });
  if (r && r.error) { showToast('Error: ' + r.error, 'error'); return; }
  showToast('🔔 Aviso enviado a ' + (name || 'el alumno') + ' (lo verá al entrar)', 'success');
}

function _buildStudentProgressHTML(rep, nivelLast) {
  const stu = rep.student || {};
  const LL = (typeof LEVEL_LABEL !== 'undefined') ? LEVEL_LABEL : {};
  const lvlName = (lv) => (lv && LL[lv]) ? (lv + ' · ' + LL[lv]) : (lv || '—');

  // ── 1) Información general ──
  const created = _spDate(Date.parse(stu.created_at));
  const lastLogin = stu.last_login ? new Date(stu.last_login) : null;
  const daysInactive = lastLogin ? Math.floor((Date.now() - lastLogin.getTime()) / 86400000) : null;
  const status = stu.status || (stu.active ? 'active' : 'cancelled');
  const statusLbl = ({ active: '✅ Activo', failed: '⚠️ Pago fallido', cancelled: '❌ Cancelado', pending: '⏳ Pendiente', manual: '💵 Manual', inactive: '⛔ Inactivo' })[status] || status;
  // última actividad global (de todas las fuentes de progreso)
  let lastActTs = 0, lastActLabel = '—';
  const bump = (ts, label) => { if (ts > lastActTs) { lastActTs = ts; lastActLabel = label; } };
  (rep.user_progress || []).forEach(r => bump(_spTs(r), _spModuleActLabel(r.module_type)));
  (rep.tala_progress || []).forEach(r => bump(_spTs(r), 'Conversación (Tala)'));
  (rep.vocabulary_progress || []).forEach(r => bump(_spTs(r), 'Vocabulario (Vokabulär)'));
  (rep.exam_progress || []).forEach(r => bump(_spTs(r), 'Examen final'));
  (rep.medborgarskap_progress || []).forEach(r => bump(_spTs(r), 'Medborgarskap'));
  const general = `
    <div class="bg-gray-50 rounded-2xl p-4 mb-4">
      <div class="font-black text-gray-800 text-sm mb-2">🪪 Información general</div>
      <div class="grid grid-cols-2 gap-y-2 gap-x-4 text-sm">
        <div><span class="text-gray-400">Registro:</span> <b>${created}</b></div>
        <div><span class="text-gray-400">Último acceso:</span> <b>${lastLogin ? _spDate(lastLogin.getTime()) : 'Nunca'}</b></div>
        <div><span class="text-gray-400">Días sin entrar:</span> <b class="${daysInactive != null && daysInactive >= 12 ? 'text-red-500' : ''}">${daysInactive == null ? '—' : daysInactive}</b></div>
        <div><span class="text-gray-400">Estado:</span> <b>${statusLbl}</b></div>
        <div class="col-span-2"><span class="text-gray-400">Última actividad:</span> <b>${_spEsc(lastActLabel)}</b>${lastActTs ? (' · ' + _spDate(lastActTs)) : ''}</div>
      </div>
    </div>`;

  // ── 2) Prueba de nivel ──
  const nivelBox = nivelLast
    ? `<div class="mb-4"><div class="font-black text-gray-800 text-sm mb-1">🎯 Prueba de nivel</div>
        <div class="bg-blue-50 border border-blue-100 rounded-2xl p-3 text-sm text-gray-700">
          Nivel asignado: <b>${lvlName(String(nivelLast.nivel || '').toUpperCase()[0])}</b> · Resultado: <b>${_spPct(nivelLast.pct)}</b>${nivelLast.total ? (' (' + nivelLast.puntaje + '/' + nivelLast.total + ')') : ''} · <span class="text-gray-400">${_spDate(nivelLast.ts)}</span>
        </div></div>`
    : `<div class="mb-4"><div class="font-black text-gray-800 text-sm mb-1">🎯 Prueba de nivel</div>
        <div class="bg-amber-50 border border-amber-200 rounded-2xl p-3 text-sm text-amber-800 font-semibold">Pendiente — aún no la ha realizado.</div></div>`;

  // ── 3) Progreso general (mismo % que ve el alumno) ──
  const ov = (typeof overallProgress === 'function') ? overallProgress() : { pct: 0 };
  const curLevel = (typeof assignedLevel === 'function') ? assignedLevel() : 'A';
  const order = (typeof SFI_LEVELS !== 'undefined') ? SFI_LEVELS : ['A', 'B', 'C', 'D'];
  const ci = order.indexOf(curLevel);
  const prevLevel = ci > 0 ? order[ci - 1] : null;
  const nextLevel = ci >= 0 && ci < order.length - 1 ? order[ci + 1] : null;
  const generalProg = `
    <div class="mb-4"><div class="font-black text-gray-800 text-sm mb-2">📈 Progreso general</div>
      <div class="bg-white border border-gray-100 rounded-2xl p-3 shadow-sm">
        <div class="flex items-center gap-2 mb-2"><div class="flex-1 h-3 bg-gray-200 rounded-full overflow-hidden"><div class="h-full bg-swe-blue rounded-full" style="width:${Math.round(ov.pct || 0)}%"></div></div><span class="text-sm font-black text-swe-blue">${_spPct(ov.pct)}</span></div>
        <div class="text-xs text-gray-500 flex flex-wrap gap-x-4 gap-y-1">
          <span>Nivel actual: <b class="text-gray-700">${lvlName(curLevel)}</b></span>
          <span>Anterior: <b class="text-gray-700">${prevLevel ? lvlName(prevLevel) : '—'}</b></span>
          <span>Próximo: <b class="text-gray-700">${nextLevel ? lvlName(nextLevel) : '—'}</b></span>
        </div>
      </div></div>`;

  // ── 4) Módulos (mismas métricas que la plataforma) ──
  const upByMod = {};
  (rep.user_progress || []).forEach(r => { const t = _spTs(r); if (!upByMod[r.module_type] || t > upByMod[r.module_type]) upByMod[r.module_type] = t; });
  const mp = (k) => (typeof moduleProgress === 'function') ? moduleProgress(k) : { done: 0, total: 0, pct: 0 };
  const skillAgg = (kind) => { let d = 0, t = 0; order.forEach(lv => { const p = (typeof skillProgress === 'function') ? skillProgress(kind, lv) : { done: 0, total: 0 }; d += p.done; t += p.total; }); return { done: d, total: t, pct: (typeof pctClamp === 'function' ? pctClamp(d, t) : (t ? Math.round(d / t * 100) : 0)) }; };
  const mods = [
    { label: 'Gramática', icon: '📐', p: mp('grammar'), last: upByMod['grammar'] || 0 },
    { label: 'Teoría', icon: '📖', p: mp('theory'), last: upByMod['theory'] || 0 },
    { label: 'Läsa (lectura)', icon: '📗', p: skillAgg('reading'), last: upByMod['reading'] || 0 },
    { label: 'Skriva (escritura)', icon: '✍️', p: skillAgg('writing'), last: upByMod['writing'] || 0 },
    { label: 'Tala (conversación)', icon: '🗣️', p: mp('tala'), last: _spMaxTs(rep.tala_progress) },
    { label: 'Hörförståelse', icon: '🎧', p: mp('listening'), last: upByMod['listening'] || 0 },
    { label: 'Vokabulär', icon: '📚', p: mp('vocabulary'), last: _spMaxTs(rep.vocabulary_progress) },
    { label: 'Medborgarskap', icon: '🏛️', p: (typeof medbProgress === 'function' ? medbProgress() : { done: 0, total: 0, pct: 0 }), last: _spMaxTs(rep.medborgarskap_progress) }
  ];
  const modsHtml = mods.map(m => `
    <div class="flex items-center gap-3 bg-white border border-gray-100 rounded-xl p-2.5 text-sm">
      <span class="text-lg w-6 text-center">${m.icon}</span>
      <div class="flex-1 min-w-0">
        <div class="flex items-center justify-between"><span class="font-bold text-gray-700">${m.label}</span><span class="text-xs font-black text-swe-blue">${_spPct(m.p.pct)}</span></div>
        <div class="h-1.5 bg-gray-200 rounded-full overflow-hidden mt-1"><div class="h-full bg-swe-blue rounded-full" style="width:${Math.round(m.p.pct || 0)}%"></div></div>
        <div class="text-[11px] text-gray-400 mt-0.5">${Math.round(m.p.done)}/${m.p.total} ejercicios · última: ${m.last ? _spDate(m.last) : '—'}</div>
      </div>
    </div>`).join('');
  const modules = `<div class="mb-4"><div class="font-black text-gray-800 text-sm mb-2">📚 Módulos</div><div class="space-y-2">${modsHtml}</div></div>`;

  // ── 5) Exámenes finales ──
  const examHtml = order.map(lv => {
    const ex = (typeof examStatus === 'function') ? examStatus(lv) : { passes: 0, required: 4, medal: false, bestScore: 0 };
    return `<div class="flex items-center justify-between bg-white border border-gray-100 rounded-xl p-2.5 text-sm">
        <span class="font-bold text-gray-700">Examen SFI ${lv}</span>
        <span class="text-xs text-gray-500">Mejor nota: <b>${_spPct(ex.bestScore || 0)}</b> · Aprobados: <b>${ex.passes}/${ex.required}</b> · ${ex.medal ? '<span class="text-green-600 font-bold">✅ Aprobado (medalla)</span>' : '<span class="text-gray-400">sin medalla</span>'}</span>
      </div>`;
  }).join('');
  const exams = `<div class="mb-4"><div class="font-black text-gray-800 text-sm mb-2">🏆 Exámenes finales</div><div class="space-y-2">${examHtml}</div></div>`;

  // ── 6) Logros ──
  const medalsGot = order.filter(lv => (typeof medalEarned === 'function') && medalEarned(lv));
  const medalsCount = medalsGot.length;
  const medalNames = medalsGot.map(lv => (typeof MEDAL_META !== 'undefined' && MEDAL_META[lv]) ? ('🏅 ' + MEDAL_META[lv].label) : lv).join(' · ');
  const wordsMastered = (rep.vocabulary_progress || []).filter(r => r.status === 'mastered').length;
  let lastAch = 0; (rep.user_progress || []).forEach(r => { if (r.module_type === 'achievement') { const t = _spTs(r); if (t > lastAch) lastAch = t; } });
  const achPct = Math.round(medalsCount / order.length * 100);
  const logros = `<div class="mb-4"><div class="font-black text-gray-800 text-sm mb-2">🏅 Logros</div>
      <div class="bg-white border border-gray-100 rounded-2xl p-3 text-sm">
        <div class="flex items-center gap-2 mb-1"><div class="flex-1 h-2 bg-gray-200 rounded-full overflow-hidden"><div class="h-full bg-yellow-400 rounded-full" style="width:${achPct}%"></div></div><span class="text-xs font-black text-yellow-600">${achPct}%</span></div>
        <div class="text-xs text-gray-600">Medallas: <b>${medalsCount}/${order.length}</b>${medalNames ? (' (' + medalNames + ')') : ''} · Palabras dominadas: <b>${wordsMastered}</b> · Último logro: ${lastAch ? _spDate(lastAch) : '—'}</div>
      </div></div>`;

  // ── 7) Actividad reciente (línea temporal) ──
  const acts = [];
  (rep.user_progress || []).forEach(r => { if (r.status === 'completed' && r.module_type !== 'meta' && r.module_type !== 'achievement') acts.push({ ts: _spTs(r), label: _spModuleActLabel(r.module_type) }); });
  (rep.tala_progress || []).forEach(r => { if (r.completed) acts.push({ ts: _spTs(r), label: 'Terminó una conversación (Tala)' }); });
  (rep.vocabulary_progress || []).forEach(r => { if (r.status === 'mastered') acts.push({ ts: _spTs(r), label: 'Dominó vocabulario' }); });
  (rep.exam_progress || []).forEach(r => { if ((r.passes_count || 0) > 0) acts.push({ ts: _spTs(r), label: 'Aprobó el examen SFI ' + r.level }); });
  (rep.medborgarskap_progress || []).forEach(r => { if (r.completed) acts.push({ ts: _spTs(r), label: 'Completó un módulo de Medborgarskap' }); });
  if (nivelLast) acts.push({ ts: nivelLast.ts, label: 'Realizó la prueba de nivel' });
  acts.sort((a, b) => b.ts - a.ts);
  const actHtml = acts.slice(0, 8).map(a => `<div class="flex items-center gap-2 text-sm text-gray-600"><span class="text-swe-blue">•</span><span class="flex-1">${a.label}</span><span class="text-[11px] text-gray-400">${a.ts ? _spDate(a.ts) : ''}</span></div>`).join('') || '<div class="text-sm text-gray-400">Sin actividad registrada aún.</div>';
  const actividad = `<div class="mb-4"><div class="font-black text-gray-800 text-sm mb-2">🕒 Actividad reciente</div><div class="space-y-1.5">${actHtml}</div></div>`;

  // ── 8) Resumen automático (SOLO reglas y datos existentes, sin IA) ──
  const summary = [];
  if (!nivelLast) summary.push('Aún no ha realizado la prueba de nivel.');
  else summary.push('Nivel actual: <b>' + lvlName(curLevel) + '</b>.');
  summary.push('Ha completado el <b>' + _spPct(ov.pct) + '</b> de los módulos disponibles de su nivel.');
  if (daysInactive != null) {
    if (daysInactive >= 12) summary.push('⚠️ Lleva <b>' + daysInactive + ' días</b> sin entrar.');
    else if (daysInactive >= 4) summary.push('Lleva <b>' + daysInactive + ' días</b> sin entrar.');
    else summary.push('Ha entrado recientemente (hace ' + daysInactive + (daysInactive === 1 ? ' día' : ' días') + ').');
  }
  const withT = mods.filter(m => m.p.total > 0);
  if (withT.length) {
    const weak = withT.reduce((a, b) => (a.p.pct <= b.p.pct ? a : b));
    if (weak.p.pct < 50) summary.push('Tiene dificultades en <b>' + weak.label + '</b> (' + _spPct(weak.p.pct) + ').');
    const strong = withT.filter(m => m.p.pct >= 100).map(m => m.label);
    if (strong.length) summary.push('Ha dominado: <b>' + strong.join(', ') + '</b>.');
  }
  if (typeof levelProgress === 'function' && typeof medalEarned === 'function') {
    const lp = levelProgress(curLevel);
    if (medalEarned(curLevel) && nextLevel) summary.push('Ya obtuvo la medalla de SFI ' + curLevel + '; puede avanzar a SFI ' + nextLevel + '.');
    else if (!medalEarned(curLevel) && (lp.pct || 0) >= 80) summary.push('Está <b>listo/a para presentar el examen de SFI ' + curLevel + '</b>.');
  }
  const resumen = `<div class="bg-cyan-50 border border-cyan-200 rounded-2xl p-4 mb-1"><div class="font-black text-cyan-800 text-sm mb-1">🧭 Resumen</div><ul class="text-sm text-cyan-900 space-y-1">${summary.map(s => '<li>• ' + s + '</li>').join('')}</ul><div class="text-[10px] text-cyan-500 mt-2">Generado automáticamente a partir de reglas y de los datos existentes del alumno (sin IA).</div></div>`;

  return _av2FichaHeader(stu) + general + nivelBox + generalProg + modules + exams + logros + actividad + resumen;
}

/* ═══════════════════════════════════════════════════════════════════
   DASHBOARD V2 — panel de administración profesional (menú lateral).
   ADITIVO: convive con el admin clásico. Solo LEE datos existentes
   (getStudents / edge functions ya existentes). Sin tablas nuevas.
   ═══════════════════════════════════════════════════════════════════ */
const AV2_NAV = [
  { group: 'Principal', items: [
    { id: 'resumen', icon: '📊', label: 'Resumen', sub: 'Vista general de tu escuela', on: true }
  ] },
  { group: 'Gestión', items: [
    { id: 'solicitudes', icon: '📥', label: 'Solicitudes', sub: 'Nuevos alumnos que se inscriben', on: true },
    { id: 'horarios', icon: '🗓️', label: 'Horarios', sub: 'Lo que ve el alumno en la web', on: true },
    { id: 'intensivos', icon: '🚀', label: 'Programas intensivos', sub: 'Plazas y convocatoria', on: true },
    { id: 'usuarios', icon: '👥', label: 'Usuarios', sub: 'Alumnos, estado y progreso', on: true },
    { id: 'grupos', icon: '🗂️', label: 'Grupos', sub: 'Clases y cohortes', on: true },
    { id: 'cobros', icon: '💵', label: 'Cobros', sub: 'Pagos manuales / efectivo', on: true },
    { id: 'ekonomi', icon: '💰', label: 'Ekonomi', sub: 'Ingresos y gastos', on: true },
    { id: 'productos', icon: '💳', label: 'Productos y planes', sub: 'Precios y suscripción', on: true }
  ] },
  { group: 'Plataforma', items: [
    { id: 'contenido', icon: '📚', label: 'Contenido', sub: 'Módulos y niveles', on: true },
    { id: 'resenas', icon: '⭐', label: 'Reseñas', sub: 'Aprobar reseñas de alumnos', on: true },
    { id: 'notis', icon: '🔔', label: 'Notificaciones', sub: 'Avisos a alumnos', on: true }
  ] },
  { group: 'Sistema', items: [
    { id: 'ecosistema', icon: '🧩', label: 'Ecosistema', sub: 'Servicios y arquitectura', on: true },
    { id: 'ajustes', icon: '⚙️', label: 'Ajustes', sub: 'Configuración y admins', on: true }
  ] }
];
function _av2Item(id) { for (const g of AV2_NAV) { const it = g.items.find(x => x.id === id); if (it) return it; } return null; }
let _av2Section = 'resumen';
let _av2Charts = {};

async function goDashboardV2() {
  // Robustez: evita falsos "no admin" por carrera de sesión — reconfirma con la sesión viva.
  if (!isAdminUser()) {
    try {
      const { data: { session } } = await sb.auth.getSession();
      if (session && typeof ADMIN_EMAILS !== 'undefined' && ADMIN_EMAILS.includes((session.user.email || '').toLowerCase())) {
        window._sbSession = window._sbSession || { email: session.user.email, id: session.user.id, name: 'Admin', active: true, status: 'active' };
      }
    } catch (e) {}
  }
  if (!isAdminUser()) { showView('adminlogin'); return; }
  // ── Verificación en el SERVIDOR (no confiar solo en window._sbSession) ──
  // get_config es una acción admin-gated: si el token real no es admin, la edge
  // function responde 401 y expulsamos. Editar window en la consola NO basta.
  try {
    const chk = await adminOps('get_config');
    if (!chk || chk.error) {
      if (typeof showToast === 'function') showToast('No tienes acceso de administrador.', 'error');
      try { window._sbSession = null; } catch (e) {}
      showView('adminlogin');
      return;
    }
  } catch (e) { showView('adminlogin'); return; }
  state.adminLoggedIn = true;
  showView('admin-v2');
  try { const e = (window._sbSession && window._sbSession.email) || ''; const ini = (e[0] || 'A').toUpperCase(); const av = document.getElementById('av2-avatar'); if (av) av.textContent = ini; const nm = document.getElementById('av2-admin-name'); if (nm && e) nm.textContent = e; } catch (e) {}
  av2Nav(_av2Section || 'resumen');
}
function av2OpenMenu() { const s = document.getElementById('av2-sidebar'); const o = document.getElementById('av2-overlay'); if (s) s.classList.remove('-translate-x-full'); if (o) o.classList.remove('hidden'); }
function av2CloseMenu() { const s = document.getElementById('av2-sidebar'); const o = document.getElementById('av2-overlay'); if (s && window.innerWidth < 768) s.classList.add('-translate-x-full'); if (o) o.classList.add('hidden'); }
function _av2PaintNav() {
  const html = AV2_NAV.map(g => {
    const items = g.items.map(s => {
      if (!s.on) return `<div class="av2-navitem flex items-center gap-3 px-2.5 py-2 rounded-xl text-gray-300 cursor-not-allowed select-none"><span class="av2-ico w-7 h-7 rounded-lg bg-gray-50 flex items-center justify-center text-sm">${s.icon}</span><span class="flex-1 font-medium">${s.label}</span><span class="text-[9px] font-bold bg-gray-100 text-gray-400 px-1.5 py-0.5 rounded-full">pronto</span></div>`;
      const act = s.id === _av2Section ? '1' : '0';
      return `<button onclick="av2Nav('${s.id}')" data-active="${act}" class="av2-navitem w-full flex items-center gap-3 px-2.5 py-2 rounded-xl font-medium text-gray-600 hover:bg-gray-50"><span class="av2-ico w-7 h-7 rounded-lg bg-gray-100 flex items-center justify-center text-sm">${s.icon}</span><span class="flex-1 text-left">${s.label}</span></button>`;
    }).join('');
    return `<div><div class="av2-grouplabel px-2.5 mb-1.5">${g.group}</div><div class="space-y-0.5">${items}</div></div>`;
  }).join('');
  const el = document.getElementById('av2-nav'); if (el) el.innerHTML = html;
}
function av2Nav(section) {
  const meta = _av2Item(section);
  if (!meta || !meta.on) return;
  _av2Section = section;
  _av2PaintNav();
  av2CloseMenu();
  if (section === 'resumen') renderAv2Resumen();
  else if (section === 'solicitudes') renderAv2Solicitudes();
  else if (section === 'horarios') renderAv2Horarios();
  else if (section === 'intensivos') renderAv2Intensivos();
  else if (section === 'usuarios') renderAv2Users();
  else if (section === 'grupos') renderAv2Grupos();
  else if (section === 'cobros') renderAv2Cobros();
  else if (section === 'ekonomi') renderAv2Ekonomi();
  else if (section === 'productos') renderAv2Productos();
  else if (section === 'contenido') renderAv2Contenido();
  else if (section === 'resenas') renderAv2Resenas();
  else if (section === 'notis') renderAv2Notis();
  else if (section === 'ecosistema') renderAv2Ecosistema();
  else if (section === 'ajustes') renderAv2Ajustes();
}

// ═══════════════════════════════════════════════════════════
//  HORARIOS — lo que ve el alumno en la web (editable por Sophie).
//  Se guarda en config.horarios (sin tabla nueva ni deploy).
// ═══════════════════════════════════════════════════════════
let _hor = [], _horNota = '', _horLoaded = false;
function _horUID(){ return 'h' + Date.now().toString(36) + Math.floor(Math.random()*1e4).toString(36); }
async function renderAv2Horarios(){
  const c = document.getElementById('av2-content'); if (!c) return;
  if (!_horLoaded){
    c.innerHTML = '<div class="text-center py-16 text-gray-400 text-sm">⏳ Cargando…</div>';
    const cfg = await _av2RawConfig();
    _hor = (Array.isArray(cfg.horarios) && cfg.horarios.length)
      ? JSON.parse(JSON.stringify(cfg.horarios))
      : JSON.parse(JSON.stringify(DEFAULT_HORARIOS));
    _horNota = cfg.horarios_nota || DEFAULT_HORARIOS_NOTA;
    _horLoaded = true;
  }
  _horPaint();
}
function _horPaint(){
  const c = document.getElementById('av2-content'); if (!c) return;
  const rows = _hor.map((h,i) => `
    <div class="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 mb-3">
      <div class="flex items-center justify-between mb-3">
        <div class="flex items-center gap-2">
          <span class="text-lg">🗓️</span>
          <label class="flex items-center gap-2 text-xs font-bold cursor-pointer select-none">
            <input type="checkbox" ${h.activo!==false?'checked':''} onchange="horSet(${i},'activo',this.checked)" class="w-4 h-4 accent-green-500">
            <span class="${h.activo!==false?'text-green-600':'text-gray-400'}">${h.activo!==false?'Visible en la web':'Oculto'}</span>
          </label>
        </div>
        <button onclick="horDel(${i})" class="text-red-400 hover:text-red-600 text-sm font-bold">Eliminar</button>
      </div>
      <div class="grid sm:grid-cols-3 gap-2.5">
        <div><label class="block text-[11px] font-bold text-gray-400 mb-1">Día / título</label><input value="${_esc(h.titulo||'')}" oninput="horSet(${i},'titulo',this.value)" placeholder="Sábados" class="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"></div>
        <div><label class="block text-[11px] font-bold text-gray-400 mb-1">Hora</label><input value="${_esc(h.hora||'')}" oninput="horSet(${i},'hora',this.value)" placeholder="18:00–19:00 (hora de Suecia)" class="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"></div>
        <div><label class="block text-[11px] font-bold text-gray-400 mb-1">Nivel</label><input value="${_esc(h.nivel||'')}" oninput="horSet(${i},'nivel',this.value)" placeholder="Intermedio" class="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"></div>
      </div>
    </div>`).join('');
  c.innerHTML = _av2Head('Horarios', 'Lo que el alumno ve al inscribirse. Edita, activa o desactiva y pulsa Publicar.') + `
    <div class="max-w-3xl">
      ${_hor.length ? rows : '<div class="bg-white rounded-2xl border border-dashed border-gray-200 p-8 text-center text-gray-400 text-sm mb-3">Aún no hay horarios. Añade el primero. 👇</div>'}
      <button onclick="horAdd()" class="w-full border-2 border-dashed border-swe-blue/30 text-swe-blue rounded-2xl py-3 font-bold text-sm hover:bg-blue-50 mb-5">➕ Añadir horario</button>
      <div class="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 mb-5">
        <label class="block text-xs font-bold text-gray-500 mb-1.5">Nota para principiantes (opcional)</label>
        <textarea oninput="_horNota=this.value" rows="2" placeholder="Ej: ¿Empiezas desde cero? La plataforma tiene videos «Desde cero». Al terminarlos pasas al grupo Básico." class="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm">${_esc(_horNota)}</textarea>
      </div>
      <div class="flex items-center gap-3">
        <button onclick="horPublish()" id="hor-save" class="rounded-xl px-6 py-3 font-black text-white" style="background:#006AA7;">✓ Publicar en la web</button>
        <span id="hor-msg" class="text-sm font-bold text-green-600"></span>
      </div>
      ${_av2Note('Los horarios activos aparecen automáticamente en la página de inscripción. Los ocultos no se muestran.')}
    </div>`;
}
function horSet(i,k,v){ if(_hor[i]){ _hor[i][k]=v; if(k==='activo') _horPaint(); } }
function horAdd(){ _hor.push({ id:_horUID(), titulo:'', hora:'', nivel:'', activo:true }); _horPaint(); }
function horDel(i){ _hor.splice(i,1); _horPaint(); }
async function horPublish(){
  const btn=document.getElementById('hor-save'); const msg=document.getElementById('hor-msg');
  _hor = _hor.filter(h => (h.titulo||'').trim() || (h.hora||'').trim());
  _hor.forEach(h => { if(!h.id) h.id=_horUID(); });
  if(btn){ btn.disabled=true; btn.textContent='Guardando…'; }
  const r = await _av2SaveRawConfig({ horarios:_hor, horarios_nota:(_horNota||'').trim() });
  if(btn){ btn.disabled=false; btn.textContent='✓ Publicar en la web'; }
  if(r && !r.error){ if(msg){ msg.textContent='¡Publicado! Ya se ve en la web. 🎉'; setTimeout(()=>{if(msg)msg.textContent='';},4000); } _horPaint(); }
  else if(msg){ msg.textContent=''; try{ showToast('No se pudo publicar','error'); }catch(e){} }
}

// ═══════════════════════════════════════════════════════════
//  PROGRAMAS INTENSIVOS (admin) — gestión rápida de plazas + convocatoria.
//  Se guarda en config.intensivos (sin tabla ni deploy). Publica con git push.
// ═══════════════════════════════════════════════════════════
let _int = null, _intLoaded = false;
function _intUID() { return 'g' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36); }
async function renderAv2Intensivos() {
  const c = document.getElementById('av2-content'); if (!c) return;
  if (!_intLoaded) {
    c.innerHTML = '<div class="text-center py-16 text-gray-400 text-sm">⏳ Cargando…</div>';
    const cfg = await _av2RawConfig();
    _int = (cfg.intensivos && cfg.intensivos.grupos) ? JSON.parse(JSON.stringify(cfg.intensivos)) : JSON.parse(JSON.stringify(INTENSIVOS_DEFAULT));
    _intLoaded = true;
  }
  _intPaintAdmin();
}
function _intPaintAdmin() {
  const c = document.getElementById('av2-content'); if (!c) return;
  const esc = (typeof escHtml === 'function') ? escHtml : (x => String(x == null ? '' : x));
  const gs = _int.grupos || [];
  const cap = gs.reduce((t, g) => t + (+g.cap || 0), 0);
  const ocup = gs.reduce((t, g) => t + (g.ocup == null ? 0 : (+g.ocup || 0)), 0);
  const full = gs.filter(g => (+g.cap || 0) - (g.ocup == null ? 0 : +g.ocup) <= 0).length;
  const h = _int.hero || {};
  const prA = _int.precio || {};
  const totClsA = (+prA.clasesInt || 16) + (+prA.clasesGrupo || 8);
  const card = (g, i) => {
    const st = _intEstado(g.cap, g.ocup);
    return `<div class="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 mb-3">
      <div class="flex items-center justify-between mb-2">
        <input value="${esc(g.titulo || '').replace(/"/g,'&quot;')}" oninput="intField(${i},'titulo',this.value)" class="font-black text-gray-900 border-b border-transparent focus:border-gray-300 outline-none flex-1" />
        <label class="text-xs font-bold flex items-center gap-1 ml-2"><input type="checkbox" ${g.visible!==false?'checked':''} onchange="intField(${i},'visible',this.checked)" class="accent-swe-blue"> Visible</label>
      </div>
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3 text-sm">
        <div><label class="block text-[11px] text-gray-400 font-bold">Nivel</label><select onchange="intField(${i},'nivel',this.value)" class="w-full border border-gray-200 rounded-lg px-2 py-1.5"><option value="cero" ${g.nivel==='cero'?'selected':''}>Desde cero</option><option value="inter" ${g.nivel==='inter'?'selected':''}>Básico a inter.</option></select></div>
        <div><label class="block text-[11px] text-gray-400 font-bold">Días</label><input value="${esc(g.dias||'').replace(/"/g,'&quot;')}" oninput="intField(${i},'dias',this.value)" class="w-full border border-gray-200 rounded-lg px-2 py-1.5"></div>
        <div><label class="block text-[11px] text-gray-400 font-bold">Horario</label><input value="${esc(g.horario||'').replace(/"/g,'&quot;')}" oninput="intField(${i},'horario',this.value)" class="w-full border border-gray-200 rounded-lg px-2 py-1.5"></div>
        <div><label class="block text-[11px] text-gray-400 font-bold">Capacidad</label><input type="number" min="1" value="${+g.cap||6}" oninput="intField(${i},'cap',this.value)" class="w-full border border-gray-200 rounded-lg px-2 py-1.5"></div>
      </div>
      <div class="flex items-center gap-3 flex-wrap">
        <div class="flex items-center gap-2">
          <span class="text-xs font-bold text-gray-500">Ocupadas</span>
          <button onclick="intOcup(${i},-1)" class="w-8 h-8 rounded-lg bg-gray-100 font-black">−</button>
          <input type="number" min="0" value="${g.ocup==null?'':g.ocup}" oninput="intField(${i},'ocup',this.value)" placeholder="—" class="w-16 text-center border border-gray-200 rounded-lg px-2 py-1.5">
          <button onclick="intOcup(${i},1)" class="w-8 h-8 rounded-lg bg-gray-100 font-black">+</button>
        </div>
        <span class="text-sm font-bold ${st.red?'text-red-600':(st.full?'text-gray-400':'text-green-600')}">${st.txt}</span>
        <div class="ml-auto flex gap-1.5">
          <button onclick="intOcupFull(${i})" class="text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-gray-50 border border-gray-200">Completo</button>
          <button onclick="intOcupOpen(${i})" class="text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-green-50 text-green-700 border border-green-200">Reabrir</button>
          <button onclick="intDup(${i})" class="text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-gray-50 border border-gray-200">Duplicar</button>
          <button onclick="intDel(${i})" class="text-xs font-semibold px-2.5 py-1.5 rounded-lg text-red-400">Eliminar</button>
        </div>
      </div>
    </div>`;
  };
  c.innerHTML = _av2Head('Programas intensivos', 'Gestiona plazas y convocatoria. La web se actualiza al publicar.') + `
    <div class="max-w-3xl">
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
        ${[['Capacidad',cap],['Ocupadas',ocup],['Disponibles',Math.max(0,cap-ocup)],['Completos',full]].map(k=>`<div class="bg-white rounded-xl border border-gray-100 p-3 text-center"><div class="text-2xl font-black text-swe-blue">${k[1]}</div><div class="text-xs text-gray-400">${k[0]}</div></div>`).join('')}
      </div>
      <div class="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 mb-4">
        <div class="grid sm:grid-cols-2 gap-2 mb-2">
          <div class="grid grid-cols-2 gap-2"><div><label class="block text-[11px] text-gray-400 font-bold">Mes</label><select onchange="intConv(this.value)" class="w-full border border-gray-200 rounded-lg px-3 py-2">${['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'].map(m=>`<option ${(_int.convocatoria&&_int.convocatoria.mes)===m?'selected':''}>${m}</option>`).join('')}</select></div><div><label class="block text-[11px] text-gray-400 font-bold">Año</label><select onchange="intAnio(this.value)" class="w-full border border-gray-200 rounded-lg px-3 py-2">${['2026','2027','2028','2029'].map(y=>`<option ${String((_int.convocatoria&&_int.convocatoria.anio))===y?'selected':''}>${y}</option>`).join('')}</select></div></div>
          <div><label class="block text-[11px] text-gray-400 font-bold">Video YouTube (ID)</label><input value="${esc((h.videoId)||'').replace(/"/g,'&quot;')}" oninput="intHero('videoId',this.value)" class="w-full border border-gray-200 rounded-lg px-3 py-2"></div>
        </div>
        <label class="block text-[11px] text-gray-400 font-bold">Subtítulo</label><textarea oninput="intHero('sub',this.value)" rows="2" class="w-full border border-gray-200 rounded-lg px-3 py-2 mb-2">${esc(h.sub||'')}</textarea>
        <label class="block text-[11px] text-gray-400 font-bold mb-1">Programa</label>
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div><label class="block text-[10px] text-gray-400">Semanas</label><input type="number" min="1" value="${+prA.semanas||8}" oninput="intPrecio('semanas',this.value)" class="w-full border border-gray-200 rounded-lg px-2 py-1.5"></div>
          <div><label class="block text-[10px] text-gray-400">Clases intensivas</label><input type="number" min="0" value="${+prA.clasesInt||16}" oninput="intPrecio('clasesInt',this.value)" class="w-full border border-gray-200 rounded-lg px-2 py-1.5"></div>
          <div><label class="block text-[10px] text-gray-400">Clases grupales</label><input type="number" min="0" value="${+prA.clasesGrupo||8}" oninput="intPrecio('clasesGrupo',this.value)" class="w-full border border-gray-200 rounded-lg px-2 py-1.5"></div>
          <div><label class="block text-[10px] text-gray-400">Precio total (SEK)</label><input type="number" min="0" value="${+prA.total||4000}" oninput="intPrecio('total',this.value)" class="w-full border border-gray-200 rounded-lg px-2 py-1.5"></div>
        </div>
        <div class="text-xs text-gray-500 mt-1">Total de clases (automático): <b>${totClsA}</b></div>
      </div>
      <div class="text-sm font-bold text-gray-700 mb-2">Grupos</div>
      ${gs.map(card).join('')}
      <button onclick="intAdd()" class="w-full border-2 border-dashed border-swe-blue/30 text-swe-blue rounded-2xl py-3 font-bold text-sm hover:bg-blue-50 mb-5">➕ Añadir grupo</button>
      <div class="flex items-center gap-3">
        <button onclick="intPublish()" id="int-save" class="rounded-xl px-6 py-3 font-black text-white" style="background:#006AA7">✓ Publicar</button>
        <span id="int-msg" class="text-sm font-bold text-green-600"></span>
      </div>
      ${_av2Note('Deja «Ocupadas» vacío para mostrar «Consultar disponibilidad». La barra superior y los estados se calculan solos.')}
    </div>`;
}
function intField(i,k,v){ if(!_int.grupos[i])return; if(k==='cap'){v=Math.max(1,parseInt(v)||1);} if(k==='ocup'){ v=(v===''?null:Math.max(0,parseInt(v)||0)); const cap=+_int.grupos[i].cap||6; if(v!=null&&v>cap)v=cap; } if(k==='visible'){_int.grupos[i][k]=v;_intPaintAdmin();return;} _int.grupos[i][k]=v; if(k==='cap'||k==='nivel')_intPaintAdmin(); }
function intOcup(i,d){ const g=_int.grupos[i]; if(!g)return; const cap=+g.cap||6; const cur=g.ocup==null?0:(+g.ocup||0); g.ocup=Math.max(0,Math.min(cap,cur+d)); _intPaintAdmin(); }
function intOcupFull(i){ const g=_int.grupos[i]; if(g){g.ocup=+g.cap||6;_intPaintAdmin();} }
function intOcupOpen(i){ const g=_int.grupos[i]; if(g){g.ocup=0;_intPaintAdmin();} }
function intConv(v){ _int.convocatoria=_int.convocatoria||{}; _int.convocatoria.mes=v; }
function intAnio(v){ _int.convocatoria=_int.convocatoria||{}; _int.convocatoria.anio=v; }
function intHero(k,v){ _int.hero=_int.hero||{}; _int.hero[k]=v; }
function intPrecio(k,v){ _int.precio=_int.precio||{}; _int.precio[k]=Math.max(0,parseInt(v)||0); if(k==='clasesInt'||k==='clasesGrupo') _intPaintAdmin(); }
function intAdd(){ _int.grupos.push({id:_intUID(),nivel:'cero',titulo:'Nuevo grupo',dias:'',horario:'',cap:6,ocup:0,orden:(_int.grupos.length+1),visible:true}); _intPaintAdmin(); }
function intDup(i){ const g=JSON.parse(JSON.stringify(_int.grupos[i])); g.id=_intUID(); g.orden=(_int.grupos.length+1); _int.grupos.splice(i+1,0,g); _intPaintAdmin(); }
function intDel(i){ if(!confirm('¿Eliminar este grupo?'))return; _int.grupos.splice(i,1); _intPaintAdmin(); }
async function intPublish(){
  const btn=document.getElementById('int-save'); const msg=document.getElementById('int-msg');
  _int.grupos.forEach((g,i)=>{ if(!g.id)g.id=_intUID(); g.orden=i+1; });
  if(btn){btn.disabled=true;btn.textContent='Guardando…';}
  const r=await _av2SaveRawConfig({ intensivos:_int });
  if(btn){btn.disabled=false;btn.textContent='✓ Publicar';}
  if(r&&!r.error){ if(msg){msg.textContent='¡Publicado! 🎉'; setTimeout(()=>{if(msg)msg.textContent='';},4000);} }
  else if(msg){ try{showToast('No se pudo publicar','error');}catch(e){} }
}

// ═══════════════════════════════════════════════════════════
//  SOLICITUDES — alumnos que se inscriben desde la web.
//  Se leen/gestionan vía admin-ops (tabla solicitudes).
// ═══════════════════════════════════════════════════════════
let _sol = [], _solFilter = 'poragregar';
const _SOL_EST = { nueva:{t:'Nueva',c:'bg-blue-100 text-blue-700'}, contactado:{t:'Contactado',c:'bg-amber-100 text-amber-700'}, agregado:{t:'Agregado',c:'bg-green-100 text-green-700'} };
function _esc(s){ return (s==null?'':String(s)).replace(/[&<>"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m])); }
// Enlace de WhatsApp con mensaje de bienvenida predefinido (nombre + horario).
function _solWaLink(s){
  const d=(s.telefono||'').replace(/[^0-9]/g,''); if(!d) return '';
  const first=((s.nombre||'').trim().split(/\s+/)[0])||'';
  const hor=(s.horario||'').trim();
  let msg='Hola '+first+', ¡bienvenido/a a Sueco con Sophie! Soy Sophie. Te escribo para darte la bienvenida y agregarte al grupo de tu horario';
  if(hor) msg+=' ('+hor+')';
  msg+='. ¡Qué alegría tenerte con nosotros!';
  return 'https://wa.me/'+d+'?text='+encodeURIComponent(msg);
}
function _solDate(s){ try{ return new Date(s).toLocaleDateString('es-ES',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}); }catch(e){ return ''; } }
async function renderAv2Solicitudes(){
  const c = document.getElementById('av2-content'); if (!c) return;
  c.innerHTML = '<div class="text-center py-16 text-gray-400 text-sm">⏳ Cargando solicitudes…</div>';
  const r = await adminOps('list_solicitudes');
  if (!r || r.error){ c.innerHTML = _av2Head('Solicitudes','') + '<div class="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-sm text-amber-700">No se pudieron cargar las solicitudes. Revisa que la base de datos y la función admin-ops estén actualizadas.</div>'; return; }
  _sol = r.solicitudes || [];
  _solPaint();
}
function _solPaint(){
  const c = document.getElementById('av2-content'); if (!c) return;
  // Por agregar = pagó y todavía NO está en el grupo (lo que Sophie debe atender).
  const nPorAgregar = _sol.filter(s=>s.pagado && s.estado!=='agregado').length;
  const nAgregados = _sol.filter(s=>s.estado==='agregado').length;
  const nPend = _sol.filter(s=>!s.pagado).length;
  const counts = { poragregar:nPorAgregar, agregados:nAgregados, pendientes:nPend, todas:_sol.length };
  const chip = (id,label) => `<button onclick="solFilter('${id}')" class="px-3 py-1.5 rounded-full text-xs font-bold ${_solFilter===id?'bg-swe-blue text-white':'bg-gray-100 text-gray-500'}">${label} ${counts[id]||0}</button>`;
  let list = _sol.slice();
  if (_solFilter==='poragregar') list = list.filter(s=>s.pagado && s.estado!=='agregado');
  else if (_solFilter==='agregados') list = list.filter(s=>s.estado==='agregado');
  else if (_solFilter==='pendientes') list = list.filter(s=>!s.pagado);
  const cards = list.map(s => {
    const est = _SOL_EST[s.estado] || _SOL_EST.nueva;
    const wa = _solWaLink(s);
    const pay = s.pagado
      ? '<span class="text-[10px] font-black px-2 py-1 rounded-full bg-green-100 text-green-700">Pagó ✓</span>'
      : '<span class="text-[10px] font-black px-2 py-1 rounded-full bg-gray-100 text-gray-400">Sin pago aún</span>';
    return `
    <div class="bg-white rounded-2xl border ${s.pagado?'border-gray-100':'border-dashed border-gray-200 opacity-90'} shadow-sm p-4 mb-3">
      <div class="flex items-start justify-between gap-3 mb-2">
        <div>
          <div class="font-extrabold text-gray-900">${_esc(s.nombre)}</div>
          <div class="text-xs text-gray-400">${_solDate(s.created_at)}</div>
        </div>
        <div class="flex items-center gap-1.5 flex-shrink-0">${pay}<span class="text-[10px] font-black px-2 py-1 rounded-full ${est.c}">${est.t}</span></div>
      </div>
      <div class="grid sm:grid-cols-2 gap-x-4 gap-y-1 text-sm mb-3">
        <div class="text-gray-600">📧 <a href="mailto:${_esc(s.email)}" class="text-swe-blue hover:underline">${_esc(s.email)}</a></div>
        <div class="text-gray-600">📱 ${_esc(s.telefono)||'<span class="text-gray-300">sin teléfono</span>'}</div>
        <div class="text-gray-600">🗓️ ${_esc(s.horario)||'<span class="text-gray-300">—</span>'}</div>
        <div class="text-gray-600">📘 ${_esc(s.nivel)||'<span class="text-gray-300">—</span>'}</div>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        ${wa?`<a href="${wa}" target="_blank" rel="noopener" class="inline-flex items-center gap-1.5 text-white text-xs font-bold px-3 py-2 rounded-xl" style="background:#25D366;"><svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.096 3.2 5.077 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/></svg>WhatsApp</a>`:''}
        ${s.estado!=='contactado'?`<button onclick="solEstado('${s.id}','contactado')" class="text-xs font-bold px-3 py-2 rounded-xl bg-amber-50 text-amber-700 hover:bg-amber-100">Marcar contactado</button>`:''}
        ${s.estado!=='agregado'?`<button onclick="solEstado('${s.id}','agregado')" class="text-xs font-bold px-3 py-2 rounded-xl bg-green-50 text-green-700 hover:bg-green-100">✓ Agregado al grupo</button>`:''}
        ${s.estado!=='nueva'?`<button onclick="solEstado('${s.id}','nueva')" class="text-xs font-bold px-3 py-2 rounded-xl bg-gray-50 text-gray-500 hover:bg-gray-100">Reabrir</button>`:''}
        <button onclick="solDel('${s.id}')" class="text-xs font-bold px-3 py-2 rounded-xl text-red-400 hover:bg-red-50 ml-auto">Eliminar</button>
      </div>
    </div>`;
  }).join('');
  const emptyMsg = _solFilter==='poragregar'
    ? '🎉 ¡Todo al día! No hay alumnos pendientes de agregar al grupo. Cuando alguien pague, aparecerá aquí.'
    : (_solFilter==='agregados' ? 'Aún no has agregado a nadie al grupo. Los que marques «Agregado» aparecerán aquí.' : 'No hay solicitudes en esta vista.');
  c.innerHTML = _av2Head('Solicitudes', 'Pagó ✓ = Stripe confirmó el pago. Cuando lo agregas al grupo, pasa a «Agregados» y se limpia esta lista.') + `
    <div class="flex flex-wrap gap-2 mb-4">${chip('poragregar','Por agregar')}${chip('agregados','Agregados')}${chip('pendientes','Sin pagar')}${chip('todas','Todas')}</div>
    ${list.length ? cards : `<div class="bg-white rounded-2xl border border-dashed border-gray-200 p-10 text-center text-gray-400 text-sm">${emptyMsg}</div>`}`;
}
function solFilter(f){ _solFilter=f; _solPaint(); }
async function solEstado(id,estado){
  const s=_sol.find(x=>x.id===id); if(s){ s.estado=estado; _solPaint(); }
  const r=await adminOps('update_solicitud',{id,estado});
  if(!r||r.error){ try{ showToast('No se pudo actualizar','error'); }catch(e){} }
}
async function solDel(id){
  if(!confirm('¿Eliminar esta solicitud? No se puede deshacer.')) return;
  _sol=_sol.filter(x=>x.id!==id); _solPaint();
  const r=await adminOps('delete_solicitud',{id});
  if(!r||r.error){ try{ showToast('No se pudo eliminar','error'); }catch(e){} }
}

// ═══════════════════════════════════════════════════════════
//  EKONOMI (Finanzas) — caja chica manual de Sophie.
//  Se guarda dentro de config.economy (sin tabla nueva ni deploy).
// ═══════════════════════════════════════════════════════════
const EKO_MESES = ['Jan','Feb','Mar','Apr','Maj','Jun','Jul','Aug','Sep','Okt','Nov','Dec'];
const EKO_NOM = {Jan:'januari',Feb:'februari',Mar:'mars',Apr:'april',Maj:'maj',Jun:'juni',Jul:'juli',Aug:'augusti',Sep:'september',Okt:'oktober',Nov:'november',Dec:'december'};
let _eko = null, _ekoYear = String(new Date().getFullYear()), _ekoSel = null, _ekoType = 'Engång';
function _ekoBlankYear(){ const o={}; EKO_MESES.forEach(k=>o[k]={ing:0,extra:[]}); return o; }
function _ekoCap(s){ return s.charAt(0).toUpperCase()+s.slice(1); }
function _ekoFmt(n){ const r=Math.round((+n||0)*100)/100; const dec=Math.abs(r-Math.round(r))>0.001; return r.toLocaleString('sv-SE',{minimumFractionDigits:dec?2:0,maximumFractionDigits:2}).replace(/ /g,' ')+' kr'; }
async function _ekoLoad(){
  let raw={}; try{ raw=await _av2RawConfig(); }catch(e){}
  const e=(raw&&raw.economy)||{};
  _eko={ goalMonth:+e.goalMonth||15000, goalYear:+e.goalYear||160000, recurring:Array.isArray(e.recurring)?e.recurring:[], years:(e.years&&typeof e.years==='object')?e.years:{} };
  if(!_eko.years[_ekoYear]) _eko.years[_ekoYear]=_ekoBlankYear();
  EKO_MESES.forEach(k=>{ if(!_eko.years[_ekoYear][k]) _eko.years[_ekoYear][k]={ing:0,extra:[]}; if(!Array.isArray(_eko.years[_ekoYear][k].extra)) _eko.years[_ekoYear][k].extra=[]; });
}
async function _ekoSave(){ try{ await _av2SaveRawConfig({ economy:_eko }); }catch(e){ try{ showToast('No se pudo guardar','error'); }catch(_){} } }
function _ekoY(){ return _eko.years[_ekoYear]; }
function _ekoRecM(){ return _eko.recurring.reduce((t,x)=>t+(+x.m||0),0); }
function _ekoIng(k){ return +_ekoY()[k].ing||0; }
function _ekoGas(k){ return _ekoRecM()+_ekoY()[k].extra.reduce((t,x)=>t+(+x.m||0),0); }
function _ekoYearIng(){ return EKO_MESES.reduce((t,k)=>t+_ekoIng(k),0); }
function _ekoElapsed(){ const now=new Date(); const y=+_ekoYear; if(y<now.getFullYear()) return 12; if(y>now.getFullYear()) return 0; return now.getMonth()+1; }
function _ekoProj(){ const yi=_ekoYearIng(); const rem=Math.max(0,12-_ekoElapsed()); if(rem===0) return yi; const r=EKO_MESES.filter(k=>_ekoIng(k)>0); if(!r.length) return yi; const avg=yi/r.length; return yi+avg*rem; }
function _ekoPrevIng(k){ const py=_eko.years[String(+_ekoYear-1)]; return py&&py[k]?(+py[k].ing||0):0; }
function _ekoYearIngFor(y){ const yy=_eko.years[String(y)]; if(!yy) return 0; return EKO_MESES.reduce((t,k)=>t+(yy[k]?(+yy[k].ing||0):0),0); }
function _ekoPending(){ const prev=EKO_MESES[EKO_MESES.length-2]; return _ekoIng(prev)===0?prev:null; }
function _ekoInjectStyle(){ if(document.getElementById('eko-style')) return; const s=document.createElement('style'); s.id='eko-style'; s.textContent=`
  .eko-wrap{--blue:#006AA7;--blue2:#00335A;--yellow:#FECC02;--green:#16a34a;--red:#dc2626;--purple:#6d5efc;--gray:#64748b;--line:#e6e9ee}
  .eko-acts{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px}
  .eko-btn{border:none;border-radius:11px;padding:11px 15px;font-weight:700;font-size:13.5px;cursor:pointer}
  .eko-btn.ing{background:var(--green);color:#fff}.eko-btn.gas{background:#fff;color:var(--red);border:1.5px solid #f3c2c2}.eko-btn.ai{background:var(--purple);color:#fff}.eko-btn.obj{background:#fff;color:var(--blue2);border:1.5px solid #cdd7e0}
  .eko-card{background:#fff;border:1px solid var(--line);border-radius:16px}
  .eko-remind{background:#fff7db;border:1px solid #f1dd8f;border-radius:14px;padding:13px 16px;display:flex;align-items:center;gap:12px;margin-bottom:16px}
  .eko-remind .t{font-size:13.5px;color:#7a5e00;font-weight:600;flex:1}.eko-remind button{background:var(--blue);color:#fff;border:none;border-radius:10px;padding:9px 14px;font-weight:700;font-size:13px;cursor:pointer}
  .eko-hero{display:grid;grid-template-columns:auto 1fr;gap:18px;align-items:center;padding:18px;margin-bottom:16px;background:linear-gradient(135deg,#0b2a45,#00335A);color:#fff;border-radius:16px}
  @media(max-width:560px){.eko-hero{grid-template-columns:1fr;text-align:center;justify-items:center}}
  .eko-ring{position:relative;width:128px;height:128px}.eko-ring svg{transform:rotate(-90deg)}.eko-ring .mid{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center}.eko-ring .pct{font-size:27px;font-weight:800}.eko-ring .ml{font-size:10px;color:#9cc3dd;text-transform:uppercase;letter-spacing:.5px;font-weight:700}
  .eko-hero .ht{font-size:12px;color:#9cc3dd;font-weight:700;text-transform:uppercase;letter-spacing:.5px}.eko-hero .hn{font-size:28px;font-weight:800;margin:2px 0}.eko-hero .gl{font-size:13px;color:#cfe0ee;margin-top:6px}.eko-hero .gl a{color:var(--yellow);font-weight:700;cursor:pointer}
  .eko-kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-bottom:16px}
  .eko-kpi{padding:14px}.eko-kpi .l{font-size:12px;color:var(--gray);font-weight:600}.eko-kpi .n{font-size:20px;font-weight:800;margin-top:3px}.eko-kpi.i .n{color:var(--green)}.eko-kpi.g .n{color:var(--red)}.eko-kpi.nn .n{color:var(--blue2)}
  @media(max-width:560px){.eko-kpis{grid-template-columns:1fr}.eko-kpi{display:flex;justify-content:space-between;align-items:center}.eko-kpi .n{margin-top:0}}
  .eko-year{padding:16px;margin-bottom:16px}.eko-yr{display:flex;justify-content:space-between;align-items:baseline;font-size:13px;color:var(--gray);font-weight:600}.eko-yr b{color:var(--blue2);font-size:15px}
  .eko-ybar{height:12px;background:#eef1f4;border-radius:999px;overflow:hidden;margin:9px 0 6px}.eko-ybar i{display:block;height:100%;background:linear-gradient(90deg,var(--blue),#0bbfd6);border-radius:999px}
  .eko-chartbox{padding:16px;margin-bottom:16px}.eko-chart{display:flex;align-items:flex-end;gap:6px;height:150px}
  .eko-bar{flex:1;display:flex;flex-direction:column;align-items:center;gap:7px;height:100%;cursor:pointer}.eko-col{width:100%;max-width:40px;background:#cfe0ee;border-radius:7px 7px 0 0;margin-top:auto;position:relative;transition:.12s}.eko-bar.sel .eko-col{background:linear-gradient(180deg,var(--blue),#0b86cf)}.eko-col.goal{background:linear-gradient(180deg,var(--green),#4ade80)}.eko-lb{font-size:11px;color:var(--gray);font-weight:700}.eko-bar.sel .eko-lb{color:var(--blue)}
  .eko-tip{position:absolute;top:-26px;left:50%;transform:translateX(-50%);background:var(--blue2);color:#fff;font-size:11px;font-weight:700;padding:3px 7px;border-radius:6px;white-space:nowrap;opacity:0;pointer-events:none;transition:.12s}.eko-bar:hover .eko-tip{opacity:1}
  .eko-cols{display:grid;grid-template-columns:1fr 1fr;gap:14px}@media(max-width:560px){.eko-cols{grid-template-columns:1fr}}
  .eko-box{padding:16px}.eko-bh{font-size:14px;font-weight:800;margin:0 0 10px;color:var(--blue2);display:flex;justify-content:space-between;align-items:center}.eko-el{font-size:12px;color:var(--blue);font-weight:700;cursor:pointer}
  .eko-line{display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid #f1f3f6;font-size:14px}.eko-line:last-of-type{border-bottom:none}
  .eko-tag{font-size:10px;font-weight:800;padding:2px 7px;border-radius:999px;margin-left:7px}.eko-tag.man{color:var(--purple);background:#eef0ff}.eko-tag.ar{color:#0e7490;background:#cffafe}.eko-tag.eng{color:#92710a;background:#fdf1cf}
  .eko-amt{font-weight:800}.eko-x{color:#c3ccd6;cursor:pointer;font-size:13px;margin-left:8px}
  .eko-empty{color:#9aa1ab;font-size:13px;padding:10px 0;text-align:center}.eko-empty a{color:var(--blue);font-weight:700;cursor:pointer}
  .eko-tot{display:flex;justify-content:space-between;margin-top:8px;padding-top:10px;border-top:2px solid var(--line);font-weight:800;font-size:15px}
  .eko-net{display:flex;justify-content:space-between;align-items:center;background:#f1f8fc;border:1px solid #d6e9f4;border-radius:12px;padding:12px 16px;margin-top:14px;font-weight:800}.eko-net .big{font-size:20px;color:var(--blue2)}
  .eko-cmp{font-size:12.5px;font-weight:700;margin:0 0 12px}.eko-up{color:var(--green)}.eko-down{color:var(--red)}
  .eko-ov{--blue:#006AA7;--blue2:#00335A;--line:#e6e9ee;--gray:#64748b;--green:#16a34a;--red:#dc2626;display:none;position:fixed;inset:0;background:rgba(0,30,55,.5);z-index:60;align-items:center;justify-content:center;padding:16px}.eko-ov.on{display:flex}
  .eko-modal{background:#fff;border-radius:18px;max-width:440px;width:100%;padding:22px;max-height:90vh;overflow:auto}
  .eko-modal h3{margin:0 0 4px;font-size:19px;color:var(--blue2)}.eko-mh{color:var(--gray);font-size:13px;margin:0 0 6px}
  .eko-modal label{display:block;font-size:13px;font-weight:700;color:var(--blue2);margin:14px 0 6px}
  .eko-modal input,.eko-modal select{width:100%;border:2px solid var(--line);border-radius:12px;padding:13px;font-size:15px;font-family:inherit;outline:none;background:#fff}.eko-modal input:focus,.eko-modal select:focus{border-color:var(--blue)}
  .eko-seg{display:flex;gap:8px}.eko-seg button{flex:1;border:2px solid var(--line);background:#fff;border-radius:11px;padding:11px 4px;font-weight:700;font-size:13px;cursor:pointer;color:var(--gray)}.eko-seg button.on{border-color:var(--blue);background:#f1f8fc;color:var(--blue)}
  .eko-mrow{display:flex;gap:10px;margin-top:20px}.eko-mrow button{flex:1;border:none;border-radius:12px;padding:13px;font-weight:700;font-size:14px;cursor:pointer}.eko-mrow .save{background:var(--blue);color:#fff}.eko-mrow .cancel{background:#eef1f4;color:var(--gray)}
  .eko-msg{font-size:14px;color:#232347;line-height:1.5;padding:9px 0;border-bottom:1px solid #eef0f6}.eko-msg:last-of-type{border-bottom:none}
  .eko-concl{background:#eef0ff;border:1px solid #d9ddff;border-radius:12px;padding:14px;margin-top:12px;font-size:14px;color:#2b2b57;line-height:1.5}.eko-concl b{color:#3d33c9}
`; document.head.appendChild(s); }
function _ekoInjectModals(){ if(document.getElementById('eko-modals')) return; const d=document.createElement('div'); d.id='eko-modals'; d.innerHTML=`
  <div class="eko-ov" id="ekoMIng"><div class="eko-modal"><h3>Registrera intäkt</h3><p class="eko-mh">Skriv in hur mycket du fick den här månaden.</p><label>Månad</label><select id="eko-i-month"></select><label>Belopp (kr)</label><input id="eko-i-amount" type="number" inputmode="decimal" placeholder="t.ex. 12400"><div class="eko-mrow"><button class="cancel" onclick="ekoCloseM('ekoMIng')">Avbryt</button><button class="save" onclick="ekoSaveIng()">Spara</button></div></div></div>
  <div class="eko-ov" id="ekoMGas"><div class="eko-modal"><h3>Registrera utgift</h3><p class="eko-mh">Lägg till en utgift i din kassabok.</p><label>Namn på utgiften</label><input id="eko-e-name" placeholder="t.ex. Metricool, Canva Pro, annonser"><label>Belopp (kr)</label><input id="eko-e-amount" type="number" inputmode="decimal" placeholder="t.ex. 220"><label>Typ</label><div class="eko-seg" id="eko-e-type"><button type="button" data-t="Engång" class="on" onclick="ekoPickType(this)">Engång</button><button type="button" data-t="Månad" onclick="ekoPickType(this)">Månadsvis</button><button type="button" data-t="År" onclick="ekoPickType(this)">Årsvis</button></div><div class="eko-mrow"><button class="cancel" onclick="ekoCloseM('ekoMGas')">Avbryt</button><button class="save" onclick="ekoSaveGas()">Spara</button></div></div></div>
  <div class="eko-ov" id="ekoMObj"><div class="eko-modal"><h3>🎯 Mina mål</h3><p class="eko-mh">Bestäm hur mycket du vill tjäna.</p><label>Månadsmål (kr)</label><input id="eko-g-month" type="number" inputmode="numeric"><label>Årsmål (kr)</label><input id="eko-g-year" type="number" inputmode="numeric"><div class="eko-mrow"><button class="cancel" onclick="ekoCloseM('ekoMObj')">Avbryt</button><button class="save" onclick="ekoSaveObj()">Spara</button></div></div></div>
  <div class="eko-ov" id="ekoMAI"><div class="eko-modal"><h3>🤖 Analys — <span id="eko-ai-mes" style="font-weight:800"></span></h3><div id="eko-ai-body" style="margin-top:8px"></div><div class="eko-mrow"><button class="save" onclick="ekoCloseM('ekoMAI')">Uppfattat</button></div></div></div>
`; document.body.appendChild(d); }
async function renderAv2Ekonomi(){
  _ekoInjectStyle(); _ekoInjectModals();
  const c=document.getElementById('av2-content'); if(!c) return;
  if(!_eko){ c.innerHTML='<div class="text-center text-gray-400 text-sm py-10">Cargando…</div>'; await _ekoLoad(); }
  if(!_ekoSel) _ekoSel=[...EKO_MESES].reverse().find(k=>_ekoIng(k)>0)||EKO_MESES[EKO_MESES.length-1];
  _ekoRender();
}
function _ekoRender(){
  const c=document.getElementById('av2-content'); if(!c||!_eko) return;
  const sel=_ekoSel, ing=_ekoIng(sel), pct=Math.min(100,Math.round(ing/_eko.goalMonth*100));
  const off=326.7*(1-Math.min(1,ing/_eko.goalMonth)); const rc=(ing>=_eko.goalMonth&&ing>0)?'#4ade80':'#FECC02';
  const yi=_ekoYearIng(), ypct=Math.min(100,Math.round(yi/_eko.goalYear*100)), pend=_ekoPending();
  const offY=326.7*(1-Math.min(1,yi/_eko.goalYear)); const rcY=(yi>=_eko.goalYear&&yi>0)?'#4ade80':'#FECC02';
  const remind=pend?`<div class="eko-remind"><div class="t">📅 Glöm inte att registrera <b>${EKO_NOM[pend]}</b>. Kolla Stripe och skriv in beloppet här.</div><button onclick="ekoOpenIng('${pend}')">Registrera ${EKO_NOM[pend]}</button></div>`:'';
  const max=Math.max(1,...EKO_MESES.map(_ekoIng));
  const bars=EKO_MESES.map(k=>{const v=_ekoIng(k),h=Math.max(Math.round(v/max*100),3),g=v>=_eko.goalMonth&&v>0;return `<div class="eko-bar ${k===sel?'sel':''}" onclick="ekoSelMes('${k}')"><div class="eko-col ${g?'goal':''}" style="height:${h}%"><span class="eko-tip">${_ekoFmt(v)}</span></div><div class="eko-lb">${k}</div></div>`;}).join('');
  const cur=ing, ly=_ekoPrevIng(sel); let cmp='';
  if(cur>0&&ly>0){const dd=Math.round((cur-ly)/ly*100);cmp=dd>=0?`<span class="eko-up">▲ +${dd}% mot ${EKO_NOM[sel]} ${+_ekoYear-1}</span>`:`<span class="eko-down">▼ ${dd}% mot ${EKO_NOM[sel]} ${+_ekoYear-1}</span>`;}
  else if(cur>0){cmp='<span class="eko-up">Ny registrering</span>';}
  const ingHtml=cur>0?`<div class="eko-line"><span>Registrerad intäkt</span><span class="eko-amt">${_ekoFmt(cur)}</span></div>`:'<div class="eko-empty">Inte registrerat ännu. <a onclick="ekoOpenIng()">Registrera intäkt</a></div>';
  let gas=_eko.recurring.map((x,i)=>`<div class="eko-line"><span>${x.c}<span class="eko-tag man">Månad</span></span><span><span class="eko-amt">${_ekoFmt(x.m)}</span><span class="eko-x" onclick="ekoDelRec(${i})">✕</span></span></div>`).join('');
  gas+=_ekoY()[sel].extra.map((x,i)=>{const t=x.t==='År'?'<span class="eko-tag ar">År</span>':'<span class="eko-tag eng">Engång</span>';return `<div class="eko-line"><span>${x.c}${t}</span><span><span class="eko-amt">${_ekoFmt(x.m)}</span><span class="eko-x" onclick="ekoDelExtra(${i})">✕</span></span></div>`;}).join('');
  if(!gas) gas='<div class="eko-empty">Inga utgifter.</div>';
  c.innerHTML=`<div class="eko-wrap">
    <div style="margin-bottom:6px"><div style="font-size:22px;font-weight:800;color:#00335A">Ekonomi</div><div style="color:#64748b;font-size:13px;margin-top:2px">Din kassabok: registrera dina intäkter och utgifter för hand. Ersätter inte den officiella bokföringen.</div></div>
    <div class="eko-acts"><button class="eko-btn ing" onclick="ekoOpenIng()">➕ Registrera intäkt</button><button class="eko-btn gas" onclick="ekoOpenGas()">➕ Registrera utgift</button><button class="eko-btn ai" onclick="ekoOpenAI()">🤖 Analys</button><button class="eko-btn obj" onclick="ekoOpenObj()">🎯 Mål</button></div>
    ${remind}
    <div class="eko-hero"><div class="eko-ring"><svg viewBox="0 0 120 120" width="128" height="128"><circle cx="60" cy="60" r="52" fill="none" stroke="rgba(255,255,255,.15)" stroke-width="12"/><circle cx="60" cy="60" r="52" fill="none" stroke="${rcY}" stroke-width="12" stroke-linecap="round" stroke-dasharray="326.7" stroke-dashoffset="${offY}"/></svg><div class="mid"><div class="pct">${ypct}%</div><div class="ml">av årsmålet</div></div></div><div><div class="ht">Totalt intjänat ${_ekoYear}</div><div class="hn">${_ekoFmt(yi)}</div><div class="gl">Årsmål: <b>${_ekoFmt(_eko.goalYear)}</b> · Prognos: <b>${_ekoFmt(_ekoProj())}</b> · <a onclick="ekoOpenObj()">✏️ ändra</a></div></div></div>
    <div class="eko-kpis"><div class="eko-kpi i eko-card"><div class="l">Intäkter i ${EKO_NOM[sel]}</div><div class="n">${_ekoFmt(ing)}</div></div><div class="eko-kpi g eko-card"><div class="l">Utgifter i ${EKO_NOM[sel]}</div><div class="n">${_ekoFmt(_ekoGas(sel))}</div></div><div class="eko-kpi nn eko-card"><div class="l">Vinst i ${EKO_NOM[sel]}</div><div class="n">${_ekoFmt(ing-_ekoGas(sel))}</div></div></div>
    <div class="eko-chartbox eko-card"><div style="font-size:14px;font-weight:800;color:#00335A;margin-bottom:4px">📈 Intäkter per månad</div><div style="font-size:12px;color:#64748b;margin-bottom:14px">Tryck på en månad för att se och ändra beloppet. Grönt = du nådde ditt mål.</div><div class="eko-chart">${bars}</div></div>
    <div><div style="font-size:16px;font-weight:800;color:#00335A;margin-bottom:4px">Detaljer – ${_ekoCap(EKO_NOM[sel])}</div><div class="eko-cmp">${cmp}</div>
      <div class="eko-cols"><div class="eko-box eko-card"><div class="eko-bh"><span>💰 Månadens intäkt</span><span class="eko-el" onclick="ekoOpenIng()">✏️ Ändra</span></div>${ingHtml}<div class="eko-tot"><span>Totala intäkter</span><span>${_ekoFmt(cur)}</span></div></div>
      <div class="eko-box eko-card"><div class="eko-bh"><span>🧾 Utgifter</span><span class="eko-el" onclick="ekoOpenGas()">➕ Lägg till</span></div>${gas}<div class="eko-tot"><span>Totala utgifter</span><span>${_ekoFmt(_ekoGas(sel))}</span></div></div></div>
      <div class="eko-net"><span>Vinst i ${EKO_NOM[sel]}</span><span class="big">${_ekoFmt(cur-_ekoGas(sel))}</span></div></div>
  </div>`;
}
function ekoSelMes(k){ _ekoSel=k; _ekoRender(); }
function ekoCloseM(id){ const m=document.getElementById(id); if(m) m.classList.remove('on'); }
function ekoOpenIng(month){ if(month) _ekoSel=month; const s=document.getElementById('eko-i-month'); s.innerHTML=EKO_MESES.map(k=>`<option value="${k}" ${k===_ekoSel?'selected':''}>${_ekoCap(EKO_NOM[k])} ${_ekoYear}</option>`).join(''); document.getElementById('eko-i-amount').value=_ekoIng(_ekoSel)||''; s.onchange=function(){document.getElementById('eko-i-amount').value=_ekoIng(s.value)||'';}; document.getElementById('ekoMIng').classList.add('on'); }
async function ekoSaveIng(){ const k=document.getElementById('eko-i-month').value; const m=parseFloat((document.getElementById('eko-i-amount').value||'').replace(',','.')); if(isNaN(m)||m<0){ ekoCloseM('ekoMIng'); return; } _ekoY()[k].ing=Math.round(m*100)/100; _ekoSel=k; ekoCloseM('ekoMIng'); _ekoRender(); await _ekoSave(); }
function ekoPickType(b){ _ekoType=b.dataset.t; b.parentNode.querySelectorAll('button').forEach(x=>x.classList.remove('on')); b.classList.add('on'); }
function ekoOpenGas(){ document.getElementById('eko-e-name').value=''; document.getElementById('eko-e-amount').value=''; _ekoType='Engång'; document.querySelectorAll('#eko-e-type button').forEach(x=>x.classList.toggle('on',x.dataset.t==='Engång')); document.getElementById('ekoMGas').classList.add('on'); }
async function ekoSaveGas(){ const c=(document.getElementById('eko-e-name').value||'').trim(); const m=parseFloat((document.getElementById('eko-e-amount').value||'').replace(',','.')); if(!c||!m||m<=0){ ekoCloseM('ekoMGas'); return; } if(_ekoType==='Månad') _eko.recurring.push({c:c,m:Math.round(m*100)/100}); else _ekoY()[_ekoSel].extra.push({c:c,m:Math.round(m*100)/100,t:_ekoType}); ekoCloseM('ekoMGas'); _ekoRender(); await _ekoSave(); }
function ekoOpenObj(){ document.getElementById('eko-g-month').value=_eko.goalMonth; document.getElementById('eko-g-year').value=_eko.goalYear; document.getElementById('ekoMObj').classList.add('on'); }
async function ekoSaveObj(){ _eko.goalMonth=parseInt(document.getElementById('eko-g-month').value)||_eko.goalMonth; _eko.goalYear=parseInt(document.getElementById('eko-g-year').value)||_eko.goalYear; ekoCloseM('ekoMObj'); _ekoRender(); await _ekoSave(); }
async function ekoDelRec(i){ _eko.recurring.splice(i,1); _ekoRender(); await _ekoSave(); }
async function ekoDelExtra(i){ _ekoY()[_ekoSel].extra.splice(i,1); _ekoRender(); await _ekoSave(); }
function ekoOpenAI(){ const sel=_ekoSel,cur=_ekoIng(sel),ly=_ekoPrevIng(sel),pk=EKO_MESES[EKO_MESES.indexOf(sel)-1],prev=pk?_ekoIng(pk):0;
  const yi=_ekoYearIng(), lastTot=_ekoYearIngFor(+_ekoYear-1), rem=Math.max(0,12-_ekoElapsed()), reg=EKO_MESES.filter(k=>_ekoIng(k)>0).length;
  document.getElementById('eko-ai-mes').textContent=_ekoCap(EKO_NOM[sel]);
  let msgs=[];
  if(cur===0){ msgs.push('Registrera <b>'+_ekoCap(EKO_NOM[sel])+'</b> för att se analysen för den månaden.'); }
  else { msgs.push(cur>=_eko.goalMonth?'Du nådde ditt månadsmål i '+EKO_NOM[sel]+'! 🏆':'I '+EKO_NOM[sel]+' är du '+Math.round(cur/_eko.goalMonth*100)+'% av ditt månadsmål.'); if(prev>0) msgs.push(cur>=prev?'Mer än förra månaden — fortsätt så! 📈':'Lite mindre än förra månaden.'); if(ly>0) msgs.push(cur>=ly?'Mer än samma månad förra året — riktigt bra! 🎉':'Lite mindre än samma månad förra året.'); }
  // Año en curso / cierre de año — basado en el tiempo real
  if(reg>0){
    if(rem<=0){ msgs.push('Året är slut. Du tjänade totalt <b>'+_ekoFmt(yi)+'</b> under '+_ekoYear+'.'); }
    else { msgs.push('Hittills i år har du tjänat <b>'+_ekoFmt(yi)+'</b>. Med <b>'+rem+'</b> månad'+(rem===1?'':'er')+' kvar når du cirka <b>'+_ekoFmt(_ekoProj())+'</b> vid årets slut om du håller samma takt.'); }
  }
  // Comparación año contra año
  if(lastTot>0){ msgs.push(yi>=lastTot?'Du har redan tjänat mer än hela '+(+_ekoYear-1)+' ('+_ekoFmt(lastTot)+') — otroligt! 🎉':'Förra året ('+(+_ekoYear-1)+') tjänade du <b>'+_ekoFmt(lastTot)+'</b>. I år: <b>'+_ekoFmt(yi)+'</b>.'); }
  let concl;
  if(reg===0) concl='<b>Slutsats:</b> Registrera minst en månad så kan jag ge dig råd.';
  else if(lastTot>0 && yi<lastTot) concl='<b>Slutsats:</b> Du ligger under förra årets nivå. Kör fler lives på TikTok och Instagram och följ upp dina leads. Lär dig mer i <b>Coach-akademin</b> för att öka försäljningen.';
  else if(lastTot>0 && yi>=lastTot) concl='<b>Slutsats:</b> Du slår redan förra året — fantastiskt! Fortsätt med samma rytm av lives och innehåll.';
  else if(cur>=_eko.goalMonth) concl='<b>Slutsats:</b> Du är på rätt väg! Fortsätt med samma rytm av lives och innehåll.';
  else concl='<b>Slutsats:</b> Kör fler lives på TikTok och Instagram och följ upp dina leads. Lär dig mer i <b>Coach-akademin</b> för att öka din försäljning.';
  document.getElementById('eko-ai-body').innerHTML=msgs.map(m=>'<div class="eko-msg">'+m+'</div>').join('')+'<div class="eko-concl">'+concl+'</div>'; document.getElementById('ekoMAI').classList.add('on'); }

function av2Refresh() {
  _cachedStudents = null;
  av2Nav(_av2Section);
}

// Métricas puras (misma lógica que el dashboard clásico), reutilizables.
function dashMetrics(students, defaultPrice) {
  students = students || [];
  const isActive = s => s.status === 'active' || s.status === 'manual' || (!s.status && s.active);
  const active = students.filter(isActive);
  const price = s => s.price || defaultPrice;
  const daysSince = s => s.lastLogin ? (Date.now() - new Date(s.lastLogin).getTime()) / 86400000 : Infinity;
  return {
    total: students.length,
    active, cancelling: students.filter(s => s.status === 'cancelling'),
    failed: students.filter(s => s.status === 'failed'),
    cancelled: students.filter(s => s.status === 'cancelled'),
    pending: students.filter(s => s.status === 'pending'),
    revenueMonth: active.reduce((a, s) => a + price(s), 0),
    revenueLost: students.filter(s => s.status === 'cancelled').reduce((a, s) => a + price(s), 0),
    atRisk: active.filter(s => daysSince(s) >= 21),
    inactive7: active.filter(s => daysSince(s) >= 7)
  };
}
function _av2Sek(n) { return (Number(n) || 0).toLocaleString('sv-SE') + ' SEK'; }

// Serie de ingresos por mes (misma lógica que el panel clásico: alumnos activos
// que se unieron antes/durante cada mes × precio). Devuelve N meses hacia atrás.
function _av2RevenueSeries(students, defaultPrice, monthsBack) {
  monthsBack = monthsBack || 12;
  const now = new Date();
  const out = [];
  for (let i = monthsBack - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const endOfMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59);
    const count = (students || []).filter(s => {
      if (!s.joinDate) return false;
      const joined = new Date(s.joinDate);
      const statusOk = s.status === 'active' || s.status === 'manual' || (!s.status && s.active);
      return joined <= endOfMonth && statusOk;
    }).length;
    out.push({ label: d.toLocaleDateString('es-ES', { month: 'short', year: '2-digit' }), value: count * defaultPrice, count });
  }
  return out;
}

// Métricas ampliadas — TODO calculado en vivo desde los datos reales de Supabase.
function dashMetricsFull(students, price) {
  const base = dashMetrics(students, price);
  const now = new Date();
  const mStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const wStart = new Date(now.getTime() - 7 * 864e5);
  const priceOf = s => s.price || price;
  const inMonth = d => d && new Date(d) >= mStart;
  const newThisMonth = students.filter(s => inMonth(s.joinDate));
  const newThisWeek = students.filter(s => s.joinDate && new Date(s.joinDate) >= wStart);
  const cancelledThisMonth = students.filter(s => (s.status === 'cancelled' || s.status === 'cancelling') && (inMonth(s.cancelsAt) || (s.status === 'cancelled' && inMonth(s.lastPaymentDate))));
  const activeCount = base.active.length;
  const denom = activeCount + cancelledThisMonth.length;
  const churn = denom > 0 ? (cancelledThisMonth.length / denom * 100) : 0;
  const within = (d, days) => { if (!d) return false; const diff = (new Date(d) - now) / 864e5; return diff >= 0 && diff <= days; };
  const next7 = base.active.filter(s => within(s.nextPaymentDate, 7));
  const next30 = base.active.filter(s => within(s.nextPaymentDate, 30));
  const todayStr = now.toISOString().slice(0, 10);
  const revenueToday = students.filter(s => s.lastPaymentDate && String(s.lastPaymentDate).slice(0, 10) === todayStr).reduce((a, s) => a + priceOf(s), 0);
  return {
    ...base, newThisMonth, newThisWeek, cancelledThisMonth,
    churn, retention: 100 - churn, arpu: activeCount ? base.revenueMonth / activeCount : 0, arr: base.revenueMonth * 12,
    next7, next30, next7Sum: next7.reduce((a, s) => a + priceOf(s), 0), next30Sum: next30.reduce((a, s) => a + priceOf(s), 0),
    revenueToday, trial: students.filter(s => s.status === 'trial'), invited: students.filter(s => s.status === 'invited' || s.status === 'guest'),
    inactive14: base.active.filter(s => !s.lastLogin || (now - new Date(s.lastLogin)) / 864e5 >= 14)
  };
}
let _av2UserFilter = 'all';
function av2GoUsers(filter) { _av2UserFilter = filter || 'all'; av2Nav('usuarios'); }

// Ingresos por mes, año actual vs año anterior (nuevos ingresos recurrentes por mes de alta).
const _AV2_MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const _AV2_MONTHS_LONG = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
function _av2YearlyRevenue(students, price) {
  const now = new Date(); const curY = now.getFullYear(); const curM = now.getMonth();
  const yr = (y) => { const a = new Array(12).fill(0); (students || []).forEach(s => { if (!s.joinDate) return; const d = new Date(s.joinDate); if (d.getFullYear() === y) a[d.getMonth()] += (s.price || price); }); return a; };
  const cur = yr(curY), prev = yr(curY - 1);
  const sum = a => a.reduce((x, y) => x + y, 0);
  const curToDate = cur.slice(0, curM + 1).reduce((x, y) => x + y, 0);
  const prevToDate = prev.slice(0, curM + 1).reduce((x, y) => x + y, 0);
  const yoy = prevToDate > 0 ? ((curToDate - prevToDate) / prevToDate * 100) : (curToDate > 0 ? 100 : 0);
  return { curY, cur, prev, total: sum(cur), prevTotal: sum(prev), yoy };
}
function _av2RevTable(rev) {
  const rows = _AV2_MONTHS_LONG.map((mn, i) => `<tr class="border-b border-gray-50">
      <td class="py-2 px-3 text-gray-700">${mn}</td>
      <td class="py-2 px-3 text-right text-gray-500 tabular-nums">${_av2Sek(rev.prev[i])}</td>
      <td class="py-2 px-3 text-right font-semibold text-gray-800 tabular-nums">${_av2Sek(rev.cur[i])}</td>
    </tr>`).join('');
  return `<table class="w-full text-sm min-w-[420px]">
      <thead><tr class="text-[11px] uppercase tracking-wide text-gray-400 border-b border-gray-100">
        <th class="py-2 px-3 text-left font-bold">Mes</th>
        <th class="py-2 px-3 text-right font-bold">${rev.curY - 1}</th>
        <th class="py-2 px-3 text-right font-bold">${rev.curY}</th>
      </tr></thead>
      <tbody>${rows}</tbody>
      <tfoot><tr class="border-t-2 border-gray-100 font-black text-gray-900">
        <td class="py-2 px-3">Total</td>
        <td class="py-2 px-3 text-right tabular-nums">${_av2Sek(rev.prevTotal)}</td>
        <td class="py-2 px-3 text-right tabular-nums">${_av2Sek(rev.total)}</td>
      </tr></tfoot>
    </table>`;
}

async function renderAv2Resumen() {
  const c = document.getElementById('av2-content');
  if (!c) return;
  c.innerHTML = '<div class="text-center py-16 text-gray-400 text-sm">⏳ Cargando métricas en vivo…</div>';
  const students = await getStudents();
  if (_lastStudentsError) { c.innerHTML = '<div class="text-center py-16 text-sm text-red-500">No se pudieron cargar los datos. Recarga la sesión.</div>'; return; }
  let cfg = {}; try { cfg = await getStripeConfig(); } catch (e) {}
  const price = (cfg && (cfg.priceNew || cfg.priceLegacy)) || 339;
  const m = dashMetricsFull(students, price);
  const now = new Date();
  const fullDate = now.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const hora = now.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  // Serie MRR 24m → últimos 12 (actual) vs 12 previos (comparación punteada)
  const rev = _av2YearlyRevenue(students, price); // ingresos por mes: año actual vs anterior
  // Alertas accionables (estilo Stripe) — todo real
  const alerts = [
    { c: '#ef4444', n: m.failed.length, t: 'pagos fallidos', f: 'failed' },
    { c: '#f59e0b', n: m.inactive14.length, t: 'llevan +14 días sin entrar', f: 'inactive' },
    { c: '#f97316', n: m.cancelledThisMonth.length, t: 'cancelan / cancelaron este mes', f: 'cancelling' },
    { c: '#22c55e', n: m.newThisWeek.length, t: 'nuevos alumnos esta semana', f: 'new' },
    { c: '#3b82f6', n: m.next7.length, t: 'con cobro en los próximos 7 días', f: 'next7' }
  ];
  const tile = (icon, chipBg, chipCol, label, value, sub) => `
    <div class="bg-white rounded-2xl p-4 border border-gray-100 av2-shadow">
      <div class="flex items-center gap-2 mb-2"><div class="w-7 h-7 rounded-lg flex items-center justify-center text-sm" style="background:${chipBg};color:${chipCol}">${icon}</div><div class="text-[11px] font-medium text-gray-400">${label}</div></div>
      <div class="text-xl font-extrabold text-gray-900 leading-none">${value}</div>
      <div class="text-[11px] text-gray-400 mt-1">${sub}</div>
    </div>`;
  c.innerHTML = `
    <div class="flex items-end justify-between mb-5 flex-wrap gap-2">
      <div>
        <h1 class="text-2xl sm:text-[28px] font-extrabold text-gray-900 tracking-tight">Bienvenido de vuelta 👋</h1>
        <p class="text-sm text-gray-400 mt-1 capitalize">${fullDate}</p>
      </div>
      <div class="text-[11px] text-gray-400">🟢 En vivo · actualizado ${hora}</div>
    </div>

    <!-- Requieren atención hoy -->
    <div class="bg-white rounded-2xl border border-gray-100 av2-shadow p-4 sm:p-5 mb-4">
      <div class="flex items-center gap-2 mb-3"><span class="w-2.5 h-2.5 rounded-full bg-green-500"></span><div class="text-sm font-bold text-gray-800">Requieren atención hoy</div></div>
      <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
        ${alerts.map(a => `<button onclick="av2GoUsers('${a.f}')" class="flex items-center gap-3 text-left p-3 rounded-xl hover:bg-gray-50 border border-gray-50 transition-colors ${a.n === 0 ? 'opacity-45' : ''}">
          <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${a.c}"></span>
          <span class="text-lg font-extrabold text-gray-900 tabular-nums">${a.n}</span>
          <span class="text-xs text-gray-500 flex-1">${a.t}</span>
          <span class="text-gray-300">›</span>
        </button>`).join('')}
      </div>
    </div>

    <!-- Métricas operativas (en vivo). Las cifras de dinero son ESTIMADAS; la fuente exacta es Stripe. -->
    <div class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 mb-2">
      ${tile('👥', '#eff4fb', '#006AA7', 'Alumnos activos', m.active.length, 'de ' + m.total + ' registrados')}
      ${tile('✨', '#f0fdf4', '#16a34a', 'Nuevos este mes', m.newThisMonth.length, m.newThisWeek.length + ' esta semana')}
      ${tile('📉', '#fef2f2', '#dc2626', 'Cancelados este mes', m.cancelledThisMonth.length, 'churn ' + m.churn.toFixed(1).replace('.', ',') + ' %')}
      ${tile('💰', '#ecfdf5', '#059669', 'Ingreso estimado / mes', _av2Sek(m.revenueMonth), 'estimado · cifra exacta en Stripe')}
    </div>
    <div class="text-[11px] text-gray-400 mb-4 px-1">💡 Las cifras de dinero son una estimación (suscripciones activas × su precio). La contabilidad real —con pagos fallidos, reembolsos, prorrateos e impuestos— está en <a href="https://dashboard.stripe.com" target="_blank" rel="noopener" class="text-swe-blue hover:underline font-semibold">Stripe</a>.</div>

    <div class="grid lg:grid-cols-2 gap-4">
      <div class="bg-white rounded-2xl p-4 sm:p-5 border border-gray-100 av2-shadow">
        <div class="font-bold text-gray-800 text-sm mb-4">Estado de alumnos</div>
        <div class="flex items-center gap-6"><canvas id="av2-status-chart" width="132" height="132" style="max-width:132px;flex-shrink:0"></canvas><div id="av2-status-legend" class="flex-1 space-y-2.5 text-sm"></div></div>
      </div>
      <div class="bg-white rounded-2xl p-4 sm:p-5 border border-gray-100 av2-shadow">
        <div class="flex items-center justify-between mb-4"><div class="font-bold text-gray-800 text-sm">Alumnos a revisar</div><span class="text-[11px] text-gray-300">toca para ver progreso</span></div>
        <div id="av2-attention" class="space-y-1.5 text-sm -mx-1"></div>
      </div>
    </div>`;
  // Gráfico de estado (dona)
  const segs = [
    { label: 'Activos', n: m.active.length, c: '#22c55e' },
    { label: 'Cancelando', n: m.cancelling.length, c: '#f59e0b' },
    { label: 'Fallidos', n: m.failed.length, c: '#ef4444' },
    { label: 'Pendientes', n: m.pending.length, c: '#eab308' },
    { label: 'Cancelados', n: m.cancelled.length, c: '#9ca3af' }
  ].filter(s => s.n > 0);
  try {
    if (_av2Charts.status) { _av2Charts.status.destroy(); _av2Charts.status = null; }
    const ctx = document.getElementById('av2-status-chart');
    if (ctx && typeof Chart !== 'undefined') {
      _av2Charts.status = new Chart(ctx, { type: 'doughnut', data: { labels: segs.map(s => s.label), datasets: [{ data: segs.map(s => s.n), backgroundColor: segs.map(s => s.c), borderWidth: 0 }] }, options: { cutout: '62%', plugins: { legend: { display: false } }, responsive: false } });
    }
  } catch (e) {}
  const leg = document.getElementById('av2-status-legend');
  if (leg) leg.innerHTML = segs.map(s => `<div class="flex items-center gap-2"><span class="w-3 h-3 rounded-full" style="background:${s.c}"></span><span class="flex-1 text-gray-600">${s.label}</span><b class="text-gray-800">${s.n}</b></div>`).join('') || '<div class="text-gray-400">Sin datos.</div>';
  // (Gráfico de ingresos anual retirado: las cifras exactas están en Stripe.)
  // Atención: fallidos + cancelando + inactivos
  const att = document.getElementById('av2-attention');
  if (att) {
    const rows = [];
    m.failed.forEach(s => rows.push({ tag: 'Pago fallido', color: 'text-red-600 bg-red-50', s }));
    m.cancelling.forEach(s => rows.push({ tag: 'Cancela pronto', color: 'text-orange-600 bg-orange-50', s }));
    m.atRisk.slice(0, 8).forEach(s => rows.push({ tag: '+21 días sin entrar', color: 'text-amber-600 bg-amber-50', s }));
    const seen = {};
    const uniq = rows.filter(r => { if (seen[r.s.id + r.tag]) return false; seen[r.s.id + r.tag] = 1; return true; }).slice(0, 12);
    att.innerHTML = uniq.length ? uniq.map(r => `
      <button onclick="openStudentProgress('${r.s.id}','${(r.s.name || '').replace(/'/g, "\\'").replace(/</g, '')}')" class="w-full flex items-center gap-2 text-left px-3 py-2 rounded-xl hover:bg-gray-50 transition-colors">
        <span class="text-[10px] font-bold px-2 py-0.5 rounded-full ${r.color}">${r.tag}</span>
        <span class="flex-1 truncate text-gray-700">${escHtml(r.s.name || r.s.email || '—')}</span>
        <span class="text-gray-300">›</span>
      </button>`).join('') : '<div class="text-gray-400 text-sm py-4 text-center">Todo en orden ✨</div>';
  }
}

let _av2UserSearch = '';
let _av2Page = 0;
const AV2_PAGE_SIZE = 50;
const AV2_FILTERS = [
  { id: 'all', label: 'Todos', icon: '👥', color: '#006AA7' },
  { id: 'active', label: 'Activos', icon: '✅', color: '#16a34a' },
  { id: 'failed', label: 'Pago fallido', icon: '⚠️', color: '#dc2626' },
  { id: 'cancelling', label: 'Cancelando', icon: '🔶', color: '#ea580c' },
  { id: 'cancelled', label: 'Cancelados', icon: '❌', color: '#6b7280' },
  { id: 'manual', label: 'Manuales', icon: '💵', color: '#7c3aed' },
  { id: 'next7', label: 'Cobro (7d)', icon: '📅', color: '#2563eb' },
  { id: 'inactive', label: 'Sin actividad', icon: '💤', color: '#d97706' },
  { id: 'new', label: 'Nuevos (7d)', icon: '✨', color: '#0891b2' },
  { id: 'recent', label: 'Recientes', icon: '🕒', color: '#0d9488' }
];
function _av2Match(s, f) {
  const isActive = s.status === 'active' || s.status === 'manual' || (!s.status && s.active);
  const daysLogin = s.lastLogin ? (Date.now() - new Date(s.lastLogin)) / 864e5 : Infinity;
  const within = (d, days) => { if (!d) return false; const diff = (new Date(d) - Date.now()) / 864e5; return diff >= 0 && diff <= days; };
  switch (f) {
    case 'active': return isActive;
    case 'failed': return s.status === 'failed';
    case 'cancelling': return s.status === 'cancelling';
    case 'cancelled': return s.status === 'cancelled';
    case 'manual': return s.status === 'manual' || s.paymentMethod === 'manual';
    case 'next7': return isActive && within(s.nextPaymentDate, 7);
    case 'inactive': return isActive && daysLogin >= 14;
    case 'new': return s.joinDate && (Date.now() - new Date(s.joinDate)) / 864e5 <= 7;
    default: return true;
  }
}
async function renderAv2Users() {
  const c = document.getElementById('av2-content');
  if (!c) return;
  c.innerHTML = '<div class="text-center py-16 text-gray-400 text-sm">⏳ Cargando usuarios…</div>';
  const students = await getStudents();
  if (_lastStudentsError) { c.innerHTML = '<div class="text-center py-16 text-sm text-red-500">No se pudieron cargar los usuarios. Recarga la sesión.</div>'; return; }
  _av2Page = 0;
  let cfg = {}; try { cfg = await getStripeConfig(); } catch (e) {}
  const m = dashMetricsFull(students, (cfg && (cfg.priceNew || cfg.priceLegacy)) || 339);
  const sum = (icon, bg, col, label, value) => `<div class="bg-white rounded-2xl border border-gray-100 av2-shadow p-3 flex items-center gap-2.5">
      <div class="w-9 h-9 rounded-xl flex items-center justify-center text-lg" style="background:${bg};color:${col}">${icon}</div>
      <div><div class="text-lg font-extrabold text-gray-900 leading-none">${value}</div><div class="text-[11px] text-gray-400 mt-0.5">${label}</div></div>
    </div>`;
  c.innerHTML = _av2Head('Usuarios', students.length + ' alumnos registrados') + `
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
      ${sum('✅', '#f0fdf4', '#16a34a', 'Activos', m.active.length)}
      ${sum('✨', '#ecfeff', '#0891b2', 'Nuevos (7 días)', m.newThisWeek.length)}
      ${sum('💤', '#fffbeb', '#d97706', 'Sin actividad +14d', m.inactive14.length)}
      ${sum('📅', '#eff6ff', '#2563eb', 'Cobro próx. 7 días', m.next7.length)}
    </div>
    <div class="mb-3 flex justify-end">
      <button onclick="document.getElementById('av2-add-form').classList.toggle('hidden')" class="text-xs font-bold px-3 py-2 rounded-xl bg-swe-blue text-white hover:bg-swe-dark transition-colors">+ Agregar alumno</button>
    </div>
    <div id="av2-add-form" class="hidden bg-white border border-gray-100 rounded-2xl p-4 sm:p-5 av2-shadow mb-4">
      <div class="grid sm:grid-cols-2 gap-3">
        <div><label class="block text-xs font-semibold text-gray-500 mb-1">Nombre completo *</label><input id="av2-s-name" placeholder="María García" class="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm" /></div>
        <div><label class="block text-xs font-semibold text-gray-500 mb-1">Correo electrónico *</label><input id="av2-s-email" type="email" placeholder="maria@correo.com" class="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm" /></div>
        <div><label class="block text-xs font-semibold text-gray-500 mb-1">Contraseña *</label><input id="av2-s-password" placeholder="Mínimo 6 caracteres" class="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm" /></div>
        <div><label class="block text-xs font-semibold text-gray-500 mb-1">Precio (SEK/mes)</label><input id="av2-s-price" type="number" placeholder="339" class="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm" /></div>
        <div><label class="block text-xs font-semibold text-gray-500 mb-1">Forma de pago</label><select id="av2-s-paymethod" class="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm bg-white"><option value="manual">💵 Manual / Efectivo</option><option value="stripe">💳 Stripe</option></select></div>
        <div><label class="block text-xs font-semibold text-gray-500 mb-1">Estado</label><select id="av2-s-status" class="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm bg-white"><option value="active">✅ Activo</option><option value="manual">💵 Manual</option><option value="pending">⏳ Pendiente</option></select></div>
      </div>
      <button id="av2-s-btn" onclick="av2AddStudent()" class="mt-4 w-full py-2.5 rounded-xl bg-swe-blue text-white font-bold text-sm hover:bg-swe-dark transition-colors">+ Agregar alumno</button>
    </div>
    <div class="mb-3">
      <input id="av2-user-search" oninput="_av2FilterUsers(this.value)" value="${(_av2UserSearch || '').replace(/"/g, '&quot;')}" placeholder="🔎 Buscar por nombre, correo, teléfono o Stripe Customer ID…" class="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-swe-blue/25 focus:border-swe-blue transition" />
    </div>
    <div id="av2-filter-chips" class="flex flex-wrap gap-1.5 mb-4"></div>
    <div id="av2-user-list" class="space-y-2"></div>
    <div id="av2-pager" class="flex items-center justify-between mt-4"></div>`;
  _av2PaintChips();
  _av2PaintUsers();
}
function _av2PaintChips() {
  const box = document.getElementById('av2-filter-chips'); if (!box) return;
  const list = _cachedStudents || [];
  box.innerHTML = AV2_FILTERS.map(f => {
    const active = _av2UserFilter === f.id;
    const n = list.filter(s => _av2Match(s, f.id)).length;
    const style = active ? `background:${f.color};border-color:${f.color};color:#fff` : `border-color:${f.color}33;color:${f.color}`;
    return `<button onclick="_av2SetFilter('${f.id}')" class="text-xs font-semibold px-3 py-1.5 rounded-full border transition-colors flex items-center gap-1.5 ${active ? '' : 'bg-white hover:bg-gray-50'}" style="${style}"><span>${f.icon}</span>${f.label}<span class="opacity-70">${n}</span></button>`;
  }).join('');
}
function _av2SetFilter(f) { _av2UserFilter = f; _av2Page = 0; _av2PaintChips(); _av2PaintUsers(); }
function _av2FilterUsers(v) { _av2UserSearch = (v || '').toLowerCase().trim(); _av2Page = 0; _av2PaintUsers(); }
function _av2FilteredList() {
  const q = _av2UserSearch;
  let list = (_cachedStudents || []).filter(s => _av2Match(s, _av2UserFilter));
  if (q) list = list.filter(s => ((s.name || '') + ' ' + (s.email || '') + ' ' + (s.phone || s.telefono || '') + ' ' + (s.stripeCustomerId || '')).toLowerCase().includes(q));
  if (_av2UserFilter === 'recent' || _av2UserFilter === 'new') list = list.slice().sort((a, b) => new Date(b.joinDate || 0) - new Date(a.joinDate || 0));
  return list;
}
function _av2PaintUsers() {
  const box = document.getElementById('av2-user-list');
  if (!box) return;
  const full = _av2FilteredList();
  const pages = Math.max(1, Math.ceil(full.length / AV2_PAGE_SIZE));
  if (_av2Page >= pages) _av2Page = pages - 1;
  const list = full.slice(_av2Page * AV2_PAGE_SIZE, (_av2Page + 1) * AV2_PAGE_SIZE);
  const statusChip = (s) => {
    const st = s.status || (s.active ? 'active' : 'cancelled');
    const map = { active: ['Activo', 'bg-green-100 text-green-700'], manual: ['Manual', 'bg-violet-100 text-violet-700'], failed: ['Pago fallido', 'bg-red-100 text-red-700'], cancelling: ['Cancelando', 'bg-orange-100 text-orange-700'], cancelled: ['Cancelado', 'bg-gray-100 text-gray-500'], pending: ['Pendiente', 'bg-amber-100 text-amber-700'] };
    const mm = map[st] || [st, 'bg-gray-100 text-gray-500'];
    return `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full ${mm[1]}">${mm[0]}</span>`;
  };
  const days = (s) => { if (!s.lastLogin) return 'nunca'; const d = Math.floor((Date.now() - new Date(s.lastLogin).getTime()) / 86400000); return d === 0 ? 'hoy' : d + 'd'; };
  box.innerHTML = list.length ? list.map(s => `
    <div class="bg-white rounded-2xl border border-gray-100 av2-shadow p-3 flex items-center gap-3">
      ${_av2Avatar(s.id, s.name || s.email, 'w-9 h-9 text-sm')}
      <div class="flex-1 min-w-0">
        <div class="font-bold text-gray-800 text-sm truncate">${escHtml(s.name || '—')}</div>
        <div class="text-xs text-gray-400 truncate">${escHtml(s.email || '')}</div>
      </div>
      <div class="hidden sm:flex flex-col items-end gap-1">${statusChip(s)}<span class="text-[11px] text-gray-400">último: ${days(s)}</span></div>
      <button onclick="openStudentProgress('${s.id}','${(s.name || '').replace(/'/g, "\\'").replace(/</g, '')}')" class="text-xs font-semibold px-3 py-1.5 rounded-xl bg-cyan-50 text-cyan-700 hover:bg-cyan-100 border border-cyan-200 transition-colors shrink-0">Ver ficha</button>
    </div>`).join('') : '<div class="text-center py-12 text-gray-400 text-sm">Sin resultados con este filtro.</div>';
  const pager = document.getElementById('av2-pager');
  if (pager) {
    if (full.length <= AV2_PAGE_SIZE) { pager.innerHTML = `<span class="text-xs text-gray-400">${full.length} alumno${full.length !== 1 ? 's' : ''}</span>`; }
    else {
      const from = _av2Page * AV2_PAGE_SIZE + 1, to = Math.min(full.length, (_av2Page + 1) * AV2_PAGE_SIZE);
      pager.innerHTML = `
        <span class="text-xs text-gray-400">${from}–${to} de ${full.length}</span>
        <div class="flex gap-2">
          <button onclick="_av2PageMove(-1)" ${_av2Page === 0 ? 'disabled' : ''} class="text-xs font-semibold px-3 py-1.5 rounded-xl border ${_av2Page === 0 ? 'text-gray-300 border-gray-100' : 'text-gray-600 border-gray-200 hover:border-swe-blue'}">← Anterior</button>
          <button onclick="_av2PageMove(1)" ${_av2Page >= pages - 1 ? 'disabled' : ''} class="text-xs font-semibold px-3 py-1.5 rounded-xl border ${_av2Page >= pages - 1 ? 'text-gray-300 border-gray-100' : 'text-gray-600 border-gray-200 hover:border-swe-blue'}">Siguiente →</button>
        </div>`;
    }
  }
}
function _av2PageMove(d) { _av2Page += d; _av2PaintUsers(); const el = document.getElementById('av2-content'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
async function av2AddStudent() {
  const val = id => (document.getElementById(id)?.value || '').trim();
  const name = val('av2-s-name'), email = val('av2-s-email').toLowerCase(), password = val('av2-s-password');
  if (!name || !email || !password) { showToast('Nombre, correo y contraseña son obligatorios', 'error'); return; }
  if (password.length < 6) { showToast('La contraseña debe tener al menos 6 caracteres', 'error'); return; }
  const btn = document.getElementById('av2-s-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Guardando…'; }
  const result = await adminOps('create_student', { name, email, studentPassword: password, status: val('av2-s-status') || 'active', price: parseInt(val('av2-s-price') || '0') || 0, paymentMethod: val('av2-s-paymethod') || 'manual' });
  if (btn) { btn.disabled = false; btn.textContent = '+ Agregar alumno'; }
  if (result.error) { showToast('Error: ' + result.error, 'error'); return; }
  showToast('✅ Alumno "' + name + '" agregado', 'success');
  _cachedStudents = null;
  renderAv2Users();
}

// ── Encabezado de sección reutilizable ──
function _av2Head(title, sub) {
  return `<div class="mb-5"><h1 class="text-xl sm:text-2xl font-extrabold text-gray-900 tracking-tight">${title}</h1>${sub ? `<p class="text-sm text-gray-400 mt-1">${sub}</p>` : ''}</div>`;
}
function _av2Note(txt) {
  return `<div class="mt-4 flex items-start gap-2 text-xs text-gray-500 bg-gray-50 border border-gray-100 rounded-xl p-3"><span>ℹ️</span><span>${txt}</span></div>`;
}

// ═══ GRUPOS ═══ editables (metadatos en config: nivel, hora, Zoom, descripción)
let _av2GroupsMeta = {};
async function renderAv2Grupos() {
  const c = document.getElementById('av2-content'); if (!c) return;
  c.innerHTML = '<div class="text-center py-16 text-gray-400 text-sm">⏳ Cargando…</div>';
  const students = await getStudents();
  if (_lastStudentsError) { c.innerHTML = '<div class="text-center py-16 text-sm text-red-500">No se pudieron cargar los datos.</div>'; return; }
  const cfg = await _av2RawConfig();
  _av2GroupsMeta = cfg.groups_meta || {};
  const esc = (typeof escHtml === 'function') ? escHtml : (x => String(x == null ? '' : x));
  const isActive = s => s.status === 'active' || s.status === 'manual' || (!s.status && s.active);
  const names = (typeof GRUPOS !== 'undefined' ? GRUPOS.slice() : []);
  const groups = names.map(g => ({ name: g, list: students.filter(s => s.grupo === g) }));
  groups.push({ name: 'Sin grupo', list: students.filter(s => !s.grupo), none: true });
  const inp = (gi, field, ph, val) => `<input id="grp-${gi}-${field}" placeholder="${ph}" value="${esc(val || '').replace(/"/g, '&quot;')}" class="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs" />`;
  const cards = groups.map((g, gi) => {
    const act = g.list.filter(isActive).length;
    const meta = _av2GroupsMeta[g.name] || {};
    const color = g.none ? '#94a3b8' : '#006AA7';
    const editable = !g.none;
    return `<div class="bg-white rounded-2xl border border-gray-100 av2-shadow p-4 sm:p-5">
      <div class="flex items-center justify-between mb-3">
        <div class="flex items-center gap-2.5"><div class="w-9 h-9 rounded-xl flex items-center justify-center text-white font-bold text-sm" style="background:${color}">${g.none ? '∅' : (g.name.match(/\\d+/) || ['·'])[0]}</div><div><div class="font-bold text-gray-800 text-sm">${esc(g.name)}</div>${meta.hora || meta.level ? `<div class="text-[11px] text-gray-400">${esc(meta.level || '')}${meta.level && meta.hora ? ' · ' : ''}${esc(meta.hora || '')}</div>` : ''}</div></div>
        <span class="text-xs font-semibold text-gray-400">${g.list.length}</span>
      </div>
      <div class="flex gap-2 mb-3 text-xs"><span class="px-2 py-0.5 rounded-full bg-green-50 text-green-700 font-semibold">${act} activos</span><span class="px-2 py-0.5 rounded-full bg-gray-50 text-gray-500 font-semibold">${g.list.length - act} inactivos</span>${meta.zoom ? `<a href="${esc(meta.zoom)}" target="_blank" class="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-semibold hover:bg-blue-100">🔗 Zoom</a>` : ''}</div>
      ${editable ? `<div class="grid grid-cols-2 gap-2 mb-2">${inp(gi, 'level', 'Nivel (ej. SFI B)', meta.level)}${inp(gi, 'hora', 'Hora (ej. Lun 18:00)', meta.hora)}</div>
        ${inp(gi, 'zoom', 'Link de Zoom (opcional)', meta.zoom)}
        <textarea id="grp-${gi}-desc" placeholder="Descripción (opcional)" rows="2" class="w-full mt-2 px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs">${esc(meta.desc || '')}</textarea>
        <button onclick="av2SaveGroup(${gi}, '${g.name.replace(/'/g, "\\'")}')" class="mt-2 w-full py-1.5 rounded-lg bg-swe-blue text-white text-xs font-bold hover:bg-swe-dark transition-colors">Guardar</button>` : ''}
      <div class="space-y-1 max-h-40 overflow-y-auto -mx-1 mt-2 border-t border-gray-50 pt-2">
        ${g.list.slice(0, 30).map(s => `<button onclick="openStudentProgress('${s.id}','${(s.name || '').replace(/'/g, "\\'").replace(/</g, '')}')" class="w-full flex items-center gap-2 text-left px-2 py-1.5 rounded-lg hover:bg-gray-50 text-sm"><span class="w-6 h-6 rounded-full bg-swe-blue/10 text-swe-blue flex items-center justify-center text-[10px] font-bold shrink-0">${((s.name || s.email || '?')[0] || '?').toUpperCase()}</span><span class="flex-1 truncate text-gray-700">${esc(s.name || s.email || '—')}</span><span class="text-gray-300">›</span></button>`).join('') || '<div class="text-xs text-gray-400 px-2 py-2">Sin alumnos.</div>'}
      </div>
    </div>`;
  }).join('');
  c.innerHTML = _av2Head('Grupos', 'Clases y cohortes — nivel, horario y link de Zoom') +
    `<div class="grid sm:grid-cols-2 gap-4">${cards}</div>` +
    _av2Note('La <b>pertenencia</b> a un grupo se asigna en la ficha de cada alumno. Aquí editas los <b>datos del grupo</b> (nivel, hora, Zoom, descripción), guardados de forma segura sin migración.');
}
async function av2SaveGroup(gi, name) {
  const g = id => (document.getElementById('grp-' + gi + '-' + id)?.value || '').trim();
  const meta = Object.assign({}, _av2GroupsMeta);
  meta[name] = { level: g('level'), hora: g('hora'), zoom: g('zoom'), desc: g('desc') };
  const r = await _av2SaveRawConfig({ groups_meta: meta });
  if (r && r.error) { showToast('Error al guardar: ' + r.error, 'error'); return; }
  _av2GroupsMeta = meta;
  showToast('✅ Grupo "' + name + '" actualizado', 'success');
  renderAv2Grupos();
}

// ═══ PRODUCTOS Y PLANES ═══ (reutiliza la config de Stripe + desglose por precio)
async function renderAv2Productos() {
  const c = document.getElementById('av2-content'); if (!c) return;
  c.innerHTML = '<div class="text-center py-16 text-gray-400 text-sm">⏳ Cargando…</div>';
  const students = await getStudents();
  let cfg = {}; try { cfg = await getStripeConfig(); } catch (e) {}
  const price = cfg.priceNew || cfg.priceLegacy || 339;
  const isActive = s => s.status === 'active' || s.status === 'manual' || (!s.status && s.active);
  const active = (students || []).filter(isActive);
  const esc = (typeof escHtml === 'function') ? escHtml : (x => String(x == null ? '' : x));
  const dt = (d) => d ? _spDate(Date.parse(d)) : '—';
  // Desglose por precio real (clicable → alumnos que pagan ese precio)
  const byPrice = {};
  active.forEach(s => { const p = s.price || price; (byPrice[p] = byPrice[p] || []).push(s); });
  const palette = ['#006AA7', '#7c3aed', '#059669', '#ea580c', '#db2777', '#0891b2'];
  const rows = Object.keys(byPrice).map(Number).sort((a, b) => a - b).map((p, i) => {
    const list = byPrice[p]; const n = list.length; const col = palette[i % palette.length];
    const members = list.map(s => `<div class="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-gray-50 text-sm">
        ${_av2Avatar(s.id, s.name || s.email, 'w-6 h-6 text-[10px]')}
        <button onclick="openStudentProgress('${s.id}','${(s.name || '').replace(/'/g, "\\'").replace(/</g, '')}')" class="flex-1 min-w-0 text-left truncate text-gray-700 hover:text-swe-blue">${esc(s.name || s.email || '—')}</button>
        <span class="text-[11px] text-gray-400 shrink-0">📅 ${dt(s.nextPaymentDate)}</span>
        <span class="text-[11px] text-gray-300 shrink-0 hidden sm:inline">✅ ${dt(s.lastPaymentDate)}</span>
      </div>`).join('');
    return `<div class="border border-gray-100 rounded-xl overflow-hidden">
      <button onclick="const b=this.nextElementSibling;b.classList.toggle('hidden');this.querySelector('.av2-caret').textContent=b.classList.contains('hidden')?'▸':'▾'" class="w-full flex items-center justify-between gap-2 p-3 hover:bg-gray-50 transition-colors">
        <span class="flex items-center gap-2"><span class="w-2.5 h-2.5 rounded-full" style="background:${col}"></span><span class="text-sm font-bold text-gray-800">${p} SEK<span class="text-gray-400 font-normal">/mes</span></span><span class="text-xs text-gray-400">× ${n} alumno${n !== 1 ? 's' : ''}</span></span>
        <span class="flex items-center gap-2"><b class="text-sm text-gray-900">${_av2Sek(n * p)}</b><span class="av2-caret text-gray-400">▸</span></span>
      </button>
      <div class="hidden border-t border-gray-50 p-2 bg-gray-50/50 space-y-0.5 max-h-64 overflow-y-auto">${members}</div>
    </div>`;
  }).join('') || '<div class="text-sm text-gray-400 py-3">Sin alumnos activos.</div>';
  const link = cfg.link || '';
  c.innerHTML = _av2Head('Productos y planes', 'Suscripción y precios · toca un precio para ver quién lo paga') + `
    <div class="grid lg:grid-cols-2 gap-4 items-start">
      <div class="bg-white rounded-2xl border border-gray-100 av2-shadow p-5">
        <div class="flex items-center justify-between mb-1"><div class="text-sm font-bold text-gray-800">Plan actual</div><span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-green-50 text-green-700">ACTIVO</span></div>
        <div class="text-[32px] font-extrabold text-gray-900 leading-none mt-2">${price} <span class="text-base font-medium text-gray-400">SEK/mes</span></div>
        <div class="text-xs text-gray-400 mt-1">Acceso completo a la plataforma SFI (A–D)</div>
        ${link ? `<div class="mt-4 text-xs"><span class="text-gray-400">🔗 Link de pago:</span> <a href="${link}" target="_blank" class="text-swe-blue font-semibold break-all hover:underline">${link}</a></div>` : ''}
      </div>
      <div class="bg-white rounded-2xl border border-gray-100 av2-shadow p-5">
        <div class="text-sm font-bold text-gray-800 mb-3">💵 Ingresos por precio (activos)</div>
        <div class="space-y-2">${rows}</div>
      </div>
    </div>` +
    _av2Note('Precios y link se editan en <b>Ajustes</b>. Crear múltiples productos con su propio Price ID llegará con la migración (tabla <b>products</b>).');
}

// ═══ CONTENIDO ═══ (inventario real desde el contenido cargado)
async function renderAv2Contenido() {
  const c = document.getElementById('av2-content'); if (!c) return;
  const mi = (typeof moduleItems === 'function') ? moduleItems : () => [];
  const lv = (typeof SFI_LEVELS !== 'undefined') ? SFI_LEVELS : ['A', 'B', 'C', 'D'];
  const byLevel = (key) => lv.map(l => mi(key).filter(it => it.level === l).length);
  const skillTotal = (kind) => lv.map(l => { try { const p = skillProgress(kind, l); return p.total; } catch (e) { return 0; } });
  const medbN = (typeof _medbActive === 'function') ? _medbActive().length : 0;
  const rows = [
    { icon: '📖', label: 'Teoría', per: byLevel('theory') },
    { icon: '📐', label: 'Gramática', per: byLevel('grammar') },
    { icon: '📗', label: 'Läsa (lectura)', per: skillTotal('reading') },
    { icon: '✍️', label: 'Skriva (escritura)', per: skillTotal('writing') },
    { icon: '🎧', label: 'Hörförståelse', per: byLevel('listening') },
    { icon: '🗣️', label: 'Tala', per: byLevel('tala') },
    { icon: '📚', label: 'Vokabulär', per: byLevel('vocabulary') }
  ];
  const total = (arr) => arr.reduce((a, b) => a + b, 0);
  const grand = rows.reduce((a, r) => a + total(r.per), 0) + medbN;
  const head = `<div class="grid grid-cols-6 gap-2 px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-gray-400"><div class="col-span-2">Módulo</div>${lv.map(l => `<div class="text-center">SFI ${l}</div>`).join('')}</div>`;
  const body = rows.map(r => `<div class="grid grid-cols-6 gap-2 px-3 py-2.5 items-center bg-white rounded-xl border border-gray-50 text-sm">
      <div class="col-span-2 flex items-center gap-2"><span>${r.icon}</span><span class="font-semibold text-gray-700">${r.label}</span><span class="text-[11px] text-gray-300">(${total(r.per)})</span></div>
      ${r.per.map(n => `<div class="text-center ${n ? 'text-gray-700 font-semibold' : 'text-gray-300'}">${n || '·'}</div>`).join('')}
    </div>`).join('');
  c.innerHTML = _av2Head('Contenido', grand + ' ejercicios activos en la plataforma') +
    `<div class="bg-white rounded-2xl border border-gray-100 av2-shadow p-3 sm:p-4">${head}<div class="space-y-1.5">${body}</div>
      <div class="grid grid-cols-6 gap-2 px-3 pt-3 mt-2 border-t border-gray-100 text-sm"><div class="col-span-2 font-bold text-gray-800">Total por nivel</div>${lv.map((l, i) => `<div class="text-center font-bold text-swe-blue">${rows.reduce((a, r) => a + r.per[i], 0)}</div>`).join('')}</div>
    </div>
    <div class="grid sm:grid-cols-2 gap-4 mt-4">
      <div class="bg-white rounded-2xl border border-gray-100 av2-shadow p-4 flex items-center gap-3"><span class="text-2xl">🏛️</span><div><div class="font-bold text-gray-800 text-sm">Medborgarskap</div><div class="text-xs text-gray-400">${medbN} módulos activos</div></div></div>
      <div class="bg-white rounded-2xl border border-gray-100 av2-shadow p-4 flex items-center gap-3"><span class="text-2xl">🏆</span><div><div class="font-bold text-gray-800 text-sm">Exámenes finales</div><div class="text-xs text-gray-400">${lv.length} niveles (SFI ${lv.join(', ')})</div></div></div>
    </div>` +
    _av2Note('Inventario en vivo del contenido cargado. Editar contenido se hace hoy en el <b>panel clásico</b> (pestañas por módulo). El editor visual dentro de este panel llegará en una fase posterior.');
}

// ═══ RESEÑAS ═══ (aprobar / ocultar / eliminar — reutiliza acciones existentes)
let _av2Reviews = [];
async function renderAv2Resenas() {
  const c = document.getElementById('av2-content'); if (!c) return;
  c.innerHTML = '<div class="text-center py-16 text-gray-400 text-sm">⏳ Cargando reseñas…</div>';
  const result = await adminOps('list_reviews');
  if (result.error) { c.innerHTML = '<div class="text-center py-16 text-sm text-red-500">No se pudieron cargar las reseñas.</div>'; return; }
  _av2Reviews = result.reviews || [];
  _av2PaintResenas();
}
let _av2RevFilter = 'pending';
function _av2SetRevFilter(f) { _av2RevFilter = f; _av2PaintResenas(); }
function _av2PaintResenas() {
  const c = document.getElementById('av2-content'); if (!c) return;
  const esc = (typeof escHtml === 'function') ? escHtml : (x => String(x == null ? '' : x));
  const r = _av2Reviews;
  const pend = r.filter(x => x.status === 'pending').length, appr = r.filter(x => x.status === 'approved').length, hid = r.filter(x => x.status === 'hidden').length;
  const stars = n => '★★★★★☆☆☆☆☆'.slice(5 - (Number(n) || 0), 10 - (Number(n) || 0));
  const chips = [['pending', '⏳ Pendientes', pend], ['approved', '✔ Publicadas', appr], ['hidden', '🚫 Ocultas', hid], ['all', 'Todas', r.length]];
  const list = _av2RevFilter === 'all' ? r : r.filter(x => x.status === _av2RevFilter);
  const cards = list.map(rv => {
    const badge = rv.status === 'approved' ? '<span class="text-emerald-600 font-semibold">✔ Publicada</span>' : rv.status === 'hidden' ? '<span class="text-gray-400">🚫 Oculta</span>' : '<span class="text-amber-600 font-semibold">⏳ Pendiente</span>';
    return `<div class="bg-white rounded-2xl p-4 border border-gray-100 av2-shadow">
      <div class="flex items-start justify-between gap-2 mb-2">
        <div><div class="font-bold text-gray-800 text-sm">${esc(rv.name || '—')}</div><div class="text-amber-400 text-sm">${stars(rv.rating)}</div></div>
        <div class="text-[11px]">${badge}</div>
      </div>
      <p class="text-gray-700 text-sm mb-2">${esc(rv.comment || '')}</p>
      <div class="flex gap-2 flex-wrap">
        ${rv.status !== 'approved' ? `<button onclick="av2ModReview('${rv.id}','approved')" class="py-1.5 px-3 rounded-xl text-xs font-semibold bg-emerald-50 text-emerald-600 border border-emerald-200 hover:bg-emerald-100">✔ Aprobar</button>` : ''}
        ${rv.status !== 'hidden' ? `<button onclick="av2ModReview('${rv.id}','hidden')" class="py-1.5 px-3 rounded-xl text-xs font-semibold bg-gray-50 text-gray-500 border border-gray-200 hover:bg-gray-100">🚫 Ocultar</button>` : ''}
        <button onclick="av2DelReview('${rv.id}')" class="py-1.5 px-3 rounded-xl text-xs font-semibold bg-gray-50 text-gray-400 hover:text-red-500 border border-gray-200">🗑️</button>
      </div>
    </div>`;
  }).join('') || '<div class="text-center py-12 text-gray-400 text-sm">Sin reseñas en esta vista.</div>';
  c.innerHTML = _av2Head('Reseñas', 'Aprueba las reseñas de tus alumnos para mostrarlas en la landing') +
    `<div class="flex flex-wrap gap-1.5 mb-4">${chips.map(ch => `<button onclick="_av2SetRevFilter('${ch[0]}')" class="text-xs font-semibold px-3 py-1.5 rounded-full border ${_av2RevFilter === ch[0] ? 'bg-swe-blue text-white border-swe-blue' : 'bg-white text-gray-600 border-gray-200 hover:border-swe-blue'}">${ch[1]} (${ch[2]})</button>`).join('')}</div>
     <div class="space-y-2">${cards}</div>`;
}
async function av2ModReview(id, status) {
  const result = await adminOps('moderate_review', { id, status });
  if (result.error) { showToast('Error: ' + result.error, 'error'); return; }
  const rv = _av2Reviews.find(x => x.id === id); if (rv) rv.status = status;
  _av2PaintResenas();
  showToast(status === 'approved' ? '✔ Reseña publicada' : 'Reseña actualizada', 'success');
}
async function av2DelReview(id) {
  if (!confirm('¿Eliminar esta reseña? No se puede deshacer.')) return;
  const result = await adminOps('delete_review', { id });
  if (result.error) { showToast('Error: ' + result.error, 'error'); return; }
  _av2Reviews = _av2Reviews.filter(x => x.id !== id);
  _av2PaintResenas();
  showToast('Reseña eliminada', 'info');
}

// ═══ NOTIFICACIONES (CMS) ═══ — crear/editar/preview/activar avisos (vía config, sin migración)
let _av2Notis = { drafts: [], active: null };
let _av2Editing = null; // id del borrador en edición (o null = nuevo)
const REV_REQ_DEFAULT = {
  emoji: '💛',
  title: '💛 ¡Tu opinión cuenta!',
  body: '¡Hola, [nombre]!\nMe encantaría conocer tu experiencia aprendiendo sueco conmigo.\nTu opinión me ayuda a seguir mejorando y también puede inspirar a otras personas que quieren aprender sueco.\nSi tienes un minuto, me encantaría que compartieras tu experiencia.\n¡Muchas gracias por formar parte de nuestra comunidad!\nUn abrazo,\nSophie 🇸🇪',
  action_label: 'Dejar mi reseña',
  action_url: '/resenas'
};
let _revTpl = null, _revSeg = 'active', _revGroup = '', _revUser = '', _revUsers = [], _revGroups = [], _revCount = null;
async function renderAv2Notis() {
  const c = document.getElementById('av2-content'); if (!c) return;
  c.innerHTML = '<div class="text-center py-16 text-gray-400 text-sm">⏳ Cargando…</div>';
  const cfg = await _av2RawConfig();
  _av2Notis = { drafts: Array.isArray(cfg.announce_drafts) ? cfg.announce_drafts : [], active: cfg.announce_active || null };
  _av2Editing = null;
  _revTpl = Object.assign({}, REV_REQ_DEFAULT, cfg.review_req_template || {});
  _revCount = null;
  try {
    const rs = await adminOps('list_students');
    _revUsers = (rs && rs.students) || [];
    const gm = cfg.groups_meta || {};
    const gids = Array.from(new Set(_revUsers.map(s => s.group_id).filter(Boolean)));
    _revGroups = gids.map(id => ({ id, name: (gm[id] && gm[id].name) || ('Grupo ' + String(id).slice(0, 4)) }));
  } catch (e) { _revUsers = []; _revGroups = []; }
  _av2PaintNotis();
}
function _av2NotiForm() {
  const ed = _av2Editing ? _av2Notis.drafts.find(d => d.id === _av2Editing) : null;
  return { emoji: ed ? ed.emoji : '🎉', title: ed ? ed.title : '', body: ed ? ed.body : '' };
}
function _av2PaintNotis() {
  const c = document.getElementById('av2-content'); if (!c) return;
  const esc = (typeof escHtml === 'function') ? escHtml : (x => String(x == null ? '' : x));
  const f = _av2NotiForm();
  const act = _av2Notis.active;
  const autos = [
    { icon: '📊', t: 'Prueba de nivel disponible', d: 'Cuando pasa una semana y puede repetir la prueba.' },
    { icon: '🎉', t: 'Logro / medalla desbloqueada', d: 'Al aprobar un examen o completar un hito.' },
    { icon: '⏰', t: 'Recordatorio de racha', d: 'Para mantener el hábito de estudio diario.' }
  ];
  const draftCard = d => `<div class="flex items-center gap-3 bg-white border border-gray-100 rounded-xl p-3">
      <span class="text-xl">${esc(d.emoji || '🎉')}</span>
      <div class="flex-1 min-w-0"><div class="font-semibold text-gray-800 text-sm truncate">${esc(d.title || '(sin título)')}</div><div class="text-xs text-gray-400 truncate">${esc(d.body || '')}</div></div>
      <div class="flex gap-1.5 shrink-0">
        <button onclick="av2EditDraft('${d.id}')" class="text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-gray-50 text-gray-600 border border-gray-200 hover:bg-gray-100">Editar</button>
        <button onclick="av2ActivateDraft('${d.id}')" class="text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-green-50 text-green-700 border border-green-200 hover:bg-green-100">Enviar</button>
        <button onclick="av2DeleteDraft('${d.id}')" class="text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-gray-50 text-gray-400 border border-gray-200 hover:text-red-500">🗑️</button>
      </div>
    </div>`;
  c.innerHTML = _av2Head('Notificaciones', 'Crea, previsualiza y envía avisos a tus alumnos') + `
    ${act ? `<div class="bg-green-50 border border-green-200 rounded-2xl p-4 mb-4 flex items-center gap-3">
      <span class="text-xl">${esc(act.emoji || '🎉')}</span>
      <div class="flex-1 min-w-0"><div class="text-xs font-bold text-green-700 uppercase tracking-wide">Aviso activo (se muestra 1 vez por alumno)</div><div class="font-semibold text-gray-800 text-sm">${esc(act.title || '')}</div><div class="text-xs text-gray-500">${esc(act.body || '')}</div></div>
      <button onclick="av2DeactivateAnn()" class="text-xs font-semibold px-3 py-1.5 rounded-xl bg-white text-gray-600 border border-gray-200 hover:bg-gray-50 shrink-0">Desactivar</button>
    </div>` : ''}

    <div class="grid lg:grid-cols-2 gap-4 mb-4">
      <!-- Composer -->
      <div class="bg-white rounded-2xl border border-gray-100 av2-shadow p-5">
        <div class="text-sm font-bold text-gray-800 mb-3">${_av2Editing ? 'Editar aviso' : 'Nuevo aviso'}</div>
        <div class="flex gap-2 mb-2">
          <input id="nt-emoji" oninput="_av2NotiLive()" value="${esc(f.emoji)}" maxlength="2" class="w-14 px-3 py-2 rounded-xl border border-gray-200 text-center text-lg" />
          <input id="nt-title" oninput="_av2NotiLive()" value="${esc(f.title).replace(/"/g, '&quot;')}" placeholder="Título del aviso" class="flex-1 px-3 py-2 rounded-xl border border-gray-200 text-sm" />
        </div>
        <textarea id="nt-body" oninput="_av2NotiLive()" placeholder="Mensaje para los alumnos…" rows="4" class="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm">${esc(f.body)}</textarea>
        <div class="flex gap-2 mt-3">
          <button onclick="av2SaveDraft()" class="flex-1 py-2.5 rounded-xl bg-swe-blue text-white font-bold text-sm hover:bg-swe-dark transition-colors">💾 Guardar borrador</button>
          ${_av2Editing ? `<button onclick="av2NewDraft()" class="px-3 py-2.5 rounded-xl bg-gray-50 text-gray-500 border border-gray-200 text-sm">Nuevo</button>` : ''}
        </div>
      </div>
      <!-- Preview en vivo -->
      <div class="bg-gradient-to-br from-slate-50 to-slate-100 rounded-2xl border border-gray-100 p-5 flex flex-col items-center justify-center">
        <div class="text-[11px] font-bold text-gray-400 uppercase tracking-wide mb-3">Vista previa</div>
        <div class="bg-white w-full max-w-[240px] rounded-2xl shadow-lg p-5 text-center">
          <div id="nt-pv-emoji" class="text-4xl mb-2">${esc(f.emoji)}</div>
          <div id="nt-pv-title" class="text-base font-black text-gray-900 mb-1">${esc(f.title) || 'Título del aviso'}</div>
          <div id="nt-pv-body" class="text-xs text-gray-500 mb-4 leading-relaxed">${esc(f.body) || 'Aquí verá tu mensaje el alumno.'}</div>
          <div class="w-full py-2 rounded-lg bg-swe-blue text-white text-xs font-bold">Entendido</div>
        </div>
      </div>
    </div>

    <div class="bg-white rounded-2xl border border-gray-100 av2-shadow p-5 mb-4">
      <div class="text-sm font-bold text-gray-800 mb-3">Borradores guardados</div>
      <div class="space-y-2">${_av2Notis.drafts.length ? _av2Notis.drafts.map(draftCard).join('') : '<div class="text-sm text-gray-400 py-2">Aún no hay borradores. Crea uno arriba.</div>'}</div>
    </div>

    ${_revReqCardHtml()}

    <div class="bg-white rounded-2xl border border-gray-100 av2-shadow p-5">
      <div class="text-sm font-bold text-gray-800 mb-3">Automáticas (activas hoy)</div>
      <div class="space-y-2">${autos.map(a => `<div class="flex items-start gap-3 p-2.5 rounded-xl bg-gray-50"><span class="text-lg">${a.icon}</span><div><div class="font-semibold text-gray-700 text-sm">${a.t}</div><div class="text-xs text-gray-400">${a.d}</div></div></div>`).join('')}</div>
    </div>` +
    _av2Note('El aviso se muestra como un modal, <b>una sola vez por alumno</b>, al entrar a la plataforma. Guarda un borrador hoy y pulsa <b>Enviar</b> cuando quieras activarlo. Envío por grupo/segmento llegará con la migración.');
}
// ── Solicitar reseñas (admin) ──
const _REV_SEGS = [['active','Todos los activos'],['noreview','Sin reseña aún'],['new','Nuevos (14 días)'],['group','Un grupo'],['user','Un alumno']];
function _revTarget() {
  if (_revSeg === 'group') return { target_type: 'group', target_id: _revGroup };
  if (_revSeg === 'user') return { target_type: 'user', target_id: _revUser };
  return { target_type: _revSeg, target_id: null };
}
function _revReqCardHtml() {
  const esc = (typeof escHtml === 'function') ? escHtml : (x => String(x == null ? '' : x));
  const t = _revTpl || REV_REQ_DEFAULT;
  const segSel = _REV_SEGS.map(s => `<option value="${s[0]}" ${_revSeg===s[0]?'selected':''}>${s[1]}</option>`).join('');
  const grpSel = _revGroups.map(g => `<option value="${esc(g.id)}" ${_revGroup===g.id?'selected':''}>${esc(g.name)}</option>`).join('');
  const usrSel = _revUsers.map(u => `<option value="${esc(u.id)}" ${_revUser===u.id?'selected':''}>${esc(u.name||u.email||u.id)}</option>`).join('');
  const needPick = (_revSeg==='group' && !_revGroup) || (_revSeg==='user' && !_revUser);
  const countTxt = _revCount===null ? 'Ver destinatarios' : (_revCount + ' destinatario' + (_revCount===1?'':'s'));
  const pvBody = esc(t.body).replace(/\[nombre\]/g, 'Alumno').replace(/\n/g,'<br>');
  return `<div class="bg-white rounded-2xl border border-gray-100 av2-shadow p-5 mb-4">
    <div class="text-sm font-bold text-gray-800 mb-1">💛 Solicitar reseñas <span class="text-gray-400 font-normal">· Be om recensioner</span></div>
    <div class="text-xs text-gray-400 mb-4">Envía una notificación dentro de la plataforma con un botón para dejar reseña.</div>
    <div class="grid lg:grid-cols-2 gap-4">
      <div>
        <label class="block text-xs font-bold text-gray-500 mb-1">Destinatarios</label>
        <select onchange="revSeg(this.value)" class="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm mb-2">${segSel}</select>
        ${_revSeg==='group' ? `<select onchange="revGroup(this.value)" class="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm mb-2"><option value="">— elige grupo —</option>${grpSel}</select>` : ''}
        ${_revSeg==='user' ? `<select onchange="revUser(this.value)" class="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm mb-2"><option value="">— elige alumno —</option>${usrSel}</select>` : ''}
        <button onclick="revCount()" ${needPick?'disabled style=\"opacity:.5\"':''} class="text-xs font-semibold px-3 py-2 rounded-lg bg-gray-50 text-gray-600 border border-gray-200 hover:bg-gray-100">👥 ${countTxt}</button>

        <label class="block text-xs font-bold text-gray-500 mb-1 mt-4">Plantilla (editable)</label>
        <div class="flex gap-2 mb-2">
          <input id="rr-emoji" oninput="revLive()" value="${esc(t.emoji)}" maxlength="2" class="w-14 px-3 py-2 rounded-xl border border-gray-200 text-center text-lg" />
          <input id="rr-title" oninput="revLive()" value="${esc(t.title).replace(/"/g,'&quot;')}" placeholder="Asunto" class="flex-1 px-3 py-2 rounded-xl border border-gray-200 text-sm" />
        </div>
        <textarea id="rr-body" oninput="revLive()" rows="6" class="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm mb-2">${esc(t.body)}</textarea>
        <div class="flex gap-2 mb-2">
          <input id="rr-label" oninput="revLive()" value="${esc(t.action_label).replace(/"/g,'&quot;')}" placeholder="Texto del botón" class="flex-1 px-3 py-2 rounded-xl border border-gray-200 text-sm" />
          <input id="rr-url" oninput="revLive()" value="${esc(t.action_url).replace(/"/g,'&quot;')}" placeholder="/resenas" class="w-32 px-3 py-2 rounded-xl border border-gray-200 text-sm" />
        </div>
        <div class="flex gap-2">
          <button onclick="revSaveTpl()" class="text-xs font-semibold px-3 py-2 rounded-lg bg-gray-50 text-gray-600 border border-gray-200 hover:bg-gray-100">💾 Guardar plantilla</button>
          <button onclick="revSend()" ${needPick?'disabled style=\"opacity:.5\"':''} class="flex-1 py-2 rounded-lg bg-swe-blue text-white font-bold text-sm hover:bg-swe-dark">Enviar solicitud</button>
        </div>
      </div>
      <div class="bg-gradient-to-br from-slate-50 to-slate-100 rounded-2xl border border-gray-100 p-5 flex flex-col items-center justify-center">
        <div class="text-[11px] font-bold text-gray-400 uppercase tracking-wide mb-3">Vista previa</div>
        <div class="bg-white w-full max-w-[260px] rounded-2xl shadow-lg p-5 text-center relative">
          <div class="absolute top-2 right-3 text-gray-300 text-lg">✕</div>
          <div id="rr-pv-emoji" class="text-4xl mb-2">${esc(t.emoji)}</div>
          <div id="rr-pv-title" class="text-base font-black text-gray-900 mb-1">${esc(t.title)}</div>
          <div id="rr-pv-body" class="text-xs text-gray-500 mb-4 leading-relaxed text-left">${pvBody}</div>
          <div id="rr-pv-btn" class="w-full py-2 rounded-lg bg-swe-blue text-white text-xs font-bold">${esc(t.action_label)}</div>
          <div class="text-[11px] text-gray-400 mt-2">Quizás más tarde</div>
        </div>
      </div>
    </div>
  </div>`;
}
function revSeg(v){ _revSeg=v; _revCount=null; _av2PaintNotis(); }
function revGroup(v){ _revGroup=v; _revCount=null; }
function revUser(v){ _revUser=v; _revCount=null; }
function revLive(){
  const g=id=>(document.getElementById(id)?.value||'');
  _revTpl={ emoji:g('rr-emoji')||'💛', title:g('rr-title'), body:g('rr-body'), action_label:g('rr-label')||'Dejar mi reseña', action_url:g('rr-url')||'/resenas' };
  const set=(id,v)=>{const e=document.getElementById(id); if(e) e.innerHTML=v;};
  set('rr-pv-emoji',_revTpl.emoji); set('rr-pv-title',(typeof escHtml==='function'?escHtml:(x=>x))(_revTpl.title));
  set('rr-pv-body',(typeof escHtml==='function'?escHtml:(x=>x))(_revTpl.body).replace(/\[nombre\]/g,'Alumno').replace(/\n/g,'<br>'));
  set('rr-pv-btn',(typeof escHtml==='function'?escHtml:(x=>x))(_revTpl.action_label));
}
async function revCount(){
  const tg=_revTarget();
  const r=await adminOps('notif_recipients_count',{ target_type:tg.target_type, target_id:tg.target_id, type:'review_request' });
  _revCount=(r&&typeof r.count==='number')?r.count:0; _av2PaintNotis();
}
async function revSaveTpl(){
  revLive();
  const r=await _av2SaveRawConfig({ review_req_template:_revTpl });
  if(r&&!r.error) showToast('Plantilla guardada','success'); else showToast('No se pudo guardar','error');
}
async function revSend(){
  revLive();
  const tg=_revTarget();
  if((tg.target_type==='group'&&!tg.target_id)||(tg.target_type==='user'&&!tg.target_id)){ showToast('Elige el destinatario','error'); return; }
  const n = _revCount===null ? '' : (' a ' + _revCount + ' alumno' + (_revCount===1?'':'s'));
  if(!confirm('¿Enviar la solicitud de reseña'+n+'? Se mostrará dentro de la plataforma.')) return;
  const r=await adminOps('notif_send',{ type:'review_request', target_type:tg.target_type, target_id:tg.target_id, title:_revTpl.title, body:_revTpl.body, emoji:_revTpl.emoji, action_label:_revTpl.action_label, action_url:_revTpl.action_url, dismissible:true });
  if(r&&!r.error){ showToast('Solicitud enviada','success'); _revCount=null; _av2PaintNotis(); }
  else showToast('No se pudo enviar','error');
}

function _av2NotiLive() {
  const g = id => (document.getElementById(id)?.value || '');
  const set = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
  set('nt-pv-emoji', g('nt-emoji') || '🎉');
  set('nt-pv-title', g('nt-title') || 'Título del aviso');
  set('nt-pv-body', g('nt-body') || 'Aquí verá tu mensaje el alumno.');
}
function av2NewDraft() { _av2Editing = null; _av2PaintNotis(); }
function av2EditDraft(id) { _av2Editing = id; _av2PaintNotis(); }
async function av2SaveDraft() {
  const emoji = (document.getElementById('nt-emoji')?.value || '🎉').trim() || '🎉';
  const title = (document.getElementById('nt-title')?.value || '').trim();
  const body = (document.getElementById('nt-body')?.value || '').trim();
  if (!title && !body) { showToast('Escribe al menos un título o mensaje', 'error'); return; }
  const drafts = _av2Notis.drafts.slice();
  if (_av2Editing) {
    const i = drafts.findIndex(d => d.id === _av2Editing);
    if (i >= 0) drafts[i] = { ...drafts[i], emoji, title, body };
  } else {
    drafts.unshift({ id: Date.now().toString(36), emoji, title, body, created_at: new Date().toISOString() });
  }
  const r = await _av2SaveRawConfig({ announce_drafts: drafts });
  if (r && r.error) { showToast('Error al guardar: ' + r.error, 'error'); return; }
  _av2Notis.drafts = drafts; _av2Editing = null;
  showToast('💾 Borrador guardado', 'success');
  _av2PaintNotis();
}
async function av2DeleteDraft(id) {
  if (!confirm('¿Eliminar este borrador?')) return;
  const drafts = _av2Notis.drafts.filter(d => d.id !== id);
  const r = await _av2SaveRawConfig({ announce_drafts: drafts });
  if (r && r.error) { showToast('Error: ' + r.error, 'error'); return; }
  _av2Notis.drafts = drafts; if (_av2Editing === id) _av2Editing = null;
  _av2PaintNotis();
}
async function av2ActivateDraft(id) {
  const d = _av2Notis.drafts.find(x => x.id === id); if (!d) return;
  if (!confirm('¿Enviar este aviso? Todos los alumnos lo verán una vez al entrar.')) return;
  const active = { id: 'a' + Date.now().toString(36), emoji: d.emoji, title: d.title, body: d.body, active: true, activated_at: new Date().toISOString() };
  const r = await _av2SaveRawConfig({ announce_active: active });
  if (r && r.error) { showToast('Error: ' + r.error, 'error'); return; }
  _av2Notis.active = active;
  showToast('📢 Aviso activado — los alumnos lo verán al entrar', 'success');
  _av2PaintNotis();
}
async function av2DeactivateAnn() {
  const r = await _av2SaveRawConfig({ announce_active: null });
  if (r && r.error) { showToast('Error: ' + r.error, 'error'); return; }
  _av2Notis.active = null;
  showToast('Aviso desactivado', 'info');
  _av2PaintNotis();
}

// ═══ COBROS ═══ (pagos manuales/efectivo — reutiliza registerCashPayment/setNextPaymentDate)
async function renderAv2Cobros() {
  const c = document.getElementById('av2-content'); if (!c) return;
  c.innerHTML = '<div class="text-center py-16 text-gray-400 text-sm">⏳ Cargando…</div>';
  await getStudents();
  if (_lastStudentsError) { c.innerHTML = '<div class="text-center py-16 text-sm text-red-500">No se pudieron cargar los datos.</div>'; return; }
  const esc = (typeof escHtml === 'function') ? escHtml : (x => String(x == null ? '' : x));
  const manual = (_cachedStudents || []).filter(s => s.paymentMethod === 'manual' || s.status === 'manual');
  const vencidos = manual.filter(s => s.nextPaymentDate && (new Date(s.nextPaymentDate) - Date.now()) < 0).length;
  manual.sort((a, b) => (a.nextPaymentDate || '9999-12-31') < (b.nextPaymentDate || '9999-12-31') ? -1 : 1);
  const fmt = (typeof _fmtDate === 'function') ? _fmtDate : (d => d || '—');
  const cards = manual.map(s => {
    let badge = '<span class="text-gray-400 text-xs">Sin fecha</span>', border = 'border-gray-100';
    if (s.nextPaymentDate) {
      const days = Math.ceil((new Date(s.nextPaymentDate) - Date.now()) / 86400000);
      if (days < 0) { badge = `<span class="text-red-600 font-bold text-xs">🔴 Vencido hace ${-days}d</span>`; border = 'border-red-200'; }
      else if (days <= 5) { badge = `<span class="text-amber-600 font-bold text-xs">🟡 Cobra en ${days}d</span>`; border = 'border-amber-200'; }
      else { badge = `<span class="text-emerald-600 font-semibold text-xs">🟢 Cobra en ${days}d</span>`; border = 'border-emerald-200'; }
    }
    return `<div class="bg-white rounded-2xl p-4 border ${border} av2-shadow">
      <div class="flex items-start justify-between gap-2 mb-2"><div><div class="font-bold text-gray-800 text-sm">${esc(s.name || '—')}</div><div class="text-xs text-gray-400">${esc(s.email || '')}</div></div><div>${badge}</div></div>
      <div class="text-xs text-gray-500 mb-3">💵 Último: <b>${fmt(s.lastPaymentDate)}</b> · 📅 Próximo: <b>${fmt(s.nextPaymentDate)}</b></div>
      <div class="flex gap-2 flex-wrap items-center">
        <button onclick="av2RegisterCash('${s.id}')" class="py-1.5 px-3 rounded-xl text-xs font-semibold bg-emerald-50 text-emerald-600 border border-emerald-200 hover:bg-emerald-100">✅ Registrar pago (hoy)</button>
        <label class="text-xs text-gray-400">Próximo:</label>
        <input type="date" value="${s.nextPaymentDate || ''}" onchange="av2SetNextPay('${s.id}', this.value)" class="py-1 px-2 rounded-lg text-xs border border-gray-200 focus:outline-none focus:border-swe-blue" />
      </div>
    </div>`;
  }).join('') || '<div class="text-center py-12 text-gray-400 text-sm">No hay alumnos de pago manual/efectivo.</div>';
  c.innerHTML = _av2Head('Cobros', manual.length + ' de pago manual · 🔴 ' + vencidos + ' vencido' + (vencidos !== 1 ? 's' : '')) +
    `<div class="grid sm:grid-cols-2 gap-3">${cards}</div>`;
}
async function av2RegisterCash(id) {
  await registerCashPayment(id);
  if (_av2Section === 'cobros') renderAv2Cobros();
}
async function av2SetNextPay(id, val) {
  await setNextPaymentDate(id, val);
  if (_av2Section === 'cobros') renderAv2Cobros();
}

// ═══ ECOSISTEMA ═══ (servicios y arquitectura — solo nombres, nunca claves)
async function renderAv2Ecosistema() {
  const c = document.getElementById('av2-content'); if (!c) return;
  const svc = [
    { i: '🟢', n: 'Supabase', d: 'Auth, base de datos (PostgreSQL), storage y edge functions.' },
    { i: '💳', n: 'Stripe', d: 'Cobros y suscripciones (Payment Links + webhook).' },
    { i: '☁️', n: 'Cloudflare Pages', d: 'Hosting del sitio, deploy automático desde GitHub (main).' },
    { i: '🐙', n: 'GitHub', d: 'Código y control de versiones.' },
    { i: '✉️', n: 'Resend', d: 'Envío de correos (acceso, soporte).' },
    { i: '🔑', n: 'Google OAuth', d: 'Inicio de sesión con Google.' }
  ];
  const tables = ['students', 'user_progress', 'exam_progress', 'vocabulary_progress', 'tala_progress', 'medborgarskap_progress', 'nivel_resultados', 'reviews', 'config', 'avatars'];
  const envServer = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'RESEND_API_KEY', 'ADMIN_EMAILS', 'SUPPORT_EMAIL'];
  c.innerHTML = _av2Head('Ecosistema', 'Servicios y arquitectura de la plataforma') + `
    <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 mb-4">
      ${svc.map(s => `<div class="bg-white rounded-2xl border border-gray-100 av2-shadow p-4"><div class="flex items-center gap-2 mb-1"><span class="text-lg">${s.i}</span><span class="font-bold text-gray-800 text-sm">${s.n}</span></div><div class="text-xs text-gray-400 leading-snug">${s.d}</div></div>`).join('')}
    </div>
    <div class="grid lg:grid-cols-2 gap-4">
      <div class="bg-white rounded-2xl border border-gray-100 av2-shadow p-5">
        <div class="text-sm font-bold text-gray-800 mb-3">🗄️ Tablas principales</div>
        <div class="flex flex-wrap gap-1.5">${tables.map(t => `<span class="text-xs font-mono px-2 py-1 rounded-lg bg-gray-50 text-gray-600 border border-gray-100">${t}</span>`).join('')}</div>
      </div>
      <div class="bg-white rounded-2xl border border-gray-100 av2-shadow p-5">
        <div class="text-sm font-bold text-gray-800 mb-3">🔐 Variables de entorno <span class="text-[10px] font-normal text-gray-400">(solo nombres)</span></div>
        <div class="flex flex-wrap gap-1.5">${envServer.map(e => `<span class="text-xs font-mono px-2 py-1 rounded-lg bg-gray-50 text-gray-600 border border-gray-100">${e}</span>`).join('')}</div>
        <div class="text-[11px] text-gray-400 mt-3">⚠️ Nunca se muestran los valores. Las claves viven solo en la configuración de las funciones.</div>
      </div>
    </div>`;
}

// ═══ AJUSTES ═══
async function renderAv2Ajustes() {
  const c = document.getElementById('av2-content'); if (!c) return;
  let cfg = {}; try { cfg = await getStripeConfig(); } catch (e) {}
  const admins = (typeof ADMIN_EMAILS !== 'undefined') ? ADMIN_EMAILS : [];
  c.innerHTML = _av2Head('Ajustes', 'Configuración y administradores') + `
    <div class="grid lg:grid-cols-2 gap-4">
      <div class="bg-white rounded-2xl border border-gray-100 av2-shadow p-5">
        <div class="text-sm font-bold text-gray-800 mb-3">💳 Configuración de Stripe</div>
        <label class="block text-xs font-semibold text-gray-500 mb-1">Precio (SEK/mes)</label>
        <input id="av2-cfg-price" type="number" value="${cfg.priceNew || cfg.priceLegacy || 339}" class="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm mb-3" />
        <label class="block text-xs font-semibold text-gray-500 mb-1">Link de pago (Payment Link)</label>
        <input id="av2-cfg-link" type="url" value="${(cfg.link || '').replace(/"/g, '&quot;')}" placeholder="https://buy.stripe.com/…" class="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm mb-3" />
        <button onclick="av2SaveStripe()" class="text-xs font-bold px-4 py-2 rounded-xl bg-swe-blue text-white hover:bg-swe-dark transition-colors">💾 Guardar</button>
      </div>
      <div class="bg-white rounded-2xl border border-gray-100 av2-shadow p-5">
        <div class="text-sm font-bold text-gray-800 mb-3">👤 Administradores</div>
        <div class="space-y-1.5">${admins.length ? admins.map(e => `<div class="flex items-center gap-2 text-sm"><span class="w-7 h-7 rounded-full bg-swe-blue/10 text-swe-blue flex items-center justify-center text-xs font-bold">${(e[0] || 'A').toUpperCase()}</span><span class="text-gray-700">${e}</span></div>`).join('') : '<div class="text-sm text-gray-400">—</div>'}</div>
      </div>
    </div>` +
    _av2Note('Los administradores se gestionan en la variable de entorno <b>ADMIN_EMAILS</b> (Supabase). El precio y link se guardan de forma segura vía la edge function.');
}
async function av2SaveStripe() {
  const price = parseInt(document.getElementById('av2-cfg-price')?.value || '0') || 339;
  const link = (document.getElementById('av2-cfg-link')?.value || '').trim();
  const r = await _av2SaveRawConfig({ price_new: String(price), stripe_link: link });
  if (r && r.error) { showToast('Error al guardar: ' + r.error, 'error'); return; }
  _stripeConfigCache = null;
  showToast('✅ Configuración de Stripe guardada', 'success');
}

async function renderStudents() {
  const container = document.getElementById('students-list');
  if (!container) return;
  container.innerHTML = '<div class="text-center py-8 text-gray-400 text-sm">⏳ Cargando alumnos...</div>';
  await getStudents();
  if (_lastStudentsError) {
    container.innerHTML = `<div class="text-center py-8 text-sm">
      <div class="text-3xl mb-2">🔒</div>
      <p class="font-bold text-gray-700 mb-1">No pudimos cargar tus alumnos</p>
      <p class="text-gray-500 mb-1">Tu sesión pudo haber expirado (llevas mucho rato). Tus datos están a salvo.</p>
      <p class="text-gray-400 text-xs mb-4">Solo vuelve a entrar y aparecerán todos.</p>
      <button onclick="location.reload()" class="bg-swe-blue text-white px-5 py-2.5 rounded-xl text-sm font-bold hover:bg-swe-dark transition-colors">🔄 Recargar sesión</button>
    </div>`;
    return;
  }
  paintStudents();
}

let _studentSearch = '';
let _groupFilter = '__all__';
function filterStudentCards(term) { _studentSearch = (term || '').toLowerCase().trim(); paintStudents(); }
function setGroupFilter(g) { _groupFilter = g; paintStudents(); }

function paintGroupChips() {
  const box = document.getElementById('group-filter');
  if (!box) return;
  const all = _cachedStudents || [];
  const count = (g) => g === '__all__' ? all.length : g === '__none__' ? all.filter(s => !s.grupo).length : all.filter(s => s.grupo === g).length;
  const chips = [{ v: '__all__', label: '👥 Todos' }, ...GRUPOS.map(g => ({ v: g, label: g })), { v: '__none__', label: 'Sin grupo' }];
  box.innerHTML = chips.map(c => {
    const active = _groupFilter === c.v;
    const cls = active
      ? 'bg-swe-blue text-white border-swe-blue'
      : 'bg-white text-gray-600 border-gray-200 hover:border-swe-blue';
    return `<button onclick="setGroupFilter('${c.v}')" class="text-xs font-semibold px-3 py-1.5 rounded-full border ${cls} transition-colors">${c.label} (${count(c.v)})</button>`;
  }).join('');
}
function paintStudents() {
  const container = document.getElementById('students-list');
  if (!container) return;
  const all = _cachedStudents || [];
  if (all.length === 0) {
    container.innerHTML = `<div class="text-center py-8 text-gray-400 text-sm">
      <div class="text-3xl mb-2">👥</div>
      <p>No hay alumnos registrados.<br>Agrega el primero arriba.</p>
    </div>`;
    return;
  }
  paintGroupChips();
  const _q = _studentSearch;
  let students = _q ? all.filter(s => ((s.name || '') + ' ' + (s.email || '')).toLowerCase().includes(_q)) : all;
  if (_groupFilter === '__none__') students = students.filter(s => !s.grupo);
  else if (_groupFilter !== '__all__') students = students.filter(s => s.grupo === _groupFilter);
  if (students.length === 0) {
    container.innerHTML = `<div class="text-center py-6 text-gray-400 text-sm">🔎 Ningún alumno coincide con el filtro</div>`;
    return;
  }
  container.innerHTML = students.map(s => {
    const lastLogin = s.lastLogin
      ? new Date(s.lastLogin).toLocaleDateString('es-ES', { day:'numeric', month:'short', hour:'2-digit', minute:'2-digit' })
      : 'Nunca';
    const deviceCount = (s.deviceKeys || []).length;
    const status = s.status || (s.active ? 'active' : 'cancelled');
    const statusLabels = { active:'✅ Activo', failed:'⚠️ Pago fallido', cancelled:'❌ Cancelado', pending:'⏳ Pendiente', manual:'💵 Manual', cancelling:'🔶 Cancela pronto', inactive:'⛔ Inactivo' };
    const statusClass  = { active:'status-badge-active', failed:'status-badge-failed', cancelled:'status-badge-cancelled', pending:'status-badge-pending', manual:'status-badge-manual', cancelling:'status-badge-failed', inactive:'status-badge-cancelled' };
    const price = s.price || 0;
    const payIcon = s.paymentMethod === 'stripe' ? '💳' : '💵';
    const nextPay = s.nextPaymentDate ? s.nextPaymentDate : '—';
    const cancelsAtStr = s.cancelsAt ? new Date(s.cancelsAt).toLocaleDateString('es-ES', { day:'numeric', month:'short', year:'numeric' }) : null;
    const _days = s.lastLogin ? Math.floor((Date.now() - new Date(s.lastLogin).getTime()) / 86400000) : null;
    const lastAccessStr = _days === null ? 'Nunca ha entrado' : (_days === 0 ? 'hoy' : `hace ${_days} d`);
    const lastAccessCls = (_days === null || _days >= 21) ? 'text-red-500 font-semibold' : 'text-gray-400';
    const memberSince = s.createdAt ? new Date(s.createdAt).toLocaleDateString('es-ES', { month:'short', year:'numeric' }) : null;
    const borderColor = status === 'active' || status === 'manual' ? 'border-green-200' : status === 'cancelling' ? 'border-orange-200' : status === 'failed' ? 'border-red-200' : 'border-gray-200';
    const grupoOpts = '<option value="">— Sin grupo —</option>' + GRUPOS.map(g => `<option value="${g}" ${s.grupo === g ? 'selected' : ''}>${g}</option>`).join('');
    return `
    <div class="glass rounded-2xl p-4 shadow border ${borderColor}">
      <div class="flex items-start justify-between gap-3 mb-2">
        <div class="flex items-center gap-3">
          <div class="w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold text-white flex-shrink-0"
            style="background:${status === 'active' || status === 'manual' ? '#10B981' : status === 'failed' ? '#EF4444' : '#9CA3AF'};">
            ${escHtml((s.name || '?').charAt(0).toUpperCase())}
          </div>
          <div>
            <div class="font-bold text-gray-800 text-sm">${escHtml(s.name)}</div>
            <div class="text-xs text-gray-500">${escHtml(s.email)}</div>
          </div>
        </div>
        <span class="text-xs px-2 py-0.5 rounded-full font-semibold flex-shrink-0 ${statusClass[status] || 'status-badge-cancelled'}">
          ${statusLabels[status] || status}
        </span>
      </div>

      <div class="flex items-center gap-3 text-xs text-gray-400 mb-3 flex-wrap">
        <span>${payIcon} ${price > 0 ? price + ' SEK/mes' : 'Sin precio'}</span>
        <span>·</span>
        <span>📱 ${deviceCount}/${MAX_DEVICES}</span>
        <span>·</span><span class="${lastAccessCls}">🕒 ${lastAccessStr}</span>
        ${memberSince ? `<span>·</span><span>📅 desde ${memberSince}</span>` : ''}
        <span>·</span><span>🎯 ${s.level ? (typeof LEVEL_LABEL !== 'undefined' && LEVEL_LABEL[s.level] || s.level) : 'sin prueba'}</span>
        ${cancelsAtStr ? `<span>·</span><span class="text-orange-500 font-semibold">⚠️ Pierde acceso: ${cancelsAtStr}</span>` : ''}
        <span>·</span><span onclick="editPayerEmail('${s.id}')" class="cursor-pointer hover:text-swe-blue" title="Editar quién paga">💳 Paga: ${s.payerEmail ? escHtml(s.payerEmail) : '—'}</span>
      </div>

      <div class="flex items-center gap-2 mb-2">
        <span class="text-xs text-gray-400 flex-shrink-0">👥 Grupo:</span>
        <select onchange="updateStudentGroup('${s.id}', this.value)"
          class="flex-1 py-1.5 px-2 rounded-xl text-xs font-semibold bg-purple-50 border border-purple-200 text-purple-700 focus:outline-none focus:border-purple-400">
          ${grupoOpts}
        </select>
      </div>

      <div class="flex gap-2 flex-wrap">
        <select onchange="updateStudentStatus('${s.id}', this.value)"
          class="flex-1 py-1.5 px-2 rounded-xl text-xs font-semibold bg-gray-50 border border-gray-200 focus:outline-none focus:border-swe-blue">
          <option value="active" ${status==='active'?'selected':''}>✅ Activo</option>
          <option value="manual" ${status==='manual'?'selected':''}>💵 Manual</option>
          <option value="pending" ${status==='pending'?'selected':''}>⏳ Pendiente</option>
          <option value="failed" ${status==='failed'?'selected':''}>⚠️ Pago fallido</option>
          <option value="cancelled" ${status==='cancelled'?'selected':''}>❌ Cancelado</option>
        </select>
        <button onclick="resendAccess('${s.id}')"
          class="py-1.5 px-3 rounded-xl text-xs font-semibold bg-green-50 text-green-600 hover:bg-green-100 border border-green-200 transition-colors">
          📧 Reenviar acceso
        </button>
        <button onclick="changeStudentEmail('${s.id}')"
          class="py-1.5 px-3 rounded-xl text-xs font-semibold bg-indigo-50 text-indigo-600 hover:bg-indigo-100 border border-indigo-200 transition-colors">
          ✏️ Cambiar correo
        </button>
        <button onclick="setStudentPassword('${s.id}')"
          class="py-1.5 px-3 rounded-xl text-xs font-semibold bg-amber-50 text-amber-600 hover:bg-amber-100 border border-amber-200 transition-colors">
          🔑 Contraseña
        </button>
        <button onclick="resetStudentDevices('${s.id}')"
          class="py-1.5 px-3 rounded-xl text-xs font-semibold bg-blue-50 text-blue-600 hover:bg-blue-100 border border-blue-200 transition-colors">
          🔄 Dispositivos
        </button>
        <button onclick="openStudentProgress('${s.id}', '${(s.name || '').replace(/'/g, "\\'").replace(/</g, '')}')"
          class="py-1.5 px-3 rounded-xl text-xs font-semibold bg-cyan-50 text-cyan-700 hover:bg-cyan-100 border border-cyan-200 transition-colors">
          📊 Progreso
        </button>
        <button onclick="deleteStudent('${s.id}')"
          class="py-1.5 px-3 rounded-xl text-xs font-semibold bg-gray-50 text-gray-400 hover:bg-red-50 hover:text-red-500 border border-gray-200 transition-colors">
          🗑️
        </button>
      </div>
    </div>`;
  }).join('');
}


// ═══════════════════════════════════════════════════════════
//  GRAMMAR SECTION — Práctica de gramática (Ta Körkort style)
// ═══════════════════════════════════════════════════════════

// Grammar state
const grammarState = {
  topic: null,          // current topic object from GRAMMAR_DATA
  questions: [],        // shuffled questions for current session
  index: 0,            // current question index (0-based)
  score: 0,            // count of correct answers
  answered: false,     // whether current question has been answered
  filter: 'all',       // 'all' | 'A' | 'B'
  search: '',          // texto del buscador
  streak: 0,           // racha actual
  best: 0,             // mejor racha
  total: 0,            // total respondidas
  limit: null,         // Teoría: 10 preguntas; Gramática: null (infinitas)
  fromTheory: null,    // id de la unidad de Teoría que lanzó la práctica
};

// ── Navigate to grammar topic selector ───────────────────────
function showGrammar() {
  if (!requireAccess()) return;
  stopSpeech();
  grammarState.fromTheory = null;
  grammarState.limit = null;
  showView('grammar');
  renderGrammarTopics(grammarState.filter);
  renderReviewCard();
}

// ── Buscar tema (español o sueco) ─────────────
function searchGrammar(value) {
  grammarState.search = value || '';
  renderGrammarTopics(grammarState.filter);
}

// ── Errores para repasar (se guardan en el dispositivo) ──────
function getMistakes() {
  try { return JSON.parse(localStorage.getItem('sc_mistakes') || '[]'); } catch(e) { return []; }
}
function saveMistakes(arr) {
  try { localStorage.setItem('sc_mistakes', JSON.stringify(arr)); } catch(e) {}
}
function _gkey(q) { return q.text || q.prompt || ''; }
function addMistake(q) {
  const arr = getMistakes();
  const k = _gkey(q);
  if (!arr.some(x => _gkey(x) === k)) { arr.push({ ...q }); saveMistakes(arr); }
}
function removeMistake(q) {
  const k = _gkey(q);
  saveMistakes(getMistakes().filter(x => _gkey(x) !== k));
}

// ── Tarjeta "Repasar mis errores" ────────────────────────────
function renderReviewCard() {
  const el = document.getElementById('grammar-review-card');
  if (!el) return;
  const m = getMistakes();
  if (!m.length) { el.innerHTML = ''; return; }
  el.innerHTML = `
    <div onclick="startReviewMistakes()" class="cursor-pointer rounded-2xl p-4 shadow-md border-2 flex items-center gap-3 card-hover"
         style="background:linear-gradient(135deg,#FEE2E2,#FECACA); border-color:#FCA5A5;">
      <div class="w-11 h-11 rounded-2xl flex items-center justify-center text-2xl shadow-sm" style="background:#EF4444;">🔁</div>
      <div class="flex-1">
        <div class="font-bold text-gray-800 text-sm">Repasar mis errores</div>
        <div class="text-xs text-gray-600">Tienes ${m.length} pregunta${m.length === 1 ? '' : 's'} por corregir</div>
      </div>
      <span class="text-xl" style="color:#EF4444;">→</span>
    </div>`;
}

// ── Practicar solo las preguntas falladas ────────────────────
function startReviewMistakes() {
  const m = getMistakes();
  if (!m.length) { showToast('¡No tienes errores para repasar! 🎉', 'success'); return; }
  const topic = { id: '__review__', title: '🔁 Repasar mis errores', questions: m.map(x => x), sessionSize: m.length, color: '#EF4444', level: 'A' };
  grammarState.fromTheory = null;
  grammarState.limit = null;
  grammarState.topic = topic;
  grammarState.questions = [...topic.questions].sort(() => Math.random() - 0.5).map(shuffleOptions);
  grammarState.index = 0;
  grammarState.score = 0;
  grammarState.answered = false;
  grammarState.streak = 0;
  grammarState.best = 0;
  grammarState.total = 0;
  const titleEl = document.getElementById('gq-topic-title');
  if (titleEl) titleEl.textContent = topic.title;
  showView('grammar-quiz');
  renderGrammarQuestion();
}

// ── Filter grammar topics by level ──────────────────────────
function filterGrammar(level) {
  grammarState.filter = level;

  // Update filter button styles
  document.querySelectorAll('.grammar-filter-btn').forEach(btn => {
    btn.classList.remove('active');
  });
  const activeBtn = document.querySelector(`.grammar-filter-btn[data-level="${level}"]`);
  if (activeBtn) activeBtn.classList.add('active');

  renderGrammarTopics(level);
}

// ── Render topic cards grid ──────────────────────────────────
function renderGrammarTopics(filter) {
  const grid = document.getElementById('grammar-topics-grid');
  if (!grid) return;

  let topics = filter === 'all'
    ? GRAMMAR_DATA.topics
    : GRAMMAR_DATA.topics.filter(t => t.level === filter);

  const _q = (grammarState.search || '').trim().toLowerCase();
  if (_q) {
    // Búsqueda flexible: busca en título, subtítulo, keywords Y dentro de las preguntas/opciones.
    // Así "mycket" encuentra el tema de cantidad, y "på" o "i" encuentran preposiciones.
    topics = topics.filter(t => {
      const hay = (
        (t.title || '') + ' ' + (t.subtitle || '') + ' ' + (t.keywords || '') + ' ' +
        (t.questions || []).map(q => (q.text || '') + ' ' + ((q.options || []).join(' '))).join(' ')
      ).toLowerCase();
      return hay.includes(_q);
    });
  }

  if (!topics.length) {
    grid.innerHTML = '<div class="col-span-2 text-center text-gray-400 py-10 text-sm">No se encontraron temas. Prueba otra palabra 🔎</div>';
    return;
  }

  grid.innerHTML = topics.map(topic => {
    const tpct = (typeof grammarTopicPct === 'function') ? grammarTopicPct(topic.id) : 0;
    const tdone = tpct >= 100;
    const tpctTxt = (typeof fmtPct === 'function') ? fmtPct(tpct) : Math.round(tpct) + ' %';
    return `
    <div class="grammar-topic-card rounded-2xl p-3.5 shadow-md border-2 cursor-pointer card-hover flex flex-col"
         style="background: linear-gradient(135deg, ${topic.color}15, ${topic.color}30); border-color: ${topic.color}40;"
         onclick="startGrammarTopic('${topic.id}')">
      <div class="flex items-start justify-between">
        <div class="w-11 h-11 rounded-2xl flex items-center justify-center text-2xl mb-2.5 shadow-sm"
             style="background: linear-gradient(135deg, ${topic.color}dd, ${topic.color}aa);">
          ${topic.icon}
        </div>
        <span class="text-[11px] font-black" style="color:${topic.color};">${tdone ? '✓' : tpctTxt}</span>
      </div>
      <div class="font-bold text-gray-800 text-sm leading-tight mb-1">${topic.title}</div>
      <div class="text-xs text-gray-500 mb-2" style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:2.4em;">${topic.subtitle}</div>
      <div class="h-1.5 bg-gray-200/70 rounded-full overflow-hidden mb-2"><div class="h-full rounded-full" style="width:${tpct}%; background:${topic.color};"></div></div>
      <div class="mt-auto flex items-center gap-2 flex-wrap">
        <span class="text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap"
              style="background:${topic.color}22; color:${topic.color};">
          ${LEVEL_LABEL[topic.level] || topic.level}
        </span>
        <span class="text-[11px] text-gray-400 whitespace-nowrap">${topic.questions.length} preguntas</span>
      </div>
    </div>
  `; }).join('');
}

// ── Progreso de Gramática (Supabase = fuente de verdad) ──────
// "Dominar" un tema = acertar cada pregunta al menos una vez.
// % del tema = preguntas dominadas / total. Completado al 100 %. Repetir NO infla
// (una pregunta ya dominada no vuelve a contar). El set local es solo para deduplicar;
// el % autoritativo se guarda en Supabase (user_progress.progress_value).
function _gramMasterAll() { try { return JSON.parse(localStorage.getItem('sc_gram_master') || '{}'); } catch (e) { return {}; } }
function _gramMasterSave(m) { try { localStorage.setItem('sc_gram_master', JSON.stringify(m)); } catch (e) {} }
function grammarTopicPct(topicId) {
  const topic = GRAMMAR_DATA.topics.find(t => t.id === topicId);
  const total = topic ? topic.questions.length : 0;
  if (!total) return 0;
  const m = _gramMasterAll()[topicId] || [];
  let pct = (typeof pctClamp === 'function') ? pctClamp(m.length, total) : Math.min(100, m.length / total * 100);
  try { const row = UNIFIED_PROGRESS['grammar|' + topicId]; if (row && row.progress_value > pct) pct = Math.min(100, row.progress_value); } catch (e) {}
  return pct;
}
function grammarMarkCorrect(topic, q) {
  if (!topic) return;
  const key = (typeof _gkey === 'function') ? _gkey(q) : (q.text || '');
  const m = _gramMasterAll();
  const set = m[topic.id] || [];
  if (set.indexOf(key) >= 0) return;         // ya dominada → no cuenta de nuevo
  set.push(key); m[topic.id] = set; _gramMasterSave(m);
  const total = topic.questions.length || 1;
  const pct = (typeof pctClamp === 'function') ? pctClamp(set.length, total) : Math.min(100, set.length / total * 100);
  try {
    if (typeof progressMark === 'function')
      progressMark('grammar', topic.id, { status: pct >= 100 ? 'completed' : 'in_progress', level: topic.level || null, progress_value: pct });
  } catch (e) {}
}

// ── Start a grammar topic quiz ───────────────────────────────
function startGrammarTopic(topicId) {
  const topic = GRAMMAR_DATA.topics.find(t => t.id === topicId);
  if (!topic) return;

  grammarState.topic = topic;
  // Desde Teoría: sesión corta de 10 preguntas. En Gramática: infinitas.
  const _cap = grammarState.fromTheory ? 10 : null;
  grammarState.limit = _cap;
  // Shuffle questions (Fisher-Yates)
  grammarState.questions = [...topic.questions].sort(() => Math.random() - 0.5).slice(0, _cap || topic.sessionSize || topic.questions.length).map(shuffleOptions);
  grammarState.index = 0;
  grammarState.score = 0;
  grammarState.answered = false;
  grammarState.streak = 0;
  grammarState.best = 0;
  grammarState.total = 0;

  // Update quiz header
  const titleEl = document.getElementById('gq-topic-title');
  if (titleEl) titleEl.textContent = topic.title;

  showView('grammar-quiz');
  renderGrammarQuestion();
}

// ── Render current question ──────────────────────────────────
function renderGrammarQuestion() {
  const q = grammarState.questions[grammarState.index];
  grammarState.answered = false;
  const type = q.type || 'mc';

  // Racha como barra
  const progressBar = document.getElementById('gq-progress-bar');
  if (progressBar) progressBar.style.width = (Math.min(grammarState.streak, 10) * 10) + '%';
  const streakEl = document.getElementById('gq-streak');
  if (streakEl) streakEl.textContent = `🔥 ${grammarState.streak}`;
  const catEl = document.getElementById('gq-category');
  if (catEl) catEl.textContent = grammarState.limit
    ? `Pregunta ${Math.min(grammarState.index + 1, grammarState.limit)} de ${grammarState.limit}   ·   🔥 Racha: ${grammarState.streak}`
    : `🔥 Racha: ${grammarState.streak}   ·   Respondidas: ${grammarState.total}`;

  // Enunciado
  const qEl = document.getElementById('gq-question-text');
  if (qEl) qEl.textContent = q.text || q.prompt || '';

  const optionsEl = document.getElementById('gq-options');
  if (optionsEl) {
    if (type === 'order') {
      grammarState.gorder = { pool: shuffleArray(q.words.map((w, idx) => ({ w, id: idx }))), built: [] };
      optionsEl.innerHTML = `
        <div class="text-xs text-gray-400 mb-1">Tu frase:</div>
        <div id="gq-built" class="min-h-[52px] rounded-2xl border-2 border-dashed border-gray-300 p-2 mb-3 flex flex-wrap gap-2" style="background:#FAFAFA;"></div>
        <div class="text-xs text-gray-400 mb-1">Toca las palabras en orden:</div>
        <div id="gq-pool" class="flex flex-wrap gap-2"></div>
        <button id="gq-check-btn" onclick="checkGrammarOrder()" class="w-full mt-3 py-3 rounded-2xl font-bold text-white bg-emerald-500 hover:bg-emerald-600 transition-all shadow">Comprobar</button>`;
      renderGrammarOrder();
    } else if (type === 'type') {
      optionsEl.innerHTML = `
        <input id="gq-input" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"
          onkeydown="if(event.key==='Enter')checkGrammarType()"
          placeholder="Escribe aquí…" class="w-full px-4 py-3 rounded-2xl border-2 border-gray-200 text-base focus:border-swe-blue focus:outline-none" />
        <button id="gq-check-btn" onclick="checkGrammarType()" class="w-full mt-3 py-3 rounded-2xl font-bold text-white bg-emerald-500 hover:bg-emerald-600 transition-all shadow">Comprobar</button>`;
      setTimeout(() => { const i = document.getElementById('gq-input'); if (i) i.focus(); }, 60);
    } else {
      optionsEl.innerHTML = q.options.map((opt, i) => `
      <button
        onclick="answerGrammar(${i})"
        class="w-full text-left p-3.5 rounded-2xl border-2 border-gray-200 bg-white font-medium text-gray-700 text-sm transition-all hover:border-blue-300 hover:bg-blue-50 hover:shadow-sm"
        id="gq-opt-${i}">
        <span class="inline-flex w-7 h-7 rounded-full bg-gray-100 items-center justify-center text-xs font-bold mr-2 text-gray-500">
          ${String.fromCharCode(65 + i)}
        </span>
        ${opt}
      </button>
    `).join('');
    }
  }

  const expEl = document.getElementById('gq-explanation');
  if (expEl) { expEl.className = 'hidden rounded-2xl p-4 border-2 mt-4 mb-2'; expEl.style.display = ''; }
  const nextBtn = document.getElementById('gq-next-btn');
  if (nextBtn) nextBtn.classList.add('hidden');
  const resultEl = document.getElementById('gq-result');
  if (resultEl) resultEl.classList.add('hidden');
  const questionArea = document.getElementById('gq-question-area');
  if (questionArea) questionArea.classList.remove('hidden');
}

// ── Ordenar palabras (grammar) ───────────────────────────────
function renderGrammarOrder() {
  const pool = document.getElementById('gq-pool'), built = document.getElementById('gq-built');
  if (!pool || !built) return;
  pool.innerHTML = grammarState.gorder.pool.map(it => `<button onclick="grammarPick(${it.id})" class="px-3.5 py-2 rounded-xl bg-white border-2 border-swe-blue text-swe-blue font-bold shadow-sm hover:bg-blue-50 transition-all">${it.w}</button>`).join('');
  built.innerHTML = grammarState.gorder.built.length
    ? grammarState.gorder.built.map(it => `<button onclick="grammarUnpick(${it.id})" class="px-3.5 py-2 rounded-xl bg-swe-blue text-white font-bold shadow-sm hover:bg-swe-dark transition-all">${it.w}</button>`).join('')
    : '<span class="text-gray-300 text-sm py-2 px-1">…</span>';
}
function grammarPick(id) {
  if (grammarState.answered) return;
  const i = grammarState.gorder.pool.findIndex(x => x.id === id); if (i < 0) return;
  grammarState.gorder.built.push(grammarState.gorder.pool.splice(i, 1)[0]); renderGrammarOrder();
}
function grammarUnpick(id) {
  if (grammarState.answered) return;
  const i = grammarState.gorder.built.findIndex(x => x.id === id); if (i < 0) return;
  grammarState.gorder.pool.push(grammarState.gorder.built.splice(i, 1)[0]); renderGrammarOrder();
}
function checkGrammarOrder() {
  if (grammarState.answered) return;
  const q = grammarState.questions[grammarState.index];
  if (grammarState.gorder.built.length < q.words.length) { showToast('Usa todas las palabras 😊', 'info'); return; }
  const built = grammarState.gorder.built.map(x => x.w);
  const isCorrect = built.join(' ') === q.answer.join(' ');
  document.getElementById('gq-check-btn') && document.getElementById('gq-check-btn').classList.add('hidden');
  const b = document.getElementById('gq-built');
  if (b) { b.style.borderStyle = 'solid'; b.style.borderColor = isCorrect ? '#10B981' : '#F87171'; b.style.background = isCorrect ? '#ECFDF5' : '#FEF2F2'; }
  if (!isCorrect) {
    const oe = document.getElementById('gq-options');
    if (oe) { const h = document.createElement('div'); h.className = 'mt-2 text-sm text-gray-700'; h.innerHTML = `✅ Correcto: <b class="text-swe-blue">${q.answer.join(' ')}</b>`; oe.appendChild(h); }
  }
  _gradeGrammar(q, isCorrect);
}

// ── Escribir / traducir (grammar) ────────────────────────────
function _gnorm(s) { return (s || '').toLowerCase().trim().replace(/\s+/g, ' ').replace(/[.!?¡¿,;:]+$/g, ''); }
function checkGrammarType() {
  if (grammarState.answered) return;
  const q = grammarState.questions[grammarState.index];
  const inp = document.getElementById('gq-input'); if (!inp) return;
  const val = _gnorm(inp.value);
  if (!val) { showToast('Escribe tu respuesta 😊', 'info'); return; }
  const accept = [q.answer].concat(q.accept || []).map(_gnorm);
  const isCorrect = accept.indexOf(val) !== -1;
  document.getElementById('gq-check-btn') && document.getElementById('gq-check-btn').classList.add('hidden');
  inp.disabled = true;
  inp.style.borderColor = isCorrect ? '#10B981' : '#F87171';
  inp.style.background = isCorrect ? '#ECFDF5' : '#FEF2F2';
  if (!isCorrect) {
    const oe = document.getElementById('gq-options');
    if (oe) { const h = document.createElement('div'); h.className = 'mt-2 text-sm text-gray-700'; h.innerHTML = `✅ Respuesta: <b class="text-swe-blue">${q.answer}</b>`; oe.appendChild(h); }
  }
  _gradeGrammar(q, isCorrect);
}

// ── Calificación común (todos los formatos) ──────────────────
function _gradeGrammar(q, isCorrect) {
  grammarState.answered = true;
  grammarState.total++;
  if (isCorrect) {
    grammarState.score++; grammarState.streak++;
    if (grammarState.streak > grammarState.best) grammarState.best = grammarState.streak;
    removeMistake(q);
    try { grammarMarkCorrect(grammarState.topic, q); } catch (e) {}
  } else {
    grammarState.streak = 0;
    grammarState.questions.push(q);
    addMistake(q);
  }
  const expEl = document.getElementById('gq-explanation');
  const expIcon = document.getElementById('gq-explanation-icon');
  const expText = document.getElementById('gq-explanation-text');
  if (expEl) {
    if (expIcon) expIcon.textContent = isCorrect ? '✅' : '💡';
    if (expText) expText.textContent = (isCorrect ? '¡Correcto! ' : '') + q.explanation;
    expEl.className = `rounded-2xl p-4 border-2 mt-4 mb-2 ${isCorrect ? 'bg-green-50 border-green-200' : 'bg-amber-50 border-amber-200'}`;
    expEl.style.display = '';
  }
  const nextBtn = document.getElementById('gq-next-btn');
  if (nextBtn) {
    nextBtn.classList.remove('hidden');
    nextBtn.textContent = 'Siguiente →';
    nextBtn.className = 'w-full py-3.5 rounded-2xl font-bold text-white text-sm mt-3 transition-all bg-gradient-to-r from-swe-blue to-blue-600 shadow-lg';
    if (grammarState.limit && grammarState.index >= grammarState.limit - 1) nextBtn.textContent = 'Ver mi resultado 🎉';
  }
  const streakEl = document.getElementById('gq-streak');
  if (streakEl) streakEl.textContent = `🔥 ${grammarState.streak}`;
}

// ── Handle answer selection ──────────────────────────────────
function answerGrammar(selectedIdx) {
  if (grammarState.answered) return;
  const q = grammarState.questions[grammarState.index];
  const isCorrect = selectedIdx === q.correct;

  q.options.forEach((_, i) => {
    const btn = document.getElementById(`gq-opt-${i}`);
    if (!btn) return;
    btn.disabled = true;
    if (i === q.correct) {
      btn.className = 'w-full text-left p-3.5 rounded-2xl border-2 font-medium text-sm transition-all border-green-400 bg-green-50 text-green-800';
      btn.innerHTML = btn.innerHTML.replace(
        `<span class="inline-flex w-7 h-7 rounded-full bg-gray-100 items-center justify-center text-xs font-bold mr-2 text-gray-500">${String.fromCharCode(65 + i)}</span>`,
        `<span class="inline-flex w-7 h-7 rounded-full bg-green-500 items-center justify-center text-xs font-bold mr-2 text-white">✓</span>`
      );
    } else if (i === selectedIdx) {
      btn.className = 'w-full text-left p-3.5 rounded-2xl border-2 font-medium text-sm transition-all border-red-400 bg-red-50 text-red-800';
      btn.innerHTML = btn.innerHTML.replace(
        `<span class="inline-flex w-7 h-7 rounded-full bg-gray-100 items-center justify-center text-xs font-bold mr-2 text-gray-500">${String.fromCharCode(65 + i)}</span>`,
        `<span class="inline-flex w-7 h-7 rounded-full bg-red-500 items-center justify-center text-xs font-bold mr-2 text-white">✗</span>`
      );
    }
  });

  _gradeGrammar(q, isCorrect);
}

// ── Advance to next question or show result ──────────────────
function nextGrammarQuestion() {
  grammarState.index++;
  // Teoría: sesión corta → al llegar a 10 preguntas, mostrar resultado.
  if (grammarState.limit && grammarState.index >= grammarState.limit) { finishGrammar(); return; }
  // Modo sin parar: si se acaba la cola, se rellena con mas preguntas al azar
  if (grammarState.index >= grammarState.questions.length) {
    const t = grammarState.topic;
    if (t) {
      const more = [...t.questions].sort(() => Math.random() - 0.5).slice(0, t.sessionSize || t.questions.length).map(shuffleOptions);
      grammarState.questions.push(...more);
    }
  }
  renderGrammarQuestion();
  const qa = document.getElementById('gq-question-area');
  if (qa) qa.scrollTop = 0;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ── Terminar la practica y ver resultado ─────────────
function finishGrammar() {
  showGrammarResult();
}

// ── Show final result screen ─────────────────────────────────
function showGrammarResult() {
  const score = grammarState.score;
  const total = grammarState.total || 1;
  const pct = Math.round((score / total) * 100);
  const passed = pct >= 70;

  // Hide question area, show result
  const qa = document.getElementById('gq-question-area');
  if (qa) qa.classList.add('hidden');
  const resultEl = document.getElementById('gq-result');
  if (resultEl) resultEl.classList.remove('hidden');

  // Emoji and badge
  const emojiEl = document.getElementById('gq-result-emoji');
  if (emojiEl) emojiEl.textContent = passed ? '🎉' : '💪';

  const badgeEl = document.getElementById('gq-result-badge');
  if (badgeEl) {
    badgeEl.textContent = passed ? '¡Aprobado!' : 'Sigue practicando';
    badgeEl.className = `text-xs font-bold px-3 py-1 rounded-full ${passed
      ? 'bg-green-100 text-green-700'
      : 'bg-orange-100 text-orange-700'}`;
  }

  // Score numbers
  const scoreNumEl = document.getElementById('gq-result-score');
  if (scoreNumEl) scoreNumEl.textContent = `${score} / ${grammarState.total}`;
  const scorePctEl = document.getElementById('gq-result-pct');
  if (scorePctEl) scorePctEl.textContent = `${pct}% aciertos   ·   🔥 mejor racha: ${grammarState.best}`;

  // Result progress bar
  const resultBar = document.getElementById('gq-result-bar');
  if (resultBar) {
    resultBar.style.width = pct + '%';
    resultBar.style.background = passed
      ? 'linear-gradient(90deg, #10B981, #34D399)'
      : 'linear-gradient(90deg, #F59E0B, #FBBF24)';
  }

  // Topic name
  const topicNameEl = document.getElementById('gq-result-topic');
  if (topicNameEl) topicNameEl.textContent = grammarState.topic ? grammarState.topic.title : '';

  // Photos from existing DOM images
  const sophiePhoto = document.getElementById('sophie-photo-src');
  const andreePhoto = document.getElementById('andree-photo-src');
  const gqSophie = document.getElementById('gq-sophie-img');
  const gqAndree = document.getElementById('gq-andree-img');
  if (sophiePhoto && gqSophie) gqSophie.src = sophiePhoto.src;
  if (andreePhoto && gqAndree) gqAndree.src = andreePhoto.src;

  // Motivational message
  const msgEl = document.getElementById('gq-motivation-msg');
  const subEl = document.getElementById('gq-motivation-sub');
  if (passed) {
    if (msgEl) msgEl.textContent = '¡Bra jobbat! ¡Eso muy bien! 🎉';
    if (subEl) subEl.textContent = 'Estamos muy orgullosos de tu progreso. ¡Sigue así!';
  } else {
    if (msgEl) msgEl.textContent = 'La práctica hace al maestro. Si fuera fácil, todos lo harían. 💪';
    if (subEl) subEl.textContent = 'Vuelve a intentarlo, ¡tú puedes! Cada intento te hace más fuerte.';
  }

  // Enganche con la Seccion Teoria
  const _tBack = document.getElementById('gq-theory-back');
  if (grammarState.fromTheory) {
    if (typeof markTheoryDone === 'function') markTheoryDone(grammarState.fromTheory, pct / 100);
    if (_tBack) _tBack.classList.remove('hidden');
  } else if (_tBack) {
    _tBack.classList.add('hidden');
  }

  // Scroll to result
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ── Restart current topic ────────────────────────────────────
function restartGrammarTopic() {
  if (!grammarState.topic) return;
  startGrammarTopic(grammarState.topic.id);
}


// ═══════════════════════════════════════════════════════════
//  STUDENT STATUS — Quick status update
// ═══════════════════════════════════════════════════════════
async function updateStudentStatus(id, newStatus) {
  const newActive = newStatus === 'active' || newStatus === 'manual';
  const result = await adminOps('update_student', {
    id, fields: { status: newStatus, active: newActive }
  });
  if (result.error) { showToast('Error: ' + result.error, 'error'); return; }
  showToast(`Estado actualizado: ${newStatus}`, 'success');
  renderStudents();
  const dashEl = document.getElementById('admin-dashboard-section');
  if (dashEl && !dashEl.classList.contains('hidden')) renderAdminDashboard();
}

// ═══════════════════════════════════════════════════════════
//  STRIPE CONFIG — Payment link + pricing (stored in Supabase)
// ═══════════════════════════════════════════════════════════
// ── Stripe config cache ───────────────────────────────────
let _stripeConfigCache = null;

async function getStripeConfig() {
  if (_stripeConfigCache) return _stripeConfigCache;
  try {
    // Leer directamente de Supabase (la tabla config es pública de solo lectura)
    const { data, error } = await sb.from('config').select('value').eq('key', 'stripe_config').single();
    if (error || !data) {
      _stripeConfigCache = { link: '', priceNew: 339, horarios: [], horariosNota: '' };
    } else {
      let cfg = data.value || {}; if (cfg.constructor === String) { try { cfg = JSON.parse(cfg); } catch(e) { cfg = {}; } }
      _stripeConfigCache = {
        link:     cfg.stripe_link || '',
        priceNew: parseInt(cfg.price_new || '339'),
        announce: cfg.announce_active || null,
        groupsMeta: cfg.groups_meta || {},
        studentNotifs: cfg.student_notifs || {},
        horarios: (Array.isArray(cfg.horarios) && cfg.horarios.length) ? cfg.horarios : DEFAULT_HORARIOS,
        horariosNota: cfg.horarios_nota || DEFAULT_HORARIOS_NOTA,
        intensivos: (cfg.intensivos && cfg.intensivos.grupos) ? cfg.intensivos : null,
      };
    }
  } catch(e) {
    console.error('getStripeConfig error:', e);
    _stripeConfigCache = { link: '', priceNew: 339, announce: null, groupsMeta: {}, studentNotifs: {}, horarios: [], horariosNota: '' };
  }
  return _stripeConfigCache;
}

// ── Config helpers (merge-safe): leen el objeto completo y solo cambian lo indicado ──
async function _av2RawConfig() {
  try { const r = await adminOps('get_config'); let v = (r && r.config) || {}; if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { v = {}; } } return v || {}; }
  catch (e) { return {}; }
}
async function _av2SaveRawConfig(patch) {
  const raw = await _av2RawConfig();
  const merged = Object.assign({}, raw, patch || {});
  const result = await adminOps('save_config', { config: merged });
  _stripeConfigCache = null; // fuerza relectura fresca
  return result;
}

async function saveStripeConfig() {
  const link     = (document.getElementById('cfg-stripe-link')?.value || '').trim();
  const priceNew = parseInt(document.getElementById('cfg-price-new')?.value || '0') || 339;

  const result = await _av2SaveRawConfig({ stripe_link: link, price_new: String(priceNew) });
  if (result.error) { showToast('Error al guardar: ' + result.error, 'error'); return; }

  _stripeConfigCache = null;

  const preview = document.getElementById('cfg-price-preview');
  if (preview) preview.textContent = priceNew + ' SEK/mes';

  const savedDiv = document.getElementById('cfg-saved-link');
  if (savedDiv && link) {
    savedDiv.textContent = '✅ Link activo: ' + link;
    savedDiv.classList.remove('hidden');
  }
  showToast('✅ Configuración guardada', 'success');
}

async function loadStripeConfigUI() {
  const cfg    = await getStripeConfig();
  const linkEl = document.getElementById('cfg-stripe-link');
  const newEl  = document.getElementById('cfg-price-new');
  const preview  = document.getElementById('cfg-price-preview');
  const savedDiv = document.getElementById('cfg-saved-link');

  if (linkEl) linkEl.value = cfg.link    || '';
  if (newEl)  newEl.value  = cfg.priceNew || 339;
  if (preview) preview.textContent = (cfg.priceNew || 339) + ' SEK/mes';
  if (savedDiv && cfg.link) {
    savedDiv.textContent = '✅ Link activo: ' + cfg.link;
    savedDiv.classList.remove('hidden');
  }
}

// Overlay de carga con logo de Sophie mientras redirige al pago
function showLoadingOverlay(message) {
  if (document.getElementById('sc-loading-overlay')) return;
  const ov = document.createElement('div');
  ov.id = 'sc-loading-overlay';
  ov.style.cssText = 'position:fixed;inset:0;z-index:99999;background:linear-gradient(135deg,#006AA7 0%,#003f6b 100%);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:26px;text-align:center;padding:24px;font-family:Helvetica,Arial,sans-serif;';
  ov.innerHTML = [
    '<img src="/assets/logo-icon.jpg?v=2" alt="Sueco con Sophie" style="width:110px;height:110px;border-radius:22px;object-fit:cover;box-shadow:0 8px 32px rgba(0,0,0,0.35);"/>',
    '<div style="width:52px;height:52px;border:5px solid rgba(255,255,255,0.25);border-top-color:#FECC02;border-radius:50%;animation:scspin 0.9s linear infinite;"></div>',
    '<p style="margin:0;color:#fff;font-size:20px;font-weight:800;">' + (message || 'Cargando...') + '</p>',
    '<p style="margin:0;color:#90cdf4;font-size:14px;">Te llevamos al pago seguro \uD83D\uDD12</p>',
    '<style>@keyframes scspin{to{transform:rotate(360deg)}}</style>'
  ].join('');
  document.body.appendChild(ov);
}

async function openEnrollLink() {
  const cfg = _stripeConfigCache || await getStripeConfig();
  if (cfg.link) {
    // Abre el pago en una NUEVA pestaña (igual que el plan de 3 meses)
    window.open(_stripeUrlWith(cfg.link), '_blank');
  } else {
    showToast('El link de pago aún no está configurado. Avisa a tu profesora.', 'info');
  }
}

// ═══════════════════════════════════════════════════════════
//  ADMIN DASHBOARD — Métricas y gráficas
// ═══════════════════════════════════════════════════════════
let _dashRevenueChart = null;
let _dashStatusChart  = null;

async function renderAdminDashboard() {
  // Show loading state
  ['dash-revenue-month','dash-revenue-expected','dash-active-count','dash-issues-count'].forEach(id => _setEl(id, '...'));
  const students = await getStudents();
  const cfg = await getStripeConfig();
  const defaultPrice = cfg.priceLegacy || 339;

  // Compute metrics
  const active      = students.filter(s => s.status === 'active' || s.status === 'manual' || (!s.status && s.active));
  const cancelling  = students.filter(s => s.status === 'cancelling');
  const failed      = students.filter(s => s.status === 'failed');
  const cancelled   = students.filter(s => s.status === 'cancelled');
  const pending     = students.filter(s => s.status === 'pending');

  const revenueMonth    = active.reduce((sum, s) => sum + (s.price || defaultPrice), 0);
  const revenueExpected = active.filter(s => s.status !== 'cancelled').reduce((sum, s) => sum + (s.price || defaultPrice), 0);
  // Mes actual, alumnos en riesgo de fuga (>21 días sin entrar) e ingreso perdido (cancelados)
  const _mn = new Date().toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
  const monthName = _mn.charAt(0).toUpperCase() + _mn.slice(1);
  const atRisk = active.filter(s => !s.lastLogin || (Date.now() - new Date(s.lastLogin).getTime()) / 86400000 >= 21).length;
  const revenueLost = cancelled.reduce((sum, s) => sum + (s.price || defaultPrice), 0);

  // Update metric cards
  const fmt = n => n.toLocaleString('sv-SE') + ' SEK';
  _setEl('dash-revenue-month',    fmt(revenueMonth));
  _setEl('dash-revenue-label',    active.length + ' alumnos activos');
  _setEl('dash-revenue-expected', fmt(revenueExpected));
  _setEl('dash-active-count',     active.length);
  _setEl('dash-total-label',      'de ' + students.length + ' total');
  _setEl('dash-issues-count',     failed.length + pending.length + cancelling.length);
  _setEl('dash-issues-label',     `${failed.length} fallidos · ${cancelled.length} cancelados · ${cancelling.length} cancelando`);
  _setEl('dash-month-header',      '💰 ' + monthName);
  _setEl('dash-risk-count',        atRisk);
  _setEl('dash-lost-month',        fmt(revenueLost));

  // ── Desglose por precio ──────────────────────────────────
  const pricingSection = document.getElementById('dash-pricing-section');
  const pricingList    = document.getElementById('dash-pricing-list');
  if (pricingSection && pricingList && active.length > 0) {
    // Agrupar alumnos activos por precio
    const priceGroups = {};
    active.forEach(s => {
      const p = s.price || defaultPrice;
      if (!priceGroups[p]) priceGroups[p] = [];
      priceGroups[p].push(s);
    });
    const sortedPrices = Object.keys(priceGroups).map(Number).sort((a, b) => a - b);
    pricingList.innerHTML = sortedPrices.map(p => {
      const group = priceGroups[p];
      const total = group.length * p;
      const isLegacy = p <= (cfg.priceLegacy || 339);
      const badgeColor = isLegacy ? 'bg-orange-100 text-orange-700 border-orange-200' : 'bg-blue-100 text-blue-700 border-blue-200';
      const tierLabel  = isLegacy ? '🏷️ Legacy' : '🆕 Nuevo';
      return `
      <div class="flex items-center justify-between gap-3 py-2 border-b border-indigo-100 last:border-0">
        <div class="flex items-center gap-2">
          <span class="text-xs font-bold px-2 py-0.5 rounded-full border ${badgeColor}">${tierLabel}</span>
          <span class="text-sm font-semibold text-gray-700">${p} SEK/mes</span>
          <span class="text-xs text-gray-400">× ${group.length} alumno${group.length !== 1 ? 's' : ''}</span>
        </div>
        <span class="text-sm font-black text-indigo-700">${fmt(total)}</span>
      </div>`;
    }).join('');
    // Añadir fila de total si hay más de un precio
    if (sortedPrices.length > 1) {
      pricingList.innerHTML += `
      <div class="flex items-center justify-between gap-3 pt-2 mt-1">
        <span class="text-xs font-bold text-indigo-600 uppercase tracking-wide">Total activos</span>
        <span class="text-sm font-black text-indigo-800">${fmt(revenueMonth)}</span>
      </div>`;
    }
    pricingSection.classList.remove('hidden');
  } else if (pricingSection) {
    pricingSection.classList.add('hidden');
  }

  // Sección "Cancela pronto"
  const cancellingSection = document.getElementById('dash-cancelling-section');
  const cancellingList    = document.getElementById('dash-cancelling-list');
  if (cancellingSection && cancellingList) {
    if (cancelling.length === 0) {
      cancellingSection.classList.add('hidden');
    } else {
      cancellingSection.classList.remove('hidden');
      cancellingList.innerHTML = cancelling.map(s => {
        const date = s.cancelsAt
          ? new Date(s.cancelsAt).toLocaleDateString('es-ES', { day:'numeric', month:'long', year:'numeric' })
          : 'fecha desconocida';
        return `
        <div class="flex items-center justify-between gap-3 py-2 border-b border-orange-100 last:border-0">
          <div class="flex items-center gap-2">
            <div class="w-7 h-7 rounded-full bg-orange-400 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
              ${escHtml((s.name || '?').charAt(0).toUpperCase())}
            </div>
            <div>
              <div class="text-sm font-semibold text-gray-800">${escHtml(s.name)}</div>
              <div class="text-xs text-gray-500">${escHtml(s.email)}</div>
            </div>
          </div>
          <div class="text-right flex-shrink-0">
            <div class="text-xs text-orange-600 font-semibold">Pierde acceso</div>
            <div class="text-xs text-gray-500">${date}</div>
          </div>
        </div>`;
      }).join('');
    }
  }

  // Build revenue bar chart (last 6 months estimate based on join dates)
  _buildRevenueChart(students, defaultPrice);

  // Build status donut
  _buildStatusChart({ active: active.length, failed: failed.length, cancelled: cancelled.length, pending: pending.length });

  // Render filtered list (default: all)
  filterDashStudents('all');
  // Highlight all button
  document.querySelectorAll('.dash-filter-btn').forEach(b => b.classList.remove('active'));
  const allBtn = document.getElementById('df-all');
  if (allBtn) allBtn.classList.add('active');
}

function _setEl(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}

function _buildRevenueChart(students, defaultPrice) {
  const ctx = document.getElementById('dash-revenue-chart');
  if (!ctx) return;
  if (_dashRevenueChart) { _dashRevenueChart.destroy(); _dashRevenueChart = null; }

  // Generate last 6 months labels
  const months = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({ label: d.toLocaleDateString('es-ES', { month:'short', year:'2-digit' }), date: d });
  }

  // Count active students per month (students who joined before or during that month)
  const data = months.map(m => {
    const endOfMonth = new Date(m.date.getFullYear(), m.date.getMonth() + 1, 0);
    const count = students.filter(s => {
      if (!s.joinDate) return false;
      const joined = new Date(s.joinDate);
      const statusOk = s.status === 'active' || s.status === 'manual' || (!s.status && s.active);
      return joined <= endOfMonth && statusOk;
    }).length;
    return count * defaultPrice;
  });

  _dashRevenueChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: months.map(m => m.label),
      datasets: [{
        label: 'Ingresos (SEK)',
        data,
        backgroundColor: 'rgba(0,106,167,0.8)',
        borderColor: '#006AA7',
        borderWidth: 1,
        borderRadius: 6,
      }]
    },
    options: {
      responsive: true,
      plugins: { legend: { display: false } },
      scales: {
        y: { beginAtZero: true, ticks: { callback: v => v.toLocaleString('sv-SE') + ' SEK', font: { size: 10 } } },
        x: { ticks: { font: { size: 10 } } }
      }
    }
  });
}

function _buildStatusChart({ active, failed, cancelled, pending }) {
  const ctx = document.getElementById('dash-status-chart');
  if (!ctx) return;
  if (_dashStatusChart) { _dashStatusChart.destroy(); _dashStatusChart = null; }

  const total = active + failed + cancelled + pending || 1;
  const data  = [active, failed, cancelled, pending];
  const labels = ['Activos', 'Pago fallido', 'Cancelados', 'Pendientes'];
  const colors = ['#10B981', '#EF4444', '#9CA3AF', '#F59E0B'];

  _dashStatusChart = new Chart(ctx, {
    type: 'doughnut',
    data: { labels, datasets: [{ data, backgroundColor: colors, borderWidth: 2 }] },
    options: {
      responsive: false,
      plugins: { legend: { display: false } },
      cutout: '65%'
    }
  });

  // Legend
  const legend = document.getElementById('dash-status-legend');
  if (legend) {
    legend.innerHTML = labels.map((l, i) => `
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-2">
          <div class="w-3 h-3 rounded-full flex-shrink-0" style="background:${colors[i]};"></div>
          <span class="text-xs text-gray-600">${l}</span>
        </div>
        <span class="text-xs font-bold text-gray-800">${data[i]} <span class="font-normal text-gray-400">(${Math.round(data[i]/total*100)}%)</span></span>
      </div>`).join('');
  }
}

function filterDashStudents(filter) {
  document.querySelectorAll('.dash-filter-btn').forEach(b => b.classList.remove('active'));
  const activeBtn = document.getElementById('df-' + filter);
  if (activeBtn) activeBtn.classList.add('active');

  const students = _cachedStudents || [];
  let filtered = students;
  if (filter !== 'all') {
    filtered = students.filter(s => {
      const status = s.status || (s.active ? 'active' : 'cancelled');
      return status === filter;
    });
  }

  const container = document.getElementById('dash-students-list');
  if (!container) return;
  if (filtered.length === 0) {
    container.innerHTML = `<div class="text-center py-4 text-gray-400 text-xs">No hay alumnos en esta categoría</div>`;
    return;
  }

  const statusLabels = { active:'✅ Activo', failed:'⚠️ Fallido', cancelled:'❌ Cancelado', pending:'⏳ Pendiente', manual:'💵 Manual', cancelling:'🔶 Cancela pronto' };
  const statusClass  = { active:'status-badge-active', failed:'status-badge-failed', cancelled:'status-badge-cancelled', pending:'status-badge-pending', manual:'status-badge-manual', cancelling:'status-badge-failed' };
  const defaultPrice = (_cachedStudents ? 250 : 250); // uses cached config via renderAdminDashboard

  container.innerHTML = filtered.map(s => {
    const status = s.status || (s.active ? 'active' : 'cancelled');
    const price  = s.price || defaultPrice;
    const initials = (s.name || '?').split(' ').map(w => w[0]).join('').toUpperCase().slice(0,2);
    return `
    <div class="flex items-center justify-between p-3 rounded-xl border border-gray-100 bg-white gap-3">
      <div class="flex items-center gap-2.5 min-w-0">
        <div class="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white flex-shrink-0"
          style="background:${status === 'active' || status === 'manual' ? '#10B981' : status === 'failed' ? '#EF4444' : '#9CA3AF'};">
          ${initials}
        </div>
        <div class="min-w-0">
          <div class="text-xs font-semibold text-gray-800 truncate">${escHtml(s.name)}</div>
          <div class="text-xs text-gray-400 truncate">${escHtml(s.email)}</div>
        </div>
      </div>
      <div class="flex items-center gap-2 flex-shrink-0">
        <span class="text-xs font-semibold text-gray-600">${price} SEK</span>
        <span class="text-xs px-2 py-0.5 rounded-full font-semibold ${statusClass[status] || 'status-badge-cancelled'}">${statusLabels[status] || status}</span>
      </div>
    </div>`;
  }).join('');
}

// ═══════════════════════════════════════════════════════════
//  HÖRFÖRSTÅELSE — Comprensión auditiva con voz de Sophie
// ═══════════════════════════════════════════════════════════

const horstState = {
  level: 'A',
  episode: null,
  questions: [],
  index: 0,
  score: 0,
  answered: false,
  audioEl: null,
  progressTimer: null,
  _blobUrl: null,
  // Web Audio API state
  _ctx: null,
  _buffer: null,
  _source: null,
  _startTime: 0,
  _offset: 0,
  _playing: false,
  _duration: 0,
  _rafId: null,
};

function _getAudioCtx() {
  if (!horstState._ctx) {
    horstState._ctx = new (window.AudioContext || window.webkitAudioContext)();
  }
  // iOS/mobile: el contexto empieza suspendido hasta un gesto del usuario
  if (horstState._ctx.state === 'suspended') {
    horstState._ctx.resume();
  }
  return horstState._ctx;
}

// ── Navigate to episode selector ────────────────────────────
function showHorst() {
  if (!requireAccess()) return;
  stopSpeech();
  _stopWebAudio();
  clearInterval(horstState.progressTimer);
  showView('horst');
  renderHorstEpisodes(horstState.level);
}

// ── Filter by level ─────────────────────────────────────────
function filterHorst(level) {
  horstState.level = level;
  document.querySelectorAll('.horst-filter-btn').forEach(btn => btn.classList.remove('active'));
  const btn = document.querySelector(`.horst-filter-btn[data-hlevel="${level}"]`);
  if (btn) btn.classList.add('active');
  renderHorstEpisodes(level);
}

// ── Render episode cards ─────────────────────────────────────
function renderHorstEpisodes(level) {
  const grid = document.getElementById('horst-episodes-grid');
  if (!grid) return;
  const episodes = (HORST_DATA.levels[level] || []);
  if (!episodes.length) {
    grid.innerHTML = `<div class="glass rounded-2xl p-6 text-center text-gray-400">
      <div class="text-4xl mb-3">🎙️</div>
      <div class="font-semibold">Próximamente</div>
      <div class="text-sm mt-1">Sophie está grabando los audios de ${LEVEL_LABEL[level]||level}</div>
    </div>`;
    return;
  }
  grid.innerHTML = episodes.map((ep, i) => {
    const epDone = (typeof isCompleted === 'function') && isCompleted('listening', level + ':' + ep.id);
    return `
    <div class="glass rounded-2xl p-4 shadow border ${epDone ? 'border-green-300' : 'border-white/60'} cursor-pointer card-hover flex items-center gap-4"
         onclick="startHorstEpisode('${ep.id}', '${level}')">
      <div class="w-12 h-12 rounded-2xl flex items-center justify-center text-2xl flex-shrink-0 shadow-sm relative"
           style="background:linear-gradient(135deg,#006AA7,#004F7C);">${ep.icon}${epDone ? '<span class="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-green-500 text-white text-[11px] flex items-center justify-center shadow">✓</span>' : ''}</div>
      <div class="flex-1 min-w-0">
        <div class="font-bold text-gray-800 text-sm">${ep.title}</div>
        <div class="text-xs text-gray-500 truncate">${ep.subtitle}</div>
        <div class="flex items-center gap-2 mt-1.5">
          <span class="text-xs bg-swe-blue/10 text-swe-blue px-2 py-0.5 rounded-full font-semibold">${LEVEL_LABEL[ep.level]||ep.level}</span>
          <span class="text-xs text-gray-400">🎧 ${ep.duration}</span>
          <span class="text-xs text-gray-400">· ${Math.min(HORST_SHOW, ep.questions.length)} preguntas</span>
        </div>
      </div>
      <div class="${epDone ? 'text-green-500' : 'text-swe-blue'} text-lg flex-shrink-0">${epDone ? '↻' : '▶'}</div>
    </div>
  `; }).join('');
}

// ── Rotación de preguntas: 10 base por audio, mostrar 4 cada vez ──
// Prioriza preguntas no vistas; solo repite cuando se agotan (por episodio, en localStorage).
const HORST_SHOW = 4;
function _horstSeen(epId) { try { return JSON.parse(localStorage.getItem('sc_horst_seen_' + epId) || '[]'); } catch (e) { return []; } }
function _horstSaveSeen(epId, arr) { try { localStorage.setItem('sc_horst_seen_' + epId, JSON.stringify(arr)); } catch (e) {} }
function _horstPickQuestions(ep) {
  const all = ep.questions || [];
  const n = all.length;
  if (n <= HORST_SHOW) return all.slice();
  const idxs = all.map((q, i) => i);
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  let seen = _horstSeen(ep.id).filter(i => i < n);
  let unseen = idxs.filter(i => seen.indexOf(i) < 0);
  let chosen;
  if (unseen.length >= HORST_SHOW) {
    chosen = shuffle(unseen).slice(0, HORST_SHOW);
    _horstSaveSeen(ep.id, seen.concat(chosen));
  } else {
    // agotadas: usa las que faltan por ver + completa con vistas al azar; reinicia el ciclo
    const fill = shuffle(idxs.filter(i => unseen.indexOf(i) < 0)).slice(0, HORST_SHOW - unseen.length);
    chosen = shuffle(unseen.concat(fill));
    _horstSaveSeen(ep.id, chosen.slice());
  }
  return chosen.map(i => all[i]);
}

// ── Start an episode ─────────────────────────────────────────
function startHorstEpisode(epId, level) {
  const lvl = level || horstState.level;
  const ep = (HORST_DATA.levels[lvl] || []).find(e => e.id === epId);
  if (!ep) return;

  horstState.episode = ep;
  horstState.questions = _horstPickQuestions(ep).map(shuffleOptions);
  horstState.index = 0;
  horstState.score = 0;
  horstState.answered = false;

  // Set header
  const titleEl = document.getElementById('hq-topic-title');
  const subEl   = document.getElementById('hq-topic-sub');
  const iconEl  = document.getElementById('hq-audio-icon');
  const aTitle  = document.getElementById('hq-audio-title');
  const aDur    = document.getElementById('hq-audio-duration');
  if (titleEl) titleEl.textContent = ep.title;
  if (subEl)   subEl.textContent   = ep.subtitle;
  if (iconEl)  iconEl.textContent  = ep.icon;
  if (aTitle)  aTitle.textContent  = ep.title;
  if (aDur)    aDur.textContent    = ep.duration + ' · ' + Math.min(HORST_SHOW, ep.questions.length) + ' preguntas';

  // Setup audio
  setupHorstAudio(ep);

  showView('horst-quiz');
  renderHorstQuestion();
}

// ── Internal: stop Web Audio playback ───────────────────────
// ── Parar el audio actual (grabación HTML5 o TTS) ───────────
function _stopWebAudio() {
  if (horstState.audioEl) { try { horstState.audioEl.pause(); } catch (e) {} }
  if (window.speechSynthesis) { try { window.speechSynthesis.cancel(); } catch (e) {} }
  horstState._playing = false;
}

// ── Internal: rAF loop for progress bar ─────────────────────
function _updateAudioProgress() {
  if (!horstState._playing || !horstState._buffer || !horstState._ctx) return;
  const elapsed = horstState._ctx.currentTime - horstState._startTime;
  const current = Math.min(horstState._offset + elapsed, horstState._duration);

  const progressBar = document.getElementById('hq-audio-progress');
  const timeEl      = document.getElementById('hq-audio-time');
  if (progressBar && horstState._duration > 0)
    progressBar.style.width = ((current / horstState._duration) * 100) + '%';
  if (timeEl) timeEl.textContent = formatTime(current);

  if (current < horstState._duration) {
    horstState._rafId = requestAnimationFrame(_updateAudioProgress);
  }
}

// Lista de audios grabados por Sophie (los .mp3 viven en /audio, se cargan bajo demanda)
const SOPHIE_AUDIO_KEYS = ['a01','a02','a03','a04','a05','a06','b01','b02','b03','b04','b05','b06','c01','c02','c03','c04','c05','c06','d01','d02','d03','d04','d05','d06'];

// ── Preparar el audio del episodio (HTML5 <audio>, carga solo el que se abre) ──
function setupHorstAudio(ep) {
  _stopWebAudio();
  horstState.audioEl = null;
  horstState._duration = 0;

  const playBtn = document.getElementById('hq-play-btn');
  const progressBar = document.getElementById('hq-audio-progress');
  const timeEl = document.getElementById('hq-audio-time');
  const totalEl = document.getElementById('hq-audio-total');
  if (playBtn) playBtn.textContent = '▶';
  if (progressBar) progressBar.style.width = '0%';
  if (timeEl) timeEl.textContent = '0:00';
  if (totalEl) totalEl.textContent = '...';

  const hasAudio = ep.audioKey && SOPHIE_AUDIO_KEYS.indexOf(ep.audioKey) !== -1;
  if (!hasAudio) { if (totalEl) totalEl.textContent = '0:00'; return; }

  const audio = new Audio();
  audio.preload = 'metadata';
  audio.src = 'audio/' + ep.audioKey + '.mp3';
  horstState.audioEl = audio;

  audio.addEventListener('loadedmetadata', function () {
    horstState._duration = audio.duration || 0;
    const tot = document.getElementById('hq-audio-total');
    if (tot) tot.textContent = formatTime(audio.duration);
  });
  audio.addEventListener('timeupdate', function () {
    if (horstState.audioEl !== audio) return;
    const dur = audio.duration || horstState._duration || 0;
    const pb = document.getElementById('hq-audio-progress');
    const tel = document.getElementById('hq-audio-time');
    if (pb && dur > 0) pb.style.width = ((audio.currentTime / dur) * 100) + '%';
    if (tel) tel.textContent = formatTime(audio.currentTime);
  });
  audio.addEventListener('ended', function () {
    if (horstState.audioEl !== audio) return;
    horstState._playing = false;
    const pb = document.getElementById('hq-play-btn');
    const bar = document.getElementById('hq-audio-progress');
    const tel = document.getElementById('hq-audio-time');
    if (pb) pb.textContent = '▶';
    if (bar) bar.style.width = '100%';
    if (tel) tel.textContent = formatTime(horstState._duration);
  });
  audio.addEventListener('error', function () {
    const tot = document.getElementById('hq-audio-total');
    if (tot) tot.textContent = '0:00';
  });
}

function formatTime(secs) {
  if (!secs || isNaN(secs)) return '0:00';
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

// ── Play / Pausa (HTML5 audio; el play sale del gesto = seguro en móvil) ──
function toggleHorstAudio() {
  const playBtn = document.getElementById('hq-play-btn');
  const ep = horstState.episode;
  const hasAudio = ep && ep.audioKey && SOPHIE_AUDIO_KEYS.indexOf(ep.audioKey) !== -1;

  if (hasAudio && horstState.audioEl) {
    const audio = horstState.audioEl;
    if (!audio.paused) {
      audio.pause();
      horstState._playing = false;
      if (playBtn) playBtn.textContent = '▶';
    } else {
      const pr = audio.play();
      horstState._playing = true;
      if (playBtn) playBtn.textContent = '⏸';
      if (pr && pr.catch) pr.catch(function () { if (playBtn) playBtn.textContent = '▶'; horstState._playing = false; });
    }
  } else {
    // Fallback TTS (episodio sin grabación aún)
    if (playBtn) playBtn.textContent = '🔊';
    const utt = new SpeechSynthesisUtterance(ep.ttsScript);
    utt.lang = 'sv-SE';
    utt.rate = 0.85;
    utt.onend = () => { if (playBtn) playBtn.textContent = '▶'; };
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utt);
  }
}

// ── Repetir desde el inicio ──────────────────────────────────
function replayHorstAudio() {
  const ep = horstState.episode;
  const hasAudio = ep && ep.audioKey && SOPHIE_AUDIO_KEYS.indexOf(ep.audioKey) !== -1;
  if (hasAudio && horstState.audioEl) {
    const audio = horstState.audioEl;
    try { audio.currentTime = 0; } catch (e) {}
    const pr = audio.play();
    horstState._playing = true;
    const pb = document.getElementById('hq-play-btn');
    if (pb) pb.textContent = '⏸';
    if (pr && pr.catch) pr.catch(function () {});
  } else {
    window.speechSynthesis.cancel();
    toggleHorstAudio();
  }
}

// ── Seek con clic en la barra ────────────────────────────────
function seekHorstAudio(event) {
  const audio = horstState.audioEl;
  if (!audio || !horstState._duration) return;
  const bar = document.getElementById('hq-audio-bar');
  if (!bar) return;
  const rect = bar.getBoundingClientRect();
  const pct = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
  try { audio.currentTime = pct * horstState._duration; } catch (e) {}
  const progressBar = document.getElementById('hq-audio-progress');
  if (progressBar) progressBar.style.width = (pct * 100) + '%';
  const timeEl = document.getElementById('hq-audio-time');
  if (timeEl) timeEl.textContent = formatTime(audio.currentTime);
}

// ── Render current question ──────────────────────────────────
function renderHorstQuestion() {
  const q = horstState.questions[horstState.index];
  const total = horstState.questions.length;
  const current = horstState.index + 1;
  horstState.answered = false;

  const pct = ((current - 1) / total) * 100;
  const pb = document.getElementById('hq-progress-bar');
  if (pb) pb.style.width = pct + '%';

  const scoreEl = document.getElementById('hq-score-live');
  if (scoreEl) scoreEl.textContent = `${horstState.score} / ${horstState.index}`;

  const catEl = document.getElementById('hq-category');
  if (catEl) catEl.textContent = `Pregunta ${current} de ${total}`;

  const qEl = document.getElementById('hq-question-text');
  if (qEl) qEl.textContent = q.text;

  const optEl = document.getElementById('hq-options');
  if (optEl) {
    optEl.innerHTML = q.options.map((opt, i) => `
      <button onclick="answerHorst(${i})"
        class="w-full text-left p-3.5 rounded-2xl border-2 border-gray-200 bg-white font-medium text-gray-700 text-sm transition-all hover:border-blue-300 hover:bg-blue-50 hover:shadow-sm"
        id="hq-opt-${i}">
        <span class="inline-flex w-7 h-7 rounded-full bg-gray-100 items-center justify-center text-xs font-bold mr-2 text-gray-500">${String.fromCharCode(65+i)}</span>
        ${opt}
      </button>`).join('');
  }

  const expEl = document.getElementById('hq-explanation');
  if (expEl) expEl.className = 'hidden rounded-2xl p-4 border-2 mt-2 mb-2';

  const nextBtn = document.getElementById('hq-next-btn');
  if (nextBtn) nextBtn.classList.add('hidden');

  const resultEl = document.getElementById('hq-result');
  if (resultEl) resultEl.classList.add('hidden');

  const qaEl = document.getElementById('hq-question-area');
  if (qaEl) qaEl.classList.remove('hidden');
}

// ── Handle answer ────────────────────────────────────────────
function answerHorst(idx) {
  if (horstState.answered) return;
  horstState.answered = true;

  const q = horstState.questions[horstState.index];
  const isCorrect = idx === q.correct;
  if (isCorrect) horstState.score++;

  q.options.forEach((_, i) => {
    const btn = document.getElementById(`hq-opt-${i}`);
    if (!btn) return;
    btn.disabled = true;
    if (i === q.correct) {
      btn.className = 'w-full text-left p-3.5 rounded-2xl border-2 font-medium text-sm transition-all border-green-400 bg-green-50 text-green-800';
      btn.innerHTML = btn.innerHTML.replace(
        `<span class="inline-flex w-7 h-7 rounded-full bg-gray-100 items-center justify-center text-xs font-bold mr-2 text-gray-500">${String.fromCharCode(65+i)}</span>`,
        `<span class="inline-flex w-7 h-7 rounded-full bg-green-500 items-center justify-center text-xs font-bold mr-2 text-white">✓</span>`
      );
    } else if (i === idx) {
      btn.className = 'w-full text-left p-3.5 rounded-2xl border-2 font-medium text-sm transition-all border-red-400 bg-red-50 text-red-800';
      btn.innerHTML = btn.innerHTML.replace(
        `<span class="inline-flex w-7 h-7 rounded-full bg-gray-100 items-center justify-center text-xs font-bold mr-2 text-gray-500">${String.fromCharCode(65+i)}</span>`,
        `<span class="inline-flex w-7 h-7 rounded-full bg-red-500 items-center justify-center text-xs font-bold mr-2 text-white">✗</span>`
      );
    }
  });

  const expEl  = document.getElementById('hq-explanation');
  const expIcon = document.getElementById('hq-explanation-icon');
  const expText = document.getElementById('hq-explanation-text');
  if (expEl) {
    if (expIcon) expIcon.textContent = isCorrect ? '✅' : '💡';
    if (expText) expText.textContent = q.explanation;
    expEl.className = `rounded-2xl p-4 border-2 mt-2 mb-2 ${isCorrect ? 'bg-green-50 border-green-200' : 'bg-amber-50 border-amber-200'}`;
  }

  const nextBtn = document.getElementById('hq-next-btn');
  if (nextBtn) {
    nextBtn.classList.remove('hidden');
    const isLast = horstState.index === horstState.questions.length - 1;
    nextBtn.textContent = isLast ? '🏁 Ver resultado' : 'Siguiente →';
    nextBtn.className = `w-full py-3.5 rounded-2xl font-bold text-white text-sm mt-2 transition-all ${isLast ? 'bg-gradient-to-r from-swe-blue to-blue-600 shadow-lg' : 'bg-gradient-to-r from-gray-700 to-gray-600 shadow'}`;
  }

  const scoreEl = document.getElementById('hq-score-live');
  if (scoreEl) scoreEl.textContent = `${horstState.score} / ${horstState.index + 1}`;
}

// ── Next question or result ──────────────────────────────────
function nextHorstQuestion() {
  if (horstState.index === horstState.questions.length - 1) {
    showHorstResult();
  } else {
    horstState.index++;
    renderHorstQuestion();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

// ── Show result ──────────────────────────────────────────────
function showHorstResult() {
  const score = horstState.score;
  const total = horstState.questions.length;
  const pct   = Math.round((score / total) * 100);
  const passed = pct >= 70;

  // Completado = terminar la actividad aprobando (no por reproducir el audio).
  // Idempotente: repetir no sube el progreso por encima de 100 %.
  try {
    if (passed && typeof markCompleted === 'function' && horstState.episode) {
      const lvl = horstState.level || horstState.episode.level || 'A';
      markCompleted('listening', lvl + ':' + horstState.episode.id, lvl, pct);
    }
  } catch (e) {}

  const qaEl = document.getElementById('hq-question-area');
  if (qaEl) qaEl.classList.add('hidden');
  const resultEl = document.getElementById('hq-result');
  if (resultEl) resultEl.classList.remove('hidden');

  const emojiEl = document.getElementById('hq-result-emoji');
  if (emojiEl) emojiEl.textContent = passed ? '🎉' : '💪';

  const badgeEl = document.getElementById('hq-result-badge');
  if (badgeEl) {
    badgeEl.textContent = passed ? '¡Aprobado!' : 'Sigue practicando';
    badgeEl.className = `text-xs font-bold px-3 py-1 rounded-full ${passed ? 'bg-green-100 text-green-700' : 'bg-orange-100 text-orange-700'}`;
  }

  const scoreNumEl = document.getElementById('hq-result-score');
  if (scoreNumEl) scoreNumEl.textContent = `${score} / ${total}`;
  const scorePctEl = document.getElementById('hq-result-pct');
  if (scorePctEl) scorePctEl.textContent = `${pct}%`;

  const resultBar = document.getElementById('hq-result-bar');
  if (resultBar) {
    resultBar.style.width = pct + '%';
    resultBar.style.background = passed ? 'linear-gradient(90deg,#10B981,#34D399)' : 'linear-gradient(90deg,#F59E0B,#FBBF24)';
  }

  const topicEl = document.getElementById('hq-result-topic');
  if (topicEl) topicEl.textContent = horstState.episode?.title || '';

  const gqSophie = document.getElementById('hq-sophie-img');
  const gqAndree = document.getElementById('hq-andree-img');
  const srcSophie = document.getElementById('sophie-photo-src');
  const srcAndree = document.getElementById('andree-photo-src');
  if (srcSophie && gqSophie) gqSophie.src = srcSophie.src;
  if (srcAndree && gqAndree) gqAndree.src = srcAndree.src;

  const msgEl = document.getElementById('hq-motivation-msg');
  const subEl = document.getElementById('hq-motivation-sub');
  if (passed) {
    if (msgEl) msgEl.textContent = '¡Bra jobbat! ¡Eso muy bien! 🎉';
    if (subEl) subEl.textContent = 'Tu comprensión auditiva mejora cada día. ¡Sigue escuchando!';
  } else {
    if (msgEl) msgEl.textContent = 'La práctica hace al maestro. Si fuera fácil, todos lo harían. 💪';
    if (subEl) subEl.textContent = 'Vuelve a escuchar el audio y repite. ¡Tú puedes!';
  }

  _stopWebAudio();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ── Restart episode ──────────────────────────────────────────
function restartHorstEpisode() {
  if (horstState.episode) startHorstEpisode(horstState.episode.id, horstState.level);
}

/* ═══════════════════════════════════════════════════════════════
   PRUEBA DE NIVEL — lógica (Sueco con Sophie)
   Escalado real A→B→C. Guarda el resultado en Supabase (tabla
   nivel_resultados) y muestra el progreso con gráficos (Chart.js).
═══════════════════════════════════════════════════════════════ */
let nivelState = {
  i: 0,
  answered: false,
  answers: [],        // { nivel, skill, correct }
  order: { pool: [], built: [] },
  charts: { radar: null, prog: null },
};

// ── Abrir la pantalla de inicio de la prueba ─────────────────
// ── Prueba de nivel: 1 vez cada 7 días ──────────────────────
const NIVEL_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;
function nivelLockUntil() {
  // El administrador nunca tiene bloqueo: acceso total a la prueba de nivel.
  try { if (typeof isAdminUser === 'function' && isAdminUser()) return null; } catch (e) {}
  const last = getLastNivel();
  if (!last || !last.ts) return null;
  const until = last.ts + NIVEL_COOLDOWN_MS;
  return Date.now() < until ? until : null;
}
function _fmtNivelDate(ts) {
  try { return new Date(ts).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' }); } catch (e) { return ''; }
}
function showNivelTest() {
  if (!requireAccess()) return;
  const lock = nivelLockUntil();
  if (lock) { showMini('La prueba de nivel se puede hacer una vez por semana. Podrás repetirla el ' + _fmtNivelDate(lock) + '.', '🔒'); return; }
  stopSpeech();
  stopNivelAudio();
  showView('nivel-intro');
}

// ── Empezar la prueba ────────────────────────────────────────
function startNivelTest() {
  nivelState.i = 0;
  nivelState.answered = false;
  nivelState.answers = [];
  nivelState.order = { pool: [], built: [] };
  nivelState.questions = _buildNivelQuestions();
  showView('nivel-quiz');
  renderNivelQuestion();
}

// Construye una prueba ALEATORIA y equilibrada: elige preguntas al azar de cada
// nivel×destreza, así cada intento es diferente. Mantiene el balance para que
// la ubicación (A/B/C/D) siga siendo justa. Baraja orden y opciones.
const NIVEL_PER_GROUP = 2; // preguntas por (nivel × destreza) → 2×4 destrezas×4 niveles = 32
function _buildNivelQuestions() {
  const all = (typeof LEVEL_TEST !== 'undefined' && LEVEL_TEST.questions) ? LEVEL_TEST.questions : [];
  const groups = {};
  all.forEach(q => { const k = q.nivel + '|' + q.skill; (groups[k] = groups[k] || []).push(q); });
  let picked = [];
  Object.keys(groups).forEach(k => {
    const arr = groups[k].slice().sort(() => Math.random() - 0.5);
    picked = picked.concat(arr.slice(0, NIVEL_PER_GROUP));
  });
  return picked.sort(() => Math.random() - 0.5).map(shuffleOptions);
}

function nivelCurrent() { return (nivelState.questions || LEVEL_TEST.questions)[nivelState.i]; }

// ── Pintar la pregunta actual ────────────────────────────────
function renderNivelQuestion() {
  const q = nivelCurrent();
  const total = (nivelState.questions || LEVEL_TEST.questions).length;
  nivelState.answered = false;
  stopNivelAudio();

  // Cabecera: progreso y nivel actual
  const bar = document.getElementById('nt-progress-bar');
  if (bar) bar.style.width = Math.round((nivelState.i / total) * 100) + '%';
  const counter = document.getElementById('nt-counter');
  if (counter) counter.textContent = `Pregunta ${nivelState.i + 1} de ${total}`;
  const lvlBadge = document.getElementById('nt-level-badge');
  const lvlNames = { A: 'Nivel Principiante', B: 'Nivel Básico', C: 'Nivel Intermedio', D: 'Nivel Avanzado' };
  const lvlColors = { A: '#10B981', B: '#3B82F6', C: '#F59E0B', D: '#8B5CF6' };
  if (lvlBadge) { lvlBadge.textContent = lvlNames[q.nivel]; lvlBadge.style.background = lvlColors[q.nivel]; }

  const sk = LEVEL_TEST.skills[q.skill];
  const skillTag = document.getElementById('nt-skill-tag');
  if (skillTag) skillTag.textContent = `${sk.icon} ${sk.label} · ${sk.es}`;

  // Ocultar explicación y botón siguiente
  const expl = document.getElementById('nt-explanation'); if (expl) expl.classList.add('hidden');
  const nextBtn = document.getElementById('nt-next-btn'); if (nextBtn) nextBtn.classList.add('hidden');
  const checkBtn = document.getElementById('nt-check-btn'); if (checkBtn) checkBtn.classList.add('hidden');

  const area = document.getElementById('nt-question-area');

  if (q.type === 'read') {
    area.innerHTML = `
      <div class="rounded-2xl p-4 mb-4 border-l-4 border-swe-blue" style="background:#EFF6FF;">
        <div class="text-xs text-swe-blue font-bold mb-1">📖 Lee este texto en sueco:</div>
        <p class="text-gray-800 font-semibold leading-relaxed">${q.text}</p>
      </div>
      <p class="font-bold text-gray-800 mb-3">${q.question}</p>
      <div id="nt-options" class="space-y-2.5"></div>`;
    renderNivelOptions(q);

  } else if (q.type === 'listen') {
    area.innerHTML = `
      <div class="rounded-2xl p-5 mb-4 text-center border-2 border-dashed" style="border-color:#0EA5E9; background:#F0F9FF;">
        <div class="text-xs text-sky-600 font-bold mb-2">🎧 Escucha (no se ve el texto)</div>
        <button id="nt-audio-btn" onclick="nivelPlayAudio()" class="inline-flex items-center gap-2 bg-sky-500 text-white px-5 py-3 rounded-2xl font-bold shadow hover:bg-sky-600 transition-colors">🔊 Escuchar</button>
        <div class="text-xs text-gray-400 mt-2">Puedes escuchar las veces que quieras</div>
      </div>
      <p class="font-bold text-gray-800 mb-3">${q.question}</p>
      <div id="nt-options" class="space-y-2.5"></div>`;
    renderNivelOptions(q);

  } else if (q.type === 'mc') {
    area.innerHTML = `
      <p class="font-bold text-gray-800 mb-4 text-base">${q.question}</p>
      <div id="nt-options" class="space-y-2.5"></div>`;
    renderNivelOptions(q);

  } else if (q.type === 'order') {
    nivelState.order.built = [];
    nivelState.order.pool = shuffleArray(q.words.map((w, idx) => ({ w, id: idx })));
    area.innerHTML = `
      <p class="font-bold text-gray-800 mb-4">${q.question}</p>
      <div class="text-xs text-gray-400 mb-1">Tu frase:</div>
      <div id="nt-built" class="min-h-[54px] rounded-2xl border-2 border-dashed border-gray-300 p-2 mb-3 flex flex-wrap gap-2" style="background:#FAFAFA;"></div>
      <div class="text-xs text-gray-400 mb-1">Toca las palabras en orden:</div>
      <div id="nt-pool" class="flex flex-wrap gap-2"></div>`;
    renderNivelOrder();
    const checkBtn = document.getElementById('nt-check-btn');
    if (checkBtn) checkBtn.classList.remove('hidden');
  }

  const _skip = document.getElementById('nt-skip-btn'); if (_skip) _skip.classList.remove('hidden');
  const qa = document.getElementById('nt-question-area');
  if (qa) qa.scrollTop = 0;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderNivelOptions(q) {
  const box = document.getElementById('nt-options');
  if (!box) return;
  box.innerHTML = q.options.map((opt, idx) => `
    <button onclick="answerNivel(${idx})" data-idx="${idx}"
      class="nt-opt w-full text-left px-4 py-3 rounded-2xl border-2 border-gray-200 font-semibold text-gray-700 hover:border-swe-blue hover:bg-blue-50 transition-all">
      ${opt}
    </button>`).join('');
}

let _ntAudio = null, _ntAudioKey = null;
function _ntSetAudioBtn(txt) { const b = document.getElementById('nt-audio-btn'); if (b) b.innerHTML = txt; }
function stopNivelAudio() {
  if (_ntAudio) { try { _ntAudio.pause(); } catch (e) {} }
  _ntAudio = null; _ntAudioKey = null;
  _ntSetAudioBtn('🔊 Escuchar');
}
function nivelPlayAudio() {
  const q = nivelCurrent();
  const ok = q.audioKey && typeof SOPHIE_AUDIO_KEYS !== 'undefined' && SOPHIE_AUDIO_KEYS.indexOf(q.audioKey) !== -1;
  if (!ok) { if (q.audio) speak(q.audio); return; }
  // Misma pista: alternar play / pausa
  if (_ntAudio && _ntAudioKey === q.audioKey) {
    if (_ntAudio.paused) { _ntAudio.play(); _ntSetAudioBtn('⏸️ Pausar'); }
    else { _ntAudio.pause(); _ntSetAudioBtn('▶️ Continuar'); }
    return;
  }
  // Pista nueva: detener la anterior y empezar
  if (_ntAudio) { try { _ntAudio.pause(); } catch (e) {} }
  try {
    _ntAudio = new Audio('audio/' + q.audioKey + '.mp3');
    _ntAudioKey = q.audioKey;
    _ntAudio.addEventListener('ended', () => _ntSetAudioBtn('🔁 Escuchar de nuevo'));
    _ntAudio.play();
    _ntSetAudioBtn('⏸️ Pausar');
  } catch (e) { if (q.audio) speak(q.audio); }
}

// ── Saltar la pregunta (No lo sé) — cuenta como no acertada ──
function skipNivel() {
  if (nivelState.answered) return;
  nivelState.answered = true;
  stopNivelAudio();
  const q = nivelCurrent();
  nivelState.answers.push({ nivel: q.nivel, skill: q.skill, correct: false });
  if (q.type === 'order') {
    const cb = document.getElementById('nt-check-btn'); if (cb) cb.classList.add('hidden');
    const area = document.getElementById('nt-question-area');
    if (area && q.answer) {
      const hint = document.createElement('div');
      hint.className = 'mt-3 text-sm text-gray-700';
      hint.innerHTML = '✅ La frase correcta es: <span class=\'font-bold text-swe-blue\'>' + q.answer.join(' ') + '</span>';
      area.appendChild(hint);
    }
  } else {
    document.querySelectorAll('.nt-opt').forEach(btn => {
      const i = parseInt(btn.getAttribute('data-idx'), 10);
      btn.disabled = true;
      if (i === q.correct) { btn.classList.add('border-emerald-500'); btn.style.background = '#ECFDF5'; }
      else { btn.classList.add('opacity-50'); }
    });
  }
  showNivelExplanation(false, q.explanation);
}

// ── Preguntas de opción (leer / escuchar / escribir) ─────────
function answerNivel(idx) {
  if (nivelState.answered) return;
  nivelState.answered = true;
  stopNivelAudio();
  const q = nivelCurrent();
  const isCorrect = idx === q.correct;
  nivelState.answers.push({ nivel: q.nivel, skill: q.skill, correct: isCorrect });

  document.querySelectorAll('.nt-opt').forEach(btn => {
    const i = parseInt(btn.getAttribute('data-idx'), 10);
    btn.disabled = true;
    btn.classList.remove('hover:border-swe-blue', 'hover:bg-blue-50');
    if (i === q.correct) { btn.classList.add('border-emerald-500'); btn.style.background = '#ECFDF5'; }
    else if (i === idx) { btn.classList.add('border-red-400'); btn.style.background = '#FEF2F2'; }
    else { btn.classList.add('opacity-50'); }
  });

  showNivelExplanation(isCorrect, q.explanation);
}

// ── Preguntas de ordenar (tala) ──────────────────────────────
function renderNivelOrder() {
  const poolEl = document.getElementById('nt-pool');
  const builtEl = document.getElementById('nt-built');
  if (!poolEl || !builtEl) return;
  poolEl.innerHTML = nivelState.order.pool.map(item => `
    <button onclick="nivelPick(${item.id})" class="nt-chip px-3.5 py-2 rounded-xl bg-white border-2 border-swe-blue text-swe-blue font-bold shadow-sm hover:bg-blue-50 transition-all">${item.w}</button>`).join('');
  builtEl.innerHTML = nivelState.order.built.length
    ? nivelState.order.built.map(item => `
        <button onclick="nivelUnpick(${item.id})" class="nt-chip px-3.5 py-2 rounded-xl bg-swe-blue text-white font-bold shadow-sm hover:bg-swe-dark transition-all">${item.w}</button>`).join('')
    : '<span class="text-gray-300 text-sm py-2 px-1">…</span>';
}

function nivelPick(id) {
  if (nivelState.answered) return;
  const idx = nivelState.order.pool.findIndex(x => x.id === id);
  if (idx === -1) return;
  nivelState.order.built.push(nivelState.order.pool.splice(idx, 1)[0]);
  renderNivelOrder();
}

function nivelUnpick(id) {
  if (nivelState.answered) return;
  const idx = nivelState.order.built.findIndex(x => x.id === id);
  if (idx === -1) return;
  nivelState.order.pool.push(nivelState.order.built.splice(idx, 1)[0]);
  renderNivelOrder();
}

function checkNivelOrder() {
  if (nivelState.answered) return;
  const q = nivelCurrent();
  if (nivelState.order.built.length < q.words.length) {
    showToast('Usa todas las palabras 😊', 'info');
    return;
  }
  nivelState.answered = true;
  const built = nivelState.order.built.map(x => x.w);
  const isCorrect = built.join(' ') === q.answer.join(' ');
  nivelState.answers.push({ nivel: q.nivel, skill: q.skill, correct: isCorrect });

  const checkBtn = document.getElementById('nt-check-btn');
  if (checkBtn) checkBtn.classList.add('hidden');
  const builtEl = document.getElementById('nt-built');
  if (builtEl) {
    builtEl.style.borderStyle = 'solid';
    builtEl.style.borderColor = isCorrect ? '#10B981' : '#F87171';
    builtEl.style.background = isCorrect ? '#ECFDF5' : '#FEF2F2';
  }
  if (!isCorrect) {
    // Mostrar la frase correcta
    const area = document.getElementById('nt-question-area');
    if (area) {
      const hint = document.createElement('div');
      hint.className = 'mt-3 text-sm text-gray-700';
      hint.innerHTML = `✅ La frase correcta es: <span class="font-bold text-swe-blue">${q.answer.join(' ')}</span>`;
      area.appendChild(hint);
    }
  }
  showNivelExplanation(isCorrect, q.explanation);
}

// ── Explicación + botón siguiente ────────────────────────────
function showNivelExplanation(isCorrect, text) {
  const _skip = document.getElementById('nt-skip-btn'); if (_skip) _skip.classList.add('hidden');
  const expl = document.getElementById('nt-explanation');
  const icon = document.getElementById('nt-explanation-icon');
  const body = document.getElementById('nt-explanation-text');
  if (expl && body) {
    expl.classList.remove('hidden');
    expl.style.background = isCorrect ? '#ECFDF5' : '#FFF7ED';
    expl.style.borderColor = isCorrect ? '#6EE7B7' : '#FDBA74';
    if (icon) icon.textContent = isCorrect ? '✅' : '💡';
    body.textContent = (isCorrect ? '¡Correcto! ' : '') + text;
  }
  const nextBtn = document.getElementById('nt-next-btn');
  if (nextBtn) {
    nextBtn.classList.remove('hidden');
    nextBtn.textContent = (nivelState.i >= (nivelState.questions || LEVEL_TEST.questions).length - 1) ? '🏁 Ver mi nivel' : 'Siguiente →';
  }
}

function nextNivelQuestion() {
  if (nivelState.i >= (nivelState.questions || LEVEL_TEST.questions).length - 1) {
    finishNivelTest();
  } else {
    nivelState.i++;
    renderNivelQuestion();
  }
}

// ── Calcular nivel y mostrar resultado ───────────────────────
function computeNivel() {
  const per = { A: { c: 0, t: 0 }, B: { c: 0, t: 0 }, C: { c: 0, t: 0 }, D: { c: 0, t: 0 } };
  const skills = { las: { c: 0, t: 0 }, hor: { c: 0, t: 0 }, skriv: { c: 0, t: 0 }, tala: { c: 0, t: 0 } };
  let correct = 0;
  nivelState.answers.forEach(a => {
    if (per[a.nivel]) { per[a.nivel].t++; if (a.correct) per[a.nivel].c++; }
    if (skills[a.skill]) { skills[a.skill].t++; if (a.correct) skills[a.skill].c++; }
    if (a.correct) correct++;
  });
  // Ubicación: aprobar cada nivel (>=60% de sus preguntas) para subir al siguiente
  const need = lvl => Math.max(1, Math.ceil((per[lvl].t || 1) * 0.6));
  const passA = per.A.c >= need('A'), passB = per.B.c >= need('B'), passC = per.C.c >= need('C'), passD = per.D.c >= need('D');
  let nivel = 'A';
  if (passA && passB) nivel = 'B';
  if (passA && passB && passC) nivel = 'C';
  if (passA && passB && passC && passD) nivel = 'D';
  return { nivel, per, skills, correct, total: nivelState.answers.length, passA, passB, passC, passD };
}

async function finishNivelTest() {
  stopNivelAudio();
  const r = computeNivel();
  try { localStorage.setItem('scs_nivel_last', JSON.stringify({ nivel: r.nivel, pct: Math.round(r.correct / (r.total||1) * 100), skills: { las: pctOf(r.skills.las), hor: pctOf(r.skills.hor), skriv: pctOf(r.skills.skriv), tala: pctOf(r.skills.tala) }, ts: Date.now() })); } catch (e) {}
  // Cross-device: guarda el resultado en user_progress (RLS confiable) para que el
  // nivel siga al alumno en cualquier dispositivo, sin depender de nivel_resultados.
  try {
    if (typeof progressMark === 'function' && window._sbSession && window._sbSession.id) {
      progressMark('meta', 'nivel_last', { status: 'completed', level: r.nivel, progress_value: Math.round(r.correct / (r.total || 1) * 100) });
      // Desglose por destreza (Läsa/Höra/Skriva/Tala) en filas meta separadas, para
      // que las barras "En qué enfocarte" se reconstruyan igual en cualquier dispositivo.
      const _sk = { las: pctOf(r.skills.las), hor: pctOf(r.skills.hor), skriv: pctOf(r.skills.skriv), tala: pctOf(r.skills.tala) };
      ['las', 'hor', 'skriv', 'tala'].forEach(k => progressMark('meta', 'nivel_skill_' + k, { status: 'completed', progress_value: _sk[k] || 0 }));
    }
  } catch (e) {}
  showView('nivel-result');

  // Insignia de nivel
  const names = { A: 'Principiante', B: 'Básico', C: 'Intermedio', D: 'Avanzado' };
  const descs = {
    A: 'Estás construyendo la base. ¡Vas por buen camino!',
    B: '¡Muy bien! Ya dominas lo básico y avanzas al nivel intermedio.',
    C: '¡Excelente! Manejas frases complejas. Estás en un nivel avanzado.',
    D: '¡Impresionante! Tu sueco es de nivel avanzado. Puedes con textos y matices.',
  };
  const colors = { A: '#10B981', B: '#3B82F6', C: '#F59E0B', D: '#8B5CF6' };
  const badge = document.getElementById('nt-result-level');
  if (badge) { badge.textContent = names[r.nivel]; badge.style.background = colors[r.nivel]; }
  const emoji = document.getElementById('nt-result-emoji');
  if (emoji) emoji.textContent = ({ A: '🌱', B: '🌟', C: '🎓', D: '🏆' })[r.nivel] || '🌱';
  const desc = document.getElementById('nt-result-desc');
  if (desc) desc.textContent = descs[r.nivel];
  const scoreEl = document.getElementById('nt-result-score');
  if (scoreEl) scoreEl.textContent = `${r.correct} / ${r.total} respuestas correctas`;

  // Desglose por nivel (barras A/B/C)
  const tiers = document.getElementById('nt-tier-breakdown');
  if (tiers) {
    const row = (lbl, o, col) => `
      <div class="mb-2">
        <div class="flex justify-between text-xs font-semibold mb-1"><span>${lbl}</span><span>${o.c}/${o.t}</span></div>
        <div class="h-2.5 bg-gray-100 rounded-full overflow-hidden"><div class="h-full rounded-full" style="width:${o.t ? Math.round(o.c / o.t * 100) : 0}%; background:${col};"></div></div>
      </div>`;
    tiers.innerHTML = row('Principiante', r.per.A, '#10B981') + row('Básico', r.per.B, '#3B82F6') + row('Intermedio', r.per.C, '#F59E0B') + row('Avanzado', r.per.D, '#8B5CF6');
  }

  // Gráfico radar de las 4 destrezas
  drawNivelRadar(r.skills);

  // Guardar en Supabase y dibujar el progreso histórico
  const saved = await saveNivelResult(r);
  await drawNivelProgress(saved);
}

function drawNivelRadar(skills) {
  const canvas = document.getElementById('nt-radar');
  if (!canvas || !window.Chart) return;
  if (nivelState.charts.radar) { nivelState.charts.radar.destroy(); nivelState.charts.radar = null; }
  const order = ['las', 'hor', 'skriv', 'tala'];
  const labels = order.map(k => LEVEL_TEST.skills[k].es);
  const data = order.map(k => skills[k].t ? Math.round(skills[k].c / skills[k].t * 100) : 0);
  nivelState.charts.radar = new Chart(canvas, {
    type: 'radar',
    data: { labels, datasets: [{ label: '% aciertos', data, fill: true, backgroundColor: 'rgba(0,106,167,0.2)', borderColor: '#006AA7', pointBackgroundColor: '#FECC02', pointRadius: 4 }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } },
      scales: { r: { min: 0, max: 100, ticks: { stepSize: 25, backdropColor: 'transparent', color: '#9CA3AF' }, pointLabels: { font: { size: 12, weight: 'bold' }, color: '#374151' } } } }
  });
}

// ── Supabase: guardar y leer el historial ────────────────────
async function nivelStudentId() {
  if (window._sbSession?.id) return window._sbSession.id;
  try { const { data: { session } } = await sb.auth.getSession(); return session?.user?.id || null; } catch (e) { return null; }
}

async function saveNivelResult(r) {
  try {
    const sid = await nivelStudentId();
    if (!sid) return null;
    const row = {
      student_id: sid, nivel: r.nivel, puntaje: r.correct, total: r.total,
      las: pctOf(r.skills.las), hor: pctOf(r.skills.hor), skriv: pctOf(r.skills.skriv), tala: pctOf(r.skills.tala),
      detalle: { per: r.per },
    };
    const { data, error } = await sb.from('nivel_resultados').insert(row).select().single();
    if (error) { console.log('[nivel] guardar error', error.message); return null; }
    return data;
  } catch (e) { console.log('[nivel] guardar excepción', e); return null; }
}

function pctOf(o) { return o.t ? Math.round(o.c / o.t * 100) : 0; }

async function drawNivelProgress(justSaved) {
  const wrap = document.getElementById('nt-progress-wrap');
  const canvas = document.getElementById('nt-progress-chart');
  if (!wrap || !canvas || !window.Chart) return;
  let history = [];
  try {
    const sid = await nivelStudentId();
    if (sid) {
      const { data } = await sb.from('nivel_resultados').select('*').eq('student_id', sid).order('created_at', { ascending: true });
      if (data) history = data;
    }
  } catch (e) { history = []; }

  if (!history.length && justSaved) history = [justSaved];
  if (history.length < 2) {
    // Con un solo intento no hay línea de progreso todavía
    wrap.querySelector('#nt-progress-empty')?.classList.remove('hidden');
    canvas.classList.add('hidden');
    return;
  }
  wrap.querySelector('#nt-progress-empty')?.classList.add('hidden');
  canvas.classList.remove('hidden');

  const map = { A: 1, B: 2, C: 3 };
  const labels = history.map((h, i) => `Intento ${i + 1}`);
  const lvlData = history.map(h => map[h.nivel] || 1);
  const pctData = history.map(h => h.total ? Math.round(h.puntaje / h.total * 100) : 0);
  if (nivelState.charts.prog) { nivelState.charts.prog.destroy(); nivelState.charts.prog = null; }
  nivelState.charts.prog = new Chart(canvas, {
    type: 'line',
    data: { labels, datasets: [
      { label: 'Nivel (A=1, B=2, C=3)', data: lvlData, borderColor: '#006AA7', backgroundColor: 'rgba(0,106,167,0.1)', tension: 0.3, yAxisID: 'y', pointRadius: 5, pointBackgroundColor: '#006AA7' },
      { label: '% aciertos', data: pctData, borderColor: '#FECC02', backgroundColor: 'rgba(254,204,2,0.1)', tension: 0.3, yAxisID: 'y1', pointRadius: 4, pointBackgroundColor: '#F59E0B' },
    ] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { font: { size: 11 } } } },
      scales: {
        y: { position: 'left', min: 0, max: 3, ticks: { stepSize: 1, color: '#006AA7', callback: v => ({ 1: 'A', 2: 'B', 3: 'C' }[v] || '') } },
        y1: { position: 'right', min: 0, max: 100, grid: { drawOnChartArea: false }, ticks: { color: '#F59E0B', callback: v => v + '%' } },
      } }
  });
}

// ── Utilidad: barajar ────────────────────────────────────────
function shuffleArray(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ═══════════════════════════════════════════════════════════════
   PANEL DEL ALUMNO (inicio) — Sueco con Sophie
   Izquierda: círculo de AVANCE · Centro: destrezas (gráfico) ·
   Derecha: bebé (¿qué tan sueco eres?) · Abajo: botón prueba + corregir
═══════════════════════════════════════════════════════════════ */
const DASH_RING_C = 326.7; // circunferencia del anillo (2·π·52)
const DASH_PRACTICE_TARGET = 300; // aciertos para llenar la parte de práctica

function getLastNivel() {
  try { return JSON.parse(localStorage.getItem('scs_nivel_last') || 'null'); } catch (e) { return null; }
}

function computeAvance() {
  const last = getLastNivel();
  const testScore = last ? Math.round(last.pct || 0) : 0;
  const correct = (typeof state !== 'undefined' && state.stats && state.stats.correct) || 0;
  const practiceScore = Math.min(100, Math.round(correct / DASH_PRACTICE_TARGET * 100));
  // 50% prueba de nivel + 50% práctica. 100% = 100 en la prueba Y mucha práctica.
  const avance = last ? Math.round(testScore * 0.5 + practiceScore * 0.5) : Math.round(practiceScore * 0.5);
  return { avance, testScore, practiceScore, correct, last };
}

// ── Alce (älg) bebé de cuerpo completo, animado, crece por nivel
function mooseSVG(stage) {
  const B = '#C0894F', D = '#9B6B39', belly = '#F5E6CF', earIn = '#E7A9A0', antler = '#7A5230', hoof = '#5E3E28', nose = '#4A3220';
  const big = stage >= 2;
  // Astas: crecen con la etapa
  let antlers = '';
  if (stage >= 1) {
    antlers = `
      <path d="M40 30 C36 20 33 16 30 13" stroke="${antler}" stroke-width="3.4" fill="none" stroke-linecap="round"/>
      <path d="M60 30 C64 20 67 16 70 13" stroke="${antler}" stroke-width="3.4" fill="none" stroke-linecap="round"/>
      <path d="M34.5 20 C31 17 28 16 25 17" stroke="${antler}" stroke-width="3" fill="none" stroke-linecap="round"/>
      <path d="M65.5 20 C69 17 72 16 75 17" stroke="${antler}" stroke-width="3" fill="none" stroke-linecap="round"/>
      ${big ? `<path d="M31 14 C28 10 25 9 22 10" stroke="${antler}" stroke-width="3" fill="none" stroke-linecap="round"/>
              <path d="M69 14 C72 10 75 9 78 10" stroke="${antler}" stroke-width="3" fill="none" stroke-linecap="round"/>` : ''}`;
  } else {
    // bebé: solo dos botoncitos
    antlers = `<circle cx="40" cy="27" r="3.2" fill="${antler}"/><circle cx="60" cy="27" r="3.2" fill="${antler}"/>`;
  }
  const crown = stage >= 3
    ? `<path d="M41 11 l3.5 6 l5.5 -7.5 l5.5 7.5 l3.5 -6 l0 8.5 l-18 0 z" fill="#FECC02" stroke="#E0A800" stroke-width="0.6"/>`
    : '';
  return `<svg viewBox="0 0 100 122" class="w-full h-full" style="overflow:visible">
    <style>
      .alce-head{transform-box:fill-box;transform-origin:50% 88%;animation:alceBob 3.2s ease-in-out infinite;}
      .alce-eye{transform-box:fill-box;transform-origin:center;animation:alceBlink 4.5s infinite;}
      .alce-tail{transform-box:fill-box;transform-origin:12% 60%;animation:alceTail 1.8s ease-in-out infinite;}
      .alce-ear{transform-box:fill-box;transform-origin:60% 100%;animation:alceEar 3.2s ease-in-out infinite;}
      @keyframes alceBob{0%,100%{transform:rotate(-2.5deg)}50%{transform:rotate(2.5deg)}}
      @keyframes alceBlink{0%,90%,100%{transform:scaleY(1)}95%{transform:scaleY(0.12)}}
      @keyframes alceTail{0%,100%{transform:rotate(-18deg)}50%{transform:rotate(16deg)}}
      @keyframes alceEar{0%,100%{transform:rotate(0)}50%{transform:rotate(-6deg)}}
    </style>

    <!-- PATAS -->
    <rect x="36" y="92" width="6.5" height="26" rx="3" fill="${D}"/>
    <rect x="57.5" y="92" width="6.5" height="26" rx="3" fill="${D}"/>
    <rect x="43" y="94" width="6.5" height="25" rx="3" fill="${B}"/>
    <rect x="50.5" y="94" width="6.5" height="25" rx="3" fill="${B}"/>
    <rect x="43" y="113" width="6.5" height="6" rx="2.5" fill="${hoof}"/>
    <rect x="50.5" y="113" width="6.5" height="6" rx="2.5" fill="${hoof}"/>
    <rect x="36" y="112" width="6.5" height="6" rx="2.5" fill="${hoof}"/>
    <rect x="57.5" y="112" width="6.5" height="6" rx="2.5" fill="${hoof}"/>

    <!-- COLA -->
    <g class="alce-tail"><path d="M70 84 q10 -3 9 6 q-1 6 -9 3 z" fill="${B}"/><path d="M72 86 q5 -1 5 3" fill="${belly}"/></g>

    <!-- CUERPO -->
    <ellipse cx="50" cy="86" rx="24" ry="18" fill="${B}"/>
    <ellipse cx="50" cy="92" rx="15" ry="11" fill="${belly}"/>
    <circle cx="40" cy="80" r="2.2" fill="#fff" opacity=".85"/>
    <circle cx="59" cy="82" r="2.2" fill="#fff" opacity=".85"/>
    <circle cx="49" cy="76" r="1.8" fill="#fff" opacity=".85"/>
    <circle cx="63" cy="88" r="1.6" fill="#fff" opacity=".8"/>

    <!-- CABEZA (grande = bebé, se mueve) -->
    <g class="alce-head">
      ${antlers}${crown}
      <g class="alce-ear"><ellipse cx="26" cy="40" rx="8.5" ry="12" fill="${B}" transform="rotate(-24 26 40)"/><ellipse cx="26" cy="40" rx="4" ry="7" fill="${earIn}" transform="rotate(-24 26 40)"/></g>
      <g class="alce-ear"><ellipse cx="74" cy="40" rx="8.5" ry="12" fill="${B}" transform="rotate(24 74 40)"/><ellipse cx="74" cy="40" rx="4" ry="7" fill="${earIn}" transform="rotate(24 74 40)"/></g>
      <path d="M31 44 Q31 24 50 24 Q69 24 69 44 Q69 58 58 62 L42 62 Q31 58 31 44 Z" fill="${B}"/>
      <ellipse cx="50" cy="60" rx="15" ry="12" fill="${belly}"/>
      <g class="alce-eye"><circle cx="41" cy="46" r="6.2" fill="#fff"/><circle cx="41.5" cy="46.6" r="4.4" fill="#3A2A1A"/><circle cx="43" cy="45" r="1.5" fill="#fff"/></g>
      <g class="alce-eye"><circle cx="59" cy="46" r="6.2" fill="#fff"/><circle cx="58.5" cy="46.6" r="4.4" fill="#3A2A1A"/><circle cx="60" cy="45" r="1.5" fill="#fff"/></g>
      <ellipse cx="50" cy="62" rx="5.5" ry="4.2" fill="${nose}"/>
      <path d="M46 68 Q50 71 54 68" stroke="${nose}" stroke-width="1.4" fill="none" stroke-linecap="round"/>
    </g>
  </svg>`;
}

// Imagen real del alce por nivel (con animación suave); si falla, usa el dibujo SVG
const ALCE_IMG = ['bebe', 'joven', 'adulto', 'rey'];
function mooseVisual(stage) {
  const name = ALCE_IMG[stage] || 'bebe';
  return `<img src="alce/${name}.webp" alt="Alce" class="w-full h-full object-cover rounded-2xl shadow-sm alce-float" onerror="this.onerror=null; this.parentNode.innerHTML=mooseSVG(${stage});">`;
}

// ── Candado por estado de pago ───────────────────────────────
function _paymentState() {
  const s = window._sbSession || {};
  const status = (s.status || '').toLowerCase();
  // Cancelado y ya terminado / inactivo → bloqueo (sin acceso)
  if (status === 'cancelled' || status === 'canceled' || status === 'inactive' || status === 'unpaid') return 'blocked';
  // Canceló pero AÚN tiene tiempo pagado → mantiene acceso (modelo Netflix)
  if (status === 'cancelling') return 'cancelling';
  // Problema de pago, Stripe reintentando → mantiene acceso (periodo de gracia)
  if (status === 'failed' || status === 'past_due' || status === 'pending') return 'payment_issue';
  if (s.active === false) return 'blocked';
  return 'ok';
}

// Reactivar pagando: abre el link de pago (checkout). Al pagar, el webhook reactiva.
async function reactivarSuscripcion() {
  try {
    const cfg = await getStripeConfig();
    if (cfg && cfg.link) { window.location.href = cfg.link; return; }
  } catch (e) {}
  manageSubscription();
}
function paymentBlocked() { return _paymentState() === 'blocked'; }
function requireAccess() {
  if (paymentBlocked()) {
    showToast('🔒 Tu suscripción está inactiva por falta de pago. Reactívala para continuar.', 'error');
    renderPaymentBanner();
    try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) {}
    return false;
  }
  return true;
}
function renderPaymentBanner() {
  const el = document.getElementById('payment-banner');
  if (!el) return;
  const st = _paymentState();
  if (st === 'ok') { el.innerHTML = ''; return; }
  if (st === 'cancelling') {
    el.innerHTML = `<div class="rounded-2xl p-4 border-2 flex items-center gap-3" style="background:#EFF6FF;border-color:#93C5FD;">
      <span class="text-2xl flex-shrink-0">📅</span>
      <div class="flex-1 min-w-0"><div class="font-bold text-blue-900 text-sm">Cancelaste tu suscripción</div>
      <div class="text-xs text-blue-700">Sigues con acceso completo hasta que termine tu periodo pagado. ¿Cambiaste de opinión?</div></div>
      <button onclick="manageSubscription()" class="text-xs font-bold px-3 py-2 rounded-xl bg-blue-600 text-white hover:bg-blue-700 flex-shrink-0">Reactivar</button>
    </div>`;
  } else if (st === 'payment_issue') {
    el.innerHTML = `<div class="rounded-2xl p-4 border-2 flex items-center gap-3" style="background:#FFFBEB;border-color:#FCD34D;">
      <span class="text-2xl flex-shrink-0">⚠️</span>
      <div class="flex-1 min-w-0"><div class="font-bold text-amber-800 text-sm">Tu último pago no se procesó</div>
      <div class="text-xs text-amber-700">Se volverá a intentar automáticamente. Mientras tanto puedes seguir usando la plataforma con normalidad.</div></div>
      <button onclick="manageSubscription()" class="text-xs font-bold px-3 py-2 rounded-xl bg-amber-500 text-white hover:bg-amber-600 flex-shrink-0">Actualizar pago</button>
    </div>`;
  } else {
    el.innerHTML = `<div class="rounded-2xl p-4 border-2 flex items-center gap-3" style="background:#FEF2F2;border-color:#FCA5A5;">
      <span class="text-2xl flex-shrink-0">🔒</span>
      <div class="flex-1 min-w-0"><div class="font-bold text-red-800 text-sm">Tu suscripción está inactiva</div>
      <div class="text-xs text-red-700">Por un problema de pago no puedes usar el contenido. Reactiva tu suscripción para volver a entrar.</div></div>
      <button onclick="reactivarSuscripcion()" class="text-xs font-bold px-3 py-2 rounded-xl bg-red-500 text-white hover:bg-red-600 flex-shrink-0">Reactivar</button>
    </div>`;
  }
}

// Carga el progreso unificado (una consulta) + Tala + nivel asignado, y pinta el dashboard.
async function initUnifiedProgress() {
  try { if (typeof loadTalaProgress === 'function') await loadTalaProgress(); } catch (e) {}
  try { if (typeof loadUnifiedProgress === 'function') await loadUnifiedProgress(); } catch (e) {}
  try { if (typeof loadVocabProgress === 'function') await loadVocabProgress(); } catch (e) {}
  try { if (typeof loadExamProgress === 'function') await loadExamProgress(); } catch (e) {}
  try { if (typeof loadMedborgarProgress === 'function') await loadMedborgarProgress(); } catch (e) {}
  try { await loadAssignedLevelFromDB(); } catch (e) {}
  // Cross-device: restaura las estadísticas de práctica desde Supabase (fila meta|stats).
  try {
    if (!state.stats) state.stats = { sessions: 0, correct: 0, streak: 0 };
    const row = (typeof UNIFIED_PROGRESS !== 'undefined') ? UNIFIED_PROGRESS['meta|stats'] : null;
    if (row) {
      state.stats.correct = Math.max(state.stats.correct || 0, row.score || 0);
      state.stats.sessions = Math.max(state.stats.sessions || 0, row.progress_value || 0);
    }
    // Sube el máximo a la nube (protege el progreso del dispositivo) y actualiza el display.
    if ((state.stats.correct || 0) > 0 && typeof saveStats === 'function') saveStats();
    if (typeof updateStats === 'function') updateStats();
  } catch (e) {}
  // Cross-device: sincroniza la racha (fila meta|streak). Guarda el conteo (progress_value)
  // y la fecha del último día de estudio (score = YYYYMMDD). Solo considera rachas "vivas"
  // (último día = hoy o ayer) para no inflar ni reiniciar incorrectamente. getStudyStreak()
  // hace el ajuste final (extiende si es ayer, mantiene si es hoy).
  try {
    const _di = d => d ? parseInt(String(d).replace(/-/g, ''), 10) : 0;
    const today = new Date().toISOString().slice(0, 10);
    const yest = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
    const alive = d => d === today || d === yest;
    let local = null; try { local = JSON.parse(localStorage.getItem('sc_streak') || 'null'); } catch (e) {}
    const row = (typeof UNIFIED_PROGRESS !== 'undefined') ? UNIFIED_PROGRESS['meta|streak'] : null;
    const cloudCount = row ? (row.progress_value || 0) : 0;
    const cloudDateInt = row && row.score ? row.score : 0;
    const cloudDateStr = cloudDateInt ? `${String(cloudDateInt).slice(0, 4)}-${String(cloudDateInt).slice(4, 6)}-${String(cloudDateInt).slice(6, 8)}` : null;
    const cands = [];
    if (local && local.count && alive(local.last)) cands.push({ count: local.count, last: local.last });
    if (cloudCount && cloudDateStr && alive(cloudDateStr)) cands.push({ count: cloudCount, last: cloudDateStr });
    if (cands.length) {
      const best = cands.sort((a, b) => (b.count - a.count) || (_di(b.last) - _di(a.last)))[0];
      try { localStorage.setItem('sc_streak', JSON.stringify(best)); } catch (e) {}
      if ((best.count > cloudCount || _di(best.last) > cloudDateInt) && typeof progressMark === 'function') {
        progressMark('meta', 'streak', { status: 'in_progress', progress_value: best.count, score: _di(best.last) });
      }
    }
  } catch (e) {}
  renderDashboardProgress();
  try { renderInicio(); } catch (e) {}
  try { renderHomeDashboard(); } catch (e) {} // recomputa el anillo de avance con datos ya sincronizados
  try { showPaymentAlert(); } catch (e) {}
  // La guía de bienvenida se decide AQUÍ (con el progreso ya cargado), para saber
  // si esta persona ya la vio en su cuenta. Se muestra una sola vez por persona.
  try { maybeShowOnboarding(); } catch (e) {}
  // Aviso dinámico: solo se muestra si el admin activó uno desde el CMS de Notificaciones.
  try { maybeShowAnnounce(); } catch (e) {}
  try { maybeShowReviewReq(); } catch (e) {}
}

// Modal de Juanita al entrar si hay pago fallido, cancelado o inactivo (una vez por sesión).
async function showPaymentAlert() {
  const st = (typeof _paymentState === 'function') ? _paymentState() : 'ok';
  if (st === 'ok') return;
  try { if (sessionStorage.getItem('sc_pa_shown')) return; } catch (e) {}
  let until = '';
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (session) { const { data: s } = await sb.from('students').select('cancels_at').eq('id', session.user.id).single(); if (s && s.cancels_at) until = new Date(s.cancels_at).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }); }
  } catch (e) {}
  const set = (id, v) => { const e = document.getElementById(id); if (e) e.innerHTML = v; };
  if (st === 'cancelling') {
    set('pa-title', '¡Ya pronto me abandonas! 😢');
    set('pa-text', 'Cancelaste tu suscripción.' + (until ? (' Tienes acceso a la plataforma hasta el <strong>' + until + '</strong>.') : '') + ' ¿Te animas a quedarte conmigo? 💛');
  } else if (st === 'payment_issue') {
    set('pa-title', '¡Ups! Tu pago no pasó ⚠️');
    set('pa-text', 'Tu último pago no se procesó. Actualiza tu tarjeta para no perder el acceso a la plataforma.');
  } else {
    set('pa-title', 'Te extraño 😢');
    set('pa-text', 'Tu suscripción está inactiva. Renueva para volver a entrar a la plataforma.');
  }
  const m = document.getElementById('payment-alert'); if (m) m.classList.remove('hidden');
  try { sessionStorage.setItem('sc_pa_shown', '1'); } catch (e) {}
}
function closePaymentAlert() { const m = document.getElementById('payment-alert'); if (m) m.classList.add('hidden'); }
function renewFromAlert() { closePaymentAlert(); reactivarSuscripcion(); }

// Lee el nivel más reciente de la prueba desde Supabase (robusto entre dispositivos).
async function loadAssignedLevelFromDB() {
  const s = window._sbSession;
  if (!s || !s.id || typeof setAssignedLevelDB !== 'function') return;
  const getLocal = () => { try { return JSON.parse(localStorage.getItem('scs_nivel_last') || 'null'); } catch (e) { return null; } };
  // La prueba de nivel se sincroniza vía user_progress (meta|nivel_last). La tabla
  // nivel_resultados NO existe, así que no se consulta.
  const U = (typeof UNIFIED_PROGRESS !== 'undefined') ? UNIFIED_PROGRESS : {};
  const meta = U['meta|nivel_last'];
  const SK = ['las', 'hor', 'skriv', 'tala'];
  // Lee el desglose por destreza guardado en la nube (filas meta|nivel_skill_*).
  const cloudSkills = () => { const o = {}; let any = false; SK.forEach(k => { const row = U['meta|nivel_skill_' + k]; if (row && row.progress_value != null) { o[k] = row.progress_value; any = true; } }); return any ? o : null; };
  // 1) La nube tiene el nivel → reconstruir SIEMPRE el caché local (nivel + destrezas),
  //    para que las barras se pinten aunque ya exista un caché viejo con destrezas vacías.
  if (meta && meta.level) {
    setAssignedLevelDB(meta.level);
    const l = getLocal() || {};
    const cs = cloudSkills();
    // Destreza = valor de la nube si existe; si no, el local. Nunca deja 0 si hay dato.
    const skills = {};
    SK.forEach(k => { const c = cs && cs[k] != null ? cs[k] : null; const loc = l.skills && l.skills[k] != null ? l.skills[k] : null; if (c != null || loc != null) skills[k] = Math.max(c || 0, loc || 0); });
    const rebuilt = { nivel: meta.level, pct: Math.max(l.pct || 0, meta.progress_value || 0), skills, ts: l.ts || Date.parse(meta.updated_at) || Date.now() };
    try { localStorage.setItem('scs_nivel_last', JSON.stringify(rebuilt)); } catch (e) {}
    return;
  }
  // 2) Backfill: este dispositivo tiene el nivel en localStorage pero la nube no →
  //    se sube el nivel Y el desglose por destreza para sincronizar a los demás dispositivos.
  const l = getLocal();
  if (l && l.nivel && typeof progressMark === 'function') {
    try {
      setAssignedLevelDB(l.nivel);
      await progressMark('meta', 'nivel_last', { status: 'completed', level: l.nivel, progress_value: l.pct || 0 });
      if (l.skills) SK.forEach(k => { if (l.skills[k] != null) progressMark('meta', 'nivel_skill_' + k, { status: 'completed', progress_value: l.skills[k] || 0 }); });
    } catch (e) {}
  }
}

// Pinta porcentajes del dashboard desde el sistema unificado (usa la caché ya cargada).
function renderDashboardProgress() {
  if (typeof overallProgress !== 'function') return;
  const setTxt = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
  const setBar = (id, pct, key) => { const e = document.getElementById(id); if (e && typeof progressBar === 'function') e.innerHTML = progressBar(pct, key); };
  try {
    const ov = overallProgress();
    setTxt('stat-overall', fmtPct(ov.pct));
    setTxt('stat-activities', completedCount());          // entero, nunca decimal
    setTxt('stat-situations', Math.round(moduleProgress('tala').done));
    const th = moduleProgress('theory'), gr = moduleProgress('grammar'), li = moduleProgress('listening');
    setTxt('pct-theory', fmtPct(th.pct)); setBar('bar-theory', th.pct);
    setTxt('pct-grammar', fmtPct(gr.pct)); setBar('bar-grammar', gr.pct);
    setTxt('pct-listening', fmtPct(li.pct)); setBar('bar-listening', li.pct);
    renderLevelCards();
    if (typeof renderMedborgarPct === 'function') renderMedborgarPct();
  } catch (e) {}
}

// Pinta el % por nivel (barra + estado) en las 4 tarjetas de nivel del home.
function renderLevelCards() {
  if (typeof levelProgress !== 'function') return;
  ['A', 'B', 'C', 'D'].forEach(lv => {
    const el = document.getElementById('levelcard-' + lv);
    if (!el) return;
    const lp = levelProgress(lv);
    const col = (typeof LEVEL_COLORS !== 'undefined' && LEVEL_COLORS[lv]) ? LEVEL_COLORS[lv] : { bar: 'bg-swe-blue', text: 'text-swe-blue', soft: 'bg-blue-50' };
    el.innerHTML = `
      <div class="h-2 bg-gray-200 rounded-full overflow-hidden mb-1"><div class="h-full ${col.bar} rounded-full" style="width:${lp.pct || 0}%;transition:width .4s ease"></div></div>
      <div class="text-xs font-bold ${col.text}">${lp.total ? fmtPct(lp.pct) : 'Disponible'}</div>`;
  });
}

/* ═══════════════════════════════════════════════════════════════════
   MOTOR DE INICIO — racha · objetivo de hoy · continúa aquí · acceso rápido
   Lógica centralizada y extensible (añadir módulos = añadir al pool/prioridad).
   ═══════════════════════════════════════════════════════════════════ */

function getStudyStreak() {
  try {
    const t = new Date().toISOString().slice(0, 10);
    let s = null; try { s = JSON.parse(localStorage.getItem('sc_streak') || 'null'); } catch (e) {}
    let changed = false;
    if (!s || !s.last) { s = { count: 1, last: t }; changed = true; }
    else if (s.last !== t) {
      const y = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
      s = { count: s.last === y ? (s.count || 1) + 1 : 1, last: t };
      changed = true;
    }
    localStorage.setItem('sc_streak', JSON.stringify(s));
    // Cross-device: cuando la racha cambia (una vez al día), súbela a la nube.
    if (changed) { try { if (typeof progressMark === 'function' && window._sbSession && window._sbSession.id) progressMark('meta', 'streak', { status: 'in_progress', progress_value: s.count, score: parseInt(t.replace(/-/g, ''), 10) }); } catch (e) {} }
    return s.count || 1;
  } catch (e) { return 1; }
}

function _moduleDoneCount(m) {
  if (m === 'mistakes') return (typeof getMistakes === 'function') ? getMistakes().length : 0;
  if (typeof moduleProgress !== 'function') return 0;
  const p = moduleProgress(m);
  return m === 'grammar' ? Math.round(p.done) : p.done;
}
function _dailyState() {
  const t = new Date().toISOString().slice(0, 10);
  let d = null; try { d = JSON.parse(localStorage.getItem('sc_daily') || 'null'); } catch (e) {}
  if (!d || d.date !== t) {
    d = { date: t, snap: { theory: _moduleDoneCount('theory'), grammar: _moduleDoneCount('grammar'), listening: _moduleDoneCount('listening'), tala: _moduleDoneCount('tala'), mistakes: _moduleDoneCount('mistakes') }, celebrated: false };
    try { localStorage.setItem('sc_daily', JSON.stringify(d)); } catch (e) {}
  }
  return d;
}
function _saveDaily(d) { try { localStorage.setItem('sc_daily', JSON.stringify(d)); } catch (e) {} }

// Hasta 3 objetivos, adaptados al progreso y a lo desbloqueado.
function getDailyGoals() {
  const d = _dailyState();
  if (typeof hasLevelTest === 'function' && !hasLevelTest())
    return { goals: [{ id: 'niveltest', label: 'Hacer la prueba de nivel', done: false, action: 'showNivelTest' }], done: 0, total: 1, celebrateReady: false };
  const pool = [
    { id: 'theory', label: 'Completar una teoría', module: 'theory', avail: moduleProgress('theory').pct < 100, action: 'continuaAction' },
    { id: 'grammar', label: 'Resolver un ejercicio de gramática', module: 'grammar', avail: true, action: 'showGrammar' },
    { id: 'listening', label: 'Escuchar y responder un audio', module: 'listening', avail: moduleProgress('listening').total > 0 && moduleProgress('listening').pct < 100, action: 'showHorst' },
    { id: 'tala', label: 'Completar una situación de Tala', module: 'tala', avail: moduleProgress('tala').total > 0, action: 'continuaAction' },
    { id: 'mistakes', label: 'Repasar palabras equivocadas', module: 'mistakes', avail: _moduleDoneCount('mistakes') > 0, action: 'showGrammar' }
  ];
  const chosen = pool.filter(g => g.avail).slice(0, 3);
  let done = 0;
  chosen.forEach(g => {
    const cur = _moduleDoneCount(g.module);
    g.done = g.module === 'mistakes' ? (cur < (d.snap.mistakes || 0)) : (cur > (d.snap[g.module] || 0));
    if (g.done) done++;
  });
  return { goals: chosen, done, total: chosen.length, celebrateReady: chosen.length > 0 && done >= chosen.length && !d.celebrated };
}
function _goalGo(action) {
  if (action === 'showNivelTest') return showNivelTest();
  if (action === 'showGrammar') return showGrammar();
  if (action === 'showHorst') return showHorst();
  if (action === 'continuaAction') return continuaAction();
}
function renderObjetivo() {
  const list = document.getElementById('objetivo-list');
  const prog = document.getElementById('objetivo-progress');
  if (!list) return;
  const r = getDailyGoals();
  list.innerHTML = r.goals.map(g => g.done
    ? `<div class="flex items-center gap-3 px-3 py-2.5 rounded-xl bg-green-50 border-2 border-green-100">
         <span class="w-6 h-6 rounded-full bg-green-500 text-white flex items-center justify-center text-sm flex-shrink-0">✓</span>
         <span class="text-sm text-green-700 font-semibold line-through flex-1">${g.label}</span>
       </div>`
    : `<button onclick="_goalGo('${g.action}')" class="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl border-2 border-gray-200 hover:border-swe-blue hover:bg-blue-50/50 active:scale-[0.98] transition-all text-left group">
         <span class="w-6 h-6 rounded-full border-2 border-gray-300 group-hover:border-swe-blue flex-shrink-0 transition-colors"></span>
         <span class="text-sm text-gray-700 font-semibold flex-1">${g.label}</span>
         <span class="text-xs font-black text-swe-blue whitespace-nowrap">Empezar →</span>
       </button>`).join('');
  if (prog) prog.textContent = `Progreso: ${r.done} / ${r.total}`;
  if (r.celebrateReady) { const d = _dailyState(); d.celebrated = true; _saveDaily(d); showToast('🎉 ¡Objetivo diario completado! Mañana tendrás nuevos desafíos.', 'success'); }
}

// Continúa aquí — recomienda la SIGUIENTE actividad por prioridad (nunca al azar).
function getContinueActivity() {
  if (typeof hasLevelTest === 'function' && !hasLevelTest())
    return { icon: '🎯', title: 'Prueba de nivel', label: 'Descubre tu nivel de sueco', action: () => showNivelTest(), btn: 'Empezar' };
  const avail = lv => (typeof levelAvailable !== 'function') || !lv || levelAvailable(lv);
  const units = ((typeof THEORY_DATA !== 'undefined' && THEORY_DATA.units) ? THEORY_DATA.units : []).filter(u => avail(u.level));
  const tp = (typeof getTheoryProgress === 'function') ? getTheoryProgress() : {};
  const idx = u => units.indexOf(u) + 1;
  let u = units.find(x => tp[x.id] && tp[x.id].read && !tp[x.id].done);
  if (u) return { icon: '📖', title: 'Teoría', label: `Lección ${idx(u)} · ${u.title}`, action: () => openTheoryUnit(u.id), btn: 'Continuar' };
  const talaIP = ((typeof TALA_SITUATIONS !== 'undefined') ? TALA_SITUATIONS : []).find(s => talaProgressMap[s.id] && talaProgressMap[s.id].current_step > 0 && !talaProgressMap[s.id].completed && avail(s.level));
  if (talaIP) return { icon: '🗣️', title: 'Tala', label: talaIP.title, action: () => startTalaSituation(talaIP.id), btn: 'Continuar' };
  u = units.find(x => !(tp[x.id] && tp[x.id].done));
  if (u) return { icon: '📖', title: 'Teoría', label: `Lección ${idx(u)} · ${u.title}`, action: () => openTheoryUnit(u.id), btn: 'Empezar' };
  if (moduleProgress('grammar').pct < 100) {
    const topic = (GRAMMAR_DATA.topics || []).find(t => grammarTopicPct(t.id) < 100 && avail(t.level));
    if (topic) return { icon: '🎯', title: 'Gramática', label: topic.title, action: () => startGrammarTopic(topic.id), btn: 'Practicar' };
  }
  const li = (typeof moduleItems === 'function') ? moduleItems('listening').find(it => avail(it.level) && !isCompleted('listening', it.id)) : null;
  if (li) return { icon: '🎧', title: 'Hörförståelse', label: 'Escucha el siguiente audio', action: () => showHorst(), btn: 'Escuchar' };
  const ta = ((typeof TALA_SITUATIONS !== 'undefined') ? TALA_SITUATIONS : []).find(s => avail(s.level) && !isCompleted('tala', s.id) && talaSituationUnlocked(s));
  if (ta) return { icon: '🗣️', title: 'Tala', label: ta.title, action: () => startTalaSituation(ta.id), btn: 'Practicar' };
  return { done: true };
}
let _continueAction = null;
function continuaAction() { if (typeof _continueAction === 'function') _continueAction(); }
function renderContinua() {
  const body = document.getElementById('continua-body');
  if (!body) return;
  const c = getContinueActivity();
  if (c.done) {
    _continueAction = () => showGrammar();
    body.innerHTML = `<div class="text-center"><div class="text-3xl mb-1">🎉</div><div class="font-bold text-gray-800 text-sm">¡Excelente trabajo!</div><div class="text-xs text-gray-500 mt-1 mb-3">Completaste todo lo disponible. Repasa mientras tanto.</div><button onclick="showGrammar()" class="w-full bg-swe-blue text-white py-2.5 rounded-xl font-bold text-sm hover:bg-swe-dark">Repasar errores</button></div>`;
    return;
  }
  _continueAction = c.action;
  body.innerHTML = `
    <div class="flex items-center gap-3 mb-3">
      <span class="w-11 h-11 rounded-2xl bg-blue-50 flex items-center justify-center text-2xl flex-shrink-0">${c.icon}</span>
      <div class="min-w-0"><div class="font-bold text-gray-800 text-sm">${c.title}</div><div class="text-xs text-gray-500 truncate">${c.label}</div></div>
    </div>
    <button onclick="continuaAction()" class="w-full bg-swe-blue text-white py-2.5 rounded-xl font-bold text-sm hover:bg-swe-dark transition-colors">${c.btn || 'Continuar'}</button>`;
}

// Acceso rápido — tarjeta reutilizable (preparadas para activar acción en el futuro).
function _accesoCard(o) {
  const badge = o.badge ? `<div class="mt-2 text-xs font-bold ${o.badgeCls} px-3 py-1 rounded-full inline-block">${o.badge}</div>` : '';
  const btn = o.btn ? `<div class="mt-2 text-xs font-bold ${o.btnCls} px-3 py-1.5 rounded-full inline-block">${o.btn}</div>` : '';
  const media = o.img
    ? `<div class="w-16 h-16 rounded-full overflow-hidden mb-2 flex items-center justify-center" style="background:${o.bg}"><img src="${o.img}" alt="" class="w-full h-full object-cover" onerror="this.parentNode.innerHTML='👵';this.parentNode.style.fontSize='2rem'"></div>`
    : `<div class="w-16 h-16 rounded-full flex items-center justify-center text-3xl mb-2" style="background:${o.bg}">${o.icon}</div>`;
  return `<button onclick="${o.onclick}" class="rounded-2xl shadow-sm border p-4 text-center card-hover flex flex-col items-center" style="min-height:158px; background:${o.cardBg || '#fff'}; border-color:${o.cardBorder || '#f0f0f0'}">
    ${media}
    <div class="font-black text-gray-800 text-sm leading-tight">${o.title}</div>
    <div class="text-xs text-gray-500 mt-0.5 leading-snug flex-1">${o.text || ''}</div>
    ${badge}${btn}
  </button>`;
}
/* ═══════════════════════════════════════════════════════════
   CLASES GRABADAS (videos de YouTube) — solo dentro de la plataforma
   - "Desde cero": disponibles siempre.
   - "Videos": drip — se desbloquea 1 por semana desde que el alumno empezó.
   Para AGREGAR un video: añade { id, titulo, tema, aprenderas } a la lista
   correspondiente. El id es lo que va después de v= o de youtu.be/ en el link.
════════════════════════════════════════════════════════════ */
const VIDEOS_DESDE_CERO = [
  { id: 'uXUNDgQatDA', titulo: 'Pasa de cero a básico con este video', tema: 'Empieza aquí', aprenderas: 'Tu primera clase completa: arranca desde cero y termina entendiendo lo básico.' },
  { id: 'jiKvd8SDfvc', titulo: 'Aprende Pronombres Personales. ÅÄÖ, Pronunciación', tema: 'Pronunciación', aprenderas: 'Los pronombres personales y cómo pronunciar bien las vocales suecas Å, Ä y Ö.' },
  { id: 'cfsZgcJAor8', titulo: 'Métodos para Mejorar tu pronunciación', tema: 'Pronunciación', aprenderas: 'Trucos sencillos para que tu sueco suene más natural y te entiendan.' },
  { id: 'yZwMr8YmjEU', titulo: 'Alfabeto - Oraciones en Sueco', tema: 'Fundamentos', aprenderas: 'El alfabeto sueco y cómo formar tus primeras oraciones con confianza.' },
];
const VIDEOS_SEMANALES = [
  { id: 'jRBgzf5gBT8', titulo: 'Método caja 📦: Aprende todos los tiempos (Infinitivo - Presente - Pasado - Futuro)', tema: 'Verbos', aprenderas: 'Infinitivo, presente, pasado y futuro de forma fácil con el método de la caja.' },
  { id: 'E-hAndUVfM8', titulo: 'Aprende Adjetivos - Adjektiv (regelbundna / regulares)', tema: 'Adjetivos', aprenderas: 'Usa y concuerda los adjetivos regulares para describir todo lo que quieras.' },
  { id: 'T-HAa4m1xqw', titulo: 'Aprende Preposiciones de una vez por todas', tema: 'Preposiciones', aprenderas: 'Las preposiciones más usadas y cuándo va cada una.' },
  { id: 'ebTZkH_QD_M', titulo: 'Sustantivos en Sueco, En bil, bilen (bestämd / obestämd form)', tema: 'Sustantivos', aprenderas: 'La diferencia entre obestämd y bestämd form (un coche / el coche), sin enredos.' },
  { id: 'FtxQ3JrggeM', titulo: 'Aprende los Hjälpverb - Verbos de ayuda', tema: 'Verbos', aprenderas: 'Los verbos auxiliares y cómo combinarlos para hablar con más fluidez.' },
];
const VIDEO_WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const VIDEO_DAY_MS = 24 * 60 * 60 * 1000;

// Fecha de inicio del alumno (para el desbloqueo semanal). Se cachea una vez.
let _videoStartMs = null;
async function _getStudentStartMs() {
  if (_videoStartMs) return _videoStartMs;
  let ms = Date.now();
  try {
    const { data: { session } } = await sb.auth.getSession();
    const uid = session && session.user ? session.user.id : null;
    let raw = null;
    if (uid) {
      try {
        const { data } = await sb.from('students').select('created_at, join_date').eq('id', uid).single();
        if (data) raw = data.join_date || data.created_at;
      } catch (e) {}
    }
    if (!raw && session && session.user) raw = session.user.created_at;
    const p = raw ? Date.parse(raw) : NaN;
    if (!isNaN(p)) ms = p;
  } catch (e) {}
  _videoStartMs = ms;
  return ms;
}

// Tarjeta minimalista desplegable (acordeón): solo el título; al tocarla se abre
// hacia abajo con la descripción y un botón "Ver video" que carga el reproductor.
function _videoAccordionCard(v) {
  return '<div class="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">'
    + '<button onclick="toggleVideoCard(\'' + v.id + '\')" class="w-full flex items-center justify-between gap-3 p-4 text-left hover:bg-gray-50 transition-colors">'
    + '<span class="flex items-center gap-3 min-w-0">'
    + '<span class="w-9 h-9 rounded-lg bg-blue-50 text-swe-blue flex items-center justify-center text-base flex-shrink-0">▶</span>'
    + '<span class="font-bold text-gray-800 text-sm leading-snug">' + v.titulo + '</span>'
    + '</span>'
    + '<span id="vcchev-' + v.id + '" class="text-gray-400 flex-shrink-0 transition-transform">▾</span>'
    + '</button>'
    + '<div id="vcbody-' + v.id + '" style="display:none;" class="px-4 pb-4">'
    + '<p class="text-sm text-gray-500 mb-3">' + v.aprenderas + '</p>'
    + '<div id="vcframe-' + v.id + '">'
    + '<button onclick="loadVideo(\'' + v.id + '\')" class="inline-flex items-center gap-2 bg-swe-blue text-white font-bold text-sm px-4 py-2.5 rounded-xl hover:bg-swe-dark transition-colors">▶ Ver video</button>'
    + '</div></div></div>';
}

function _videoLockedCard(v, daysLeft) {
  return '<div class="bg-gray-50 rounded-xl border border-gray-100 p-4 flex items-center justify-between gap-3" style="opacity:.85;">'
    + '<span class="flex items-center gap-3 min-w-0">'
    + '<span class="w-9 h-9 rounded-lg bg-gray-200 text-gray-400 flex items-center justify-center text-base flex-shrink-0">🔒</span>'
    + '<span class="font-bold text-gray-500 text-sm leading-snug">' + v.titulo + '</span>'
    + '</span>'
    + '<span class="text-xs font-bold text-amber-600 bg-amber-50 rounded-full px-2.5 py-1 flex-shrink-0 whitespace-nowrap">En ' + daysLeft + (daysLeft === 1 ? ' día' : ' días') + '</span>'
    + '</div>';
}

async function _renderVideos() {
  const ceroEl = document.getElementById('videos-cero');
  const semEl = document.getElementById('videos-semanales');
  if (ceroEl) ceroEl.innerHTML = VIDEOS_DESDE_CERO.map(_videoAccordionCard).join('');
  if (semEl) {
    semEl.innerHTML = '<div class="text-center text-gray-400 text-sm py-6">Cargando…</div>';
    const startMs = await _getStudentStartMs();
    // Los administradores ven TODOS los videos desbloqueados (para revisar el contenido).
    const isAdmin = (typeof isAdminUser === 'function') && isAdminUser();
    const weeks = isAdmin ? 9999 : Math.floor((Date.now() - startMs) / VIDEO_WEEK_MS);
    semEl.innerHTML = VIDEOS_SEMANALES.map(function (v, i) {
      if (i <= weeks) return _videoAccordionCard(v);
      const unlockMs = startMs + i * VIDEO_WEEK_MS;
      const daysLeft = Math.max(1, Math.ceil((unlockMs - Date.now()) / VIDEO_DAY_MS));
      return _videoLockedCard(v, daysLeft);
    }).join('');
  }
}

// Abre/cierra una tarjeta de video (acordeón).
function toggleVideoCard(id) {
  const body = document.getElementById('vcbody-' + id);
  const chev = document.getElementById('vcchev-' + id);
  if (!body) return;
  const isOpen = body.style.display !== 'none';
  body.style.display = isOpen ? 'none' : 'block';
  if (chev) chev.style.transform = isOpen ? '' : 'rotate(180deg)';
}

// Carga el reproductor de YouTube dentro de la tarjeta (al pulsar "Ver video").
function loadVideo(id) {
  const frame = document.getElementById('vcframe-' + id);
  if (!frame) return;
  frame.innerHTML = '<div style="position:relative; width:100%; aspect-ratio:16/9; background:#000; border-radius:12px; overflow:hidden;">'
    + '<iframe src="https://www.youtube.com/embed/' + id + '?rel=0&autoplay=1" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen style="position:absolute;inset:0;width:100%;height:100%;"></iframe>'
    + '</div>';
}

function renderAccesoRapido() {
  const el = document.getElementById('acceso-rapido');
  if (!el) return;
  el.innerHTML = [
    _accesoCard({ img: '/juanita/juanita-chancleta.webp', bg: '#ffd9dc', cardBg: '#fff1f2', cardBorder: '#fecdd3', title: 'Practicando con Juanita', text: 'Una mamá latina que te enseña sueco.', badge: 'snart tillgänglig', badgeCls: 'text-rose-600 bg-rose-100', onclick: "openComingSoon('/juanita/juanita-chancleta.webp','Practicando con Juanita','Muy pronto practicarás conversaciones guiadas con Juanita.','Entendido')" }),
    _accesoCard({ icon: '🇸🇪', bg: '#c6f6d5', cardBg: '#f0fdf4', cardBorder: '#bbf7d0', title: '¿Qué tan sueco eres?', text: 'Pon a prueba tus conocimientos.', badge: 'snart tillgänglig', badgeCls: 'text-emerald-600 bg-emerald-100', onclick: "openComingSoon('🇸🇪','¿Qué tan sueco eres?','Muy pronto podrás poner a prueba tus conocimientos.','Entendido')" }),
    _accesoCard({ icon: '🗺️', bg: '#bdeef2', cardBg: '#ecfeff', cardBorder: '#a5f3fc', title: 'Mi viaje por Suecia', text: 'Explora el mapa de Suecia mientras aprendes.', btn: 'Explorar', btnCls: 'text-cyan-700 bg-cyan-100', onclick: "openComingSoon('🗺️','Mi viaje por Suecia','Muy pronto comenzarás tu viaje por Suecia desbloqueando ciudades mientras completas actividades.','Entendido')" }),
    _accesoCard({ icon: '🏆', bg: '#e0d7fb', cardBg: '#f5f3ff', cardBorder: '#ddd6fe', title: 'Logros', text: 'Tus premios y medallas.', btn: 'Ver mis premios', btnCls: 'text-violet-600 bg-violet-100', onclick: "openLogros()" }),
    _accesoCard({ icon: '🎬', bg: '#dbeafe', cardBg: '#eff6ff', cardBorder: '#bfdbfe', title: 'Videos', text: 'Las clases de Sophie en video.', btn: 'Ver videos', btnCls: 'text-blue-700 bg-blue-100', onclick: "showView('videos')" })
  ].join('');
}
function renderInicio() {
  const sc = document.getElementById('streak-count'); if (sc) sc.textContent = getStudyStreak();
  renderObjetivo();
  renderContinua();
  renderAccesoRapido();
  try { syncNotifs(); renderNotifBadge(); } catch (e) {}
}

/* ── NOTIFICACIONES (campana junto a Mitt konto) ─────────────── */
// VERSIÓN DE CONTENIDO: súbela (+1) cada vez que agregues lecciones/ejercicios.
// Al subirla, los alumnos reciben el aviso "Nuevo contenido disponible" (una vez)
// y su porcentaje se recalcula solo (los denominadores son dinámicos).
const CONTENT_VERSION = { v: 1, note: 'Hemos añadido nuevo contenido a la plataforma.' };
function _getNotifs() { try { return JSON.parse(localStorage.getItem('sc_notifs') || '[]'); } catch (e) { return []; } }
function _saveNotifs(a) { try { localStorage.setItem('sc_notifs', JSON.stringify(a)); } catch (e) {} }
function _pushNotif(n) { const a = _getNotifs(); if (a.some(x => x.id === n.id)) return; a.unshift(n); _saveNotifs(a); }
// Genera avisos automáticos (p. ej. prueba de nivel disponible tras 7 días)
function syncNotifs() {
  const last = (typeof getLastNivel === 'function') ? getLastNivel() : null;
  if (last && last.ts) {
    const until = last.ts + NIVEL_COOLDOWN_MS;
    if (Date.now() >= until) {
      _pushNotif({ id: 'niveltest_' + last.ts, title: '📊 Prueba de nivel disponible', body: 'Ya pasó una semana. Puedes volver a hacer la prueba de nivel para medir tu avance.', ts: until, read: false });
    }
  }
  // Aviso de contenido nuevo (cuando sube CONTENT_VERSION.v)
  try {
    if (typeof CONTENT_VERSION !== 'undefined') {
      let seen = 0;
      try { seen = parseInt(localStorage.getItem('sc_content_ver') || '0', 10) || 0; } catch (e) {}
      if (seen === 0) {
        // Primera vez que vemos la versión: registrar sin molestar.
        try { localStorage.setItem('sc_content_ver', String(CONTENT_VERSION.v)); } catch (e) {}
      } else if (CONTENT_VERSION.v > seen) {
        _pushNotif({
          id: 'content_v' + CONTENT_VERSION.v,
          title: '✨ Nuevo contenido disponible',
          body: CONTENT_VERSION.note + ' Tu porcentaje de avance puede ajustarse, porque el material nuevo también cuenta para tu progreso. ¡Tus medallas conseguidas no se pierden!',
          ts: Date.now(), read: false
        });
        try { localStorage.setItem('sc_content_ver', String(CONTENT_VERSION.v)); } catch (e) {}
      }
    }
  } catch (e) {}
}
function notifUnread() { return _getNotifs().filter(n => !n.read).length; }
function renderNotifBadge() {
  const b = document.getElementById('notif-badge'); if (!b) return;
  const n = notifUnread();
  if (n > 0) { b.textContent = n > 9 ? '9+' : String(n); b.classList.remove('hidden'); }
  else b.classList.add('hidden');
}
function _fmtNotifDate(ts) { try { return new Date(ts).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return ''; } }
function openNotifs() {
  syncNotifs();
  const list = document.getElementById('notif-list');
  const a = _getNotifs();
  if (list) {
    if (!a.length) list.innerHTML = '<div class="text-center text-gray-400 text-sm py-8">No tienes notificaciones. 🔔</div>';
    else list.innerHTML = a.map(n => `<div class="rounded-2xl border ${n.read ? 'border-gray-100 bg-white' : 'border-blue-200 bg-blue-50'} p-3">
      <div class="font-bold text-gray-800 text-sm">${n.title}</div>
      <div class="text-xs text-gray-600 mt-0.5 leading-relaxed">${n.body}</div>
      <div class="text-[10px] text-gray-400 mt-1">${_fmtNotifDate(n.ts)}</div>
    </div>`).join('');
  }
  const m = document.getElementById('notif-modal'); if (m) m.classList.remove('hidden');
}
function closeNotifs() { const m = document.getElementById('notif-modal'); if (m) m.classList.add('hidden'); }
function markNotifsRead() {
  const a = _getNotifs(); a.forEach(n => n.read = true); _saveNotifs(a);
  renderNotifBadge(); closeNotifs();
}

/* ── GUÍA DE BIENVENIDA (onboarding por pasos) ──────────────────────
   Se muestra automáticamente la 1ª vez (o al subir ONBOARDING_VERSION,
   así también la ven los alumnos actuales tras la actualización).
   Botón "❓ Guía" para repetirla cuando quieran.                       */
const ONBOARDING_VERSION = 2;
const _ONB_SLIDES = [
  { icon: '👋', title: '¡Bienvenido/a a Sueco con Sophie!', text: 'Aquí aprendes sueco paso a paso. Te mostramos rapidito cómo funciona. Toca <b>«Siguiente»</b>.' },
  { icon: '🎯', title: 'Empieza con tu prueba de nivel', text: 'Responde unas preguntas y te ubicamos en tu nivel: <b>A, B, C o D</b>. Así practicas justo lo que necesitas.' },
  { icon: '📚', title: 'Todo está en «Aprender»', text: 'Ahí tienes: <b>Läsa</b> (leer), <b>Skriva</b> (escribir), <b>Tala</b> (hablar), <b>Hörförståelse</b> (escuchar), gramática y vocabulario.' },
  { icon: '✍️', title: 'Practica y te corregimos', text: 'Lee, escribe o responde. Puedes repetir las veces que quieras.' },
  { icon: '📈', title: 'Tu progreso se guarda solo', text: 'Cada actividad que completas sube tu <b>porcentaje de avance</b>. Se guarda en tu cuenta, así que <b>no lo pierdes</b> aunque cambies de teléfono o computadora.' },
  { icon: '🦌', title: 'Tu alce crece contigo', text: 'Arriba verás un <b>alce</b>: mientras más practicas y aciertas, evoluciona de <b>bebé a rey 👑</b>. Es tu compañero de avance — ¡hazlo crecer!' },
  { icon: '🏅', title: 'Gana tus medallas', text: 'Al dominar un nivel ganas tu medalla (<b>Bronce, Plata, Oro, Diamante</b>) y un certificado con tu nombre.' },
  { icon: '💬', title: '¿Dudas? Estamos aquí', text: 'Usa <b>«¿Necesitas ayuda?»</b> y te respondemos cuando lo necesites. ¡A empezar! 🚀' }
];
let _onbScheduled = false;
let _onbI = 0;
function showOnboarding() { _onbI = 0; _renderOnb(); const m = document.getElementById('onboarding-modal'); if (m) m.classList.remove('hidden'); }
function _renderOnb() {
  const s = _ONB_SLIDES[_onbI];
  const body = document.getElementById('onb-body');
  if (body) body.innerHTML = `<div class="text-6xl mb-3">${s.icon}</div><div class="font-black text-gray-800 text-xl mb-2">${s.title}</div><div class="text-gray-600 text-sm leading-relaxed">${s.text}</div>`;
  const dots = document.getElementById('onb-dots');
  if (dots) dots.innerHTML = _ONB_SLIDES.map((_, i) => `<span class="w-2 h-2 rounded-full ${i === _onbI ? 'bg-swe-blue' : 'bg-gray-300'}"></span>`).join('');
  const prev = document.getElementById('onb-prev'); if (prev) prev.classList.toggle('hidden', _onbI === 0);
  const next = document.getElementById('onb-next'); if (next) next.textContent = (_onbI === _ONB_SLIDES.length - 1) ? '🚀 ¡Empezar!' : 'Siguiente →';
}
function onbNext() { if (_onbI < _ONB_SLIDES.length - 1) { _onbI++; _renderOnb(); } else { closeOnboarding(); _highlightFirstAction(); } }
function onbPrev() { if (_onbI > 0) { _onbI--; _renderOnb(); } }
function closeOnboarding() {
  const m = document.getElementById('onboarding-modal'); if (m) m.classList.add('hidden');
  try { localStorage.setItem('scs_onboarding_seen', '1'); } catch (e) {}
  // Marca en la cuenta (cross-device): no volverá a aparecer en ningún dispositivo.
  try { if (typeof progressMark === 'function') progressMark('meta', 'onboarding', { status: 'completed' }); } catch (e) {}
}
function _highlightFirstAction() {
  const btn = document.getElementById('dash-test-btn');
  if (!btn) return;
  btn.classList.add('onb-pulse');
  try { btn.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
  setTimeout(() => btn.classList.remove('onb-pulse'), 6000);
}
// Aviso de actualización DINÁMICO — el admin lo define en el CMS de Notificaciones.
// Se muestra una sola vez por alumno y por id de aviso (localStorage + DB cross-device).
let _activeAnnId = null;
async function maybeShowAnnounce() {
  if (!window._sbSession) return;
  let ann = null;
  try {
    const cfg = await getStripeConfig();
    // Prioridad: notificación individual para ESTE alumno; si no, el aviso global.
    const myId = window._sbSession.id;
    const perStudent = cfg && cfg.studentNotifs && myId ? cfg.studentNotifs[myId] : null;
    ann = perStudent || (cfg && cfg.announce);
  } catch (e) {}
  if (!ann || !ann.id || ann.active === false) return;  // no hay aviso activo
  const key = 'ann_' + ann.id;
  let seenLocal = false, seenDB = false;
  try { seenLocal = !!localStorage.getItem('scs_' + key); } catch (e) {}
  try { seenDB = (typeof isCompleted === 'function') && isCompleted('meta', key); } catch (e) {}
  if (seenLocal || seenDB) return;      // ya lo vio → nunca más
  _activeAnnId = ann.id;
  const setTxt = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
  setTxt('ann-emoji', ann.emoji || '🎉');
  setTxt('ann-title', ann.title || 'Aviso');
  setTxt('ann-body', ann.body || '');
  setTimeout(() => { const m = document.getElementById('announce-modal'); if (m) m.classList.remove('hidden'); }, 1000);
}
function closeAnnounce() {
  const m = document.getElementById('announce-modal'); if (m) m.classList.add('hidden');
  if (!_activeAnnId) return;
  const key = 'ann_' + _activeAnnId;
  try { localStorage.setItem('scs_' + key, '1'); } catch (e) {}
  try { if (typeof progressMark === 'function') progressMark('meta', key, { status: 'completed' }); } catch (e) {}
}

// Aviso con botón de acción (p. ej. solicitud de reseña). Viene de admin-ops notif_for_me.
let _rqCurrent = null;
async function maybeShowReviewReq() {
  if (!window._sbSession) return;
  let list = [];
  try { const r = await adminOps('notif_for_me'); list = (r && r.notifications) || []; } catch (e) { return; }
  if (!list.length) return;
  const n = list[0];
  _rqCurrent = n;
  const nm = (window._sbSession.name || '').split(' ')[0] || '';
  const setTxt = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
  setTxt('rq-emoji', n.emoji || '💛');
  setTxt('rq-title', n.title || '');
  setTxt('rq-body', (n.body || '').replace(/\[nombre\]/g, nm || 'hola'));
  const act = document.getElementById('rq-action'); if (act) act.textContent = n.action_label || 'Dejar mi reseña';
  const later = document.querySelector('#revreq-modal button[onclick="revReqClose(true)"]');
  if (later) later.style.display = (n.dismissible === false) ? 'none' : '';
  // Espera a que no haya otro modal encima.
  setTimeout(() => {
    const ann = document.getElementById('announce-modal');
    if (ann && !ann.classList.contains('hidden')) return;
    const m = document.getElementById('revreq-modal'); if (m) m.classList.remove('hidden');
  }, 1600);
}
async function _rqMark(dismissed) {
  if (!_rqCurrent) return;
  try { await adminOps('notif_mark', { notification_id: _rqCurrent.id, dismissed: !!dismissed }); } catch (e) {}
}
function revReqAction() {
  const url = (_rqCurrent && _rqCurrent.action_url) || '/resenas';
  _rqMark(false);
  const m = document.getElementById('revreq-modal'); if (m) m.classList.add('hidden');
  const path = url.replace(/^\//, '');
  if (/^https?:/i.test(url)) { window.open(url, '_blank'); return; }
  if (/^rese[nñ]as$/i.test(path)) { showView('resenas'); try { if (typeof initResenasPage === 'function') initResenasPage(); } catch (e) {} return; }
  try { showView(path); } catch (e) { window.location.href = url; }
}
function revReqClose(later) {
  _rqMark(!!later);
  const m = document.getElementById('revreq-modal'); if (m) m.classList.add('hidden');
}

function maybeShowOnboarding() {
  // Solo DENTRO de la plataforma (con sesión de alumno), nunca en el landing.
  if (!window._sbSession) return;
  if (_onbScheduled) return;
  // ¿Ya la vio en ESTE dispositivo?
  let seenLocal = false;
  try { seenLocal = !!localStorage.getItem('scs_onboarding_seen'); } catch (e) {}
  // ¿Ya la vio en su CUENTA (en cualquier dispositivo)? Se guarda en user_progress (module_type='meta').
  let seenDB = false;
  try { seenDB = (typeof isCompleted === 'function') && isCompleted('meta', 'onboarding'); } catch (e) {}
  if (seenLocal || seenDB) {
    if (seenDB && !seenLocal) { try { localStorage.setItem('scs_onboarding_seen', '1'); } catch (e) {} }
    return; // ya la vio → no mostrar nunca más
  }
  // Primera vez de esta persona → mostrar una sola vez.
  _onbScheduled = true;
  setTimeout(showOnboarding, 800);
}

function renderHomeDashboard() {
  renderPaymentBanner();
  renderProfileWidget();
  renderDashboardProgress();
  renderInicio();
  const ring = document.getElementById('dash-ring-fg');
  if (!ring) return;
  const { avance, last } = computeAvance();

  // Anillo de avance
  ring.style.strokeDashoffset = (DASH_RING_C * (1 - avance / 100)).toFixed(1);
  const col = avance >= 70 ? '#7C3AED' : (avance >= 40 ? '#006AA7' : '#10B981');
  ring.setAttribute('stroke', col);
  const pctEl = document.getElementById('dash-pct');
  if (pctEl) { pctEl.textContent = avance + '%'; pctEl.style.color = col; }

  // Destrezas: 4 barras (gráfico). Se resalta la más floja.
  const skillsEl = document.getElementById('dash-skills');
  if (skillsEl) {
    const order = ['las', 'hor', 'skriv', 'tala'];
    const has = last && last.skills;
    let weakKey = null;
    if (has) {
      let min = 101;
      order.forEach(k => { const v = last.skills[k] != null ? last.skills[k] : 0; if (v < min) { min = v; weakKey = k; } });
    }
    const rows = order.map(k => {
      const sk = LEVEL_TEST.skills[k];
      const v = has ? (last.skills[k] != null ? last.skills[k] : 0) : 0;
      const isWeak = k === weakKey;
      return `<div class="flex items-center gap-2 ${isWeak ? 'ring-1 ring-amber-300 bg-amber-50 rounded-lg px-1.5 py-1 -mx-0.5' : ''}" title="${sk.es} · ${sk.label}">
        <span class="text-base sm:text-sm w-5 sm:w-4 text-center flex-shrink-0">${sk.icon}</span>
        <span class="text-[12px] sm:text-[10px] font-semibold w-24 sm:w-16 flex-shrink-0 leading-tight ${isWeak ? 'text-amber-700' : 'text-gray-500'}">${sk.es}</span>
        <div class="flex-1 h-2.5 bg-gray-100 rounded-full overflow-hidden">
          <div class="h-full rounded-full" style="width:${has ? v : 6}%; background:${has ? sk.color : '#E5E7EB'}; transition:width .8s ease;"></div>
        </div>
        <span class="text-[11px] sm:text-[10px] font-bold w-8 sm:w-7 text-right ${isWeak ? 'text-amber-600' : 'text-gray-400'}">${has ? v + '%' : '–'}</span>
      </div>`;
    }).join('');
    const caption = has && weakKey
      ? `<div class="text-[10px] text-amber-600 font-bold text-center mt-2">🎯 Enfócate en ${LEVEL_TEST.skills[weakKey].es}</div>`
      : (!has ? `<div class="text-[10px] text-gray-400 text-center mt-2">Haz la prueba para medir esto</div>` : '');
    skillsEl.innerHTML = rows + caption;
  }

  // Botón de la prueba de nivel (azul) — bloqueado 7 días tras hacerla
  const testBtn = document.getElementById('dash-test-btn');
  if (testBtn) {
    const lock = (typeof nivelLockUntil === 'function') ? nivelLockUntil() : null;
    if (!last) { testBtn.textContent = '🎯 Hacer la prueba de nivel'; testBtn.disabled = false; testBtn.classList.remove('opacity-60', 'cursor-not-allowed'); }
    else if (lock) { testBtn.textContent = '🔒 Disponible el ' + _fmtNivelDate(lock); testBtn.disabled = true; testBtn.classList.add('opacity-60', 'cursor-not-allowed'); }
    else { testBtn.textContent = '🔄 Repetir prueba de nivel'; testBtn.disabled = false; testBtn.classList.remove('opacity-60', 'cursor-not-allowed'); }
  }

  // Chip "por corregir" (en qué mejorar ya mismo)
  const fixBtn = document.getElementById('dash-fix-btn');
  const fixCount = document.getElementById('dash-fix-count');
  const mistakes = (typeof getMistakes === 'function') ? getMistakes().length : 0;
  if (fixBtn && fixCount) {
    if (mistakes > 0) { fixCount.textContent = mistakes; fixBtn.classList.remove('hidden'); fixBtn.classList.add('inline-flex'); }
    else { fixBtn.classList.add('hidden'); fixBtn.classList.remove('inline-flex'); }
  }

  // Alce (älg): crece GRADUALMENTE con el avance — el bebé se mantiene y no salta al hacer la prueba
  const mooseEl = document.getElementById('dash-moose');
  const mLabel = document.getElementById('dash-baby-label');
  const mSub = document.getElementById('dash-moose-sub');
  const ALCE_STAGES = [
    [0, 'Alce bebé', '¡Aquí empieza todo!'],
    [1, 'Alce joven', 'Vas creciendo 💪'],
    [2, 'Alce adulto', '¡Ya casi llegas!'],
    [3, 'Alce rey 👑', '¡Eres un rey! 👑'],
  ];
  const si = avance >= 75 ? 3 : (avance >= 50 ? 2 : (avance >= 25 ? 1 : 0));
  const stage = ALCE_STAGES[si][0];
  if (mooseEl) mooseEl.innerHTML = mooseVisual(stage);
  if (mLabel) mLabel.textContent = ALCE_STAGES[si][1];
  if (mSub) mSub.textContent = ALCE_STAGES[si][2];
}


// ═══════════════════════════════════════════════════════════
//  SECCIÓN TEORÍA — camino del estudiante (leer → practicar → ✓)
//  Progreso en localStorage con forma Supabase-ready (una sola clave).
// ═══════════════════════════════════════════════════════════
const theoryState = { unitId: null, card: 0 };

// ── Progreso de Teoría ──
// Fuente de verdad = Supabase (user_progress). localStorage es solo caché rápida
// (para pintar al instante y funcionar offline). Al leer, superponemos lo de
// Supabase para que el progreso sincronice entre dispositivos.
function getTheoryProgress() {
  let p = {};
  try { p = JSON.parse(localStorage.getItem('sc_theory') || '{}'); } catch (e) { p = {}; }
  try {
    if (typeof UNIFIED_PROGRESS === 'object' && UNIFIED_PROGRESS) {
      for (const k in UNIFIED_PROGRESS) {
        if (k.indexOf('theory|') === 0 && UNIFIED_PROGRESS[k].status === 'completed') {
          const id = k.slice(7);
          p[id] = { ...(p[id] || {}), read: true, done: true, bestScore: Math.max((p[id] && p[id].bestScore) || 0, (UNIFIED_PROGRESS[k].score || 0) / 100) };
        }
      }
    }
  } catch (e) {}
  return p;
}
function saveTheoryProgress(p) {
  try { localStorage.setItem('sc_theory', JSON.stringify(p)); } catch (e) {}
}
function theoryUnitStatus(id) { return getTheoryProgress()[id] || {}; }
function markTheoryRead(id) {
  const p = getTheoryProgress(); const cur = p[id] || {};
  p[id] = { ...cur, read: true }; saveTheoryProgress(p);
}
function markTheoryDone(id, score) {
  const p = getTheoryProgress(); const cur = p[id] || {};
  p[id] = {
    read: true, done: true,
    bestScore: Math.max(cur.bestScore || 0, score || 0),
    date: new Date().toISOString().slice(0, 10)
  };
  saveTheoryProgress(p);
  // Fuente de verdad: Supabase (una fila por lección, upsert). Idempotente.
  try {
    if (typeof markCompleted === 'function') {
      const u = (typeof THEORY_DATA !== 'undefined' && THEORY_DATA.units) ? THEORY_DATA.units.find(x => String(x.id) === String(id)) : null;
      markCompleted('theory', id, u ? u.level : null, Math.round((score || 0) * 100));
    }
  } catch (e) {}
}

// ── Camino (lista de unidades) ───────────────────────────────
function showTheory() {
  if (!requireAccess()) return;
  stopSpeech();
  showView('theory');
  renderTheoryPath();
}

const THEORY_LEVEL_COLORS = { A: '#10B981', B: '#3B82F6', C: '#F59E0B', D: '#8B5CF6' };
const LEVEL_LABEL = { A: 'Principiante', B: 'Básico', C: 'Intermedio', D: 'Avanzado' };
const LEVEL_SFI   = { A: 'SFI A', B: 'SFI B', C: 'SFI C', D: 'SFI D' };
function theoryColor(u) { return THEORY_LEVEL_COLORS[(u && u.level) || 'A'] || '#10B981'; }

function theoryGoLevel(lvl) {
  const el = document.getElementById('theory-level-' + lvl);
  if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderTheoryTabs(units, p) {
  const tabsEl = document.getElementById('theory-tabs');
  if (!tabsEl) return;
  const seen = [];
  units.forEach(u => { const l = u.level || 'A'; if (!seen.includes(l)) seen.push(l); });
  tabsEl.innerHTML = seen.map(l => {
    const col = THEORY_LEVEL_COLORS[l] || '#10B981';
    const inLevel = units.filter(x => (x.level || 'A') === l);
    const doneLevel = inLevel.filter(x => p[x.id] && p[x.id].done).length;
    const full = doneLevel === inLevel.length && inLevel.length > 0;
    return `
      <button onclick="theoryGoLevel('${l}')"
        class="flex-shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-bold border-2 transition-all card-hover"
        style="background:${col}18; color:${col}; border-color:${col}55;">
        <span class="w-5 h-5 rounded-full flex items-center justify-center text-white text-[10px] font-black" style="background:${col};">${full ? '✓' : l}</span>
        ${LEVEL_LABEL[l] || l}
      </button>`;
  }).join('');
}

function renderTheoryPath() {
  const wrap = document.getElementById('theory-path');
  if (!wrap) return;
  const units = (typeof THEORY_DATA !== 'undefined' && THEORY_DATA.units) ? THEORY_DATA.units : [];
  const p = getTheoryProgress();
  const doneCount = units.filter(u => p[u.id] && p[u.id].done).length;
  const firstOpen = units.findIndex(u => !(p[u.id] && p[u.id].done));

  renderTheoryTabs(units, p);

  const bar = document.getElementById('theory-progress-bar');
  if (bar) bar.style.width = units.length ? Math.round(doneCount / units.length * 100) + '%' : '0%';
  const lbl = document.getElementById('theory-progress-label');
  if (lbl) lbl.textContent = `${doneCount} de ${units.length} lecciones completadas`;

  let html = '';
  let curLevel = null;
  units.forEach((u, i) => {
    const lvl = (u.level || 'A');
    const col = theoryColor(u);
    // Encabezado cuando empieza un nivel nuevo
    if (lvl !== curLevel) {
      curLevel = lvl;
      const inLevel = units.filter(x => (x.level || 'A') === lvl);
      const doneLevel = inLevel.filter(x => p[x.id] && p[x.id].done).length;
      const restan = inLevel.length - doneLevel;
      const nota = restan === 0
        ? '¡Nivel completado! 🎉'
        : `${doneLevel} de ${inLevel.length} lecciones · te faltan ${restan} para el siguiente nivel`;
      html += `
        <div id="theory-level-${lvl}" class="flex items-center gap-2 mb-2" style="margin-top:${i === 0 ? '0' : '1.5rem'}; scroll-margin-top:12px;">
          <div class="w-9 h-9 rounded-xl flex items-center justify-center text-white font-black shadow" style="background:linear-gradient(135deg, ${col}, ${col}cc);">${lvl}</div>
          <div class="flex-1">
            <div class="text-sm font-extrabold text-gray-700">${LEVEL_LABEL[lvl] || lvl} <span class="text-[10px] font-semibold px-1.5 py-0.5 rounded-full align-middle" style="background:${col}22; color:${col};">${LEVEL_SFI[lvl] || ('SFI ' + lvl)}</span></div>
            <div class="text-[11px] text-gray-400">${nota}</div>
          </div>
        </div>`;
    }
    const st = p[u.id] || {};
    const done = !!st.done;
    const isNext = i === firstOpen;
    const badge = done
      ? `<div class="w-9 h-9 rounded-full flex items-center justify-center text-white text-lg shadow flex-shrink-0" style="background:${col};">✓</div>`
      : `<div class="w-9 h-9 rounded-full flex items-center justify-center text-lg shadow-sm flex-shrink-0" style="background:${col}22;">${u.icon || '📘'}</div>`;
    const ring = isNext ? `box-shadow:0 0 0 3px ${col}66;` : '';
    html += `
      <div onclick="openTheoryUnit('${u.id}')"
           class="rounded-2xl p-4 shadow-md border-2 cursor-pointer card-hover flex items-center gap-3"
           style="background:linear-gradient(135deg, ${col}12, ${col}22); border-color:${col}40; ${ring}">
        ${badge}
        <div class="flex-1 min-w-0">
          <div class="font-bold text-gray-800 text-sm leading-tight">${u.title}</div>
          <div class="text-xs text-gray-500 truncate">${u.subtitle || ''}</div>
        </div>
        ${isNext && !done ? `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full flex-shrink-0" style="background:${col}; color:#fff;">Empieza aquí</span>` : ''}
        <span class="text-lg flex-shrink-0" style="color:${col};">→</span>
      </div>`;
  });
  wrap.innerHTML = html;
}

// ── Lector de la lección (tarjetas) ──────────────────────────
function openTheoryUnit(id) {
  const u = THEORY_DATA.units.find(x => x.id === id);
  if (!u) return;
  theoryState.unitId = id;
  theoryState.card = 0;
  showView('theory-lesson');
  renderTheoryCard();
}

function renderTheoryCard() {
  const u = THEORY_DATA.units.find(x => x.id === theoryState.unitId);
  if (!u) return;
  const col = theoryColor(u);
  const cards = u.cards || [];
  const i = Math.max(0, Math.min(theoryState.card, cards.length - 1));
  theoryState.card = i;
  const c = cards[i] || {};
  const isLast = i === cards.length - 1;

  const titleEl = document.getElementById('theory-lesson-title');
  if (titleEl) titleEl.textContent = u.title;
  const subEl = document.getElementById('theory-lesson-sub');
  if (subEl) subEl.textContent = `Tarjeta ${i + 1} de ${cards.length}`;

  const dots = document.getElementById('theory-dots');
  if (dots) dots.innerHTML = cards.map((_, k) =>
    `<span style="width:8px;height:8px;border-radius:50%;background:${k === i ? col : '#D1D5DB'};display:inline-block;"></span>`
  ).join('');

  const body = document.getElementById('theory-card-body');
  if (body) body.innerHTML = `
    <div class="text-4xl mb-3">${c.icon || u.icon || '📘'}</div>
    ${c.title ? `<h2 class="text-lg font-extrabold text-gray-800 mb-3" style="color:${col};">${c.title}</h2>` : ''}
    <div class="text-gray-700 leading-relaxed" style="font-size:1.02rem;">${c.body || ''}</div>
    ${c.example ? `<div class="mt-4 rounded-xl p-3 text-sm" style="background:${col}12; border-left:4px solid ${col};">${c.example}</div>` : ''}
  `;

  const prev = document.getElementById('theory-prev');
  if (prev) prev.style.visibility = i === 0 ? 'hidden' : 'visible';
  const next = document.getElementById('theory-next');
  const finish = document.getElementById('theory-finish');
  if (next) next.classList.toggle('hidden', isLast);
  if (finish) {
    finish.classList.toggle('hidden', !isLast);
    finish.textContent = u.grammarTopicId ? '✅ ¡Entendido! Practicar' : '✅ Marcar como completada';
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function theoryNext() {
  const u = THEORY_DATA.units.find(x => x.id === theoryState.unitId);
  if (!u) return;
  if (theoryState.card < u.cards.length - 1) { theoryState.card++; renderTheoryCard(); }
}
function theoryPrev() {
  if (theoryState.card > 0) { theoryState.card--; renderTheoryCard(); }
}

// ── Fin de la lectura → practicar (o completar si no hay práctica) ──
function theoryFinish() {
  const u = THEORY_DATA.units.find(x => x.id === theoryState.unitId);
  if (!u) return;
  if (u.grammarTopicId && typeof startGrammarTopic === 'function') {
    markTheoryDone(u.id, theoryUnitStatus(u.id).bestScore || 0.7);
    grammarState.fromTheory = u.id;
    startGrammarTopic(u.grammarTopicId);
  } else {
    markTheoryDone(u.id, 1);
    showTheory();
    if (typeof showToast === 'function') showToast('¡Lección completada! ✓', 'success');
  }
}

// ── Volver a la Teoría desde el resultado de la práctica ─────
function backToTheory() {
  if (typeof grammarState !== 'undefined') grammarState.fromTheory = null;
  showTheory();
}
