'use strict';
/* =====================================================================
   LISTA DE LA COMPRA · lógica principal
   Datos: localStorage ("listacompra:v1"). Sin servidor, sin cuentas.
   ===================================================================== */
(() => {
  const KEY = 'listacompra:v1';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
  const eur = n => Number(n).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });
  const fmtNum = n => String(Math.round(n * 1000) / 1000).replace('.', ',');
  const round3 = n => Math.round(n * 1000) / 1000;
  const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const fmtDate = iso => { const [y, m, d] = String(iso).split('-'); return `${d}/${m}/${y}`; };

  /* ------------------------------ Estado ------------------------------ */
  /* Supermercados (dónde se compra): state.stores = nombres; settings.defStore = el de por defecto.
     No confundir con settings.stores, que son los atajos 🔎 para buscar precios en webs. */
  const DEF_STORE = 'Ahorramás';
  function freshState() {
    return {
      v: 3, lists: [{ id: 'l1', name: 'Mi lista', items: [] }], activeId: 'l1', items: [], history: {}, barcodes: {}, purchases: [], tickets: [], stores: [DEF_STORE], alias: {}, lastBackup: 0, backupNag: 0,
      catOrder: CATS.map(c => c.id), collapsed: {}, doneOpen: true,
      settings: { theme: 'auto', keepAwake: false, sortList: 'cat', sortHab: 'freq', defStore: DEF_STORE, stores: ['google', 'mercadona', 'carrefour', 'dia', 'alcampo', 'ahorramas'] }
    };
  }
  const normItems = arr => (Array.isArray(arr) ? arr : []).filter(i => i && i.name).map(i => ({
    id: i.id || uid(), name: String(i.name),
    qty: Number(i.qty) > 0 ? Number(i.qty) : 1,
    unit: UNITS.includes(i.unit) ? i.unit : '',
    price: i.price != null && i.price !== '' && !isNaN(i.price) ? Number(i.price) : null,
    cat: CAT_BY_ID[i.cat] ? i.cat : 'otros', note: i.note || '', done: !!i.done, t: i.t || Date.now()
  }));
  function normalizeState(s) {
    const d = freshState();
    if (!s || typeof s !== 'object') return d;
    const out = { ...d, ...s };
    out.settings = { ...d.settings, ...(s.settings || {}) };
    if (!Array.isArray(out.settings.stores)) out.settings.stores = d.settings.stores;
    if (!['cat', 'az'].includes(out.settings.sortList)) out.settings.sortList = 'cat';
    if (!['freq', 'az', 'cat'].includes(out.settings.sortHab)) out.settings.sortHab = 'freq';
    let lists = (Array.isArray(s.lists) ? s.lists : []).filter(l => l && l.id).map(l => ({
      id: String(l.id), name: String(l.name || 'Lista').trim().slice(0, 40) || 'Lista', items: normItems(l.items) }));
    if (!lists.length) lists = [{ id: uid(), name: 'Mi lista', items: normItems(s.items) }];   // datos de la versión de una sola lista
    const active = lists.find(l => l.id === s.activeId) || lists[0];
    out.lists = lists; out.activeId = active.id; out.items = active.items;
    out.history = s.history && typeof s.history === 'object' ? s.history : {};
    out.barcodes = s.barcodes && typeof s.barcodes === 'object' ? s.barcodes : {};
    out.purchases = Array.isArray(s.purchases) ? s.purchases : [];
    out.tickets = Array.isArray(s.tickets) ? s.tickets.filter(t => t && t.id && Array.isArray(t.lines)) : [];
    // supermercados: los datos anteriores (sin supermercado) pasan a Ahorramás
    out.stores = [];
    const addS = n => { n = String(n || '').trim().slice(0, 30); if (n && !out.stores.some(x => x.toLowerCase() === n.toLowerCase())) out.stores.push(n); };
    (Array.isArray(s.stores) ? s.stores : []).forEach(addS);
    if (!out.stores.length) addS(DEF_STORE);
    const sn = n => out.stores.find(x => x.toLowerCase() === String(n || '').trim().toLowerCase());
    Object.values(out.history).forEach(h => {
      if (!h || typeof h !== 'object') return;
      if (!Array.isArray(h.prices)) h.prices = [];
      if (!h.sp || typeof h.sp !== 'object') {
        h.sp = {};
        if (h.price != null && !isNaN(h.price)) h.sp[DEF_STORE] = { price: Number(h.price), unit: h.unit || '', last: h.last || 0 };
      }
      h.prices.forEach(p => { if (!p.s) p.s = DEF_STORE; });
      Object.keys(h.sp).forEach(k => { if (!sn(k)) addS(k); });
    });
    out.purchases.forEach(p => { if (!p.store) p.store = DEF_STORE; addS(p.store); });
    out.tickets.forEach(t => { if (!t.store) t.store = DEF_STORE; addS(t.store); });
    out.settings.defStore = sn(out.settings.defStore) || out.stores[0];
    // equivalencias «cómo se llama en el ticket de cada súper» → habitual
    out.alias = {};
    Object.entries(s.alias && typeof s.alias === 'object' ? s.alias : {}).forEach(([st, o]) => {
      const name = sn(st); if (!name || !o || typeof o !== 'object') return;
      Object.entries(o).forEach(([lk, v]) => { if (v && typeof v.k === 'string') (out.alias[name] = out.alias[name] || {})[lk] = { k: v.k, t: String(v.t || lk).slice(0, 60) }; });
    });
    out.lastBackup = Number(s.lastBackup) || 0; out.backupNag = Number(s.backupNag) || 0;
    out.collapsed = s.collapsed && typeof s.collapsed === 'object' ? s.collapsed : {};
    out.catOrder = (Array.isArray(s.catOrder) ? s.catOrder : []).filter(c => CAT_BY_ID[c]);
    CATS.forEach(c => { if (!out.catOrder.includes(c.id)) out.catOrder.push(c.id); });
    return out;
  }
  const firstRun = (() => { try { return localStorage.getItem(KEY) === null; } catch (_) { return false; } })();
  let state = (() => { try { return normalizeState(JSON.parse(localStorage.getItem(KEY))); } catch (_) { return freshState(); } })();
  let saveTimer;
  /* state.items es siempre la lista abierta; al guardar se copia dentro de su lista */
  function syncActive() { const l = state.lists.find(x => x.id === state.activeId); if (l) l.items = state.items; }
  function serialize() { syncActive(); const { items, ...rest } = state; return rest; }
  let saveWarned = false;
  const saveNow = () => {
    try { localStorage.setItem(KEY, JSON.stringify(serialize())); saveWarned = false; }
    catch (_) {   // almacenamiento bloqueado o lleno: avisar una vez, no en silencio
      if (!saveWarned) { saveWarned = true; toast('⚠️ No se ha podido guardar en este dispositivo. Exporta una copia en Ajustes.', null, null, 9000); }
    }
  };
  const save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 120); };
  addEventListener('pagehide', saveNow);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveNow(); });
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (_) { /* opcional */ }

  /* ------------------------------ Aviso ------------------------------ */
  let toastTimer;
  function toast(msg, actLabel, fn, ms = 3500) {
    const el = $('#toast');
    el.innerHTML = `<span>${esc(msg)}</span>` + (actLabel ? `<button type="button">${esc(actLabel)}</button>` : '');
    el.hidden = false;
    const b = el.querySelector('button');
    if (b) b.onclick = () => { el.hidden = true; if (fn) fn(); };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, ms);
  }
  function undoable(msg, fn) {
    const snap = JSON.stringify(serialize());
    fn(); save(); render();
    toast(msg, 'Deshacer', () => { state = normalizeState(JSON.parse(snap)); save(); render(); }, 6000);
  }

  /* ------------------------------ Hojas (diálogos) ------------------------------ */
  const dlg = $('#sheet');
  let sheetCleanup = null;
  function runCleanup() { if (sheetCleanup) { const c = sheetCleanup; sheetCleanup = null; try { c(); } catch (_) { } } }
  function openSheet(title, body, footer = '', cleanup = null) {
    runCleanup();
    sheetCleanup = cleanup;
    dlg.innerHTML = `<div class="sheet-in"><header class="sheet-h"><h2>${esc(title)}</h2><button type="button" class="x" data-act="sheet-close" aria-label="Cerrar">✕</button></header>` +
      `<div class="sheet-b">${body}</div>${footer ? `<footer class="sheet-f">${footer}</footer>` : ''}</div>`;
    if (!dlg.open) dlg.showModal();
    return dlg;
  }
  function closeSheet() { if (dlg.open) dlg.close(); runCleanup(); }
  /* El evento 'close' llega después: si ya se ha abierto otra hoja justo detrás, no la toques */
  dlg.addEventListener('close', () => { if (dlg.open) return; runCleanup(); dlg.innerHTML = ''; });
  dlg.addEventListener('click', e => { if (e.target === dlg) closeSheet(); });
  function confirmSheet(title, msg, okLabel = 'Aceptar', danger = false) {
    return new Promise(res => {
      let result = false;
      openSheet(title, `<p>${esc(msg)}</p>`,
        `<button class="btn" data-act="sheet-close">Cancelar</button><button class="btn ${danger ? 'danger' : 'primary'}" id="cf-ok">${esc(okLabel)}</button>`,
        () => res(result));
      $('#cf-ok').onclick = () => { result = true; closeSheet(); };
    });
  }

  /* ------------------------------ Texto → producto ------------------------------ */
  function splitList(text) {
    return String(text || '').split(/\r?\n|;|(?<!\d),(?!\d)/).map(s => s.trim()).filter(Boolean);
  }
  const UNIT_ALIASES = { kg: 'kg', kilo: 'kg', kilos: 'kg', g: 'g', gr: 'g', gramo: 'g', gramos: 'g', l: 'l', litro: 'l', litros: 'l', ml: 'ml',
    ud: '', uds: '', 'ud.': '', 'uds.': '', unidad: '', unidades: '', x: '', '×': '', pack: 'pack', packs: 'pack', paquete: 'pack', paquetes: 'pack' };
  function cleanName(n) {
    n = n.replace(/\s+/g, ' ').replace(/[\s.,;:\-–]+$/, '').trim();
    if (n.length > 3 && n === n.toUpperCase() && /[A-ZÁÉÍÓÚÑ]/.test(n)) n = n.toLowerCase();
    return n.charAt(0).toUpperCase() + n.slice(1);
  }
  function parseEntry(raw) {
    let s = String(raw || '').replace(/\s+/g, ' ').trim();
    s = s.replace(/^(?:[-–—•*·□☐✔✓]+|\[[ xX✓]?\]|\([ xX✓]?\))\s*/, '').trim();
    let qty = 1, unit = '', price = null;
    const mp = s.match(/^(.*\S)\s+(\d+(?:[.,]\d{1,2})?)\s*(?:€|eur|euros)$/i);
    if (mp) { price = parseFloat(mp[2].replace(',', '.')); s = mp[1]; }
    const m = s.match(/^(\d+(?:[.,]\d+)?)\s*(kg|kilos?|gr?|gramos?|l|litros?|ml|uds?\.?|unidades?|x|×|packs?|paquetes?)?\s+(?:de\s+)?(.+)$/i);
    if (m) {
      qty = parseFloat(m[1].replace(',', '.')) || 1;
      const u = (m[2] || '').toLowerCase();
      let uu = u in UNIT_ALIASES ? UNIT_ALIASES[u] : '';
      if (uu === 'g') { qty = qty / 1000; uu = 'kg'; }
      if (uu === 'ml') { qty = qty / 1000; uu = 'l'; }
      unit = uu; s = m[3];
    } else {
      const m2 = s.match(/^(.+?)\s*(?:x|×)\s*(\d+)$/i);
      if (m2) { s = m2[1]; qty = parseInt(m2[2], 10) || 1; }
    }
    return { name: cleanName(s), qty: round3(qty), unit, price };
  }

  /* ------------------------------ Historial y precios ------------------------------ */
  function ensureHist(name) {
    const key = normKey(name);
    if (!state.history[key]) state.history[key] = { name, cat: null, price: null, unit: '', count: 0, last: 0, prices: [], sp: {} };
    return state.history[key];
  }
  /* Guarda un precio de un supermercado. h.price/h.unit = precio «principal»: el del supermercado por defecto
     (o, si ahí no hay, el último apuntado). Devuelve true si el precio principal ha quedado con este valor. */
  function recordPrice(h, price, unit, store) {
    if (price == null || isNaN(price)) return false;
    store = store || state.settings.defStore;
    h.sp = h.sp || {};
    h.sp[store] = { price, unit: unit !== undefined ? (unit || '') : (h.unit || ''), last: Date.now() };
    const d = todayISO(), last = h.prices[h.prices.length - 1];
    if (last && last.d === d && last.s === store) last.p = price;
    else if (!last || last.p !== price || last.s !== store) h.prices.push({ d, p: price, s: store });
    if (h.prices.length > 20) h.prices = h.prices.slice(-20);
    setMain(h, store);
    return h.sp[store] && h.price === price && (h.unit || '') === (h.sp[store].unit || '');
  }
  function setMain(h, hint) {
    const sp = h.sp || {}, def = state.settings.defStore;
    let k = sp[def] ? def : null;
    if (!k && hint && sp[hint]) k = hint;
    if (!k) { let t = -1; Object.keys(sp).forEach(n => { if ((sp[n].last || 0) > t) { t = sp[n].last || 0; k = n; } }); }
    if (k) { h.price = sp[k].price; h.unit = sp[k].unit || ''; } else h.price = null;
  }
  /* Precio de un habitual: en un supermercado concreto, o el principal si store es vacío */
  function priceOf(h, store) {
    if (store) return h.sp && h.sp[store] ? { price: h.sp[store].price, unit: h.sp[store].unit || '', store } : null;
    if (h.price == null) return null;
    const sp = h.sp || {}, def = state.settings.defStore;
    const st = sp[def] && sp[def].price === h.price ? def : (Object.keys(sp).find(n => sp[n].price === h.price) || def);
    return { price: h.price, unit: h.unit || '', store: st };
  }

  /* ------------------------------ Supermercados ------------------------------ */
  const storeOptions = (sel, extra) => [...state.stores, ...(extra && !state.stores.includes(extra) ? [extra] : [])]
    .map(n => `<option value="${esc(n)}"${n === sel ? ' selected' : ''}>${esc(n)}</option>`).join('');
  /* Añade un supermercado si no existe (sin distinguir mayúsculas) y devuelve su nombre «oficial» */
  function addStore(name) {
    name = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 30);
    if (!name) return null;
    const f = state.stores.find(x => x.toLowerCase() === name.toLowerCase());
    if (f) return f;
    state.stores.push(name); return name;
  }
  /* Cadenas conocidas para reconocer el supermercado en el texto de un ticket */
  const CHAINS = [
    ['Ahorramás', /ahorr?a?m[aá]s|ahorramas/i], ['Mercadona', /mercadona/i], ['Carrefour', /carrefour/i], ['Alcampo', /alcampo/i],
    ['Lidl', /\blidl\b/i], ['Aldi', /\baldi\b/i], ['Eroski', /eroski/i], ['Hipercor', /hipercor/i], ['Supercor', /supercor/i],
    ['El Corte Inglés', /corte\s+ingl[eé]s/i], ['Consum', /\bconsum\b/i], ['Condis', /condis/i], ['Caprabo', /caprabo/i],
    ['BM', /\bbm\s+supermercados/i], ['Gadis', /gadis/i], ['Froiz', /froiz/i], ['Makro', /makro/i], ['Dia', /dia\s+retail|supermercados\s+dia|\bDIA\s*%?\b(?!\s*\d)/]
  ];
  function detectStore(text) {
    const t = String(text || '');
    // primero las cadenas que ya tienes dadas de alta (con el nombre que tú les pusiste)
    for (const [n, re] of CHAINS) if (re.test(t)) return state.stores.find(x => x.toLowerCase() === n.toLowerCase()) || n;
    return null;
  }

  /* Equivalencias por supermercado: «LECHE ENTERA HACENDADO» de Mercadona = tu habitual «Leche entera» */
  function aliasFor(store, lk) {
    const st = state.stores.find(x => x.toLowerCase() === String(store || '').toLowerCase());
    return st && state.alias[st] ? state.alias[st][lk] || null : null;
  }
  function learnAlias(store, lk, text, key) {
    const o = state.alias[store] = state.alias[store] || {};
    delete o[lk]; o[lk] = { k: key, t: String(text).slice(0, 60) };
    const ks = Object.keys(o); if (ks.length > 500) delete o[ks[0]];
  }
  function forgetAlias(store, lk) { if (state.alias[store]) { delete state.alias[store][lk]; if (!Object.keys(state.alias[store]).length) delete state.alias[store]; } }
  function moveAliasTarget(from, to) { Object.values(state.alias).forEach(o => Object.values(o).forEach(v => { if (v.k === from) v.k = to; })); }
  const countAlias = st => Object.keys(state.alias[st] || {}).length;

  /* ------------------------------ Alta de productos ------------------------------ */
  function addItem(p) {
    const name = cleanName(p.name || '');
    if (!name) return null;
    const key = normKey(name);
    const qty = p.qty > 0 ? p.qty : 1;
    const h = state.history[key];
    const dup = state.items.find(i => !i.done && normKey(i.name) === key);
    if (dup) {
      dup.qty = round3(dup.qty + qty);
      if (p.price != null) { dup.price = p.price; recordPrice(ensureHist(name), p.price, dup.unit); }
      save(); render();
      return { item: dup, merged: true };
    }
    const auto = classify(name);
    const cat = p.cat && CAT_BY_ID[p.cat] ? p.cat : ((h && h.cat) || auto);
    const price = p.price != null ? p.price : (h && h.price != null ? h.price : null);
    const unit = p.unit || (h && h.unit) || '';
    const it = { id: uid(), name, qty, unit, price, cat, note: p.note || '', done: false, t: Date.now() };
    state.items.push(it);
    const hh = ensureHist(name);
    hh.name = name; hh.count++; hh.last = Date.now();
    if (cat !== auto) hh.cat = cat;
    if (p.price != null) recordPrice(hh, p.price, unit);
    save(); render();
    return { item: it, merged: false };
  }
  /* Lista inicial: solo añade lo que no esté ya pendiente en la lista */
  function seedInitial() {
    const have = new Set(state.items.filter(i => !i.done).map(i => normKey(i.name)));
    let n = 0;
    SEED_LIST.forEach(name => { const k = normKey(name); if (!have.has(k)) { addItem({ name }); have.add(k); n++; } });
    return n;
  }
  function addFromText(text) {
    const parts = splitList(text);
    let added = 0, merged = 0, last = null;
    for (const part of parts) {
      const p = parseEntry(part);
      if (!p.name) continue;
      const r = addItem(p);
      if (!r) continue;
      r.merged ? merged++ : added++; last = r.item;
    }
    if (merged && !added && parts.length === 1) toast(`Ya estaba: ahora ${fmtNum(last.qty)} ${UNIT_LABEL[last.unit]}`.trim(), 'Deshacer', () => { last.qty = round3(last.qty - 1 > 0 ? last.qty - 1 : 1); save(); render(); });
    else if (added + merged > 1) toast(`Añadidos ${added + merged} productos${merged ? ` (${merged} ya estaban)` : ''}`);
  }

  /* ------------------------------ Render de la lista ------------------------------ */
  const activeList = () => state.lists.find(l => l.id === state.activeId) || state.lists[0];
  const lineTotal = it => (it.price != null ? it.price * it.qty : null);
  function metaText(it, skipPrice) {
    const parts = [];
    if (it.unit || it.qty !== 1) parts.push(`${fmtNum(it.qty)} ${UNIT_LABEL[it.unit]}`);
    if (it.price != null && !skipPrice) parts.push(`${eur(it.price)}${it.unit ? '/' + UNIT_LABEL[it.unit] : ''}`);
    if (it.note) parts.push(it.note);
    return parts.join(' · ');
  }
  const sortBar = (act, cur, opts) => `<div class="sortbar" role="group" aria-label="Ordenar">${opts.map(([v, t]) => `<button data-act="${act}" data-v="${v}" aria-pressed="${cur === v}">${t}</button>`).join('')}</div>`;
  const SVG_LENS = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg>';
  const SVG_PLUS = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  const SVG_OK = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
  const SVG_CHEV = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  function itemHTML(it, showCat) {
    const tot = lineTotal(it);
    /* si la etiqueta ya muestra el precio y no hay cantidad ni unidad, no se repite debajo */
    const meta = metaText(it, tot != null && !it.unit && it.qty === 1);
    const priceBtn = tot != null
      ? `<button class="shop-btn has-price" data-act="shop" data-id="${it.id}" aria-label="Precio ${esc(eur(tot))}. Comparar precios de ${esc(it.name)} en tiendas" title="Comparar precios en tiendas"><span class="ptag tot">${eur(tot)}</span></button>`
      : `<button class="shop-btn" data-act="shop" data-id="${it.id}" aria-label="Buscar precio de ${esc(it.name)} en tiendas" title="Comparar precios en tiendas">${SVG_LENS}</button>`;
    return `<li class="item${it.done ? ' done' : ''}" data-id="${it.id}">
      <button class="body" data-act="edit" data-id="${it.id}"><span class="nm">${showCat ? `<span class="ci">${(CAT_BY_ID[it.cat] || CAT_BY_ID.otros).icon}</span> ` : ''}${esc(it.name)}</span>${meta ? `<span class="meta">${esc(meta)}</span>` : ''}</button>
      ${priceBtn}
      <label class="chk"><input type="checkbox" data-chk="${it.id}" ${it.done ? 'checked' : ''} aria-label="Marcar ${esc(it.name)}"></label>
    </li>`;
  }
  const byName = (a, b) => a.name.localeCompare(b.name, 'es');
  function render() {
    renderList();
    if (tab === 'hab') renderHab();
    if (tab === 'set') renderSettings();
  }
  function renderList() {
    const pend = state.items.filter(i => !i.done), done = state.items.filter(i => i.done);
    const total = state.items.reduce((s, i) => s + (lineTotal(i) || 0), 0);
    const noPrice = state.items.filter(i => i.price == null).length;
    const carro = done.reduce((s, i) => s + (lineTotal(i) || 0), 0);
    const tag = $('#totalTag');
    $('#listName').textContent = activeList().name;
    $('#summary').innerHTML = state.items.length
      ? `<b>${done.length}</b> de ${state.items.length} en el carro${total > 0 && noPrice ? `<small>${noPrice} sin precio</small>` : ''}`
      : 'Lista vacía';
    tag.hidden = !(state.items.length && total > 0 && tab === 'list');
    tag.textContent = eur(total);
    tag.setAttribute('aria-label', `Ver resumen de la lista: estimado ${eur(total)}`);
    $('#fill').style.setProperty('--p', state.items.length ? done.length / state.items.length : 0);

    let html = '';
    const seen = new Set();
    if (state.settings.sortList === 'az' && pend.length) {
      const sub = pend.reduce((s, i) => s + (lineTotal(i) || 0), 0), closed = state.collapsed._az;
      html += `<section class="group${closed ? ' closed' : ''}"><button class="group-h" data-act="toggle-group" data-cat="_az">
        <span>Por comprar</span><span class="n">${pend.length}</span>${sub > 0 ? `<span class="sub">${eur(sub)}</span>` : '<span class="sub"></span>'}<span class="car">${SVG_CHEV}</span></button>
        <ul class="items">${[...pend].sort(byName).map(i => itemHTML(i, true)).join('')}</ul></section>`;
    } else for (const cid of state.catOrder) {
      const arr = pend.filter(i => i.cat === cid).sort(byName);
      if (!arr.length) continue;
      arr.forEach(i => seen.add(i.id));
      const sub = arr.reduce((s, i) => s + (lineTotal(i) || 0), 0);
      const closed = state.collapsed[cid];
      html += `<section class="group${closed ? ' closed' : ''}"><button class="group-h" data-act="toggle-group" data-cat="${cid}">
        <span>${esc(CAT_BY_ID[cid].name)}</span><span class="n">${arr.length}</span>
        ${sub > 0 ? `<span class="sub">${eur(sub)}</span>` : '<span class="sub"></span>'}<span class="car">${SVG_CHEV}</span></button>
        <ul class="items">${arr.map(i => itemHTML(i)).join('')}</ul></section>`;
    }
    if (done.length) {
      const closed = !state.doneOpen;
      html += `<section class="group${closed ? ' closed' : ''}"><button class="group-h" data-act="toggle-done">
        <span>En el carro</span><span class="n">${done.length}</span>${carro > 0 ? `<span class="sub">${eur(carro)}</span>` : '<span class="sub"></span>'}<span class="car">${SVG_CHEV}</span></button>
        <ul class="items">${done.sort(byName).map(i => itemHTML(i, state.settings.sortList === 'az')).join('')}</ul></section>
        <div class="done-actions"><button class="btn primary" data-act="finish">Terminar compra</button><button class="btn" data-act="clear-done">Quitar comprados</button></div>`;
    }
    if (!state.items.length) {
      html = `<div class="empty"><div class="big">🧺</div><p><b>Tu lista está vacía</b></p>
        <p>Escribe un producto abajo, haz una foto de tu lista o ticket, escanea un código de barras, dicta por voz o pega varias líneas.</p></div>`;
    }
    $('#view-list').innerHTML = html;
  }

  /* ------------------------------ Habituales y compras anteriores ------------------------------ */
  let habQ = '', habStore = '';   // habStore: '' = todos (precio principal) o un supermercado concreto
  let habSel = new Set(), habVisible = [], habCatKeys = {};
  function renderHab() {
    const v = $('#view-hab');
    if (!v.dataset.built) {
      v.innerHTML = `<input class="search" id="habQ" type="search" placeholder="Buscar en habituales…" autocomplete="off">
        <div id="habSort"></div><div id="habList"></div><div id="purchases"></div>`;
      v.dataset.built = '1';
      $('#habQ').addEventListener('input', e => { habQ = e.target.value; renderHabList(); });
      $('#habList').addEventListener('change', e => {
        const t = e.target;
        if (t.dataset.sel !== undefined) { t.checked ? habSel.add(t.dataset.sel) : habSel.delete(t.dataset.sel); renderHabList(); }
        else if (t.dataset.selcat !== undefined) { (habCatKeys[t.dataset.selcat] || []).forEach(k => t.checked ? habSel.add(k) : habSel.delete(k)); renderHabList(); }
      });
      $('#habSort').addEventListener('change', e => {
        if (e.target.id === 'habAll') { habVisible.forEach(k => e.target.checked ? habSel.add(k) : habSel.delete(k)); renderHabList(); }
        else if (e.target.id === 'habStore') { habStore = e.target.value; renderHabList(); }
      });
    }
    renderHabList();
    renderPurchases();
  }
  function renderHabList() {
    const q = norm(habQ);
    const pending = new Set(state.items.filter(i => !i.done).map(i => normKey(i.name)));
    const mode = state.settings.sortHab;
    const catOf = h => h.cat || classify(h.name);
    const byAZ = (a, b) => a[1].name.localeCompare(b[1].name, 'es');
    let list = Object.entries(state.history).filter(([k, h]) => !q || k.includes(normKey(q)) || norm(h.name).includes(q));
    if (mode === 'freq') list = list.sort((a, b) => (b[1].count - a[1].count) || (b[1].last - a[1].last)).slice(0, 120);
    else if (mode === 'az') list = list.sort(byAZ);
    else list = list.sort((a, b) => (state.catOrder.indexOf(catOf(a[1])) - state.catOrder.indexOf(catOf(b[1]))) || byAZ(a, b));
    habVisible = list.map(([k]) => k);
    for (const k of [...habSel]) if (!state.history[k]) habSel.delete(k);
    habCatKeys = {};
    list.forEach(([k, h]) => (habCatKeys[catOf(h)] = habCatKeys[catOf(h)] || []).push(k));
    const nSel = habSel.size, allSel = habVisible.length > 0 && habVisible.every(k => habSel.has(k));
    const noPrice = habVisible.filter(k => !priceOf(state.history[k], habStore)).length;
    if (habStore && !state.stores.includes(habStore)) habStore = '';
    $('#habSort').innerHTML = (state.stores.length > 1 ? `<label class="f hst"><span>🏪 Supermercado</span><select id="habStore"><option value="">Todos (precio de ${esc(state.settings.defStore)} o el último)</option>${storeOptions(habStore)}</select></label>` : '')
      + sortBar('sort-hab', mode, [['freq', 'Más usados'], ['az', 'A-Z'], ['cat', 'Secciones']])
      + `<div class="selbar"><label class="sel-all"><input type="checkbox" id="habAll" ${allSel ? 'checked' : ''} aria-label="Seleccionar todos los productos visibles"> Todos (${habVisible.length})</label>
        <button class="pill-btn" data-act="hab-sel-np" ${noPrice ? '' : 'disabled'}>Sin precio${habStore ? ' en ' + esc(habStore) : ''} (${noPrice})</button>
        ${nSel ? '<button class="pill-btn" data-act="hab-sel-clear">Quitar selección</button>' : ''}
        <button class="btn small primary btn-ic" data-act="hab-search" ${nSel ? '' : 'disabled'}>${SVG_LENS}Buscar precios${nSel ? ` (${nSel})` : ''}</button></div>`;
    const allBox = $('#habAll'); if (allBox) allBox.indeterminate = nSel > 0 && !allSel;
    let lastCat = null;
    const rows = list.map(([k, h]) => {
      const cat = CAT_BY_ID[catOf(h)] || CAT_BY_ID.otros;
      const on = pending.has(k), pr = priceOf(h, habStore), nst = Object.keys(h.sp || {}).length;
      const head = mode === 'cat' && cat.id !== lastCat ? (lastCat = cat.id, `<h4 class="cat-h"><label><input type="checkbox" data-selcat="${cat.id}" ${(habCatKeys[cat.id] || []).every(x => habSel.has(x)) ? 'checked' : ''} aria-label="Seleccionar toda la sección ${esc(cat.name)}"> ${cat.icon} ${esc(cat.name)}</label></h4>`) : '';
      const price = pr ? `<b>${eur(pr.price)}</b>${pr.unit ? '/' + UNIT_LABEL[pr.unit] : ''}` : `Sin precio${habStore ? ' en ' + esc(habStore) : ''}`;
      const extra = [`${h.count}×`, !habStore && pr && state.stores.length > 1 ? esc(pr.store) : '', !habStore && nst > 1 ? nst + ' tiendas' : ''].filter(Boolean).join(' · ');
      return `${head}<div class="line"><label class="hsel"><input type="checkbox" data-sel="${esc(k)}" ${habSel.has(k) ? 'checked' : ''} aria-label="Seleccionar ${esc(h.name)}"></label><button class="body-btn grow" data-act="hab-edit" data-key="${esc(k)}" aria-label="Editar ${esc(h.name)}"><span class="nm">${esc(h.name)}</span><span class="meta">${price} · ${extra}</span></button>
        <button class="add-btn" data-act="hab-add" data-key="${esc(k)}" ${on ? 'disabled' : ''} aria-label="${on ? esc(h.name) + ' ya está en la lista' : 'Añadir ' + esc(h.name) + ' a la lista'}"><span>${on ? SVG_OK : SVG_PLUS}</span></button></div>`;
    }).join('');
    $('#habList').innerHTML = rows ? `<div class="hab-list">${rows}</div>` : '<div class="card"><p>Aquí irán apareciendo los productos que añadas. Toca + para volver a ponerlos en la lista.</p></div>';
  }
  /* Búsqueda de precios de habituales: uno solo o una cola con varios («Guardar y siguiente») */
  function habPriceSheet(keys, idx = 0, stats = { saved: 0, skipped: 0, store: habStore || state.settings.defStore }) {
    keys = keys.filter(k => state.history[k]);
    if (idx >= keys.length) {
      closeSheet(); render();
      if (keys.length > 1) { habSel.clear(); renderHabList(); toast(`Precios guardados: ${stats.saved}${stats.skipped ? ` · saltados: ${stats.skipped}` : ''}`, null, null, 5000); }
      return;
    }
    const key = keys[idx], h = state.history[key], many = keys.length > 1, last = idx === keys.length - 1;
    const cur = priceOf(h, stats.store) || { price: null, unit: h.unit || '' };
    openSheet(many ? `🔎 Precios · ${idx + 1} de ${keys.length}` : `🔎 ${h.name}`, `
      ${many ? `<div class="bar" style="margin:0 0 10px"><i style="--p:${idx / keys.length}"></i></div><p><b style="font-size:1.1rem">${esc(h.name)}</b></p>` : ''}
      ${priceHint({ name: h.name })}${storeLinks(h.name)}
      <label class="f"><span>Supermercado del precio</span><select id="q-store">${storeOptions(stats.store)}</select></label>
      <div class="row2">
        <label class="f"><span>Precio encontrado (€)</span><input id="q-price" type="number" inputmode="decimal" step="0.01" min="0" value="${cur.price ?? ''}" placeholder="0,00"></label>
        <label class="f"><span>Por</span><select id="q-unit">${unitOptions(cur.unit || '')}</select></label>
      </div>`,
      many ? `<button class="btn" id="q-skip">Saltar</button><button class="btn primary" id="q-ok">${last ? 'Guardar y terminar' : 'Guardar y siguiente'}</button>`
           : `<button class="btn" data-act="sheet-close">Cerrar</button><button class="btn primary" id="q-ok">Guardar precio</button>`);
    const next = () => habPriceSheet(keys, idx + 1, stats);
    $('#q-store').onchange = e => { stats.store = e.target.value; const c = priceOf(h, stats.store); $('#q-price').value = c ? c.price : ''; $('#q-unit').value = c ? c.unit : (h.unit || ''); };
    if (many) $('#q-skip').onclick = () => { stats.skipped++; next(); };
    $('#q-ok').onclick = () => {
      const pv = $('#q-price').value, unit = $('#q-unit').value;
      if (pv === '' || isNaN(pv)) { if (many) { stats.skipped++; next(); } else closeSheet(); return; }
      const price = round2(parseFloat(pv)), upd = setHabPrice(key, price, unit, stats.store);
      stats.saved++; save();
      if (many) { next(); return; }
      closeSheet(); render();
      toast(`Precio de «${h.name}» en ${stats.store}: ${eur(price)}${upd ? ' · también en la lista' : ''}`);
    };
  }
  function setHabPrice(key, price, unit, store) {
    const h = state.history[key];
    if (!h) return 0;
    const main = recordPrice(h, price, unit, store);
    let upd = 0;
    if (main) state.items.forEach(i => { if (normKey(i.name) === key && (i.unit || '') === unit) { i.price = price; upd++; } });
    return upd;
  }

  function habSheet(key, store0) {
    const h = state.history[key];
    if (!h) return;
    let store = store0 || state.settings.defStore;
    const hist = (h.prices || []).length > 1 ? `<p class="hint">Historial de precios: ${h.prices.slice(-6).map(p => `${String(p.d).slice(5).split('-').reverse().join('/')} ${eur(p.p)}${state.stores.length > 1 ? ' (' + esc(p.s || DEF_STORE) + ')' : ''}`).join(' → ')}</p>` : '';
    const sp = h.sp || {}, names = Object.keys(sp);
    const same = names.filter(n => (sp[n].unit || '') === (sp[names[0]].unit || ''));
    const min = same.length > 1 ? Math.min(...same.map(n => sp[n].price)) : null;
    const table = names.length ? `<div class="sp"><b>🏷️ Precios por supermercado</b>${names.sort((a, b) => sp[a].price - sp[b].price).map(n =>
      `<div class="line"><div class="grow">${esc(n)}</div><span>${eur(sp[n].price)}${sp[n].unit ? '/' + UNIT_LABEL[sp[n].unit] : ''}</span>${min != null && sp[n].price === min && same.includes(n) ? '<span title="El más barato">✅</span>' : ''}</div>`).join('')}</div>` : '';
    const als = []; Object.keys(state.alias).forEach(st => Object.entries(state.alias[st]).forEach(([lk, v]) => { if (v.k === key) als.push({ st, lk, t: v.t }); }));
    const aliasBox = als.length ? `<div class="sp"><b>🔗 Se reconoce en tickets como</b>${als.map(a => `<div class="line"><div class="grow">${esc(a.t)}<br><small>${esc(a.st)}</small></div><button class="pill-btn" data-act="alias-del" data-s="${esc(a.st)}" data-lk="${esc(a.lk)}" data-key="${esc(key)}" aria-label="Olvidar esta equivalencia">✕</button></div>`).join('')}</div>` : '';
    openSheet('Editar habitual', `
      <label class="f"><span>Nombre</span><input id="he-name" value="${esc(h.name)}" autocomplete="off"></label>
      <label class="f"><span>Supermercado del precio</span><select id="he-store">${storeOptions(store)}</select></label>
      <div class="row2">
        <label class="f"><span>Precio (€)</span><input id="he-price" type="number" inputmode="decimal" step="0.01" min="0" value="${sp[store] ? sp[store].price : ''}"></label>
        <label class="f"><span>Por</span><select id="he-unit">${unitOptions(sp[store] ? sp[store].unit || '' : h.unit || '')}</select></label>
      </div>
      <label class="f"><span>Sección</span><select id="he-cat">${catOptions(h.cat || classify(h.name))}</select></label>
      <div class="he-actions"><button class="btn btn-ic" data-act="hab-shop" data-key="${esc(key)}">${SVG_LENS}Buscar precio en tiendas</button><button class="btn danger" data-act="hab-del" data-key="${esc(key)}">Olvidar este producto</button></div>${table}${aliasBox}${hist}`,
      `<button class="btn" data-act="sheet-close">Cancelar</button><button class="btn primary" id="he-ok">Guardar</button>`);
    $('#he-store').onchange = e => { store = e.target.value; const c = (h.sp || {})[store]; $('#he-price').value = c ? c.price : ''; $('#he-unit').value = c ? c.unit || '' : (h.unit || ''); };
    $('#he-ok').onclick = () => {
      const name = cleanName($('#he-name').value);
      if (!name) { $('#he-name').focus(); return; }
      const pv = $('#he-price').value, price = pv !== '' && !isNaN(pv) ? round2(parseFloat(pv)) : null;
      const cat = $('#he-cat').value, unit = $('#he-unit').value;
      h.name = name; h.cat = cat !== classify(name) ? cat : null;
      let main = false;
      if (price == null) { if (h.sp) delete h.sp[store]; setMain(h); }
      else main = recordPrice(h, price, unit, store);
      const nk = normKey(name);
      if (nk !== key) {
        const ex = state.history[nk];
        if (ex) {
          ex.count += h.count; ex.last = Math.max(ex.last, h.last); ex.cat = h.cat || ex.cat;
          Object.keys(h.sp || {}).forEach(n => { if (!ex.sp[n] || (h.sp[n].last || 0) >= (ex.sp[n].last || 0)) ex.sp[n] = h.sp[n]; });
          ex.prices = ex.prices.concat(h.prices).sort((a, b) => String(a.d).localeCompare(String(b.d))).slice(-20);
          setMain(ex);
        } else state.history[nk] = h;
        delete state.history[key];
        moveAliasTarget(key, nk);
      }
      let upd = 0;
      if (price != null && main) state.items.forEach(i => { if (normKey(i.name) === nk && (i.unit || '') === unit) { i.price = price; upd++; } });
      save(); closeSheet(); render();
      toast(upd ? `Guardado · precio actualizado también en ${upd} producto${upd === 1 ? '' : 's'} de la lista` : 'Habitual guardado');
    };
  }

  function renderPurchases() {
    const stBadge = n => state.stores.length > 1 && n ? `<span class="badge">${esc(n)}</span> ` : '';
    const rows = state.purchases.slice(0, 15).map(p => `<div class="line"><div class="grow"><b>${fmtDate(p.date)}</b><br><small>${stBadge(p.store)}${p.list ? esc(p.list) + ' · ' : ''}${p.items.length} productos${p.total > 0 ? ' · ' + eur(p.total) : ''}</small></div>
      <button class="pill-btn" data-act="ticket-for" data-id="${p.id}" aria-label="Comparar con un ticket">🧾 Ticket</button>
      <button class="pill-btn" data-act="repeat" data-id="${p.id}">Repetir</button></div>`).join('');
    const trows = state.tickets.slice(0, 20).map(t => `<div class="line"><button class="body-btn grow" data-act="ticket-view" data-id="${t.id}"><b>${fmtDate(t.date)}</b> · <span class="badge">${esc(t.store)}</span><br><small>${t.lines.length} líneas${t.total > 0 ? ' · ' + eur(t.total) : ''} · ver detalle</small></button></div>`).join('');
    $('#purchases').innerHTML = `<div class="card"><h3>🧾 Compras anteriores</h3>${rows || '<p>Cuando termines una compra (botón “Terminar compra”) quedará guardada aquí, con su total, para repetirla otro día.</p>'}</div>
      <div class="card"><h3>📄 Tickets subidos</h3>${trows || '<p>Los tickets que subas (foto, texto o .txt) quedarán guardados aquí con su supermercado.</p>'}</div>`;
  }
  function ticketViewSheet(id) {
    const t = state.tickets.find(x => x.id === id); if (!t) return;
    const rows = t.lines.map(l => `<div class="line"><div class="grow">${esc(l.name)}<br><small>${l.qty && l.qty !== 1 ? String(l.qty).replace('.', ',') + (l.unit ? ' ' + UNIT_LABEL[l.unit] : ' uds') + ' · ' : ''}${l.pu != null ? eur(l.pu) + '/' + UNIT_LABEL[l.unit || ''] : 'sin precio'}</small></div><span>${l.price != null ? eur(l.price) : ''}</span></div>`).join('');
    openSheet(`📄 ${t.store} · ${fmtDate(t.date)}`, `${rows}<p class="hint">Suma de las líneas: <b>${eur(t.total)}</b></p>`,
      `<button class="btn danger" data-act="ticket-del" data-id="${t.id}">🗑️ Eliminar</button><button class="btn" data-act="sheet-close">Cerrar</button>`);
  }

  /* ------------------------------ Ajustes ------------------------------ */
  let deferredPrompt = null;
  const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; if (tab === 'set') renderSettings(); });
  addEventListener('appinstalled', () => { deferredPrompt = null; if (tab === 'set') renderSettings(); });
  function renameStore(old, nu) {
    state.stores = state.stores.map(x => x === old ? nu : x);
    if (state.settings.defStore === old) state.settings.defStore = nu;
    Object.values(state.history).forEach(h => {
      if (h.sp && h.sp[old]) { h.sp[nu] = h.sp[old]; delete h.sp[old]; }
      (h.prices || []).forEach(p => { if (p.s === old) p.s = nu; });
    });
    state.purchases.forEach(p => { if (p.store === old) p.store = nu; });
    state.tickets.forEach(t => { if (t.store === old) t.store = nu; });
    if (state.alias[old]) { state.alias[nu] = state.alias[old]; delete state.alias[old]; }
    if (habStore === old) habStore = nu;
  }
  function deleteStore(n) {
    state.stores = state.stores.filter(x => x !== n);
    Object.values(state.history).forEach(h => { if (h.sp) delete h.sp[n]; h.prices = (h.prices || []).filter(p => p.s !== n); setMain(h); });
    delete state.alias[n];
    if (habStore === n) habStore = '';
  }
  function storeNameSheet(title, current, onSave) {
    openSheet(title, `<label class="f"><span>Nombre del supermercado</span><input id="sn-name" value="${esc(current)}" maxlength="30" autocomplete="off" placeholder="Mercadona"></label>`,
      `<button class="btn" data-act="sheet-close">Cancelar</button><button class="btn primary" id="sn-ok">Guardar</button>`);
    const go = () => { const n = $('#sn-name').value.trim().replace(/\s+/g, ' ').slice(0, 30); if (!n) { $('#sn-name').focus(); return; } onSave(n); };
    $('#sn-ok').onclick = go;
    $('#sn-name').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    setTimeout(() => { const i = $('#sn-name'); if (i) { i.focus(); i.select(); } }, 60);
  }
  function renderSettings() {
    const s = state.settings;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const install = isStandalone() ? '<p>✅ Ya estás usando la app instalada.</p>'
      : deferredPrompt ? '<button class="btn primary" data-act="install">📲 Instalar en este dispositivo</button>'
      : ios ? '<p>En iPhone/iPad: botón Compartir → “Añadir a pantalla de inicio”.</p>'
      : '<p>Desde el menú del navegador (⋮) → “Instalar aplicación” o “Añadir a pantalla de inicio”.</p>';
    const stores = STORES.map(st => `<label class="switch"><input type="checkbox" data-store="${st.id}" ${s.stores.includes(st.id) ? 'checked' : ''}> ${esc(st.name)}</label>`).join('');
    const supers = state.stores.map((n, i) => `<div class="line"><div class="grow">${esc(n)}${n === s.defStore ? ' <span class="badge">principal</span>' : ''}${countAlias(n) ? `<br><small>${countAlias(n)} equivalencia${countAlias(n) === 1 ? '' : 's'} de tickets</small>` : ''}</div>
      ${n === s.defStore ? '' : `<button class="pill-btn" data-act="store-def" data-i="${i}" aria-label="Hacer principal ${esc(n)}">Principal</button>`}
      <button class="pill-btn" data-act="store-rename" data-i="${i}" aria-label="Renombrar ${esc(n)}">✎</button>
      <button class="pill-btn" data-act="store-del" data-i="${i}" aria-label="Borrar ${esc(n)}">✕</button></div>`).join('');
    const cats = state.catOrder.map((id, i) => `<div class="line"><span>${CAT_BY_ID[id].icon}</span><div class="grow">${esc(CAT_BY_ID[id].name)}</div>
      <button class="pill-btn" data-act="cat-up" data-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Subir">↑</button>
      <button class="pill-btn" data-act="cat-down" data-i="${i}" ${i === state.catOrder.length - 1 ? 'disabled' : ''} aria-label="Bajar">↓</button></div>`).join('');
    $('#view-set').innerHTML = `
      <div class="card"><h3>📲 Instalación</h3>${install}</div>
      <div class="card"><h3>🎨 Apariencia y pantalla</h3>
        <label class="f"><span>Tema</span><select id="set-theme"><option value="auto">Automático</option><option value="light">Claro</option><option value="dark">Oscuro</option></select></label>
        <label class="switch"><input type="checkbox" id="set-awake" ${s.keepAwake ? 'checked' : ''}> Mantener la pantalla encendida (modo súper)</label></div>
      <div class="card"><h3>🏪 Mis supermercados</h3><p>Cada ticket y cada precio se guardan con su supermercado. El <b>principal</b> es el que usa la lista para estimar el total.</p>${supers}
        <button class="btn" data-act="store-add" style="margin-top:8px">➕ Añadir supermercado</button></div>
      <div class="card"><h3>🔎 Tiendas para buscar precios</h3><p>Aparecen como atajos al editar un producto.</p>${stores}</div>
      <div class="card"><h3>🧭 Orden de secciones</h3><p>Ordénalas como recorres tu supermercado.</p>${cats}</div>
      <div class="card"><h3>📝 Lista inicial</h3><p>Tu lista de partida (${SEED_LIST.length} productos). Añade solo los que no estén ya en la lista que tienes abierta.</p><button class="btn" data-act="seed">Añadir lista inicial</button></div>
      <div class="card"><h3>💾 Copia de seguridad</h3>
        <p>Tus datos viven solo en este dispositivo. Exporta un archivo para guardarlos o pasarlos a otro móvil.</p>
        <p class="hint">Última copia: <b>${agoTxt(state.lastBackup)}</b>.</p>
        <div class="row2"><button class="btn" data-act="export">⬇️ Exportar</button><button class="btn" data-act="import">⬆️ Importar</button></div></div>
      <div class="card"><h3>🗑️ Datos</h3><div class="row2"><button class="btn danger" data-act="wipe-prices">Borrar precios guardados</button><button class="btn danger" data-act="wipe-all">Borrar todo</button></div></div>
      <div class="card"><h3>ℹ️ Cómo funciona</h3>
        <p>Las secciones se asignan solas según el nombre; si te equivocas, cámbiala al editar y la app lo recordará.</p>
        <p>Foto/OCR: lee texto impreso o ticket; la letra a mano suele fallar. Siempre revisas antes de añadir.</p>
        <p>Precios: los que escribes se guardan con su historial. El código de barras consulta Open Food Facts / Open Prices (colaborativo, no cubre todo).</p></div>`;
    $('#set-theme').value = s.theme;
  }

  /* ------------------------------ Hojas concretas ------------------------------ */
  const catOptions = sel => state.catOrder.map(id => `<option value="${id}"${id === sel ? ' selected' : ''}>${CAT_BY_ID[id].icon} ${esc(CAT_BY_ID[id].name)}</option>`).join('');
  const unitOptions = sel => UNITS.map(u => `<option value="${u}"${u === sel ? ' selected' : ''}>${UNIT_LABEL[u]}</option>`).join('');

  function storeLinks(name) {
    const q = encodeURIComponent(name);
    const sel = STORES.filter(s => state.settings.stores.includes(s.id));
    if (!sel.length) return '<p class="hint">Activa tiendas en Ajustes.</p>';
    return `<div class="stores">${sel.map(s => `<a href="${esc(s.url(q))}" target="_blank" rel="noopener noreferrer">${esc(s.name)}</a>`).join('')}</div>
      <p class="hint">Se abre la búsqueda en otra pestaña. Cuando veas el precio, apúntalo en el campo «Precio» y guárdalo.</p>`;
  }
  function priceHint(it) {
    const h = state.history[normKey(it.name)];
    if (!h || !h.prices.length) return '';
    const ps = h.prices.map(x => x.p), last = h.prices[h.prices.length - 1];
    let t = `Último precio guardado: <b>${eur(last.p)}</b> (${fmtDate(last.d)})`;
    if (ps.length > 1) t += ` · mín ${eur(Math.min(...ps))} · máx ${eur(Math.max(...ps))}`;
    return `<p class="hint">${t}</p>`;
  }
  /* Comparar precios: enlaces a las tiendas elegidas + campo para apuntar el precio encontrado */
  function shopSheet(id) {
    const it = state.items.find(i => i.id === id);
    if (!it) return;
    openSheet(`🔎 ${it.name}`, `${priceHint(it)}${storeLinks(it.name)}
      <label class="f"><span>Precio encontrado (€ por ${UNIT_LABEL[it.unit || ''] === 'ud' ? 'unidad' : UNIT_LABEL[it.unit]})</span>
        <input id="s-price" type="number" inputmode="decimal" step="0.01" min="0" value="${it.price ?? ''}" placeholder="0,00"></label>
      <button class="btn small" data-act="go-stores" style="margin-top:4px">⚙️ Elegir qué tiendas aparecen</button>`,
      `<button class="btn" data-act="sheet-close">Cerrar</button><button class="btn primary" id="s-ok">Guardar precio</button>`);
    $('#s-ok').onclick = () => {
      const pv = $('#s-price').value;
      if (pv === '' || isNaN(pv)) { closeSheet(); return; }
      it.price = round2(parseFloat(pv));
      recordPrice(ensureHist(it.name), it.price, it.unit);
      save(); closeSheet(); render();
      toast(`Precio de «${it.name}» guardado: ${eur(it.price)}`);
    };
  }

  function editSheet(id) {
    const it = state.items.find(i => i.id === id);
    if (!it) return;
    const body = `
      <label class="f"><span>Producto</span><input id="e-name" value="${esc(it.name)}" autocomplete="off"></label>
      <div class="row2">
        <label class="f"><span>Cantidad</span><input id="e-qty" type="number" inputmode="decimal" step="any" min="0" value="${it.qty}"></label>
        <label class="f"><span>Unidad</span><select id="e-unit">${unitOptions(it.unit)}</select></label>
      </div>
      <div class="row2">
        <label class="f"><span>Precio (€ por ud / kg / l)</span><input id="e-price" type="number" inputmode="decimal" step="0.01" min="0" value="${it.price ?? ''}"></label>
        <label class="f"><span>Sección</span><select id="e-cat">${catOptions(it.cat)}</select></label>
      </div>
      <label class="f"><span>Nota</span><input id="e-note" value="${esc(it.note)}" placeholder="marca, tamaño…" autocomplete="off"></label>
      ${priceHint(it)}
      <details class="prices"><summary>🔎 Buscar precio en la web</summary><div id="e-links">${storeLinks(it.name)}</div></details>`;
    openSheet('Editar producto', body,
      `<button class="btn danger" id="e-del">Eliminar</button><button class="btn primary" id="e-ok">Guardar</button>`);
    $('#e-name').addEventListener('input', e => { $('#e-links').innerHTML = storeLinks(e.target.value.trim() || it.name); });
    $('#e-ok').onclick = () => {
      const name = cleanName($('#e-name').value);
      if (!name) { $('#e-name').focus(); return; }
      const qty = parseFloat($('#e-qty').value);
      const pv = $('#e-price').value;
      const oldCat = it.cat;
      it.name = name;
      it.qty = qty > 0 ? qty : 1;
      it.unit = $('#e-unit').value;
      it.price = pv !== '' && !isNaN(pv) ? Math.round(parseFloat(pv) * 100) / 100 : null;
      it.cat = $('#e-cat').value;
      it.note = $('#e-note').value.trim();
      const h = ensureHist(name);
      h.name = name;
      if (it.cat !== classify(name)) h.cat = it.cat; else if (it.cat !== oldCat) h.cat = null;
      if (it.price != null) recordPrice(h, it.price, it.unit);
      save(); closeSheet(); render();
    };
    $('#e-del').onclick = () => { closeSheet(); undoable(`Eliminado “${it.name}”`, () => { state.items = state.items.filter(i => i.id !== id); }); };
  }

  /* ------------------------------ Varias listas ------------------------------ */
  function switchList(id) {
    syncActive();
    const l = state.lists.find(x => x.id === id);
    if (!l) return;
    state.activeId = id; state.items = l.items; save();
    closeSheet(); showTab('list'); toast(`Lista: ${l.name}`);
  }
  function listsSheet() {
    syncActive();
    const rows = state.lists.map(l => {
      const pend = l.items.filter(i => !i.done).length, on = l.id === state.activeId;
      return `<div class="line"><button class="body-btn grow" data-act="list-open" data-id="${l.id}"><b>${on ? '✓ ' : ''}${esc(l.name)}</b><br><small>${pend} por comprar · ${l.items.length} en total</small></button>
        <button class="pill-btn" data-act="list-rename" data-id="${l.id}" aria-label="Renombrar ${esc(l.name)}">✏️</button>
        <button class="pill-btn" data-act="list-del" data-id="${l.id}" ${state.lists.length < 2 ? 'disabled' : ''} aria-label="Borrar ${esc(l.name)}">🗑️</button></div>`;
    }).join('');
    openSheet('Mis listas', `<p class="hint">Toca una lista para abrirla. Cada una tiene sus propios productos; los habituales y los precios guardados son comunes a todas.</p>${rows}`,
      `<button class="btn primary" data-act="list-new">＋ Nueva lista</button>`);
  }
  function nameSheet(title, current, onSave) {
    openSheet(title, `<label class="f"><span>Nombre de la lista</span><input id="ln-name" value="${esc(current)}" maxlength="40" autocomplete="off" placeholder="Compra semanal"></label>`,
      `<button class="btn" data-act="lists">Cancelar</button><button class="btn primary" id="ln-ok">Guardar</button>`);
    const go = () => { const n = $('#ln-name').value.trim().slice(0, 40); if (!n) { $('#ln-name').focus(); return; } onSave(n); };
    $('#ln-ok').onclick = go;
    $('#ln-name').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    setTimeout(() => { const i = $('#ln-name'); if (i) { i.focus(); i.select(); } }, 60);
  }

  function listStats() {
    const pend = state.items.filter(i => !i.done), done = state.items.filter(i => i.done);
    return {
      pend: pend.length, done: done.length,
      total: state.items.reduce((s, i) => s + (lineTotal(i) || 0), 0),
      noPrice: state.items.filter(i => i.price == null).length,
      carro: done.reduce((s, i) => s + (lineTotal(i) || 0), 0)
    };
  }
  function summarySheet() {
    const st = listStats(), row = (l, v) => `<div class="srow"><span>${l}</span><b>${v}</b></div>`;
    openSheet('Resumen de la lista', `<div class="sum">${row('Por comprar', st.pend)}${row('En el carro', st.done)}${st.total > 0 ? row('Estimado', eur(st.total)) : ''}${st.noPrice ? row('Productos sin precio', st.noPrice) : ''}${st.done && st.carro > 0 ? row('Ya en el carro', eur(st.carro)) : ''}</div>`,
      `<button class="btn primary" data-act="sheet-close">Cerrar</button>`);
  }
  const SVG = {
    photo: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l1.5-2.5h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
    scan: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6v12M7.5 6v12M11 6v12M14 6v12M17.5 6v12M20 6v12"/></svg>',
    paste: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4V3h6v1M9 10h6M9 14h6"/></svg>'
  };
  function moreSheet() {
    const opt = (act, ico, t, sub) => `<button class="opt" data-act="${act}"><span class="ico">${ico}</span><span>${t}<small>${sub}</small></span></button>`;
    openSheet('Añadir con…', `<div class="opts">${opt('photo', SVG.photo, 'Foto de la lista o del ticket', 'Lee el texto con la cámara')}${opt('scan', SVG.scan, 'Código de barras', 'Apunta al producto')}${opt('paste', SVG.paste, 'Pegar lista', 'Una línea por producto')}</div>`);
  }
  function menuSheet() {
    const keep = state.settings.keepAwake, so = state.settings.sortList;
    openSheet('Opciones', `<div class="seg-label">Ordenar la lista</div>
      <div class="seg"><button class="${so === 'cat' ? 'on' : ''}" data-act="sort-list" data-v="cat" aria-pressed="${so === 'cat'}">Por secciones</button><button class="${so === 'az' ? 'on' : ''}" data-act="sort-list" data-v="az" aria-pressed="${so === 'az'}">De la A a la Z</button></div>
      <div class="menu-list">
      <button class="btn" data-act="share">📤 Compartir lista</button>
      <button class="btn" data-act="copy">📋 Copiar lista como texto</button>
      <button class="btn" data-act="finish">✅ Terminar compra (guardar y vaciar el carro)</button>
      <button class="btn" data-act="uncheck-all">↩️ Desmarcar todo</button>
      <button class="btn" data-act="clear-done">🧺 Quitar comprados</button>
      <button class="btn" data-act="keep-awake">${keep ? '🔆 Pantalla encendida: ACTIVADA' : '🔅 Mantener pantalla encendida'}</button>
      <button class="btn danger" data-act="clear-all">🗑️ Vaciar toda la lista</button></div>`);
  }
  function pasteSheet() {
    openSheet('Pegar lista', `<p class="hint">Una línea por producto (o separados por comas). Admite cantidades: “2 leche”, “1,5 kg patatas”.</p>
      <label class="f"><span>Productos</span><textarea id="p-text" placeholder="Leche&#10;2 kg manzanas&#10;Pan de molde"></textarea></label>`,
      `<button class="btn" data-act="sheet-close">Cancelar</button><button class="btn primary" id="p-ok">Revisar y añadir</button>`);
    $('#p-ok').onclick = () => {
      const lines = splitList($('#p-text').value);
      if (!lines.length) return;
      review(lines.map(t => ({ text: t })), { title: 'Revisar productos' });
    };
    setTimeout(() => $('#p-text') && $('#p-text').focus(), 60);
  }

  /* Pantalla de revisión (pegar, foto, voz, compartir): nada se añade sin que lo veas */
  function review(entries, opts = {}) {
    const rows = entries.map(e => {
      const p = parseEntry(e.text);
      if (!p.name) return null;
      return { text: e.text.replace(/\s*(?:\d+(?:[.,]\d{1,2})?)\s*(?:€|eur|euros)$/i, ''), price: e.price != null ? e.price : p.price, cat: classify(p.name),
        exists: state.items.some(i => !i.done && normKey(i.name) === normKey(p.name)) };
    }).filter(Boolean);
    if (!rows.length) { closeSheet(); toast('No he encontrado productos'); return; }
    const body = (opts.note ? `<p class="hint">${esc(opts.note)}</p>` : '') + rows.map((r, i) => `
      <div class="rv${r.exists ? ' off' : ''}" data-i="${i}">
        <div class="rv-top"><input type="checkbox" ${r.exists ? '' : 'checked'} aria-label="Incluir"><input type="text" value="${esc(r.text)}" aria-label="Producto"></div>
        <div class="rv-bot"><select aria-label="Sección">${catOptions(r.cat)}</select>
          <input type="number" step="0.01" min="0" inputmode="decimal" placeholder="€" value="${r.price ?? ''}" aria-label="Precio"></div>
        ${r.exists ? '<div class="tag">Ya está en la lista: se sumaría la cantidad</div>' : ''}
      </div>`).join('');
    const foot = `<button class="btn" data-act="sheet-close">Cancelar</button><button class="btn primary" id="rv-ok">Añadir</button>`;
    openSheet(opts.title || 'Revisar productos', body, foot);
    const upd = () => {
      const n = $$('.rv', dlg).filter(d => d.querySelector('input[type=checkbox]').checked).length;
      $('#rv-ok').textContent = n ? `Añadir ${n}` : 'Añadir'; $('#rv-ok').disabled = !n;
      $$('.rv', dlg).forEach(d => d.classList.toggle('off', !d.querySelector('input[type=checkbox]').checked));
    };
    $$('.rv', dlg).forEach(d => {
      const [chk, txt] = $$('input', d).slice(0, 2);
      const sel = $('select', d);
      chk.addEventListener('change', upd);
      sel.addEventListener('change', () => { sel.dataset.t = '1'; });
      txt.addEventListener('change', () => { if (!sel.dataset.t) sel.value = classify(parseEntry(txt.value).name); });
    });
    upd();
    const collect = () => $$('.rv', dlg).filter(d => d.querySelector('input[type=checkbox]').checked).map(d => {
      const ins = $$('input', d);
      const p = parseEntry(ins[1].value);
      const pv = ins[2].value;
      return { ...p, cat: $('select', d).value, price: pv !== '' && !isNaN(pv) ? Math.round(parseFloat(pv) * 100) / 100 : p.price };
    }).filter(p => p.name);
    $('#rv-ok').onclick = () => {
      const list = collect(); closeSheet();
      let a = 0, m = 0;
      list.forEach(p => { const r = addItem(p); if (r) r.merged ? m++ : a++; });
      toast(`Añadidos ${a}${m ? ` · ${m} sumados a los que ya estaban` : ''}`);
    };
  }

  /* ------------------------------ Ticket: precios · artículos · comprobar compra ------------------------------ */
  const STOP = new Set(['del', 'los', 'las', 'con', 'para', 'pack', 'uds', 'unidad', 'unidades', 'grande', 'pequeno', 'mediano', 'kilo', 'kilos', 'litro', 'litros', 'gramos']);
  const toks = s => norm(s).split(' ').filter(t => t.length >= 3 && !STOP.has(t));
  /* Parecido entre un producto de la lista y una línea del ticket (0 a 1): fracción de palabras del producto que salen en la línea */
  function matchScore(itemName, lineName) {
    const it = toks(itemName);
    if (!it.length) return 0;
    const line = new Set();
    toks(lineName).forEach(t => variants(t).forEach(v => line.add(v)));
    let hit = 0;
    it.forEach(t => { if ([...variants(t)].some(v => line.has(v))) hit++; });
    return hit / it.length;
  }
  function bestItem(lineName, pool) {
    let best = null, bs = 0;
    pool.forEach(it => { const s = matchScore(it.name, lineName); if (s > bs) { bs = s; best = it; } });
    return bs >= 0.6 ? best : null;
  }

  /* Contra qué se compara el ticket: la lista abierta, otra lista guardada o una compra ya terminada */
  function checkTargets() {
    syncActive();
    const t = [{ key: 'list:' + state.activeId, label: `Lista abierta: ${activeList().name}` }];
    state.lists.filter(l => l.id !== state.activeId).forEach(l => t.push({ key: 'list:' + l.id, label: `Lista: ${l.name}` }));
    state.purchases.slice(0, 15).forEach(p => t.push({ key: 'buy:' + p.id,
      label: `Compra guardada: ${fmtDate(p.date)}${p.list ? ' · ' + p.list : ''}${p.total > 0 ? ' · ' + eur(p.total) : ''}` }));
    t.push({ key: 'none', label: '➖ Ninguna (solo guardar y actualizar precios)' });
    return t;
  }
  function targetItems(key) {
    if (key === 'none') return [];
    if (String(key).startsWith('buy:')) {
      const p = state.purchases.find(x => 'buy:' + x.id === key);
      return p ? p.items.map((i, n) => ({ ...i, id: 'p' + n, done: true, _ro: true })) : [];
    }
    const l = state.lists.find(x => 'list:' + x.id === key);
    return l ? l.items : [];
  }

  /* ---------- Ticket · paso 1: revisar con semáforo y actualizar habituales ---------- */
  const NOISE = /^\W*(sub)?total\b|\b(iva|cambio|entregado|tarjeta|efectivo|nif|cif|ticket|factura|supermercado|gracias|visa|importe|descuento|dto)\b/i;
  const DOT = { ok: '🟢', maybe: '🟠', none: '🔴', skip: '⚪' };
  const round2 = n => Math.round(n * 100) / 100;
  const PACK_RE = /\b(huevos?|docenas?|packs?|bandejas?|cajas?|estuches?|mallas?|garrafas?)\b/i;

  function knownProducts(pool, store) {
    const m = new Map();
    // el precio «de antes» es el de ESE supermercado: comparar un ticket de Lidl con precios de Ahorramás no tiene sentido
    Object.entries(state.history).forEach(([k, h]) => { const pr = store ? priceOf(h, store) : priceOf(h); m.set(k, { key: k, name: h.name, price: pr ? pr.price : null, unit: pr ? pr.unit : (h.unit || '') }); });
    pool.forEach(it => { const k = normKey(it.name); if (!m.has(k)) m.set(k, { key: k, name: it.name, price: it.price, unit: it.unit || '' }); });
    return m;
  }
  /* Busca a qué producto tuyo corresponde una línea del ticket y con cuánta seguridad */
  function matchLine(name, known) {
    const ltk = toks(name), lt = ltk.length || 1, arr = [];
    const lv = ltk.map(t => new Set(variants(t)));
    // posición de la primera palabra del producto dentro de la línea: «ANCHOAS ACEITE DE OLIVA» es anchoas (pos 0), no aceite (pos 1)
    const posOf = c => { let p = 99; toks(c.name).forEach(t => { const vs = [...variants(t)]; lv.forEach((s, j) => { if (j < p && vs.some(v => s.has(v))) p = j; }); }); return p; };
    known.forEach(c => {
      const cov = matchScore(c.name, name);
      if (cov > 0) { const n = toks(c.name).length; arr.push({ c, cov, n, lcov: cov * n / lt, pos: posOf(c) }); }
    });
    arr.sort((a, b) => b.cov - a.cov || b.n - a.n || a.pos - b.pos || b.lcov - a.lcov);
    const cands = arr.slice(0, 8).map(x => x.c);
    const exact = known.get(normKey(name));
    if (exact) { if (!cands.includes(exact)) cands.unshift(exact); return { key: exact.key, conf: 'ok', why: 'Ya está en tus productos', cands }; }
    const b = arr[0], s = arr[1];
    if (!b || b.cov < 0.6) return { key: null, conf: 'none', why: 'No lo reconozco: ¿es un artículo nuevo?', cands };
    const tie = s && s.cov === b.cov && s.n === b.n && s.pos === b.pos;
    if (b.cov === 1 && b.lcov >= 0.4 && !tie) return { key: b.c.key, conf: 'ok', why: `Coincide con «${b.c.name}»`, cands };
    return { key: b.c.key, conf: 'maybe', cands,
      why: tie ? 'Hay varios parecidos: elige el correcto' : b.cov < 1 ? `Solo coincide en parte con «${b.c.name}»` : `Puede ser «${b.c.name}», pero el ticket dice más cosas` };
  }

  function ticketSheet(entries, presetTarget, opts = {}) {
    const rows = entries.map(e => {
      const p = parseEntry(e.text);
      return p.name ? { text: e.text.replace(/\s*(?:\d+(?:[.,]\d{1,2})?)\s*(?:€|eur|euros)$/i, ''), price: e.price != null ? e.price : p.price, cat: classify(p.name), userSet: false, incTouched: false } : null;
    }).filter(Boolean);
    if (!rows.length) { closeSheet(); toast('No he encontrado productos en el ticket'); return; }

    const tg = checkTargets();
    const firstBuy = tg.find(t => t.key.startsWith('buy:'));
    let target = presetTarget && tg.some(t => t.key === presetTarget) ? presetTarget : (!state.items.length ? (firstBuy ? firstBuy.key : 'none') : tg[0].key);
    const detected = detectStore(opts.raw || entries.map(e => e.text).join('\n'));
    let store = detected || state.settings.defStore;
    let pool = [], known = new Map();
    const rowName = r => parseEntry(r.text).name || '';

    function rematch(r) {
      const name = rowName(r); let m = matchLine(name, known);
      const al = aliasFor(store, normKey(name)), ac = al && known.get(al.k);
      r.aliasKey = null;
      if (ac) { m = { key: ac.key, conf: 'ok', why: `Recordado de tus tickets de ${store}: «${ac.name}»`, cands: [ac, ...m.cands.filter(c => c.key !== ac.key)] }; r.aliasKey = ac.key; }
      r.cands = m.cands;
      if (m.conf !== 'ok' && (NOISE.test(name) || (r.price == null && CHAINS.some(c => c[1].test(name))))) { r.assign = 'skip'; r.conf0 = 'skip'; r.why0 = 'Parece una línea de cabecera o total: se ignora'; }
      else { r.assign = m.key || 'new'; r.conf0 = m.conf; r.why0 = m.why; }
      if (!r.incTouched) r.inc = r.conf0 === 'ok' || r.conf0 === 'maybe';
    }
    function lineCalc(r) {                         // «2 yogur 1,10» → 0,55 €/ud · «0,512 kg manzanas 1,53» → 2,99 €/kg
      const p = parseEntry(r.text), unit = p.unit || '';
      const parsed = p.qty > 0 ? p.qty : 1;
      const hh = r.assign && r.assign !== 'new' && r.assign !== 'skip' ? state.history[r.assign] : null;
      // «12 huevos», «1 docena», packs…: el número es el contenido del pack, no las unidades compradas → no se divide
      const pack = !unit && parsed > 1 && ((PACK_RE.test(p.name) && parsed >= 6) || (hh && hh.noSplit));
      const auto = pack ? 1 : parsed;
      const qty = r.qty > 0 ? r.qty : auto;
      return { qty, unit, parsed, pack: pack && !(r.qty > 0), pu: r.price == null ? null : round2(r.price / qty) };
    }
    function evalRow(r) {
      if (r.assign === 'skip') return { conf: 'skip', why: r.userSet ? 'No es un producto: se ignora' : r.why0 };
      const c = r.assign === 'new' ? null : known.get(r.assign);
      let conf = r.userSet ? 'ok' : r.conf0;
      let why = r.userSet ? (c ? `Confirmado por ti: «${c.name}»` : 'Lo guardarás como artículo nuevo') : r.why0;
      if (c && c.price != null) why += ` · antes ${eur(c.price)}`;
      const lc = lineCalc(r), pu = lc.pu;
      if (c && !r.userSet && c.price != null && (c.unit || '') !== lc.unit && conf === 'ok') { conf = 'maybe'; why = `El ticket cuenta en ${UNIT_LABEL[lc.unit]} y tu habitual en ${UNIT_LABEL[c.unit || '']}: revisa el precio`; }
      else if (c && c.price > 0 && pu != null && !r.userSet && conf === 'ok' && (pu / c.price > 1.4 || pu / c.price < 0.7)) { conf = 'maybe'; why = `El precio cambia mucho (antes ${eur(c.price)}): ¿está bien?`; }
      if (r.price == null && conf !== 'none') { why += ' · sin precio'; if (conf === 'ok' && !r.userSet) conf = 'maybe'; }
      return { conf, why };
    }
    function reknow() { pool = targetItems(target).filter(i => !i._ro); known = knownProducts(pool, store); rows.forEach(r => { if (!r.userSet) rematch(r); else r.cands = matchLine(rowName(r), known).cands; }); }

    function calcHTML(r, ev) {
      if (ev.conf === 'skip' || r.price == null) return '';
      const lc = lineCalc(r), u = UNIT_LABEL[lc.unit];
      return `<div class="rv-calc">💶 Se guarda: <b>${eur(lc.pu)}/${u}</b>${lc.qty !== 1 ? ` (${eur(r.price)} ÷ ${String(lc.qty).replace('.', ',')} ${lc.unit ? u : 'uds'})` : ''}${lc.pack ? ` · 📦 pack de ${String(lc.parsed).replace('.', ',')}: precio del pack, sin dividir` : ''}</div>`;
    }
    const shopOpen = new Set();
    const rowHTML = (r, i) => {
      const ev = evalRow(r), opts = [...(r.cands || [])];
      if (r.assign !== 'new' && r.assign !== 'skip' && !opts.some(c => c.key === r.assign) && known.get(r.assign)) opts.unshift(known.get(r.assign));
      const selOpts = opts.map(c => `<option value="${esc(c.key)}"${c.key === r.assign ? ' selected' : ''}>${esc(c.name)}${c.price != null ? ' · ' + eur(c.price) : ''}</option>`).join('')
        + `<option value="__pick__">🔍 Otro producto mío…</option><option value="new"${r.assign === 'new' ? ' selected' : ''}>➕ Artículo nuevo</option><option value="skip"${r.assign === 'skip' ? ' selected' : ''}>🚫 Ignorar esta línea</option>`;
      return `<div class="rv s-${ev.conf}${r.inc && ev.conf !== 'skip' ? '' : ' off'}" data-i="${i}">
        <div class="rv-top"><input type="checkbox" class="rv-inc" ${r.inc && ev.conf !== 'skip' ? 'checked' : ''} ${ev.conf === 'skip' ? 'disabled' : ''} aria-label="Actualizar habituales con esta línea">
          <span class="dot" title="${ev.conf}">${DOT[ev.conf]}</span><input type="text" class="rv-text" value="${esc(r.text)}" aria-label="Línea del ticket"></div>
        <div class="rv-why">${esc(ev.why)}</div>${calcHTML(r, ev)}
        <div class="rv-bot t3"><select class="rv-assign" aria-label="Producto al que corresponde">${selOpts}</select>
          <input type="number" class="rv-qty" step="any" min="0" inputmode="decimal" placeholder="uds" value="${r.qty ?? ''}" aria-label="Unidades o kilos comprados (vacío = automático)" title="Unidades o kilos comprados">
          <input type="number" class="rv-price" step="0.01" min="0" inputmode="decimal" placeholder="€" value="${r.price ?? ''}" aria-label="Precio de la línea"></div>
        ${r.picking ? `<div class="rv-bot" style="grid-template-columns:1fr"><input type="text" class="rv-pick" list="tk-known" placeholder="Escribe y elige tu producto" autocomplete="off" aria-label="Buscar entre tus productos"></div><p class="rv-why">Se recordará que en ${esc(store)} «${esc(rowName(r))}» es ese producto.</p>` : ''}
        ${ev.conf === 'maybe' || ev.conf === 'none' ? `<details class="rv-shop"${shopOpen.has(i) ? ' open' : ''} data-i="${i}"><summary>🔎 Buscar precio en tiendas</summary>${storeLinks(rowName(r))}</details>` : ''}
        ${r.assign === 'new' ? `<div class="rv-bot" style="grid-template-columns:1fr"><select class="rv-cat" aria-label="Sección">${catOptions(r.cat)}</select></div>` : ''}</div>`;
    };
    let painting = false;   // quitar un campo con foco dispara «change/blur»: evita repintar dentro de un repintado
    function paint() {
      if (painting) return; painting = true;
      try { paintNow(); } finally { painting = false; }
    }
    function paintNow() {
      const cnt = { ok: 0, maybe: 0, none: 0 }, upd = rows.filter(r => { const e = evalRow(r); if (e.conf !== 'skip') cnt[e.conf]++; return r.inc && e.conf !== 'skip'; }).length;
      const box = $('#tk-rows'), sc = box.closest('.sheet-b') || box.parentElement, top = sc ? sc.scrollTop : 0;
      box.innerHTML = rows.map(rowHTML).join('');
      $('#tk-known').innerHTML = [...known.values()].slice(0, 800).map(c => `<option value="${esc(c.name)}"></option>`).join('');
      if (sc) sc.scrollTop = top;
      $('#tk-sum').innerHTML = `<div class="sumbar"><span>🟢 ${cnt.ok}</span><span>🟠 ${cnt.maybe}</span><span>🔴 ${cnt.none}</span><span class="mut">seguros · dudosos · sin reconocer</span></div>`
        + (cnt.none ? `<button class="btn small" data-tk="reds" style="margin-top:8px">➕ Añadir los 🔴 como artículos nuevos</button>` : '');
      $('#tk-ok').textContent = (upd ? `Actualizar ${upd}` : 'Guardar ticket') + (target === 'none' ? '' : ' y seguir');
      $('#tk-check-box').style.display = target === 'none' ? 'none' : '';
      $('#tk-none-hint').style.display = target === 'none' ? '' : 'none';
    }

    const targetOptions = tg.map(t => `<option value="${t.key}"${t.key === target ? ' selected' : ''}>${esc(t.label)}</option>`).join('');
    const body = `<div class="steps"><b>① Revisar el ticket</b> › ② ¿Falta algo?</div>
      <label class="f"><span>🏪 Supermercado del ticket</span><select id="tk-store">${storeOptions(store, detected)}<option value="__new__">➕ Otro supermercado…</option></select></label>
      <input id="tk-store-new" type="text" maxlength="30" placeholder="Nombre del supermercado" autocomplete="off" style="display:none;margin:-4px 0 8px;width:100%">
      <p class="hint" id="tk-store-hint">${detected ? `Detectado en el ticket: <b>${esc(detected)}</b>. Cámbialo si no es correcto.` : `No he reconocido el supermercado en el ticket: elige cuál es (por defecto, ${esc(state.settings.defStore)}).`}</p>
      <label class="f"><span>Comparar con</span><select id="tk-target">${targetOptions}</select></label>
      <p class="hint" id="tk-none-hint" style="display:none">Sin comparar con ninguna lista o compra: el ticket solo se guarda y actualiza los precios del supermercado.</p>
      <details class="legend"><summary>¿Qué significan los colores?</summary>
        <p>🟢 <b>Seguro</b>: es un producto que ya tienes.</p><p>🟠 <b>Dudoso</b>: confírmalo o elige el correcto en el desplegable.</p>
        <p>🔴 <b>No lo reconozco</b>: no se guarda salvo que lo marques como artículo nuevo.</p><p>La casilla ✔ decide qué líneas actualizan tus habituales; el precio se puede corregir.</p></details>
      <div id="tk-sum"></div><div id="tk-rows"></div><datalist id="tk-known"></datalist>
      <label class="switch" id="tk-check-box" style="margin-top:10px"><input type="checkbox" id="tk-check" checked> ✅ Después, comprobar si falta algo de «Comparar con»</label>`;
    openSheet('Ticket · paso 1 de 2', body, `<button class="btn" data-act="sheet-close">Cancelar</button><button class="btn primary" id="tk-ok">Seguir</button>`);
    reknow(); paint();

    $('#tk-target').onchange = e => { target = e.target.value; reknow(); paint(); };
    const newIn = $('#tk-store-new');
    $('#tk-store').onchange = e => {
      if (e.target.value === '__new__') { newIn.style.display = ''; newIn.focus(); store = newIn.value.trim() || state.settings.defStore; }
      else { newIn.style.display = 'none'; store = e.target.value; }
      reknow(); paint();
    };
    newIn.oninput = () => { if (newIn.value.trim()) { store = newIn.value.trim(); reknow(); paint(); } };
    $('#tk-rows').addEventListener('toggle', e => { const d = e.target; if (d.classList && d.classList.contains('rv-shop')) { const i = +d.dataset.i; if (d.open) shopOpen.add(i); else shopOpen.delete(i); } }, true);
    $('#tk-sum').onclick = e => { if (e.target.closest('[data-tk=reds]')) { rows.forEach(r => { if (evalRow(r).conf === 'none') { r.inc = true; r.incTouched = true; } }); paint(); } };
    $('#tk-rows').onchange = e => {
      const d = e.target.closest('.rv'); if (!d) return;
      const r = rows[+d.dataset.i], t = e.target;
      if (t.classList.contains('rv-inc')) { r.inc = t.checked; r.incTouched = true; }
      else if (t.classList.contains('rv-text')) { r.text = t.value; if (!r.userSet) rematch(r); }
      else if (t.classList.contains('rv-assign') && t.value === '__pick__') { r.picking = true; paint(); const pi = $(`#tk-rows .rv[data-i="${d.dataset.i}"] .rv-pick`); if (pi) pi.focus(); return; }
      else if (t.classList.contains('rv-pick')) {
        const c = [...known.values()].find(x => normKey(x.name) === normKey(t.value));
        if (!c) { toast('No encuentro ese producto entre los tuyos: elígelo de la lista que aparece al escribir'); return; }
        r.assign = c.key; r.userSet = true; r.picking = false; r.cands = [c, ...(r.cands || []).filter(x => x.key !== c.key)]; if (!r.incTouched) r.inc = true;
      }
      else if (t.classList.contains('rv-assign')) { r.assign = t.value; r.userSet = true; r.picking = false; if (!r.incTouched) r.inc = t.value !== 'skip'; }
      else if (t.classList.contains('rv-qty')) { r.qty = t.value !== '' && parseFloat(t.value) > 0 ? parseFloat(t.value) : null; }
      else if (t.classList.contains('rv-price')) { r.price = t.value !== '' && !isNaN(t.value) ? round2(parseFloat(t.value)) : null; }
      else if (t.classList.contains('rv-cat')) { r.cat = t.value; }
      paint();
    };
    $('#tk-ok').onclick = () => {
      if ($('#tk-store').value === '__new__' && !newIn.value.trim()) { newIn.focus(); toast('Escribe el nombre del supermercado'); return; }
      const stName = addStore(store) || state.settings.defStore;
      const lines = rows.filter(r => r.assign !== 'skip' && rowName(r)).map(r => ({ name: rowName(r), price: r.price, key: r.assign === 'new' ? normKey(rowName(r)) : r.assign }));
      let priced = 0, created = 0;
      rows.forEach(r => { if (r.userSet && r.aliasKey && r.assign !== r.aliasKey) forgetAlias(stName, normKey(rowName(r))); });
      rows.filter(r => r.inc && r.assign !== 'skip' && rowName(r)).forEach(r => {
        const name = rowName(r);
        let h, c = null;
        if (r.assign === 'new') {
          const existed = !!state.history[normKey(name)];
          h = ensureHist(name);
          if (!existed) { h.name = name; h.count = 1; created++; }
          h.cat = r.cat !== classify(name) ? r.cat : h.cat;
        } else {
          c = known.get(r.assign);
          h = state.history[r.assign] || ensureHist(c.name);
          if (!h.name) h.name = c.name;
        }
        h.last = Date.now();
        if (c && normKey(name) !== c.key) learnAlias(stName, normKey(name), name, c.key);
        const it = c && pool.find(i => normKey(i.name) === c.key), lc = lineCalc(r);
        if (!lc.unit && r.qty > 0) { if (r.qty === 1 && lc.parsed > 1) h.noSplit = true; else if (r.qty > 1) delete h.noSplit; }
        if (lc.pu != null) { const main = recordPrice(h, lc.pu, lc.unit, stName); priced++; if (main && it && (it.unit || '') === lc.unit) it.price = lc.pu; }
      });
      // el ticket queda guardado con su supermercado
      const tl = rows.filter(r => r.assign !== 'skip' && rowName(r) && r.price != null).map(r => { const lc = lineCalc(r); return { name: rowName(r), qty: lc.qty, unit: lc.unit, price: r.price, pu: lc.pu, inc: !!r.inc }; });
      state.tickets.unshift({ id: uid(), date: todayISO(), store: stName, total: round2(tl.reduce((a, l) => a + (l.price || 0), 0)), lines: tl });
      state.tickets = state.tickets.slice(0, 100);
      save(); render();
      const summary = `Ticket de <b>${esc(stName)}</b> guardado. Habituales actualizados: <b>${priced}</b> con precio${created ? ` · <b>${created}</b> artículo${created === 1 ? '' : 's'} nuevo${created === 1 ? '' : 's'}` : ''}.`;
      if (target !== 'none' && $('#tk-check').checked) { checkSheet(lines, target, summary); return; }
      closeSheet();
      toast(`Ticket de ${stName} guardado · ${priced} precios actualizados${created ? ` · ${created} nuevos` : ''}`, null, null, 5000);
    };
  }

  /* ---------- Ticket · paso 2: ¿he comprado todo? ---------- */
  function checkSheet(lines, target, summary) {
    const items = targetItems(target), ro = String(target).startsWith('buy:');
    const label = (checkTargets().find(t => t.key === target) || { label: '' }).label;
    const done = summary ? `<p class="hint">✅ ${summary}</p>` : '';
    if (!items.length) { closeSheet(); toast(ro ? 'Esa compra no tiene productos' : 'Esa lista está vacía: no hay nada que comprobar'); return; }
    const used = new Set();
    const res = items.map(it => {
      const k = normKey(it.name);
      let i = lines.findIndex(l => l.key === k), sure = i >= 0;
      if (!sure) { let bs = 0; lines.forEach((l, j) => { const s = matchScore(it.name, l.name); if (s > bs) { bs = s; i = j; } }); if (bs < 0.6) i = -1; }
      if (i >= 0) used.add(i);
      return { it, line: i >= 0 ? lines[i] : null, sure };
    });
    const found = res.filter(r => r.line), missing = res.filter(r => !r.line);
    const extra = lines.filter((_, i) => !used.has(i));
    const warn = ro ? 'Estaba en la compra guardada pero no sale en el ticket' : 'Lo tenías en el carro pero no sale en el ticket';
    const row = (r, on) => `<div class="line"><span>${r.line ? (r.sure ? '🟢' : '🟠') : '🔴'}</span><div class="grow">${esc(r.it.name)}${r.line ? `<br><small>Ticket: ${esc(r.line.name)}${r.line.price != null ? ' · ' + eur(r.line.price) : ''}${r.sure ? '' : ' · parecido, no seguro'}</small>` : (r.it.done ? `<br><small style="color:var(--warn)">${warn}</small>` : '')}</div>
      ${ro ? '' : `<label class="chk" style="width:44px"><input type="checkbox" data-ck="${r.it.id}" ${on ? 'checked' : ''} aria-label="Comprado: ${esc(r.it.name)}"></label>`}</div>`;
    const body = `<div class="steps">① Revisar el ticket › <b>② ¿Falta algo?</b></div>${done}
      <p class="hint">Comparado con: <b>${esc(label)}</b></p>
      <p class="hint"><b>${found.length}</b> de <b>${res.length}</b> productos ${ro ? 'de esa compra' : 'de la lista'} aparecen en el ticket${missing.length ? ` · faltan <b>${missing.length}</b>.` : ' · ¡todo está en el ticket!'}</p>
      ${missing.length ? `<div class="card"><h3>🔴 No aparecen en el ticket (${missing.length})</h3>${ro ? '' : '<p>Marca los que sí compraste aunque el ticket no los reconozca.</p>'}${missing.map(r => row(r, r.it.done)).join('')}</div>` : ''}
      ${found.length ? `<div class="card"><h3>🟢 Comprados (${found.length})</h3>${found.map(r => row(r, true)).join('')}</div>` : ''}
      ${extra.length ? `<div class="card"><h3>🧾 Extras fuera de la lista (${extra.length})</h3><p>${extra.map(l => esc(l.name)).join(', ')}</p></div>` : ''}`;
    openSheet('Ticket · paso 2 de 2', body, ro
      ? `<button class="btn primary" data-act="sheet-close">Cerrar</button>`
      : `<button class="btn" data-act="sheet-close">Cerrar sin cambios</button><button class="btn primary" id="ck-ok">Marcar comprados</button>`);
    if (ro) return;
    $('#ck-ok').onclick = () => {
      let marked = 0;
      $$('[data-ck]', dlg).forEach(c => { const it = items.find(i => i.id === c.dataset.ck); if (it) { if (c.checked && !it.done) marked++; it.done = c.checked; } });
      save(); closeSheet(); render();
      const left = items.filter(i => !i.done).length;
      toast(`${marked} marcados como comprados · ${left ? `quedan ${left} por comprar` : 'no queda nada por comprar'}`, null, null, 5000);
    };
  }

  /* ------------------------------ Compartir, copiar, copias ------------------------------ */
  function listText() {
    const pend = state.items.filter(i => !i.done);
    let out = `🛒 ${activeList().name} (${pend.length})\n`;
    for (const cid of state.catOrder) {
      const arr = pend.filter(i => i.cat === cid).sort(byName);
      if (!arr.length) continue;
      out += `\n${CAT_BY_ID[cid].icon} ${CAT_BY_ID[cid].name}\n`;
      arr.forEach(i => { out += `☐ ${(i.unit || i.qty !== 1) ? fmtNum(i.qty) + (i.unit ? ' ' + UNIT_LABEL[i.unit] : '') + ' ' : ''}${i.name}\n`; });
    }
    const total = pend.reduce((s, i) => s + (lineTotal(i) || 0), 0);
    if (total > 0) out += `\nEstimado: ${eur(total)}`;
    return out.trim();
  }
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (_) {
      try { const t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select(); const ok = document.execCommand('copy'); t.remove(); return ok; } catch (__) { return false; }
    }
  }
  async function shareList() {
    const text = listText();
    if (navigator.share) { try { await navigator.share({ title: 'Lista de la compra', text }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    toast((await copyText(text)) ? 'Lista copiada al portapapeles' : 'No se pudo copiar');
  }
  function exportData() {
    const blob = new Blob([JSON.stringify({ app: 'listacompra', exported: new Date().toISOString(), data: serialize() }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `listacompra-${todayISO()}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    state.lastBackup = Date.now(); save(); if (tab === 'set') renderSettings();
    toast('Copia exportada');
  }
  const agoTxt = t => { if (!t) return 'todavía no has exportado ninguna'; const d = Math.floor((Date.now() - t) / 864e5); return d <= 0 ? 'hoy' : d === 1 ? 'ayer' : `hace ${d} días`; };
  /* Aviso suave al abrir: solo si hay datos que valen la pena y hace tiempo que no se exporta */
  function backupNag() {
    const worth = state.purchases.length || state.tickets.length || Object.values(state.history).some(h => h.price != null);
    const now = Date.now(), DAY = 864e5;
    if (!worth || (state.lastBackup && now - state.lastBackup < 14 * DAY) || (state.backupNag && now - state.backupNag < 7 * DAY)) return;
    state.backupNag = now; save();
    toast(state.lastBackup ? `💾 Hace ${Math.floor((now - state.lastBackup) / DAY)} días que no exportas una copia` : '💾 Aún no has exportado ninguna copia de tus precios', 'Exportar', exportData, 10000);
  }
  $('#fileImport').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      const data = normalizeState(j.data || j);
      if (!(j.data || j.items)) throw new Error('formato');
      const ok = await confirmSheet('Importar copia', `Se reemplazarán los datos actuales por la copia (${data.items.length} productos, ${Object.keys(data.history).length} habituales).`, 'Importar');
      if (!ok) return;
      state = data; state.lastBackup = Date.now(); save(); applyTheme(); render(); toast('Copia importada');
    } catch (_) { toast('Ese archivo no es una copia válida'); }
  });

  /* ------------------------------ Acciones ------------------------------ */
  let tab = 'list';
  function showTab(t) {
    tab = t;
    ['list', 'hab', 'set'].forEach(n => { $('#view-' + n).hidden = n !== t; });
    $$('.tab').forEach(b => {
      const on = b.dataset.tab === t;
      b.classList.toggle('on', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    const isList = t === 'list';
    document.body.classList.toggle('on-list', isList);
    $('#addbar').hidden = !isList; $('#tally').hidden = !isList; $('.bar').hidden = !isList;
    if (!isList) $('#sugg').hidden = true;
    render(); window.scrollTo(0, 0);
  }

  const actions = {
    'sheet-close': () => closeSheet(),
    menu: () => menuSheet(),
    lists: () => listsSheet(),
    'list-open': b => switchList(b.dataset.id),
    'list-new': () => nameSheet('Nueva lista', '', n => { syncActive(); const l = { id: uid(), name: n, items: [] }; state.lists.push(l); switchList(l.id); }),
    'list-rename': b => {
      const l = state.lists.find(x => x.id === b.dataset.id); if (!l) return;
      nameSheet('Renombrar lista', l.name, n => { l.name = n; save(); render(); listsSheet(); });
    },
    'list-del': async b => {
      const l = state.lists.find(x => x.id === b.dataset.id);
      if (!l || state.lists.length < 2) return;
      syncActive();
      if (await confirmSheet('Borrar lista', `Se borrará “${l.name}” con sus ${l.items.length} productos.`, 'Borrar', true))
        undoable(`Lista “${l.name}” borrada`, () => {
          syncActive();
          state.lists = state.lists.filter(x => x.id !== l.id);
          if (!state.lists.some(x => x.id === state.activeId)) state.activeId = state.lists[0].id;
          state.items = activeList().items;
        });
    },
    add: () => { const inp = $('#addInput'); const v = inp.value.trim(); if (v) { addFromText(v); inp.value = ''; renderSugg(); } inp.focus(); },
    tab: b => showTab(b.dataset.tab),
    edit: b => editSheet(b.dataset.id),
    'sort-list': b => { state.settings.sortList = b.dataset.v; save(); closeSheet(); render(); },
    more: () => moreSheet(),
    summary: () => summarySheet(),
    'hab-shop': b => habPriceSheet([b.dataset.key], 0, { saved: 0, skipped: 0, store: habStore || state.settings.defStore }),
    'hab-search': () => habPriceSheet(habVisible.filter(k => habSel.has(k)).concat([...habSel].filter(k => !habVisible.includes(k))), 0, { saved: 0, skipped: 0, store: habStore || state.settings.defStore }),
    'hab-sel-np': () => { habVisible.forEach(k => { if (!priceOf(state.history[k], habStore)) habSel.add(k); }); renderHabList(); },
    'hab-sel-clear': () => { habSel.clear(); renderHabList(); },
    'sort-hab': b => { state.settings.sortHab = b.dataset.v; save(); renderHabList(); },
    shop: b => shopSheet(b.dataset.id),
    'go-stores': () => { closeSheet(); showTab('set'); },
    'toggle-group': b => { state.collapsed[b.dataset.cat] = !state.collapsed[b.dataset.cat]; save(); render(); },
    'toggle-done': () => { state.doneOpen = !state.doneOpen; save(); render(); },
    paste: () => pasteSheet(),
    photo: () => window.Tools ? Tools.photo() : toast('Cargando…'),
    scan: () => window.Tools ? Tools.scan() : toast('Cargando…'),
    voice: () => window.Tools ? Tools.voice() : toast('Cargando…'),
    share: () => { closeSheet(); shareList(); },
    copy: async () => { closeSheet(); toast((await copyText(listText())) ? 'Lista copiada al portapapeles' : 'No se pudo copiar'); },
    'uncheck-all': () => { closeSheet(); if (!state.items.some(i => i.done)) return; undoable('Todo desmarcado', () => state.items.forEach(i => { i.done = false; })); },
    'clear-done': () => { closeSheet(); if (!state.items.some(i => i.done)) return; undoable('Comprados quitados', () => { state.items = state.items.filter(i => !i.done); }); },
    'clear-all': async () => {
      closeSheet();
      if (!state.items.length) return;
      if (await confirmSheet('Vaciar lista', `Se quitarán los ${state.items.length} productos de la lista (los habituales se conservan).`, 'Vaciar', true)) undoable('Lista vaciada', () => { state.items = []; });
    },
    finish: () => {
      closeSheet();
      const done = state.items.filter(i => i.done);
      if (!done.length) { toast('Marca primero lo que has metido en el carro'); return; }
      const total = done.reduce((s, i) => s + (lineTotal(i) || 0), 0);
      undoable(`Compra guardada${total > 0 ? ' · ' + eur(total) : ''}`, () => {
        state.purchases.unshift({ id: uid(), list: activeList().name, date: todayISO(), store: state.settings.defStore, total: Math.round(total * 100) / 100,
          items: done.map(({ name, qty, unit, price, cat }) => ({ name, qty, unit, price, cat })) });
        state.purchases = state.purchases.slice(0, 40);
        state.items = state.items.filter(i => !i.done);
      });
    },
    'keep-awake': () => { state.settings.keepAwake = !state.settings.keepAwake; save(); applyWake(); closeSheet(); toast(state.settings.keepAwake ? 'La pantalla no se apagará' : 'Pantalla normal'); },
    'hab-add': b => { const h = state.history[b.dataset.key]; if (!h) return; const r = addItem({ name: h.name, cat: h.cat || undefined, price: h.price, unit: h.unit }); if (r && r.merged) toast('Ya estaba en la lista'); },
    'hab-edit': b => habSheet(b.dataset.key, habStore),
    'hab-del': b => {
      const k = b.dataset.key, h = state.history[k]; if (!h) return;
      habSel.delete(k); closeSheet();
      undoable(`«${h.name}» quitado de habituales`, () => { delete state.history[k]; Object.keys(state.alias).forEach(st => Object.keys(state.alias[st]).forEach(lk => { if (state.alias[st][lk].k === k) forgetAlias(st, lk); })); });
    },
    'alias-del': b => { forgetAlias(b.dataset.s, b.dataset.lk); save(); habSheet(b.dataset.key); toast('Equivalencia olvidada'); },
    'ticket-view': b => ticketViewSheet(b.dataset.id),
    'ticket-del': async b => {
      const id = b.dataset.id;
      if (await confirmSheet('Eliminar ticket', 'Se borra este ticket guardado. Los precios que ya actualizó en tus habituales se quedan.', 'Eliminar', true)) {
        state.tickets = state.tickets.filter(t => t.id !== id); save(); closeSheet(); render(); toast('Ticket eliminado');
      } else ticketViewSheet(id);
    },
    'store-add': () => storeNameSheet('Nuevo supermercado', '', n => { const f = state.stores.some(x => x.toLowerCase() === n.toLowerCase()); addStore(n); save(); closeSheet(); render(); toast(f ? 'Ese supermercado ya existía' : `Supermercado «${n}» añadido`); }),
    'store-rename': b => {
      const old = state.stores[+b.dataset.i]; if (!old) return;
      storeNameSheet('Renombrar supermercado', old, n => {
        if (state.stores.some(x => x !== old && x.toLowerCase() === n.toLowerCase())) { toast('Ya hay un supermercado con ese nombre'); return; }
        undoable(`«${old}» ahora se llama «${n}»`, () => renameStore(old, n)); closeSheet();
      });
    },
    'store-def': b => { const n = state.stores[+b.dataset.i]; if (!n) return; state.settings.defStore = n; Object.values(state.history).forEach(h => setMain(h)); save(); render(); toast(`«${n}» es ahora el supermercado por defecto`); },
    'store-del': async b => {
      const n = state.stores[+b.dataset.i]; if (!n) return;
      if (n === state.settings.defStore) { toast('No puedes borrar el supermercado por defecto: elige otro como principal antes'); return; }
      const np = Object.values(state.history).filter(h => h.sp && h.sp[n]).length;
      if (await confirmSheet(`Borrar «${n}»`, np ? `Se borrarán sus ${np} precios guardados. Los tickets y compras ya guardados se mantienen.` : 'No tiene precios guardados.', 'Borrar', true))
        undoable(`«${n}» borrado`, () => deleteStore(n));
    },
    'ticket-for': b => { if (window.Tools) Tools.photo({ mode: 'ticket', target: 'buy:' + b.dataset.id }); },
    repeat: b => {
      const p = state.purchases.find(x => x.id === b.dataset.id); if (!p) return;
      let n = 0; p.items.forEach(i => { if (addItem({ name: i.name, qty: i.qty, unit: i.unit, price: i.price, cat: i.cat })) n++; });
      toast(`Añadidos ${n} productos a la lista`); showTab('list');
    },
    'cat-up': b => moveCat(+b.dataset.i, -1),
    'cat-down': b => moveCat(+b.dataset.i, 1),
    seed: () => { const n = seedInitial(); showTab('list'); toast(n ? `Añadidos ${n} productos de la lista inicial` : 'Todos los de la lista inicial ya están en tu lista'); },
    export: () => exportData(),
    import: () => $('#fileImport').click(),
    install: async () => { if (!deferredPrompt) return; deferredPrompt.prompt(); try { await deferredPrompt.userChoice; } catch (_) { } deferredPrompt = null; renderSettings(); },
    'wipe-prices': async () => {
      if (await confirmSheet('Borrar precios', 'Se borrarán los precios guardados de los productos y del historial.', 'Borrar', true))
        undoable('Precios borrados', () => { state.items.forEach(i => { i.price = null; }); Object.values(state.history).forEach(h => { h.price = null; h.prices = []; h.sp = {}; }); });
    },
    'wipe-all': async () => {
      if (await confirmSheet('Borrar todo', 'Se borrarán la lista, los habituales, las compras y los ajustes de este dispositivo.', 'Borrar todo', true))
        undoable('Todo borrado', () => { state = freshState(); applyTheme(); });
    }
  };
  function moveCat(i, d) {
    const j = i + d; if (j < 0 || j >= state.catOrder.length) return;
    [state.catOrder[i], state.catOrder[j]] = [state.catOrder[j], state.catOrder[i]]; save(); render();
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    const fn = actions[b.dataset.act];
    if (fn) fn(b);
  });
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.matches('[data-chk]')) {
      const it = state.items.find(i => i.id === t.dataset.chk);
      if (it) { it.done = t.checked; save(); render(); }
    } else if (t.id === 'set-theme') { state.settings.theme = t.value; save(); applyTheme(); }
    else if (t.id === 'set-awake') { state.settings.keepAwake = t.checked; save(); applyWake(); }
    else if (t.matches('[data-store]')) {
      const set = new Set(state.settings.stores);
      t.checked ? set.add(t.dataset.store) : set.delete(t.dataset.store);
      state.settings.stores = STORES.map(s => s.id).filter(id => set.has(id)); save();
    }
  });

  /* ------------------------------ Entrada y sugerencias ------------------------------ */
  const addInput = $('#addInput');
  function renderSugg() {
    const box = $('#sugg');
    const raw = addInput.value;
    if (!raw.trim() || /[\n;]|(?<!\d),(?!\d)/.test(raw)) { box.hidden = true; return; }
    const q = norm(parseEntry(raw).name || raw);
    if (!q) { box.hidden = true; return; }
    const pending = new Set(state.items.filter(i => !i.done).map(i => normKey(i.name)));
    const seen = new Set(), out = [];
    const push = (name, hist) => { const k = normKey(name); if (seen.has(k) || pending.has(k) || norm(name) === q) return; seen.add(k); out.push({ name, hist }); };
    Object.values(state.history).sort((a, b) => b.count - a.count).forEach(h => { if (norm(h.name).includes(q)) push(h.name, true); });
    COMMON.forEach(n => { if (norm(n).startsWith(q)) push(n, false); });
    box.innerHTML = out.slice(0, 6).map(o => `<button type="button" data-sug="${esc(o.name)}">${o.hist ? '⭐ ' : ''}${esc(o.name)}</button>`).join('');
    box.hidden = !out.length;
  }
  addInput.addEventListener('input', renderSugg);
  addInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); actions.add(); } });
  $('#sugg').addEventListener('click', e => {
    const b = e.target.closest('[data-sug]'); if (!b) return;
    const p = parseEntry(addInput.value);
    addItem({ name: b.dataset.sug, qty: p.qty, unit: p.unit }); addInput.value = ''; renderSugg(); addInput.focus();
  });

  /* ------------------------------ Tema y pantalla ------------------------------ */
  function applyTheme() {
    document.documentElement.dataset.theme = state.settings.theme === 'light' ? 'light' : state.settings.theme;
    requestAnimationFrame(() => {
      const m = document.querySelector('meta[name=theme-color]');
      if (m) m.content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#2f7d4f';
    });
  }
  let wl = null;
  async function applyWake() {
    try {
      if (state.settings.keepAwake && 'wakeLock' in navigator && document.visibilityState === 'visible') {
        if (!wl) { wl = await navigator.wakeLock.request('screen'); wl.addEventListener('release', () => { wl = null; }); }
      } else if (wl) { await wl.release(); wl = null; }
    } catch (_) { /* no disponible */ }
  }
  document.addEventListener('visibilitychange', applyWake);

  /* ------------------------------ Arranque ------------------------------ */
  function handleLaunch() {
    const p = new URLSearchParams(location.search);
    let acted = false;
    if (p.get('add')) { addInput.focus(); acted = true; }
    if (p.get('scan')) { setTimeout(() => window.Tools && Tools.scan(), 400); acted = true; }
    if (p.get('photo')) { setTimeout(() => window.Tools && Tools.photo(), 400); acted = true; }
    const shared = [p.get('title'), p.get('text'), p.get('url')].filter(Boolean).join('\n');
    if (shared) {
      const lines = splitList(shared).filter(l => !/^https?:\/\//i.test(l));
      if (lines.length) setTimeout(() => review(lines.map(t => ({ text: t })), { title: 'Lista compartida' }), 300);
      acted = true;
    }
    if (acted || p.has('source')) { try { history.replaceState(null, '', location.pathname); } catch (_) { } }
  }

  window.App = { toast, openSheet, closeSheet, review, ticket: ticketSheet, addItem, classify, parseEntry, splitList, esc, eur, catOptions, confirmSheet,
    getBarcode: c => state.barcodes[c] || null,
    setBarcode: (c, name, cat) => { state.barcodes[c] = { name, cat }; save(); },
    lastPrice: name => { const h = state.history[normKey(name)]; return h && h.price != null ? h.price : null; },
    _state: () => state };

  applyTheme(); applyWake();
  if (firstRun) { seedInitial(); activeList().name = 'Lista inicial'; render(); saveNow(); }
  render(); handleLaunch(); backupNag();
})();
