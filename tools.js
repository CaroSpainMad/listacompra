'use strict';
/* =====================================================================
   HERRAMIENTAS: foto (OCR), código de barras, voz.
   Se cargan solo cuando se usan. Todo lo que detectan pasa por la
   pantalla de revisión: nada se añade sin que lo confirmes.
   ===================================================================== */
window.Tools = (() => {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => App.esc(s);

  async function fetchJSON(url, ms = 9000) {
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), ms);
    try {
      const r = await fetch(url, { signal: c.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } finally { clearTimeout(t); }
  }

  /* ============================== FOTO + OCR ============================== */
  const TESS_JS = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
  const TESS_LANG = 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/spa/4.0.0_best_int';
  let photoMode = 'list';
  let presetTarget = null;

  function loadScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src; s.onload = res; s.onerror = () => rej(new Error('No se pudo descargar el motor de lectura (¿sin conexión?)'));
      document.head.appendChild(s);
    });
  }

  /* Reduce la imagen y mejora el contraste: el OCR lee mucho mejor así */
  async function prepare(file) {
    let bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch (_) {
      bmp = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = URL.createObjectURL(file); });
    }
    const w0 = bmp.width, h0 = bmp.height, maxSide = 2000;
    const k = Math.min(1, maxSide / Math.max(w0, h0));
    const c = document.createElement('canvas');
    c.width = Math.round(w0 * k); c.height = Math.round(h0 * k);
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(bmp, 0, 0, c.width, c.height);
    const img = g.getImageData(0, 0, c.width, c.height), d = img.data;
    const hist = new Uint32Array(256);
    for (let i = 0; i < d.length; i += 4) { const y = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000 | 0; d[i] = d[i + 1] = d[i + 2] = y; hist[y]++; }
    const total = c.width * c.height; let acc = 0, lo = 0, hi = 255;
    for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc > total * 0.01) { lo = i; break; } }
    acc = 0;
    for (let i = 255; i >= 0; i--) { acc += hist[i]; if (acc > total * 0.01) { hi = i; break; } }
    const span = Math.max(40, hi - lo);
    for (let i = 0; i < d.length; i += 4) { const v = Math.max(0, Math.min(255, ((d[i] - lo) * 255) / span)); d[i] = d[i + 1] = d[i + 2] = v; }
    g.putImageData(img, 0, 0);
    return c;
  }

  async function recognize(canvas, onProgress) {
    if (!window.Tesseract) await loadScript(TESS_JS);
    const worker = await Tesseract.createWorker('spa', 1, {
      langPath: TESS_LANG,
      logger: m => { if (m && m.status && typeof m.progress === 'number') onProgress(m.status, m.progress); }
    });
    try {
      const { data } = await worker.recognize(canvas);
      return data.text || '';
    } finally { try { await worker.terminate(); } catch (_) { } }
  }

  // Líneas que NO son productos. Con palabras completas: «OLIVA» no es «IVA», «Activa» no es «IVA»
  const NOISE = /(^\W*(sub)?total\b|\btotal\s*(a pagar|compra|venta|€|eur)|\b(i\.?v\.?a|base imponible|tarjeta|entregado|su cambio|cambio|efectivo|ticket|factura|n\.?i\.?f|c\.?i\.?f|tel[eé]fono|tel|fecha|hora|cajer[oa]|operaci[oó]n|descuentos?|ahorro|puntos|visa|mastercard|autoriz\w*|terminal|importe|unidades|art[ií]culos|c[oó]digo|devoluci[oó]n|gracias)\b|www\.|\.com\b|\.es\b)/i;

  function linesFromOCR(text, ticket) {
    const out = [];
    for (const raw of text.split(/\r?\n/)) {
      let l = raw.replace(/[|_~=«»“”"`´¦]/g, ' ').replace(/\s+/g, ' ').trim();
      if (!l) continue;
      let price = null;
      if (ticket) { const m2 = l.match(/^(.*?\S)\s+\d{1,4}[.,]\d{2}\s+(\d{1,4}[.,]\d{2})\s*(?:€|eur|euros)?\s*[A-Za-z]?$/i); if (m2) l = m2[1] + ' ' + m2[2]; }
      const m = l.match(/(\d{1,4}[.,]\d{2})\s*(?:€|eur|euros)?\s*[A-Za-z]?$/i);
      if (m && m.index > 0) { price = parseFloat(m[1].replace(',', '.')); l = l.slice(0, m.index).trim(); }
      if (ticket && NOISE.test(l)) continue;
      l = l.replace(/^(?:[-–—•*·□☐✔✓»>]+|\[[ xX✓]?\]|\([ xX✓]?\))\s*/, '').replace(/[\s\-–.:]+$/, '').trim();
      const letters = (l.match(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/g) || []).length;
      if (letters < 3 || letters < l.length * 0.45) continue;
      if (l.length > 60) continue;
      out.push({ text: l, price });
    }
    return out;
  }

  function photo(opts = {}) {
    if (opts && opts.mode) photoMode = opts.mode;
    presetTarget = (opts && opts.target) || null;
    const seg = (id, label) => `<button type="button" data-mode="${id}" class="${photoMode === id ? 'on' : ''}">${label}</button>`;
    App.openSheet('Foto, texto o ticket', `
      <p class="hint">Haz una foto o elige una imagen. Funciona bien con texto <b>impreso</b> (listas, tickets, recetas) y regular con letra a mano.</p>
      <div class="seg" id="ph-seg">${seg('list', '📝 Lista')}${seg('ticket', '🧾 Ticket')}</div>
      <div class="row2">
        <button class="btn primary" id="ph-cam">📷 Hacer foto</button>
        <button class="btn" id="ph-file">🖼️ Elegir imagen</button>
      </div>
      <div class="row2" style="margin-top:8px">
        <button class="btn" id="ph-paste">📋 Pegar texto</button>
        <button class="btn" id="ph-txt">📄 Subir .txt</button>
      </div>
      <div id="ph-textbox" hidden>
        <label class="f"><span>Texto: unidades, descripción y precio de la línea. Ej.: <i>2 yogur natural 1,10</i> o <i>0,512 kg manzanas 1,53</i> (la app calcula el precio por unidad o por kilo)</span><textarea id="ph-text" placeholder="2 yogur natural 1,10&#10;0,512 kg manzanas 1,53&#10;Pan de molde 1,89"></textarea></label>
        <button class="btn primary" id="ph-go" style="width:100%">Procesar texto</button>
      </div>
      <input type="file" id="ph-in-txt" accept=".txt,.csv,text/plain" hidden>
      <input type="file" id="ph-in-cam" accept="image/*" capture="environment" hidden>
      <input type="file" id="ph-in-file" accept="image/*" hidden>
      <div id="ph-out"></div>
      <p class="hint">La primera vez descarga el motor de lectura (~15 MB); después queda guardado en el dispositivo.</p>`);
    const hintEl = $('#ph-seg').previousElementSibling;
    const setHint = () => { hintEl.innerHTML = photoMode === 'ticket'
      ? 'Sube el <b>ticket</b> en foto, pegando su texto o con un .txt (tickets digitales): revisarás cada línea y podrás actualizar precios y comprobar la compra.'
      : 'Haz una foto o elige una imagen. Funciona bien con texto <b>impreso</b> (listas, recetas) y regular con letra a mano.'; };
    setHint();
    $('#ph-seg').addEventListener('click', e => {
      const b = e.target.closest('[data-mode]'); if (!b) return;
      photoMode = b.dataset.mode;
      document.querySelectorAll('#ph-seg button').forEach(x => x.classList.toggle('on', x === b));
      setHint();
    });
    $('#ph-cam').onclick = () => $('#ph-in-cam').click();
    $('#ph-file').onclick = () => $('#ph-in-file').click();
    const onFile = async e => {
      const f = e.target.files[0]; e.target.value = '';
      if (!f) return;
      await runOCR(f);
    };
    /* texto: portapapeles o archivo .txt */
    const handleText = text => {
      text = String(text || '').trim();
      const out = $('#ph-out');
      if (!text) { out.innerHTML = '<p class="hint">No hay texto que procesar.</p>'; return; }
      if (photoMode === 'ticket') {
        const lines = linesFromOCR(text, true);
        if (!lines.length) { out.innerHTML = '<p class="hint">No he encontrado productos con precio en ese texto. Cada línea debería terminar con el precio (1,05).</p>'; return; }
        App.ticket(lines, presetTarget, { raw: text });
      } else {
        const lines = App.splitList(text);
        if (!lines.length) { out.innerHTML = '<p class="hint">No he encontrado productos en ese texto.</p>'; return; }
        App.review(lines.map(x => ({ text: x })), { title: 'Productos del texto' });
      }
    };
    $('#ph-paste').onclick = async () => {
      const box = $('#ph-textbox'), ta = $('#ph-text');
      box.hidden = false;
      let got = '';
      try { got = await navigator.clipboard.readText(); } catch (_) { }
      if (got && got.trim()) { ta.value = got; $('#ph-out').innerHTML = '<p class="hint">He pegado el portapapeles. Revísalo y pulsa «Procesar texto».</p>'; }
      else { $('#ph-out').innerHTML = '<p class="hint">No he podido leer el portapapeles (el navegador no lo permite o está vacío). Pega el texto a mano en el cuadro.</p>'; }
      ta.focus();
    };
    $('#ph-go').onclick = () => handleText($('#ph-text').value);
    $('#ph-txt').onclick = () => $('#ph-in-txt').click();
    $('#ph-in-txt').addEventListener('change', async e => {
      const f = e.target.files[0]; e.target.value = '';
      if (!f) return;
      if (f.size > 1e6) { $('#ph-out').innerHTML = '<p class="hint">El archivo es demasiado grande para ser un ticket o una lista.</p>'; return; }
      let text = new TextDecoder('utf-8').decode(await f.arrayBuffer());
      if (text.includes('\uFFFD')) text = new TextDecoder('windows-1252').decode(await f.arrayBuffer());   // txt de Windows con tildes
      $('#ph-textbox').hidden = false; $('#ph-text').value = text;
      handleText(text);
    });
    $('#ph-in-cam').addEventListener('change', onFile);
    $('#ph-in-file').addEventListener('change', onFile);
  }

  async function runOCR(file) {
    const out = $('#ph-out');
    if (!out) return;
    out.innerHTML = `<img class="thumb" alt="Vista previa" src="${URL.createObjectURL(file)}"><div class="progress"><i id="ph-bar"></i></div><p class="hint" id="ph-st">Preparando imagen…</p>`;
    const st = $('#ph-st'), bar = $('#ph-bar');
    try {
      const canvas = await prepare(file);
      const labels = { 'loading tesseract core': 'Cargando motor…', 'initializing tesseract': 'Iniciando…', 'loading language traineddata': 'Descargando idioma…',
        'initializing api': 'Iniciando…', 'recognizing text': 'Leyendo texto…' };
      const text = await recognize(canvas, (s, p) => { if (st && bar) { st.textContent = (labels[s] || 'Procesando…') + ' ' + Math.round(p * 100) + '%'; bar.style.width = Math.round(p * 100) + '%'; } });
      const ticket = photoMode === 'ticket';
      const lines = linesFromOCR(text, ticket);
      if (!lines.length) {
        if (st) st.textContent = 'No he podido leer productos. Prueba con más luz, de frente y sin sombras, o escribe la lista.';
        return;
      }
      if (ticket) App.ticket(lines, presetTarget, { raw: text });
      else App.review(lines, {
        title: 'Productos leídos',
        note: 'Revisa cada línea: corrige el texto si el OCR se ha equivocado y desmarca lo que no sea un producto.'
      });
    } catch (err) {
      if (st) st.textContent = 'Error: ' + (err && err.message ? err.message : 'no se pudo leer la imagen');
    }
  }

  /* ============================== CÓDIGO DE BARRAS ============================== */
  let stream = null, scanTimer = null;
  function stopCam() {
    clearInterval(scanTimer); scanTimer = null;
    if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
  }
  const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

  async function scan() {
    const hasDetector = 'BarcodeDetector' in window;
    App.openSheet('Escanear código de barras', `
      ${hasDetector ? '<div class="scan-box"><video id="sc-v" playsinline muted></video></div>' : '<p class="hint warn">Este navegador no puede leer códigos con la cámara. Escribe el número que aparece bajo el código de barras.</p>'}
      <p class="hint" id="sc-msg">${hasDetector ? 'Apunta al código de barras…' : ''}</p>
      <div class="row2" style="grid-template-columns:1fr auto">
        <label class="f" style="margin:0"><span>Código (EAN)</span><input id="sc-code" inputmode="numeric" placeholder="8410000000000" autocomplete="off"></label>
        <button class="btn" id="sc-go" style="align-self:end">Buscar</button>
      </div>
      <div id="sc-res"></div>`, '', stopCam);
    $('#sc-go').onclick = () => lookup($('#sc-code').value.replace(/\D/g, ''));
    $('#sc-code').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#sc-go').click(); } });
    if (!hasDetector) return;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      const v = $('#sc-v'); if (!v) { stopCam(); return; }
      v.srcObject = stream; await v.play();
      const det = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
      let busy = false;
      scanTimer = setInterval(async () => {
        if (busy || !v.videoWidth) return; busy = true;
        try {
          const r = await det.detect(v);
          if (r.length && r[0].rawValue) { stopCam(); if ($('#sc-code')) $('#sc-code').value = r[0].rawValue; lookup(r[0].rawValue); }
        } catch (_) { } finally { busy = false; }
      }, 250);
    } catch (_) {
      const m = $('#sc-msg'); if (m) m.textContent = 'No tengo permiso para la cámara. Puedes escribir el código a mano.';
    }
  }

  async function lookup(code) {
    const res = $('#sc-res'), msg = $('#sc-msg');
    if (!res) return;
    if (code.length < 8) { if (msg) msg.textContent = 'El código debe tener 8 o 13 cifras.'; return; }
    stopCam();
    res.innerHTML = '<p class="hint">Buscando…</p>';
    let name = '', cat = '', info = '', prices = [], priceNote = '';
    const mine = App.getBarcode(code);
    if (mine) { name = mine.name; cat = mine.cat || ''; info = 'Producto que ya habías guardado con este código.'; }
    else {
      try {
        const j = await fetchJSON(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,product_name_es,brands,quantity`);
        if (j.status === 1 && j.product) {
          const p = j.product, base = (p.product_name_es || p.product_name || '').trim(), brand = (p.brands || '').split(',')[0].trim();
          name = [base, brand && !base.toLowerCase().includes(brand.toLowerCase()) ? brand : ''].filter(Boolean).join(' ');
          info = 'Datos de Open Food Facts' + (p.quantity ? ' · ' + p.quantity : '') + '.';
        } else info = 'No está en Open Food Facts: ponle nombre y lo recordaré para la próxima vez.';
      } catch (_) { info = 'No he podido consultar Open Food Facts (¿sin conexión?). Ponle nombre a mano.'; }
    }
    try {
      const j = await fetchJSON(`https://prices.openfoodfacts.org/api/v1/prices?product_code=${code}&currency=EUR&order_by=-date&size=20`);
      prices = (j.items || []).map(x => Number(x.price)).filter(n => n > 0 && n < 1000);
      if (prices.length) {
        const last = j.items[0];
        priceNote = `Open Prices (colaborativo): mediana <b>${App.eur(median(prices))}</b> de ${prices.length} precios${last && last.date ? ', último ' + esc(last.date) : ''}${last && last.location && last.location.osm_name ? ' en ' + esc(last.location.osm_name) : ''}.`;
      } else priceNote = 'Sin precios colaborativos para este producto: búscalo con los enlaces al editarlo.';
    } catch (_) { priceNote = 'No pude consultar Open Prices.'; }
    const known = name ? App.lastPrice(name) : null;
    const price = prices.length ? Math.round(median(prices) * 100) / 100 : known;
    cat = cat || (name ? App.classify(name) : 'otros');
    res.innerHTML = `<p class="hint">${esc(info)}</p><p class="hint">${priceNote}</p>
      <label class="f"><span>Nombre del producto</span><input id="sc-name" value="${esc(name)}" placeholder="Nombre" autocomplete="off"></label>
      <div class="row2"><label class="f"><span>Precio (€)</span><input id="sc-price" type="number" step="0.01" min="0" inputmode="decimal" value="${price ?? ''}"></label>
      <label class="f"><span>Sección</span><select id="sc-cat">${App.catOptions(cat)}</select></label></div>
      <button class="btn primary" id="sc-add" style="width:100%">Añadir a la lista</button>`;
    $('#sc-add').onclick = () => {
      const n = $('#sc-name').value.trim();
      if (!n) { $('#sc-name').focus(); return; }
      const pv = $('#sc-price').value, c = $('#sc-cat').value;
      App.setBarcode(code, n, c);
      const r = App.addItem({ name: n, cat: c, price: pv !== '' && !isNaN(pv) ? Math.round(parseFloat(pv) * 100) / 100 : null });
      App.closeSheet();
      App.toast(r && r.merged ? 'Ya estaba en la lista: sumado' : 'Añadido: ' + n);
    };
  }

  /* ============================== VOZ ============================== */
  function voice() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { App.toast('Este navegador no admite dictado por voz'); return; }
    const r = new SR();
    r.lang = 'es-ES'; r.interimResults = false; r.maxAlternatives = 1; r.continuous = false;
    let heard = false;
    App.openSheet('Dictar productos', `<p style="font-size:1.1rem;text-align:center;margin:18px 0">🎤 Escuchando…</p>
      <p class="hint" style="text-align:center">Di los productos, por ejemplo: “leche, dos kilos de manzanas, pan de molde”.</p>`,
      `<button class="btn" data-act="sheet-close">Cancelar</button>`, () => { try { r.abort(); } catch (_) { } });
    r.onresult = e => {
      heard = true;
      const text = Array.from(e.results).map(x => x[0].transcript).join(' ');
      const parts = text.split(/,|\s+y\s+|\s+más\s+/i).map(s => s.trim()).filter(Boolean);
      App.review(parts.map(t => ({ text: t })), { title: 'He entendido…', note: 'Revisa lo dictado antes de añadir.' });
    };
    r.onerror = e => { if (!heard) { App.closeSheet(); App.toast(e.error === 'not-allowed' ? 'Permite el micrófono para dictar' : 'No te he entendido, inténtalo otra vez'); } };
    r.onend = () => { if (!heard && document.getElementById('sheet').open && document.querySelector('#sheet h2') && document.querySelector('#sheet h2').textContent === 'Dictar productos') { App.closeSheet(); App.toast('No he oído nada'); } };
    try { r.start(); } catch (_) { App.closeSheet(); }
  }

  return { photo, scan, voice, _linesFromOCR: linesFromOCR, _prepare: prepare, _recognize: recognize };
})();
