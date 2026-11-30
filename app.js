import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_ANON_KEY, VAPID_PUBLIC_KEY, GASTOS_URL } from './config.js';

const appEl = document.getElementById('app');
const sheetEl = document.getElementById('sheet');
const toastEl = document.getElementById('toast');

// ---------------------------------------------------------------- utilidades
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
const diff = (a, b) => Math.round((parse(a) - parse(b)) / 86400000);
const hoy = () => iso(new Date());
const dow = (s) => parse(s).getDay();
const hhmm = (t) => (t ? t.slice(0, 5) : '');
const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const DIAS_L = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const fechaLarga = (s) => { const d = parse(s); return `${DIAS_L[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()]}`; };
const fechaCorta = (s) => { const d = parse(s); return `${DIAS[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`; };
const ORDEN_SEMANA = [1, 2, 3, 4, 5, 6, 0];

const ICON = {
  campana: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
  hoy: '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  agenda: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  tareas: '<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  compras: '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.5 12h11L21 7H6"/>',
  mas: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  ok: '<path d="M5 12l5 5 9-10"/>',
  lapiz: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  basura: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/>'
};
const svg = (k, size = 24, color = 'currentColor', w = 2) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg>`;

// tinte claro a partir del color de la persona
const tinte = (hex) => {
  const n = parseInt((hex || '#2E7D4F').slice(1), 16);
  const mix = (c) => Math.round(c + (255 - c) * 0.86);
  return `rgb(${mix(n >> 16)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
};

let toastTimer;
function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('on'), 2800);
}

// ---------------------------------------------------------------- configuración
if (SUPABASE_URL.includes('TU-PROYECTO')) {
  appEl.innerHTML = `<div class="login"><div class="logo">App <span>Familia</span></div>
    <p>Falta configurar la conexión. Completá <b>config.js</b> con la URL y la clave de tu proyecto de Supabase (ver README.md).</p></div>`;
  throw new Error('config.js sin completar');
}

const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ---------------------------------------------------------------- estado
const S = {
  session: null, me: null, screen: 'hoy', day: hoy(), week: 0, filtro: 'todos', verHechas: false,
  personas: [], eventos: [], tareas: [], compras: [], vencimientos: [], menu: [], contactos: [], notas: [],
  premio: null, notifs: []
};

const QUERIES = {
  personas: () => sb.from('personas').select('*').order('orden'),
  eventos: () => sb.from('eventos').select('*').gte('fecha', addDays(hoy(), -30)).order('fecha').order('hora', { nullsFirst: true }),
  tareas: () => sb.from('tareas').select('*').order('created_at'),
  compras: () => sb.from('compras').select('*').order('created_at', { ascending: false }),
  vencimientos: () => sb.from('vencimientos').select('*').order('fecha'),
  menu: () => sb.from('menu').select('*').order('dia'),
  contactos: () => sb.from('contactos').select('*').order('nombre'),
  notas: () => sb.from('notas').select('*').order('created_at', { ascending: false }),
  premio: () => sb.from('premio').select('*').eq('id', 1).maybeSingle(),
  notificaciones: () => sb.from('notificaciones').select('*').order('created_at', { ascending: false }).limit(50)
};
const KEY = { notificaciones: 'notifs' };

async function refresh(table) {
  const { data, error } = await QUERIES[table]();
  if (error) { console.error(table, error); return; }
  S[KEY[table] || table] = data ?? (table === 'premio' ? null : []);
}

async function loadAll() {
  await Promise.all(Object.keys(QUERIES).map(refresh));
  S.me = S.personas.find((p) => p.user_id === S.session.user.id) || null;
}

// cambios en tiempo real
let channel;
const pendientes = new Set();
let refreshTimer;
function subscribe() {
  if (channel) sb.removeChannel(channel);
  channel = sb.channel('familia');
  Object.keys(QUERIES).forEach((table) => {
    channel.on('postgres_changes', { event: '*', schema: 'public', table }, (payload) => {
      if (!modoJuli && table === 'notificaciones' && payload.eventType === 'INSERT' && S.me && payload.new.para_persona_id === S.me.id) {
        toast(payload.new.texto);
      }
      pendientes.add(table);
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(async () => {
        const tablas = [...pendientes]; pendientes.clear();
        await Promise.all(tablas.map(refresh));
        render();
      }, 250);
    });
  });
  channel.subscribe();
}

// al volver a la app, refrescar todo (por si el celu cortó la conexión)
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState === 'visible' && S.session && S.me) {
    S.day = S.day || hoy();
    await loadAll(); render();
  }
});

async function run(promise, okMsg) {
  const { error } = await promise;
  if (error) { toast('Error: ' + error.message); throw error; }
  if (okMsg) toast(okMsg);
}

// ---------------------------------------------------------------- helpers de dominio
const persona = (id) => S.personas.find((p) => p.id === id);
const adultos = () => S.personas.filter((p) => p.tipo === 'adulto');
const juli = () => S.personas.find((p) => p.tipo === 'nena');
const esDeJuli = (t) => persona(t.responsable_id)?.tipo === 'nena';
const kid = () => esc(juli()?.nombre || 'la nena');
const LS = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} }
};
let modoJuli = LS.get('modoJuli') === '1';
async function hashPin(pin) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('familia:' + pin));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const chip = (id, prefijo = '') => {
  const p = persona(id);
  if (!p) return '';
  return `<span class="chip" style="background:${tinte(p.color)};color:${esc(p.color)}">${esc(prefijo + p.nombre)}</span>`;
};
const colorDe = (id) => persona(id)?.color || '#2E7D4F';

function tareaToca(t, d) {
  if (t.repeticion === 'diaria') return true;
  if (t.repeticion === 'dias') return (t.dias || []).includes(dow(d));
  return (!t.hecha_en || t.hecha_en === d) && (!t.fecha || t.fecha <= d);
}
function textoRepeticion(t) {
  if (t.repeticion === 'diaria') return 'Todos los días';
  if (t.repeticion === 'dias') {
    const ds = ORDEN_SEMANA.filter((d) => (t.dias || []).includes(d)).map((d) => DIAS[d]);
    return ds.length ? ds.join(', ') : 'Sin días elegidos';
  }
  return t.fecha ? 'Para el ' + fechaCorta(t.fecha) : 'Una vez';
}
function urgencia(dias) {
  if (dias <= 5) return ['#FDE2DC', '#9F2D16'];
  if (dias <= 15) return ['#FFF0C7', '#7A4F00'];
  return ['#E2F3E8', '#2E6B45'];
}
const textoQuedan = (n) => n < 0 ? `Venció hace ${-n} d` : n === 0 ? 'Vence hoy' : n === 1 ? 'Mañana' : `En ${n} días`;

function checkBtn(action, id, done, color, label, cuadrado = false) {
  return `<button class="check${cuadrado ? ' cuadrado' : ''}" data-a="${action}" data-id="${esc(id)}" aria-pressed="${done}" aria-label="${esc(label)}"
    style="border-color:${esc(color)};background:${done ? esc(color) : '#fff'}">${done ? svg('ok', 16, '#fff', 3.5) : ''}</button>`;
}

// ---------------------------------------------------------------- pantallas
const TITULOS = { hoy: '', agenda: 'Agenda', tareas: 'Quehaceres', compras: 'Compras', mas: 'Más', tramites: 'Trámites',
  menu: 'Menú semanal', contactos: 'Contactos y notas', nena: '' };
const SUB = ['tramites', 'menu', 'contactos', 'nena'];

function render() {
  if (!S.session) return renderLogin();
  if (!S.me) return renderSinVincular();

  // conservar foco y texto de un input mientras se redibuja
  const act = document.activeElement;
  const keep = act && act.id && appEl.contains(act) ? { id: act.id, v: act.value, s: act.selectionStart } : null;

  if (modoJuli) {
    appEl.innerHTML = `<main class="modo-juli">${PANTALLAS.nena()}</main>`;
    return;
  }

  const d = hoy();
  const sinLeer = S.notifs.filter((n) => !n.leida).length;
  const titulo = S.screen === 'hoy' ? `Hola, ${esc(S.me.nombre)}` : S.screen === 'nena' ? `Vista de ${kid()}` : TITULOS[S.screen];
  const tab = (id, label) => `<button data-a="go" data-s="${id}" class="${S.screen === id || (id === 'mas' && SUB.includes(S.screen)) ? 'sel' : ''}">${svg(id)}${label}</button>`;

  appEl.innerHTML = `
  <header class="top">
    <div><div class="fecha">${fechaLarga(d)}</div><h1>${titulo}</h1></div>
    <div class="top-der">
      <span class="yo" style="background:${tinte(S.me.color)};color:${esc(S.me.color)}"><i style="background:${esc(S.me.color)}"></i>${esc(S.me.nombre)}</span>
      <button class="campana" data-a="abrirNotifs" aria-label="Notificaciones (${sinLeer} sin leer)">${svg('campana', 22)}${sinLeer ? `<span class="badge">${sinLeer}</span>` : ''}</button>
    </div>
  </header>
  <main>${(PANTALLAS[S.screen] || PANTALLAS.hoy)()}</main>
  <nav class="tabs"><div class="in">${tab('hoy', 'Hoy')}${tab('agenda', 'Agenda')}${tab('tareas', 'Tareas')}${tab('compras', 'Compras')}${tab('mas', 'Más')}</div></nav>`;

  if (keep) {
    const el = document.getElementById(keep.id);
    if (el) { el.value = keep.v; el.focus(); try { el.setSelectionRange(keep.s, keep.s); } catch {} }
  }
}

const PANTALLAS = {
  hoy() {
    const d = hoy(), manana = addDays(d, 1);
    const traslados = S.eventos.filter((e) => (e.fecha === d || e.fecha === manana) && (e.lleva_id || e.busca_id));
    const deHoy = S.eventos.filter((e) => e.fecha === d);
    const tareas = S.tareas.filter((t) => !esDeJuli(t) && tareaToca(t, d));
    const venc = S.vencimientos.filter((v) => !v.hecho && diff(v.fecha, d) <= Math.max(v.aviso_dias, 15)).slice(0, 2);
    const pendComp = S.compras.filter((c) => !c.comprado).length;
    const cena = S.menu.find((m) => m.dia === dow(d));

    return `
    <section class="card calida">
      <h2>Traslados de hoy y mañana</h2>
      ${traslados.length ? traslados.map((e) => `
        <div class="fila"><div class="txt"><span class="t">${esc(e.titulo)}</span>
          <span class="chico">${e.fecha === d ? 'Hoy' : 'Mañana'}${e.hora ? ' · ' + hhmm(e.hora) : ''}</span></div>
          <div class="chips">${chip(e.lleva_id, 'Lleva ')}${chip(e.busca_id, 'Busca ')}</div></div>`).join('')
        : '<p class="vacio">No hay traslados cargados. Al crear un evento podés elegir quién lleva y quién busca.</p>'}
    </section>

    <section class="card">
      <h2>Quehaceres de hoy</h2>
      ${tareas.length ? tareas.map((t) => filaTarea(t, d)).join('') : '<p class="vacio">Nada para hoy 🎉</p>'}
    </section>

    <div class="grid2">
      ${venc.length ? (() => { const v = venc[0]; const n = diff(v.fecha, d); const [bg, fg] = urgencia(n);
        return `<button class="tile" data-a="go" data-s="tramites" style="background:${bg}"><span class="k" style="color:${fg}">VENCE PRONTO</span>
          <span class="v">${esc(v.titulo)}</span><span class="s" style="color:${fg}">${textoQuedan(n)}</span></button>`; })()
        : `<button class="tile" data-a="go" data-s="tramites" style="background:#E2F3E8"><span class="k" style="color:#2E6B45">VENCIMIENTOS</span><span class="v">Todo al día</span></button>`}
      <button class="tile" data-a="go" data-s="compras" style="background:#E2F3E8"><span class="k" style="color:#2E6B45">COMPRAS</span>
        <span class="v">${pendComp} por comprar</span><span class="s" style="color:#2E6B45">Ver lista ›</span></button>
    </div>

    <button class="tile ancho" data-a="go" data-s="menu"><span><span class="k" style="color:var(--suave)">CENA DE HOY</span><br>
      <span class="v">${esc(cena?.comida || 'Sin planear')}</span></span><span style="font-weight:800;color:var(--naranja)">Menú ›</span></button>

    <section class="card">
      <h2>Hoy en la agenda</h2>
      ${deHoy.length ? deHoy.map((e) => `<div class="fila"><span class="t" style="flex:1">${esc(e.titulo)}</span>
        <span style="font-weight:800;color:${esc(colorDe(e.persona_id))}">${hhmm(e.hora) || 'Todo el día'}</span></div>`).join('')
        : '<p class="vacio">Sin eventos hoy.</p>'}
    </section>`;
  },

  agenda() {
    const inicio = addDays(hoy(), S.week * 7);
    const dias = Array.from({ length: 7 }, (_, i) => addDays(inicio, i));
    if (!dias.includes(S.day)) S.day = dias[0];
    const evs = S.eventos.filter((e) => e.fecha === S.day);
    return `
    <div class="dias">
      <button class="flecha" data-a="semana" data-n="-1" aria-label="Semana anterior">‹</button>
      ${dias.map((x) => { const tiene = S.eventos.some((e) => e.fecha === x); const sel = x === S.day;
        return `<button class="dia${sel ? ' sel' : ''}" data-a="dia" data-d="${x}" aria-label="${fechaLarga(x)}">
          <span class="w">${x === hoy() ? 'Hoy' : DIAS[dow(x)]}</span><span class="n">${parse(x).getDate()}</span>
          <span class="p" style="background:${tiene ? (sel ? '#fff' : 'var(--acento)') : 'transparent'}"></span></button>`; }).join('')}
      <button class="flecha" data-a="semana" data-n="1" aria-label="Semana siguiente">›</button>
    </div>
    <h2>${fechaLarga(S.day)}</h2>
    ${evs.length ? evs.map((e) => `
      <button class="card evento linkbtn" data-a="editEvento" data-id="${e.id}" style="padding:14px 16px">
        <span class="barra" style="background:${esc(colorDe(e.persona_id))}"></span>
        <span class="txt" style="flex:1;display:flex;flex-direction:column;gap:4px">
          <span class="fila"><span class="t" style="flex:1;font-size:16px">${esc(e.titulo)}</span>
            <span style="font-weight:800;color:${esc(colorDe(e.persona_id))}">${hhmm(e.hora) || 'Todo el día'}</span></span>
          ${e.nota ? `<span class="chico">${esc(e.nota)}</span>` : ''}
          <span class="chips">${e.persona_id ? chip(e.persona_id) : '<span class="chip" style="background:#E2F3E8;color:#2E7D4F">Familia</span>'}${chip(e.lleva_id, 'Lleva ')}${chip(e.busca_id, 'Busca ')}</span>
        </span>
      </button>`).join('') : '<p class="vacio" style="text-align:center;padding:16px 0">Día libre, sin eventos.</p>'}
    <button class="btn-nuevo" data-a="nuevoEvento">+ Nuevo evento</button>`;
  },

  tareas() {
    const d = hoy();
    // Las tareas de Juli solo aparecen con su filtro (y en su pantalla), no en "Todos"
    const visibles = S.tareas.filter((t) => S.filtro === 'todos' ? !esDeJuli(t) : t.responsable_id === S.filtro);
    const terminadas = visibles.filter((t) => t.repeticion === 'unica' && t.hecha_en && t.hecha_en < d);
    const activas = visibles.filter((t) => !terminadas.includes(t))
      .sort((a, b) => (a.hecha_en === d) - (b.hecha_en === d) || tareaToca(b, d) - tareaToca(a, d));
    const pend = (id) => S.tareas.filter((t) => t.responsable_id === id && tareaToca(t, d) && t.hecha_en !== d).length;
    const pills = [{ id: 'todos', nombre: 'Todos' }, ...S.personas];
    return `
    <div class="pills">${pills.map((p) => `<button class="pill${S.filtro === p.id ? ' sel' : ''}" data-a="filtro" data-id="${p.id}">${esc(p.nombre)}</button>`).join('')}</div>
    <p class="chico" style="margin:0;font-weight:700">Pendientes hoy: ${S.personas.map((p) => `${esc(p.nombre)} ${pend(p.id)}`).join(' · ')}</p>
    ${activas.map((t) => `<div class="item">${filaTarea(t, d, true)}</div>`).join('') || '<p class="vacio">No hay tareas.</p>'}
    <button class="btn-nuevo" data-a="nuevaTarea">+ Nueva tarea</button>
    ${terminadas.length ? `
      <button class="btn-ghost" data-a="verHechas">${S.verHechas ? 'Ocultar' : 'Ver'} terminadas (${terminadas.length})</button>
      ${S.verHechas ? terminadas.map((t) => `<div class="item">${filaTarea(t, d, true)}</div>`).join('') +
        '<button class="btn-danger" data-a="borrarTerminadas">Borrar terminadas</button>' : ''}` : ''}`;
  },

  compras() {
    const pend = S.compras.filter((c) => !c.comprado);
    const comp = S.compras.filter((c) => c.comprado);
    const fila = (c) => `<div class="item fila${c.comprado ? ' hecho' : ''}">
      ${checkBtn('toggleCompra', c.id, c.comprado, '#2E7D4F', 'Marcar comprado: ' + c.nombre, true)}
      <span class="txt"><span class="t">${esc(c.nombre)}</span></span>
      <span class="chico">${esc(persona(c.agregado_por)?.nombre || '')}</span></div>`;
    return `
    <form class="agregar" data-form="compra">
      <label for="nuevo-item" class="oculto">Agregar a la lista</label>
      <input id="nuevo-item" name="nombre" placeholder="Agregar algo…" autocomplete="off" enterkeyhint="done">
      <button class="btn-primary">Agregar</button>
    </form>
    ${pend.map(fila).join('') || '<p class="vacio">La lista está vacía.</p>'}
    ${comp.length ? `<p class="seccion">EN EL CHANGO (${comp.length})</p>${comp.map(fila).join('')}
      <button class="btn-ghost" data-a="quitarComprados">Quitar lo comprado</button>` : ''}`;
  },

  mas() {
    const d = hoy();
    const urg = S.vencimientos.filter((v) => !v.hecho && diff(v.fecha, d) <= v.aviso_dias).length;
    const planeadas = S.menu.filter((m) => m.comida).length;
    const permiso = 'Notification' in window ? Notification.permission : 'no-soportado';
    return `
    <div class="grid2">
      <button class="tile" data-a="go" data-s="tramites" style="background:#FDE2DC"><span class="v">Trámites y vencimientos</span>
        <span class="s" style="color:#9F2D16">${urg ? urg + ' para atender' : 'Todo al día'}</span></button>
      <button class="tile" data-a="go" data-s="menu" style="background:#FFF0C7"><span class="v">Menú semanal</span>
        <span class="s" style="color:#7A4F00">${planeadas} de 7 cenas</span></button>
      <button class="tile" data-a="go" data-s="contactos" style="background:#E3EEFA"><span class="v">Contactos y notas</span>
        <span class="s" style="color:#1E5FA8">${S.contactos.length} contactos</span></button>
      <button class="tile" data-a="go" data-s="nena" style="background:#F1E6F8"><span class="v">Vista de ${kid()}</span>
        <span class="s" style="color:#7B3FA0">★ ${S.premio?.estrellas ?? 0} estrellas</span></button>
      ${GASTOS_URL ? `<a class="tile ancho" href="${esc(GASTOS_URL)}" target="_blank" rel="noopener"><span class="v">App de gastos</span><span style="font-weight:800;color:var(--naranja)">Abrir ↗</span></a>` : ''}
    </div>
    <p class="seccion">AJUSTES</p>
    <section class="card">
      <div class="fila"><span class="txt"><span class="t">Notificaciones en este celular</span>
        <span class="chico">${permiso === 'granted' ? 'Activadas' : permiso === 'denied' ? 'Bloqueadas: habilitalas desde los ajustes del navegador' : permiso === 'no-soportado' ? 'Este navegador no las soporta (en iPhone, instalá la app primero)' : 'Desactivadas'}</span></span>
        ${permiso !== 'denied' && permiso !== 'no-soportado' ? `<button class="btn-ghost" data-a="activarPush">${permiso === 'granted' ? 'Reconectar' : 'Activar'}</button>` : ''}</div>
      <div class="fila"><span class="txt"><span class="t">Personas y colores</span><span class="chico">Nombres que se ven en la app</span></span>
        <button class="btn-ghost" data-a="editPersonas">Editar</button></div>
      <div class="fila"><span class="txt"><span class="t">Sesión</span><span class="chico">${esc(S.session.user.email)}</span></span>
        <button class="btn-ghost" data-a="salir">Salir</button></div>
    </section>`;
  },

  tramites() {
    const d = hoy();
    const lista = [...S.vencimientos].sort((a, b) => a.hecho - b.hecho || a.fecha.localeCompare(b.fecha));
    return `<button class="btn-ghost volver" data-a="go" data-s="mas">‹ Volver a Más</button>
    ${lista.map((v) => { const n = diff(v.fecha, d); const [bg, fg] = urgencia(n);
      return `<div class="item fila${v.hecho ? ' hecho' : ''}">
        ${checkBtn('toggleVenc', v.id, v.hecho, '#2E7D4F', 'Marcar resuelto: ' + v.titulo)}
        <button class="txt linkbtn" data-a="editVenc" data-id="${v.id}"><span class="t">${esc(v.titulo)}</span>
          <span class="chico">Vence ${fechaCorta(v.fecha)} · aviso ${v.aviso_dias} días antes${v.nota ? ' · ' + esc(v.nota) : ''}</span></button>
        ${v.hecho ? '' : `<span class="chip" style="background:${bg};color:${fg}">${textoQuedan(n)}</span>`}</div>`; }).join('')
      || '<p class="vacio">Cargá seguros, VTV, cuotas, renovaciones de documentos… y la app te avisa antes.</p>'}
    <button class="btn-nuevo" data-a="nuevoVenc">+ Nuevo vencimiento</button>`;
  },

  menu() {
    const d = hoy();
    return `<button class="btn-ghost volver" data-a="go" data-s="mas">‹ Volver a Más</button>
    ${ORDEN_SEMANA.map((dia) => { const m = S.menu.find((x) => x.dia === dia) || { dia, comida: '', ingredientes: '' };
      return `<button class="item fila linkbtn" data-a="editMenu" data-dia="${dia}" style="${dia === dow(d) ? 'background:#FFF0C7' : ''}">
        <span style="width:44px;font-weight:900;color:var(--naranja)">${DIAS[dia]}</span>
        <span class="txt"><span class="t">${esc(m.comida) || '<span class="chico">Tocá para planear</span>'}</span>
        ${m.ingredientes ? `<span class="chico">${esc(m.ingredientes)}</span>` : ''}</span></button>`; }).join('')}
    <button class="btn-naranja" data-a="menuACompras">Pasar ingredientes a Compras</button>`;
  },

  contactos() {
    return `<button class="btn-ghost volver" data-a="go" data-s="mas">‹ Volver a Más</button>
    <p class="seccion">CONTACTOS</p>
    ${S.contactos.map((c) => `<div class="item fila">
      <button class="txt linkbtn" data-a="editContacto" data-id="${c.id}"><span class="t">${esc(c.nombre)}</span>
        <span class="chico">${esc(c.telefono || '')}${c.nota ? ' · ' + esc(c.nota) : ''}</span></button>
      ${c.telefono ? `<a class="btn-ghost" style="display:flex;align-items:center;text-decoration:none;color:#1E5FA8;background:#E3EEFA" href="tel:${esc(c.telefono.replace(/[^\d+]/g, ''))}">Llamar</a>` : ''}
    </div>`).join('') || '<p class="vacio">Pediatra, escuela, plomero, abuelos…</p>'}
    <button class="btn-nuevo" data-a="nuevoContacto">+ Nuevo contacto</button>
    <p class="seccion">NOTAS</p>
    <form class="agregar" data-form="nota">
      <label for="nueva-nota" class="oculto">Nueva nota</label>
      <input id="nueva-nota" name="texto" placeholder="Wi-Fi, talles, obra social…" autocomplete="off">
      <button class="btn-primary">Guardar</button>
    </form>
    ${S.notas.map((n) => `<div class="item fila" style="background:#FFF8DD">
      <span class="txt"><span class="t" style="white-space:pre-wrap">${esc(n.texto)}</span></span>
      <button class="btn-ghost" data-a="borrarNota" data-id="${n.id}" aria-label="Borrar nota">✕</button></div>`).join('')}`;
  },

  nena() {
    const d = hoy();
    const j = juli();
    const p = S.premio || { estrellas: 0, meta: 10, descripcion: '' };
    const pct = Math.min(100, Math.round((p.estrellas / Math.max(p.meta, 1)) * 100));
    const tareas = j ? S.tareas.filter((t) => t.responsable_id === j.id && tareaToca(t, d)) : [];
    const hechas = tareas.filter((t) => t.hecha_en === d).length;
    const premioListo = p.estrellas >= p.meta;
    return `${modoJuli ? '' : '<button class="btn-ghost volver" data-a="go" data-s="mas">‹ Volver a Más</button>'}
    <section class="nena-hero">
      ${modoJuli ? `<span style="font-weight:700;opacity:.85">${fechaLarga(d)}</span>` : ''}
      <span style="font-size:26px;font-weight:900">¡Hola, ${kid()}!</span>
      <span class="estrellas">★ ${p.estrellas}</span>
      <span style="font-weight:700">Con ${p.meta} estrellas: ${esc(p.descripcion)}</span>
      <div class="barra-premio"><div style="width:${pct}%"></div></div>
      ${premioListo ? (modoJuli
        ? '<span style="font-weight:900;font-size:18px">¡Llegaste! Pedile el premio a tus papás 🎉</span>'
        : '<button class="btn-ghost" style="background:#FFD24D;color:#2B2320" data-a="canjear">¡Canjear premio!</button>') : ''}
    </section>
    ${tareas.length ? `<p class="seccion">MIS TAREAS DE HOY · ${hechas} DE ${tareas.length}</p>` : ''}
    ${tareas.length && hechas === tareas.length ? '<div class="festejo">¡Terminaste todo por hoy! 🎉</div>' : ''}
    ${tareas.map((t) => { const ok = t.hecha_en === d;
      return `<button class="nena-btn${ok ? ' ok' : ''}" data-a="toggleTarea" data-id="${t.id}" aria-pressed="${ok}">
      <span class="e">★</span>${esc(t.titulo)}</button>`; }).join('')}
    ${tareas.length ? '' : '<p class="vacio" style="text-align:center;padding:10px 0">Hoy no tenés tareas. ¡Día libre!</p>'}
    ${modoJuli ? '<button class="btn-ghost salir-juli" data-a="salirJuli">🔒 Salir</button>' : `
    <p class="seccion">PARA ${adultos().map((a) => esc(a.nombre).toUpperCase()).join(' Y ')}</p>
    <div class="grid2">
      <button class="btn-ghost" data-a="tareasJuli">Tareas de ${kid()}</button>
      <button class="btn-ghost" data-a="editPremio">Premio y PIN</button>
      <button class="btn-ghost" style="grid-column:span 2" data-a="activarJuli">Activar modo ${kid()} en este dispositivo</button>
    </div>
    <p class="chico" style="margin:0">Las tareas de ${kid()} se cargan en Quehaceres. Cada una que marca suma una estrella.</p>`}`;
  }
};

function filaTarea(t, d, editable = false) {
  const done = t.hecha_en === d || (t.repeticion === 'unica' && !!t.hecha_en);
  const color = colorDe(t.responsable_id);
  const por = t.asignada_por && t.asignada_por !== t.responsable_id ? ` · asignada por ${esc(persona(t.asignada_por)?.nombre || '')}` : '';
  return `<div class="fila${done ? ' hecho' : ''}">
    ${checkBtn('toggleTarea', t.id, done, color, 'Marcar hecha: ' + t.titulo)}
    ${editable ? `<button class="txt linkbtn" data-a="editTarea" data-id="${t.id}">` : '<span class="txt">'}
      <span class="t">${esc(t.titulo)}</span>${editable ? `<span class="chips" style="align-items:center">${chip(t.responsable_id)}<span class="chico">${textoRepeticion(t)}${por}</span></span>` : ''}
    ${editable ? '</button>' : '</span>'}
    ${editable ? `<button class="icono" data-a="editTarea" data-id="${t.id}" aria-label="Modificar ${esc(t.titulo)}">${svg('lapiz', 20)}</button>
      <button class="icono rojo" data-a="borrarTarea" data-id="${t.id}" aria-label="Eliminar ${esc(t.titulo)}">${svg('basura', 20)}</button>` : chip(t.responsable_id)}</div>`;
}

// ---------------------------------------------------------------- login
function renderLogin() {
  appEl.innerHTML = `
  <form class="login" data-form="login">
    <div class="logo">App <span>Familia</span></div>
    <label class="field"><span>Email</span><input name="email" type="email" autocomplete="username" required></label>
    <label class="field"><span>Contraseña</span><input name="password" type="password" autocomplete="current-password" required></label>
    <button class="btn-primary">Entrar</button>
  </form>`;
}
function renderSinVincular() {
  appEl.innerHTML = `<div class="login"><div class="logo">App <span>Familia</span></div>
    <p>Entraste como <b>${esc(S.session.user.email)}</b>, pero este usuario todavía no está vinculado a una persona de la familia.</p>
    <p class="chico">En Supabase, corré el paso 4 del README para vincularlo.</p>
    <button class="btn-ghost" data-a="salir">Salir</button></div>`;
}

// ---------------------------------------------------------------- formularios (hoja inferior)
let formActual = null;
const opcionesPersonas = (vacio) => [...(vacio ? [{ v: '', l: vacio }] : []), ...S.personas.map((p) => ({ v: p.id, l: p.nombre }))];
const opcionesAdultos = () => [{ v: '', l: 'Nadie' }, ...adultos().map((p) => ({ v: p.id, l: p.nombre }))];

function campo(f) {
  const val = f.value ?? '';
  const show = f.showIf ? ` data-show-if="${f.showIf}"` : '';
  if (f.type === 'select') {
    return `<label class="field"${show}><span>${esc(f.label)}</span><select name="${f.name}">
      ${f.options.map((o) => `<option value="${esc(o.v)}"${String(o.v) === String(val) ? ' selected' : ''}>${esc(o.l)}</option>`).join('')}</select></label>`;
  }
  if (f.type === 'dias') {
    const sel = val || [];
    return `<div class="field"${show}><span>${esc(f.label)}</span><div class="dias-check">
      ${ORDEN_SEMANA.map((d) => `<label><input type="checkbox" name="${f.name}" value="${d}"${sel.includes(d) ? ' checked' : ''}><span>${DIAS[d]}</span></label>`).join('')}
    </div></div>`;
  }
  if (f.type === 'textarea') {
    return `<label class="field"${show}><span>${esc(f.label)}</span><textarea name="${f.name}" placeholder="${esc(f.placeholder || '')}">${esc(val)}</textarea></label>`;
  }
  return `<label class="field"${show}><span>${esc(f.label)}</span><input name="${f.name}" type="${f.type || 'text'}" value="${esc(val)}"
    ${f.required ? 'required' : ''} ${f.min != null ? `min="${f.min}"` : ''} ${f.inputmode ? `inputmode="${f.inputmode}"` : ''} ${f.maxlength ? `maxlength="${f.maxlength}"` : ''} placeholder="${esc(f.placeholder || '')}" autocomplete="off"></label>`;
}

function abrirForm({ titulo, campos, onSave, onDelete }) {
  formActual = { campos, onSave, onDelete };
  sheetEl.innerHTML = `<div class="overlay" data-a="cerrar" data-self="1">
    <form class="sheet" data-form="hoja" role="dialog" aria-label="${esc(titulo)}">
      <div class="sheet-head"><h2>${esc(titulo)}</h2><button type="button" class="btn-ghost" data-a="cerrar">Cerrar</button></div>
      ${campos.map(campo).join('')}
      <div class="row-btns">${onDelete ? '<button type="button" class="btn-danger" data-a="borrarForm">Borrar</button>' : ''}<button class="btn-primary">Guardar</button></div>
    </form></div>`;
  actualizarVisibles();
  const primero = sheetEl.querySelector('input:not([type=checkbox]), select, textarea');
  if (primero && !primero.value) primero.focus();
}
function abrirPanel(html) {
  formActual = null;
  sheetEl.innerHTML = `<div class="overlay" data-a="cerrar" data-self="1"><div class="sheet" role="dialog">${html}</div></div>`;
}
function cerrar() { sheetEl.innerHTML = ''; formActual = null; }

function actualizarVisibles() {
  const form = sheetEl.querySelector('form');
  if (!form) return;
  form.querySelectorAll('[data-show-if]').forEach((el) => {
    const [name, value] = el.dataset.showIf.split('=');
    const ctrl = form.elements[name];
    el.classList.toggle('oculto', !ctrl || ctrl.value !== value);
  });
}
sheetEl.addEventListener('change', actualizarVisibles);

function leerForm(form, campos) {
  const fd = new FormData(form);
  const out = {};
  campos.forEach((f) => {
    if (f.type === 'dias') out[f.name] = fd.getAll(f.name).map(Number);
    else if (f.type === 'number') out[f.name] = fd.get(f.name) === '' ? null : Number(fd.get(f.name));
    else { const v = (fd.get(f.name) ?? '').toString().trim(); out[f.name] = v === '' ? null : v; }
  });
  return out;
}

// ---------------------------------------------------------------- formularios concretos
function formTarea(t = {}) {
  abrirForm({
    titulo: t.id ? 'Editar tarea' : 'Nueva tarea',
    campos: [
      { name: 'titulo', label: 'Qué hay que hacer', value: t.titulo, required: true },
      { name: 'responsable_id', label: 'Quién', type: 'select', options: opcionesPersonas(), value: t.responsable_id || S.me.id },
      { name: 'repeticion', label: 'Se repite', type: 'select', value: t.repeticion || 'unica',
        options: [{ v: 'unica', l: 'Una sola vez' }, { v: 'diaria', l: 'Todos los días' }, { v: 'dias', l: 'Algunos días de la semana' }] },
      { name: 'dias', label: 'Qué días', type: 'dias', value: t.dias || [], showIf: 'repeticion=dias' },
      { name: 'fecha', label: 'Para cuándo (opcional)', type: 'date', value: t.fecha, showIf: 'repeticion=unica' }
    ],
    onSave: async (v) => {
      if (v.repeticion !== 'dias') v.dias = [];
      if (v.repeticion !== 'unica') v.fecha = null;
      await run(t.id ? sb.from('tareas').update(v).eq('id', t.id) : sb.from('tareas').insert(v));
      await refresh('tareas');
    },
    onDelete: t.id ? async () => { await run(sb.from('tareas').delete().eq('id', t.id)); await refresh('tareas'); } : null
  });
}

function formEvento(e = {}) {
  abrirForm({
    titulo: e.id ? 'Editar evento' : 'Nuevo evento',
    campos: [
      { name: 'titulo', label: 'Qué', value: e.titulo, required: true, placeholder: 'Natación, pediatra, cumple…' },
      { name: 'fecha', label: 'Día', type: 'date', value: e.fecha || S.day, required: true },
      { name: 'hora', label: 'Hora (opcional)', type: 'time', value: hhmm(e.hora) },
      { name: 'persona_id', label: 'De quién es', type: 'select', options: opcionesPersonas('Familia'), value: e.persona_id },
      { name: 'lleva_id', label: 'Quién lleva', type: 'select', options: opcionesAdultos(), value: e.lleva_id },
      { name: 'busca_id', label: 'Quién busca', type: 'select', options: opcionesAdultos(), value: e.busca_id },
      { name: 'aviso_min', label: 'Recordatorio', type: 'select', value: e.aviso_min ?? 60,
        options: [{ v: 15, l: '15 minutos antes' }, { v: 30, l: '30 minutos antes' }, { v: 60, l: '1 hora antes' }, { v: 120, l: '2 horas antes' }, { v: 1440, l: '1 día antes' }] },
      { name: 'nota', label: 'Nota', type: 'textarea', value: e.nota, placeholder: 'Llevar libreta, bolso con toalla…' }
    ],
    onSave: async (v) => {
      v.aviso_min = Number(v.aviso_min || 60);
      await run(e.id ? sb.from('eventos').update(v).eq('id', e.id) : sb.from('eventos').insert(v));
      S.day = v.fecha;
      await refresh('eventos');
    },
    onDelete: e.id ? async () => { await run(sb.from('eventos').delete().eq('id', e.id)); await refresh('eventos'); } : null
  });
}

function formVenc(x = {}) {
  abrirForm({
    titulo: x.id ? 'Editar vencimiento' : 'Nuevo vencimiento',
    campos: [
      { name: 'titulo', label: 'Qué vence', value: x.titulo, required: true, placeholder: 'Seguro del auto, VTV, cuota…' },
      { name: 'fecha', label: 'Fecha', type: 'date', value: x.fecha, required: true },
      { name: 'aviso_dias', label: 'Avisar cuántos días antes', type: 'number', min: 0, value: x.aviso_dias ?? 5 },
      { name: 'nota', label: 'Nota', type: 'textarea', value: x.nota }
    ],
    onSave: async (v) => {
      v.aviso_dias = v.aviso_dias ?? 5;
      await run(x.id ? sb.from('vencimientos').update(v).eq('id', x.id) : sb.from('vencimientos').insert(v));
      await refresh('vencimientos');
    },
    onDelete: x.id ? async () => { await run(sb.from('vencimientos').delete().eq('id', x.id)); await refresh('vencimientos'); } : null
  });
}

function formMenu(dia) {
  const m = S.menu.find((x) => x.dia === dia) || {};
  abrirForm({
    titulo: 'Cena del ' + DIAS_L[dia].toLowerCase(),
    campos: [
      { name: 'comida', label: 'Comida', value: m.comida, placeholder: 'Milanesas con puré' },
      { name: 'ingredientes', label: 'Ingredientes a comprar (separados por coma)', type: 'textarea', value: m.ingredientes, placeholder: 'Carne, pan rallado, papas' }
    ],
    onSave: async (v) => {
      await run(sb.from('menu').upsert({ dia, comida: v.comida || '', ingredientes: v.ingredientes || '' }));
      await refresh('menu');
    }
  });
}

function formContacto(c = {}) {
  abrirForm({
    titulo: c.id ? 'Editar contacto' : 'Nuevo contacto',
    campos: [
      { name: 'nombre', label: 'Nombre', value: c.nombre, required: true },
      { name: 'telefono', label: 'Teléfono', type: 'tel', value: c.telefono },
      { name: 'nota', label: 'Nota', value: c.nota, placeholder: 'Horario, dirección…' }
    ],
    onSave: async (v) => {
      await run(c.id ? sb.from('contactos').update(v).eq('id', c.id) : sb.from('contactos').insert(v));
      await refresh('contactos');
    },
    onDelete: c.id ? async () => { await run(sb.from('contactos').delete().eq('id', c.id)); await refresh('contactos'); } : null
  });
}

function formPremio() {
  const p = S.premio || {};
  abrirForm({
    titulo: 'Premio',
    campos: [
      { name: 'descripcion', label: 'Premio', value: p.descripcion, required: true },
      { name: 'meta', label: 'Estrellas necesarias', type: 'number', min: 1, value: p.meta ?? 10 },
      { name: 'estrellas', label: 'Estrellas actuales', type: 'number', min: 0, value: p.estrellas ?? 0 },
      { name: 'pin', label: p.pin_hash ? 'Cambiar PIN del modo Juli (dejar vacío para no cambiarlo)' : 'PIN del modo Juli (4 números)',
        type: 'password', inputmode: 'numeric', maxlength: 4 }
    ],
    onSave: async (v) => {
      const datos = { id: 1, descripcion: v.descripcion, meta: v.meta ?? 10, estrellas: v.estrellas ?? 0 };
      if (v.pin) {
        if (!/^\d{4}$/.test(v.pin)) { toast('El PIN tiene que ser de 4 números'); throw new Error('pin'); }
        datos.pin_hash = await hashPin(v.pin);
      }
      await run(sb.from('premio').upsert(datos));
      await refresh('premio');
    }
  });
}

function panelPersonas() {
  abrirPanel(`<div class="sheet-head"><h2>Personas</h2><button class="btn-ghost" data-a="cerrar">Cerrar</button></div>
    ${S.personas.map((p) => `<button class="item linkbtn fila" data-a="editPersona" data-id="${p.id}">
      <span class="chip" style="background:${tinte(p.color)};color:${esc(p.color)}">${esc(p.nombre)}</span>
      <span class="chico" style="flex:1">${p.tipo === 'nena' ? 'sin usuario' : p.user_id ? 'con usuario' : 'sin vincular'}</span><span class="chico">Editar</span></button>`).join('')}`);
}
function formPersona(p) {
  abrirForm({
    titulo: 'Editar ' + p.nombre,
    campos: [
      { name: 'nombre', label: 'Nombre', value: p.nombre, required: true },
      { name: 'color', label: 'Color', type: 'color', value: p.color }
    ],
    onSave: async (v) => { await run(sb.from('personas').update(v).eq('id', p.id)); await refresh('personas'); S.me = S.personas.find((x) => x.id === S.me.id); }
  });
}

async function abrirNotifs() {
  const lista = S.notifs;
  abrirPanel(`<div class="sheet-head"><h2>Notificaciones</h2><button class="btn-ghost" data-a="cerrar">Cerrar</button></div>
    ${lista.length ? lista.map((n) => `<div class="notif${n.leida ? '' : ' nueva'}"><span class="dot"></span>
      <div><div class="t" style="font-weight:800">${esc(n.texto)}</div>
      <div class="chico">${new Date(n.created_at).toLocaleString('es-AR', { weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}</div></div></div>`).join('')
      : '<p class="vacio">No hay notificaciones.</p>'}`);
  if (lista.some((n) => !n.leida)) {
    await sb.from('notificaciones').update({ leida: true }).eq('para_persona_id', S.me.id).eq('leida', false);
    await refresh('notificaciones');
    render();
  }
}

// ---------------------------------------------------------------- notificaciones push
function b64ToUint8(b64) {
  const p = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + p).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
async function activarPush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) { toast('Este navegador no soporta notificaciones push'); return; }
  if (VAPID_PUBLIC_KEY.includes('TU-')) { toast('Falta la clave VAPID en config.js'); return; }
  const permiso = await Notification.requestPermission();
  if (permiso !== 'granted') { toast('No se dio permiso para notificaciones'); render(); return; }
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToUint8(VAPID_PUBLIC_KEY) });
  const j = sub.toJSON();
  await sb.from('push_subscriptions').delete().eq('endpoint', j.endpoint);
  await run(sb.from('push_subscriptions').insert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }), 'Notificaciones activadas en este celular');
  render();
}

// ---------------------------------------------------------------- acciones
const ACC = {
  go: (ds) => { S.screen = ds.s; window.scrollTo(0, 0); render(); },
  dia: (ds) => { S.day = ds.d; render(); },
  semana: (ds) => { S.week += Number(ds.n); S.day = addDays(hoy(), S.week * 7); render(); },
  filtro: (ds) => { S.filtro = ds.id; render(); },
  verHechas: () => { S.verHechas = !S.verHechas; render(); },
  cerrar: () => cerrar(),
  abrirNotifs: () => abrirNotifs(),

  toggleTarea: async (ds) => {
    const t = S.tareas.find((x) => x.id === ds.id); if (!t) return;
    const d = hoy();
    const done = t.hecha_en === d || (t.repeticion === 'unica' && !!t.hecha_en);
    t.hecha_en = done ? null : d; render();
    await run(sb.from('tareas').update({ hecha_en: t.hecha_en }).eq('id', t.id));
    if (persona(t.responsable_id)?.tipo === 'nena') { await refresh('premio'); render(); }
  },
  editTarea: (ds) => formTarea(S.tareas.find((x) => x.id === ds.id)),
  borrarTarea: async (ds) => {
    const t = S.tareas.find((x) => x.id === ds.id); if (!t) return;
    if (!confirm(`¿Eliminar «${t.titulo}»?`)) return;
    S.tareas = S.tareas.filter((x) => x.id !== t.id); render();
    await run(sb.from('tareas').delete().eq('id', t.id), 'Tarea eliminada');
  },
  nuevaTarea: () => formTarea({ responsable_id: S.filtro !== 'todos' ? S.filtro : S.me.id, repeticion: persona(S.filtro)?.tipo === 'nena' ? 'diaria' : undefined }),
  borrarTerminadas: async () => {
    const ids = S.tareas.filter((t) => t.repeticion === 'unica' && t.hecha_en && t.hecha_en < hoy()).map((t) => t.id);
    if (!ids.length || !confirm(`¿Borrar ${ids.length} tareas terminadas?`)) return;
    await run(sb.from('tareas').delete().in('id', ids)); await refresh('tareas'); render();
  },

  editEvento: (ds) => formEvento(S.eventos.find((x) => x.id === ds.id)),
  nuevoEvento: () => formEvento(),

  toggleCompra: async (ds) => {
    const c = S.compras.find((x) => x.id === ds.id); if (!c) return;
    c.comprado = !c.comprado; render();
    await run(sb.from('compras').update({ comprado: c.comprado }).eq('id', c.id));
  },
  quitarComprados: async () => {
    await run(sb.from('compras').delete().eq('comprado', true)); await refresh('compras'); render();
  },

  toggleVenc: async (ds) => {
    const v = S.vencimientos.find((x) => x.id === ds.id); if (!v) return;
    v.hecho = !v.hecho; render();
    await run(sb.from('vencimientos').update({ hecho: v.hecho }).eq('id', v.id));
  },
  editVenc: (ds) => formVenc(S.vencimientos.find((x) => x.id === ds.id)),
  nuevoVenc: () => formVenc(),

  editMenu: (ds) => formMenu(Number(ds.dia)),
  menuACompras: async () => {
    const tengo = new Set(S.compras.filter((c) => !c.comprado).map((c) => c.nombre.toLowerCase()));
    const nuevos = [];
    S.menu.forEach((m) => (m.ingredientes || '').split(',').map((s) => s.trim()).filter(Boolean).forEach((i) => {
      if (!tengo.has(i.toLowerCase())) { tengo.add(i.toLowerCase()); nuevos.push({ nombre: i }); }
    }));
    if (!nuevos.length) { toast('No hay ingredientes nuevos para agregar'); return; }
    await run(sb.from('compras').insert(nuevos), `${nuevos.length} ingredientes agregados a Compras`);
    await refresh('compras'); S.screen = 'compras'; render();
  },

  editContacto: (ds) => formContacto(S.contactos.find((x) => x.id === ds.id)),
  nuevoContacto: () => formContacto(),
  borrarNota: async (ds) => {
    if (!confirm('¿Borrar esta nota?')) return;
    await run(sb.from('notas').delete().eq('id', ds.id)); await refresh('notas'); render();
  },

  canjear: async () => {
    if (!confirm('¿Canjear el premio? Se descuentan las estrellas.')) return;
    await run(sb.rpc('canjear_premio'), '¡Premio canjeado! 🎉');
    await refresh('premio'); render();
  },
  tareasJuli: () => { S.filtro = juli()?.id || 'todos'; S.screen = 'tareas'; window.scrollTo(0, 0); render(); },
  activarJuli: () => {
    const entrar = () => { modoJuli = true; LS.set('modoJuli', '1'); S.screen = 'nena'; window.scrollTo(0, 0); render(); };
    if (S.premio?.pin_hash) {
      if (confirm(`Este dispositivo va a quedar en el modo ${juli()?.nombre || 'Juli'}. Para salir se pide el PIN. ¿Seguimos?`)) entrar();
      return;
    }
    abrirForm({
      titulo: 'Elegí un PIN para salir del modo ' + (juli()?.nombre || 'Juli'),
      campos: [
        { name: 'pin', label: 'PIN (4 números)', type: 'password', inputmode: 'numeric', maxlength: 4, required: true },
        { name: 'pin2', label: 'Repetir PIN', type: 'password', inputmode: 'numeric', maxlength: 4, required: true }
      ],
      onSave: async (v) => {
        if (!/^\d{4}$/.test(v.pin || '')) { toast('El PIN tiene que ser de 4 números'); throw new Error('pin'); }
        if (v.pin !== v.pin2) { toast('Los PIN no coinciden'); throw new Error('pin'); }
        await run(sb.from('premio').update({ pin_hash: await hashPin(v.pin) }).eq('id', 1));
        await refresh('premio');
        setTimeout(entrar, 0);
      }
    });
  },
  salirJuli: () => {
    abrirForm({
      titulo: 'PIN para salir',
      campos: [{ name: 'pin', label: 'PIN', type: 'password', inputmode: 'numeric', maxlength: 4, required: true }],
      onSave: async (v) => {
        await refresh('premio');
        // sin PIN guardado (por ejemplo, si se borró) se deja salir para no quedar trabado
        if (S.premio?.pin_hash && (await hashPin(v.pin || '')) !== S.premio.pin_hash) { toast('PIN incorrecto'); throw new Error('pin'); }
        modoJuli = false; LS.set('modoJuli', null); S.screen = 'mas';
      }
    });
  },
  editPremio: () => formPremio(),

  editPersonas: () => panelPersonas(),
  editPersona: (ds) => formPersona(S.personas.find((x) => x.id === ds.id)),
  activarPush: () => activarPush().catch((e) => toast('No se pudo activar: ' + e.message)),
  salir: async () => { await sb.auth.signOut(); },

  borrarForm: async () => {
    if (!formActual?.onDelete || !confirm('¿Seguro que querés borrarlo?')) return;
    try { await formActual.onDelete(); cerrar(); render(); } catch {}
  }
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (!el) return;
  if (el.dataset.self && e.target !== el) return;
  const fn = ACC[el.dataset.a];
  if (fn) { e.preventDefault(); fn(el.dataset, el, e); }
});

document.addEventListener('submit', async (e) => {
  const form = e.target.closest('[data-form]');
  if (!form) return;
  e.preventDefault();
  const tipo = form.dataset.form;
  const boton = form.querySelector('button:not([type=button])');
  if (boton) boton.disabled = true;
  try {
    if (tipo === 'login') {
      const { error } = await sb.auth.signInWithPassword({ email: form.email.value.trim(), password: form.password.value });
      if (error) toast('No se pudo entrar: revisá email y contraseña');
    } else if (tipo === 'compra') {
      const nombre = form.nombre.value.trim();
      if (!nombre) return;
      form.nombre.value = '';
      await run(sb.from('compras').insert({ nombre }));
      await refresh('compras'); render();
      document.getElementById('nuevo-item')?.focus();
    } else if (tipo === 'nota') {
      const texto = form.texto.value.trim();
      if (!texto) return;
      await run(sb.from('notas').insert({ texto }));
      form.texto.value = '';
      await refresh('notas'); render();
    } else if (tipo === 'hoja' && formActual) {
      await formActual.onSave(leerForm(form, formActual.campos));
      cerrar(); render();
    }
  } catch (err) {
    console.error(err);
  } finally {
    if (boton && boton.isConnected) boton.disabled = false;
  }
});

document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheetEl.innerHTML) cerrar(); });

// ---------------------------------------------------------------- arranque
async function iniciar(session) {
  S.session = session;
  if (!session) { if (channel) sb.removeChannel(channel); channel = null; S.me = null; cerrar(); render(); return; }
  await loadAll();
  if (S.me) subscribe();
  render();
}

let ultimoUsuario;
sb.auth.onAuthStateChange((evento, session) => {
  const uid = session?.user?.id ?? null;
  if (evento === 'TOKEN_REFRESHED') { S.session = session; return; }
  if (uid === ultimoUsuario && evento !== 'INITIAL_SESSION') return;
  ultimoUsuario = uid;
  setTimeout(() => iniciar(session), 0);
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('SW', e));
}

// abrir directo en una pantalla (desde el ícono de la notificación)
const pantallaInicial = new URLSearchParams(location.search).get('s');
if (pantallaInicial && PANTALLAS[pantallaInicial]) S.screen = pantallaInicial;
