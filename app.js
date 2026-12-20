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
  function freshState() {
    return {
      v: 2, lists: [{ id: 'l1', name: 'Mi lista', items: [] }], activeId: 'l1', items: [], history: {}, barcodes: {}, purchases: [],
      catOrder: CATS.map(c => c.id), collapsed: {}, doneOpen: true,
      settings: { theme: 'auto', keepAwake: false, sortList: 'cat', sortHab: 'freq', stores: ['google', 'mercadona', 'carrefour', 'dia', 'alcampo', 'ahorramas'] }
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
  const saveNow = () => { try { localStorage.setItem(KEY, JSON.stringify(serialize())); } catch (_) { /* almacenamiento bloqueado o lleno */ } };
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
    if (!state.history[key]) state.history[key] = { name, cat: null, price: null, unit: '', count: 0, last: 0, prices: [] };
    return state.history[key];
  }
  function recordPrice(h, price, unit) {
    if (price == null || isNaN(price)) return;
    h.price = price; if (unit) h.unit = unit;
    const d = todayISO();
    const last = h.prices[h.prices.length - 1];
    if (last && last.d === d) last.p = price;
    else if (!last || last.p !== price) h.prices.push({ d, p: price });
    if (h.prices.length > 20) h.prices = h.prices.slice(-20);
  }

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
  function metaText(it) {
    const parts = [];
    if (it.unit || it.qty !== 1) parts.push(`${fmtNum(it.qty)} ${UNIT_LABEL[it.unit]}`);
    if (it.price != null) parts.push(`${eur(it.price)}${it.unit ? '/' + UNIT_LABEL[it.unit] : ''}`);
    if (it.note) parts.push(it.note);
    return parts.join(' · ');
  }
  const sortBar = (act, cur, opts) => `<div class="sortbar" role="group" aria-label="Ordenar"><span>Ordenar:</span>${opts.map(([v, t]) => `<button data-act="${act}" data-v="${v}" aria-pressed="${cur === v}">${t}</button>`).join('')}</div>`;
  function itemHTML(it, showCat) {
    const meta = metaText(it), tot = lineTotal(it);
    return `<li class="item${it.done ? ' done' : ''}" data-id="${it.id}">
      <label class="chk"><input type="checkbox" data-chk="${it.id}" ${it.done ? 'checked' : ''} aria-label="Marcar ${esc(it.name)}"></label>
      <button class="body" data-act="edit" data-id="${it.id}"><span class="nm">${showCat ? `<span class="ci">${(CAT_BY_ID[it.cat] || CAT_BY_ID.otros).icon}</span> ` : ''}${esc(it.name)}</span>${meta ? `<span class="meta">${esc(meta)}</span>` : ''}</button>
      ${tot != null ? `<span class="tot">${eur(tot)}</span>` : ''}
      <button class="shop-btn" data-act="shop" data-id="${it.id}" aria-label="Buscar precio de ${esc(it.name)} en tiendas" title="Comparar precios en tiendas">🔎</button>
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
    let sum = `<b>${pend.length}</b> por comprar · <b>${done.length}</b> en el carro`;
    if (total > 0) sum += ` · Estimado <b>${eur(total)}</b>${noPrice ? ` <span title="Productos sin precio">(${noPrice} sin precio)</span>` : ''}`;
    if (done.length && carro > 0) sum += ` · Carro ${eur(carro)}`;
    $('#listName').textContent = activeList().name;
    $('#summary').innerHTML = state.items.length ? sum : 'Lista vacía';
    $('#fill').style.width = state.items.length ? (100 * done.length / state.items.length) + '%' : '0%';

    let html = state.items.length ? sortBar('sort-list', state.settings.sortList, [['cat', '🗂️ Secciones'], ['az', '🔤 A-Z']]) : '';
    const seen = new Set();
    if (state.settings.sortList === 'az' && pend.length) {
      const sub = pend.reduce((s, i) => s + (lineTotal(i) || 0), 0), closed = state.collapsed._az;
      html += `<section class="group${closed ? ' closed' : ''}"><button class="group-h" data-act="toggle-group" data-cat="_az">
        <span>🛒</span><span>Por comprar</span><span class="n">${pend.length}</span>${sub > 0 ? `<span class="sub">${eur(sub)}</span>` : '<span class="sub"></span>'}<span class="car">▾</span></button>
        <ul class="items">${[...pend].sort(byName).map(i => itemHTML(i, true)).join('')}</ul></section>`;
    } else for (const cid of state.catOrder) {
      const arr = pend.filter(i => i.cat === cid).sort(byName);
      if (!arr.length) continue;
      arr.forEach(i => seen.add(i.id));
      const sub = arr.reduce((s, i) => s + (lineTotal(i) || 0), 0);
      const closed = state.collapsed[cid];
      html += `<section class="group${closed ? ' closed' : ''}"><button class="group-h" data-act="toggle-group" data-cat="${cid}">
        <span>${CAT_BY_ID[cid].icon}</span><span>${esc(CAT_BY_ID[cid].name)}</span><span class="n">${arr.length}</span>
        ${sub > 0 ? `<span class="sub">${eur(sub)}</span>` : '<span class="sub"></span>'}<span class="car">▾</span></button>
        <ul class="items">${arr.map(i => itemHTML(i)).join('')}</ul></section>`;
    }
    if (done.length) {
      const closed = !state.doneOpen;
      html += `<section class="group${closed ? ' closed' : ''}"><button class="group-h" data-act="toggle-done">
        <span>🧺</span><span>En el carro</span><span class="n">${done.length}</span>${carro > 0 ? `<span class="sub">${eur(carro)}</span>` : '<span class="sub"></span>'}<span class="car">▾</span></button>
        <ul class="items">${done.sort(byName).map(i => itemHTML(i, state.settings.sortList === 'az')).join('')}</ul></section>
        <div style="display:flex;gap:8px"><button class="btn small" data-act="finish" style="flex:1">✅ Terminar compra</button><button class="btn small" data-act="clear-done" style="flex:1">Quitar comprados</button></div>`;
    }
    if (!state.items.length) {
      html = `<div class="empty"><div class="big">🧺</div><p><b>Tu lista está vacía</b></p>
        <p>Escribe un producto arriba, haz una foto de tu lista o ticket, escanea un código de barras, dicta por voz o pega varias líneas.</p></div>`;
    }
    $('#view-list').innerHTML = html;
  }

  /* ------------------------------ Habituales y compras anteriores ------------------------------ */
  let habQ = '';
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
    const noPrice = habVisible.filter(k => state.history[k].price == null).length;
    $('#habSort').innerHTML = sortBar('sort-hab', mode, [['freq', '⭐ Usados'], ['az', '🔤 A-Z'], ['cat', '🗂️ Secciones']])
      + `<div class="selbar"><label class="sel-all"><input type="checkbox" id="habAll" ${allSel ? 'checked' : ''} aria-label="Seleccionar todos los productos visibles"> Todos (${habVisible.length})</label>
        <button class="pill-btn" data-act="hab-sel-np" ${noPrice ? '' : 'disabled'}>Sin precio (${noPrice})</button>
        ${nSel ? '<button class="pill-btn" data-act="hab-sel-clear">Quitar selección</button>' : ''}
        <button class="btn small primary" data-act="hab-search" ${nSel ? '' : 'disabled'}>🔎 Buscar precios${nSel ? ` (${nSel})` : ''}</button></div>`;
    const allBox = $('#habAll'); if (allBox) allBox.indeterminate = nSel > 0 && !allSel;
    let lastCat = null;
    const rows = list.map(([k, h]) => {
      const cat = CAT_BY_ID[catOf(h)] || CAT_BY_ID.otros;
      const on = pending.has(k);
      const head = mode === 'cat' && cat.id !== lastCat ? (lastCat = cat.id, `<h4 class="cat-h"><label><input type="checkbox" data-selcat="${cat.id}" ${(habCatKeys[cat.id] || []).every(x => habSel.has(x)) ? 'checked' : ''} aria-label="Seleccionar toda la sección ${esc(cat.name)}"> ${cat.icon} ${esc(cat.name)}</label></h4>`) : '';
      return `${head}<div class="line"><label class="hsel"><input type="checkbox" data-sel="${esc(k)}" ${habSel.has(k) ? 'checked' : ''} aria-label="Seleccionar ${esc(h.name)}"></label>${mode === 'cat' ? '' : `<span>${cat.icon}</span>`}<button class="body-btn grow" data-act="hab-edit" data-key="${esc(k)}" aria-label="Editar ${esc(h.name)}">${esc(h.name)}<br><small>${h.count}× ${h.price != null ? '· ' + eur(h.price) + (h.unit ? '/' + UNIT_LABEL[h.unit] : '') : '· sin precio'} · ✎ editar</small></button>
        <button class="pill-btn" data-act="hab-shop" data-key="${esc(k)}" aria-label="Buscar precio de ${esc(h.name)} en tiendas" title="Buscar precio">🔎</button>
        <button class="pill-btn" data-act="hab-add" data-key="${esc(k)}" ${on ? 'disabled' : ''} aria-label="Añadir ${esc(h.name)}">${on ? '✓' : '＋'}</button>
        <button class="pill-btn" data-act="hab-del" data-key="${esc(k)}" aria-label="Olvidar ${esc(h.name)}">✕</button></div>`;
    }).join('');
    $('#habList').innerHTML = `<div class="card"><h3>⭐ Productos habituales</h3>${rows || '<p>Aquí irán apareciendo los productos que añadas. Toca ＋ para volver a ponerlos en la lista.</p>'}</div>`;
  }
  /* Búsqueda de precios de habituales: uno solo o una cola con varios («Guardar y siguiente») */
  function habPriceSheet(keys, idx = 0, stats = { saved: 0, skipped: 0 }) {
    keys = keys.filter(k => state.history[k]);
    if (idx >= keys.length) {
      closeSheet(); render();
      if (keys.length > 1) { habSel.clear(); renderHabList(); toast(`Precios guardados: ${stats.saved}${stats.skipped ? ` · saltados: ${stats.skipped}` : ''}`, null, null, 5000); }
      return;
    }
    const key = keys[idx], h = state.history[key], many = keys.length > 1, last = idx === keys.length - 1;
    openSheet(many ? `🔎 Precios · ${idx + 1} de ${keys.length}` : `🔎 ${h.name}`, `
      ${many ? `<div class="bar" style="margin:0 0 10px"><i style="width:${100 * idx / keys.length}%"></i></div><p><b style="font-size:1.1rem">${esc(h.name)}</b></p>` : ''}
      ${priceHint({ name: h.name })}${storeLinks(h.name)}
      <div class="row2">
        <label class="f"><span>Precio encontrado (€)</span><input id="q-price" type="number" inputmode="decimal" step="0.01" min="0" value="${h.price ?? ''}" placeholder="0,00"></label>
        <label class="f"><span>Por</span><select id="q-unit">${unitOptions(h.unit || '')}</select></label>
      </div>`,
      many ? `<button class="btn" id="q-skip">Saltar</button><button class="btn primary" id="q-ok">${last ? 'Guardar y terminar' : 'Guardar y siguiente'}</button>`
           : `<button class="btn" data-act="sheet-close">Cerrar</button><button class="btn primary" id="q-ok">Guardar precio</button>`);
    const next = () => habPriceSheet(keys, idx + 1, stats);
    if (many) $('#q-skip').onclick = () => { stats.skipped++; next(); };
    $('#q-ok').onclick = () => {
      const pv = $('#q-price').value, unit = $('#q-unit').value;
      if (pv === '' || isNaN(pv)) { if (many) { stats.skipped++; next(); } else closeSheet(); return; }
      const price = round2(parseFloat(pv)), upd = setHabPrice(key, price, unit);
      stats.saved++; save();
      if (many) { next(); return; }
      closeSheet(); render();
      toast(`Precio de «${h.name}» guardado: ${eur(price)}${upd ? ' · también en la lista' : ''}`);
    };
  }
  function setHabPrice(key, price, unit) {
    const h = state.history[key];
    if (!h) return 0;
    h.unit = unit; recordPrice(h, price, unit);
    let upd = 0;
    state.items.forEach(i => { if (normKey(i.name) === key && (i.unit || '') === unit) { i.price = price; upd++; } });
    return upd;
  }

  function habSheet(key) {
    const h = state.history[key];
    if (!h) return;
    const hist = (h.prices || []).length > 1 ? `<p class="hint">Historial de precios: ${h.prices.slice(-6).map(p => `${String(p.d).slice(5).split('-').reverse().join('/')} ${eur(p.p)}`).join(' → ')}</p>` : '';
    openSheet('Editar habitual', `
      <label class="f"><span>Nombre</span><input id="he-name" value="${esc(h.name)}" autocomplete="off"></label>
      <div class="row2">
        <label class="f"><span>Precio (€)</span><input id="he-price" type="number" inputmode="decimal" step="0.01" min="0" value="${h.price ?? ''}"></label>
        <label class="f"><span>Por</span><select id="he-unit">${unitOptions(h.unit || '')}</select></label>
      </div>
      <label class="f"><span>Sección</span><select id="he-cat">${catOptions(h.cat || classify(h.name))}</select></label>${hist}`,
      `<button class="btn" data-act="sheet-close">Cancelar</button><button class="btn primary" id="he-ok">Guardar</button>`);
    $('#he-ok').onclick = () => {
      const name = cleanName($('#he-name').value);
      if (!name) { $('#he-name').focus(); return; }
      const pv = $('#he-price').value, price = pv !== '' && !isNaN(pv) ? round2(parseFloat(pv)) : null;
      const cat = $('#he-cat').value;
      h.name = name; h.unit = $('#he-unit').value; h.cat = cat !== classify(name) ? cat : null;
      if (price == null) h.price = null; else recordPrice(h, price, h.unit);
      const nk = normKey(name);
      if (nk !== key) {
        const ex = state.history[nk];
        if (ex) { ex.count += h.count; ex.last = Math.max(ex.last, h.last); ex.cat = h.cat || ex.cat; if (price != null) { ex.unit = h.unit; recordPrice(ex, price, h.unit); } }
        else state.history[nk] = h;
        delete state.history[key];
      }
      let upd = 0;
      if (price != null) state.items.forEach(i => { if (normKey(i.name) === nk && (i.unit || '') === (h.unit || '')) { i.price = price; upd++; } });
      save(); closeSheet(); render();
      toast(upd ? `Guardado · precio actualizado también en ${upd} producto${upd === 1 ? '' : 's'} de la lista` : 'Habitual guardado');
    };
  }

  function renderPurchases() {
    const rows = state.purchases.slice(0, 15).map(p => `<div class="line"><div class="grow"><b>${fmtDate(p.date)}</b><br><small>${p.list ? esc(p.list) + ' · ' : ''}${p.items.length} productos${p.total > 0 ? ' · ' + eur(p.total) : ''}</small></div>
      <button class="pill-btn" data-act="ticket-for" data-id="${p.id}" aria-label="Comparar con un ticket">🧾 Ticket</button>
      <button class="pill-btn" data-act="repeat" data-id="${p.id}">Repetir</button></div>`).join('');
    $('#purchases').innerHTML = `<div class="card"><h3>🧾 Compras anteriores</h3>${rows || '<p>Cuando termines una compra (botón “Terminar compra”) quedará guardada aquí, con su total, para repetirla otro día.</p>'}</div>`;
  }

  /* ------------------------------ Ajustes ------------------------------ */
  let deferredPrompt = null;
  const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; if (tab === 'set') renderSettings(); });
  addEventListener('appinstalled', () => { deferredPrompt = null; if (tab === 'set') renderSettings(); });
  function renderSettings() {
    const s = state.settings;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const install = isStandalone() ? '<p>✅ Ya estás usando la app instalada.</p>'
      : deferredPrompt ? '<button class="btn primary" data-act="install">📲 Instalar en este dispositivo</button>'
      : ios ? '<p>En iPhone/iPad: botón Compartir → “Añadir a pantalla de inicio”.</p>'
      : '<p>Desde el menú del navegador (⋮) → “Instalar aplicación” o “Añadir a pantalla de inicio”.</p>';
    const stores = STORES.map(st => `<label class="switch"><input type="checkbox" data-store="${st.id}" ${s.stores.includes(st.id) ? 'checked' : ''}> ${esc(st.name)}</label>`).join('');
    const cats = state.catOrder.map((id, i) => `<div class="line"><span>${CAT_BY_ID[id].icon}</span><div class="grow">${esc(CAT_BY_ID[id].name)}</div>
      <button class="pill-btn" data-act="cat-up" data-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Subir">↑</button>
      <button class="pill-btn" data-act="cat-down" data-i="${i}" ${i === state.catOrder.length - 1 ? 'disabled' : ''} aria-label="Bajar">↓</button></div>`).join('');
    $('#view-set').innerHTML = `
      <div class="card"><h3>📲 Instalación</h3>${install}</div>
      <div class="card"><h3>🎨 Apariencia y pantalla</h3>
        <label class="f"><span>Tema</span><select id="set-theme"><option value="auto">Automático</option><option value="light">Claro</option><option value="dark">Oscuro</option></select></label>
        <label class="switch"><input type="checkbox" id="set-awake" ${s.keepAwake ? 'checked' : ''}> Mantener la pantalla encendida (modo súper)</label></div>
      <div class="card"><h3>🔎 Tiendas para buscar precios</h3><p>Aparecen como atajos al editar un producto.</p>${stores}</div>
      <div class="card"><h3>🧭 Orden de secciones</h3><p>Ordénalas como recorres tu supermercado.</p>${cats}</div>
      <div class="card"><h3>📝 Lista inicial</h3><p>Tu lista de partida (${SEED_LIST.length} productos). Añade solo los que no estén ya en la lista que tienes abierta.</p><button class="btn" data-act="seed">Añadir lista inicial</button></div>
      <div class="card"><h3>💾 Copia de seguridad</h3>
        <p>Tus datos viven solo en este dispositivo. Exporta un archivo para guardarlos o pasarlos a otro móvil.</p>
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

  function menuSheet() {
    const keep = state.settings.keepAwake;
    openSheet('Opciones', `<div class="menu-list">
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
    return t;
  }
  function targetItems(key) {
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

  function knownProducts(pool) {
    const m = new Map();
    Object.entries(state.history).forEach(([k, h]) => m.set(k, { key: k, name: h.name, price: h.price, unit: h.unit || '' }));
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

  function ticketSheet(entries, presetTarget) {
    const rows = entries.map(e => {
      const p = parseEntry(e.text);
      return p.name ? { text: e.text.replace(/\s*(?:\d+(?:[.,]\d{1,2})?)\s*(?:€|eur|euros)$/i, ''), price: e.price != null ? e.price : p.price, cat: classify(p.name), userSet: false, incTouched: false } : null;
    }).filter(Boolean);
    if (!rows.length) { closeSheet(); toast('No he encontrado productos en el ticket'); return; }

    const tg = checkTargets();
    const firstBuy = tg.find(t => t.key.startsWith('buy:'));
    let target = presetTarget && tg.some(t => t.key === presetTarget) ? presetTarget : ((!state.items.length && firstBuy) ? firstBuy.key : tg[0].key);
    let pool = [], known = new Map();
    const rowName = r => parseEntry(r.text).name || '';

    function rematch(r) {
      const name = rowName(r), m = matchLine(name, known);
      r.cands = m.cands;
      if (m.conf !== 'ok' && NOISE.test(name)) { r.assign = 'skip'; r.conf0 = 'skip'; r.why0 = 'Parece una línea de cabecera o total: se ignora'; }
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
    function reknow() { pool = targetItems(target).filter(i => !i._ro); known = knownProducts(pool); rows.forEach(r => { if (!r.userSet) rematch(r); else r.cands = matchLine(rowName(r), known).cands; }); }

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
        + `<option value="new"${r.assign === 'new' ? ' selected' : ''}>➕ Artículo nuevo</option><option value="skip"${r.assign === 'skip' ? ' selected' : ''}>🚫 Ignorar esta línea</option>`;
      return `<div class="rv s-${ev.conf}${r.inc && ev.conf !== 'skip' ? '' : ' off'}" data-i="${i}">
        <div class="rv-top"><input type="checkbox" class="rv-inc" ${r.inc && ev.conf !== 'skip' ? 'checked' : ''} ${ev.conf === 'skip' ? 'disabled' : ''} aria-label="Actualizar habituales con esta línea">
          <span class="dot" title="${ev.conf}">${DOT[ev.conf]}</span><input type="text" class="rv-text" value="${esc(r.text)}" aria-label="Línea del ticket"></div>
        <div class="rv-why">${esc(ev.why)}</div>${calcHTML(r, ev)}
        <div class="rv-bot t3"><select class="rv-assign" aria-label="Producto al que corresponde">${selOpts}</select>
          <input type="number" class="rv-qty" step="any" min="0" inputmode="decimal" placeholder="uds" value="${r.qty ?? ''}" aria-label="Unidades o kilos comprados (vacío = automático)" title="Unidades o kilos comprados">
          <input type="number" class="rv-price" step="0.01" min="0" inputmode="decimal" placeholder="€" value="${r.price ?? ''}" aria-label="Precio de la línea"></div>
        ${ev.conf === 'maybe' || ev.conf === 'none' ? `<details class="rv-shop"${shopOpen.has(i) ? ' open' : ''} data-i="${i}"><summary>🔎 Buscar precio en tiendas</summary>${storeLinks(rowName(r))}</details>` : ''}
        ${r.assign === 'new' ? `<div class="rv-bot" style="grid-template-columns:1fr"><select class="rv-cat" aria-label="Sección">${catOptions(r.cat)}</select></div>` : ''}</div>`;
    };
    function paint() {
      const cnt = { ok: 0, maybe: 0, none: 0 }, upd = rows.filter(r => { const e = evalRow(r); if (e.conf !== 'skip') cnt[e.conf]++; return r.inc && e.conf !== 'skip'; }).length;
      const box = $('#tk-rows'), sc = box.closest('.sheet-b') || box.parentElement, top = sc ? sc.scrollTop : 0;
      box.innerHTML = rows.map(rowHTML).join('');
      if (sc) sc.scrollTop = top;
      $('#tk-sum').innerHTML = `<div class="sumbar"><span>🟢 ${cnt.ok}</span><span>🟠 ${cnt.maybe}</span><span>🔴 ${cnt.none}</span><span class="mut">seguros · dudosos · sin reconocer</span></div>`
        + (cnt.none ? `<button class="btn small" data-tk="reds" style="margin-top:8px">➕ Añadir los 🔴 como artículos nuevos</button>` : '');
      $('#tk-ok').textContent = upd ? `Actualizar ${upd} y seguir` : 'Seguir sin actualizar';
    }

    const targetOptions = tg.map(t => `<option value="${t.key}"${t.key === target ? ' selected' : ''}>${esc(t.label)}</option>`).join('');
    const body = `<div class="steps"><b>① Revisar el ticket</b> › ② ¿Falta algo?</div>
      <label class="f"><span>Comparar con</span><select id="tk-target">${targetOptions}</select></label>
      <details class="legend"><summary>¿Qué significan los colores?</summary>
        <p>🟢 <b>Seguro</b>: es un producto que ya tienes.</p><p>🟠 <b>Dudoso</b>: confírmalo o elige el correcto en el desplegable.</p>
        <p>🔴 <b>No lo reconozco</b>: no se guarda salvo que lo marques como artículo nuevo.</p><p>La casilla ✔ decide qué líneas actualizan tus habituales; el precio se puede corregir.</p></details>
      <div id="tk-sum"></div><div id="tk-rows"></div>
      <label class="switch" style="margin-top:10px"><input type="checkbox" id="tk-check" checked> ✅ Después, comprobar si falta algo de «Comparar con»</label>`;
    openSheet('Ticket · paso 1 de 2', body, `<button class="btn" data-act="sheet-close">Cancelar</button><button class="btn primary" id="tk-ok">Seguir</button>`);
    reknow(); paint();

    $('#tk-target').onchange = e => { target = e.target.value; reknow(); paint(); };
    $('#tk-rows').addEventListener('toggle', e => { const d = e.target; if (d.classList && d.classList.contains('rv-shop')) { const i = +d.dataset.i; if (d.open) shopOpen.add(i); else shopOpen.delete(i); } }, true);
    $('#tk-sum').onclick = e => { if (e.target.closest('[data-tk=reds]')) { rows.forEach(r => { if (evalRow(r).conf === 'none') { r.inc = true; r.incTouched = true; } }); paint(); } };
    $('#tk-rows').onchange = e => {
      const d = e.target.closest('.rv'); if (!d) return;
      const r = rows[+d.dataset.i], t = e.target;
      if (t.classList.contains('rv-inc')) { r.inc = t.checked; r.incTouched = true; }
      else if (t.classList.contains('rv-text')) { r.text = t.value; if (!r.userSet) rematch(r); }
      else if (t.classList.contains('rv-assign')) { r.assign = t.value; r.userSet = true; if (!r.incTouched) r.inc = t.value !== 'skip'; }
      else if (t.classList.contains('rv-qty')) { r.qty = t.value !== '' && parseFloat(t.value) > 0 ? parseFloat(t.value) : null; }
      else if (t.classList.contains('rv-price')) { r.price = t.value !== '' && !isNaN(t.value) ? round2(parseFloat(t.value)) : null; }
      else if (t.classList.contains('rv-cat')) { r.cat = t.value; }
      paint();
    };
    $('#tk-ok').onclick = () => {
      const lines = rows.filter(r => r.assign !== 'skip' && rowName(r)).map(r => ({ name: rowName(r), price: r.price, key: r.assign === 'new' ? normKey(rowName(r)) : r.assign }));
      let priced = 0, created = 0;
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
        const it = c && pool.find(i => normKey(i.name) === c.key), lc = lineCalc(r);
        if (!lc.unit && r.qty > 0) { if (r.qty === 1 && lc.parsed > 1) h.noSplit = true; else if (r.qty > 1) delete h.noSplit; }
        if (lc.pu != null) { recordPrice(h, lc.pu, lc.unit); h.unit = lc.unit; priced++; if (it && (it.unit || '') === lc.unit) it.price = lc.pu; }
      });
      save(); render();
      const summary = `Habituales actualizados: <b>${priced}</b> con precio${created ? ` · <b>${created}</b> artículo${created === 1 ? '' : 's'} nuevo${created === 1 ? '' : 's'}` : ''}.`;
      if ($('#tk-check').checked) { checkSheet(lines, target, summary); return; }
      closeSheet();
      toast(`Habituales: ${priced} precios actualizados${created ? ` · ${created} nuevos` : ''}`, null, null, 5000);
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
    toast('Copia exportada');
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
      state = data; save(); applyTheme(); render(); toast('Copia importada');
    } catch (_) { toast('Ese archivo no es una copia válida'); }
  });

  /* ------------------------------ Acciones ------------------------------ */
  let tab = 'list';
  function showTab(t) {
    tab = t;
    ['list', 'hab', 'set'].forEach(n => { $('#view-' + n).hidden = n !== t; });
    $$('.tab').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
    const isList = t === 'list';
    $('#addbar').hidden = !isList; $('#tools').hidden = !isList; $('#summary').hidden = !isList; $('.bar').hidden = !isList;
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
    'sort-list': b => { state.settings.sortList = b.dataset.v; save(); render(); },
    'hab-shop': b => habPriceSheet([b.dataset.key]),
    'hab-search': () => habPriceSheet(habVisible.filter(k => habSel.has(k)).concat([...habSel].filter(k => !habVisible.includes(k)))),
    'hab-sel-np': () => { habVisible.forEach(k => { if (state.history[k].price == null) habSel.add(k); }); renderHabList(); },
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
        state.purchases.unshift({ id: uid(), list: activeList().name, date: todayISO(), total: Math.round(total * 100) / 100,
          items: done.map(({ name, qty, unit, price, cat }) => ({ name, qty, unit, price, cat })) });
        state.purchases = state.purchases.slice(0, 40);
        state.items = state.items.filter(i => !i.done);
      });
    },
    'keep-awake': () => { state.settings.keepAwake = !state.settings.keepAwake; save(); applyWake(); closeSheet(); toast(state.settings.keepAwake ? 'La pantalla no se apagará' : 'Pantalla normal'); },
    'hab-add': b => { const h = state.history[b.dataset.key]; if (!h) return; const r = addItem({ name: h.name, cat: h.cat || undefined, price: h.price, unit: h.unit }); if (r && r.merged) toast('Ya estaba en la lista'); },
    'hab-edit': b => habSheet(b.dataset.key),
    'hab-del': b => { delete state.history[b.dataset.key]; save(); render(); },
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
        undoable('Precios borrados', () => { state.items.forEach(i => { i.price = null; }); Object.values(state.history).forEach(h => { h.price = null; h.prices = []; }); });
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
  render(); handleLaunch();
})();
