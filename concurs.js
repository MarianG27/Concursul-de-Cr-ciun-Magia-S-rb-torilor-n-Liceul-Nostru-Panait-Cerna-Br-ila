/* ============ Funcții comune: Supabase, galerie, ecran complet, confetti, câștigător ============ */
(function () {
  const C = window.CONCURS;
  const sb = window.supabase && C ? window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' }
  }) : null;

  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Stare publică (perioada de vot + câștigător) ---------- */
  let clockSkew = 0; // diferența dintre ceasul serverului și al telefonului
  async function getState() {
    if (!sb) return null;
    const { data, error } = await sb.rpc('public_state');
    if (error) { console.warn(error); return null; }
    clockSkew = new Date(data.now) - Date.now();
    return data;
  }
  const serverNow = () => new Date(Date.now() + clockSkew);
  function statusAt(st) { // recalculează local ca trecerea să se facă singură, la secundă
    if (!st) return 'unknown';
    if (st.mode && st.mode !== 'auto') return st.status; // deschisă/închisă manual din panou
    const now = serverNow();
    if (now < new Date(st.vote_start)) return 'before';
    if (now <= new Date(st.vote_end)) return 'open';
    return 'closed';
  }
  function splitTime(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    return { d: Math.floor(s / 86400), h: pad(Math.floor(s % 86400 / 3600)), m: pad(Math.floor(s % 3600 / 60)), s: pad(s % 60) };
  }
  const fmtDate = d => new Date(d).toLocaleString('ro-RO', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Bucharest' });

  /* ---------- Clase + fotografii ---------- */
  async function getClasses() {
    const [{ data: classes, error: e1 }, { data: photos, error: e2 }] = await Promise.all([
      sb.from('classes').select('id,name,description,sort,theme,emoji,pattern').eq('active', true).order('sort'),
      sb.from('photos').select('id,class_id,url,caption,position,kind').eq('published', true).order('position')
    ]);
    if (e1 || e2) throw (e1 || e2);
    return classes.map(c => ({ ...c, photos: photos.filter(p => p.class_id === c.id) }));
  }
  const thumb = (url, w) => url; // fotografiile sunt deja micșorate la încărcare

  /* ---------- Toast ---------- */
  let toastEl, toastT;
  function toast(msg, err) {
    if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'toast'; toastEl.setAttribute('role', 'status'); document.body.appendChild(toastEl); }
    toastEl.textContent = msg; toastEl.classList.toggle('err', !!err);
    requestAnimationFrame(() => toastEl.classList.add('show'));
    clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('show'), 3800);
  }

  /* ---------- Media: poze și clipuri video ---------- */
  const isVideo = p => p && p.kind === 'video';
  // culoarea medie a pozei / a cadrului (fundalul de sub blur)
  function avgColor(el) {
    try {
      const c = document.createElement('canvas'); c.width = c.height = 8;
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(el, 0, 0, 8, 8);
      const d = x.getImageData(0, 0, 8, 8).data; let r = 0, g = 0, b = 0;
      for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
      const n = d.length / 4; return 'rgb(' + (r / n | 0) + ',' + (g / n | 0) + ',' + (b / n | 0) + ')';
    } catch (e) { return null; }
  }
  function mediaHTML(p, alt, cls, lazy) {
    if (isVideo(p)) return '<video class="' + cls + '" src="' + esc(p.url) + '#t=0.1" muted loop playsinline preload="metadata" crossorigin="anonymous" aria-label="' + esc(alt) + '"></video>';
    return '<img class="' + cls + '" ' + (lazy ? 'loading="lazy" ' : '') + 'decoding="async" crossorigin="anonymous" src="' + esc(p.url) + '" alt="' + esc(alt) + '">';
  }
  // clipurile pornesc singure (fără sunet) doar cât timp se văd pe ecran
  const vidIO = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => {
    const v = e.target;
    if (e.isIntersecting && e.intersectionRatio >= .5 && !reduce) v.play().catch(() => {}); else v.pause();
  }), { threshold: [0, .5, 1] }) : null;
  function watchVideo(v) {
    v.muted = true; v.defaultMuted = true; v.setAttribute('muted', '');
    if (vidIO) vidIO.observe(v); else if (!reduce) v.play().catch(() => {});
  }
  // la încărcare: culoarea de fundal + (pentru prima) proporția galeriei
  function onMediaReady(m, cb) {
    const done = () => { m.classList.add('loaded'); cb && cb(); };
    if (m.tagName === 'VIDEO') { if (m.readyState >= 2) done(); else m.addEventListener('loadeddata', done, { once: true }); m.addEventListener('error', () => m.classList.add('loaded'), { once: true }); }
    else { if (m.complete && m.naturalWidth) done(); else m.addEventListener('load', done, { once: true }); m.addEventListener('error', () => m.classList.add('loaded'), { once: true }); }
  }
  const mediaSize = m => m.tagName === 'VIDEO' ? [m.videoWidth, m.videoHeight] : [m.naturalWidth, m.naturalHeight];

  /* ---------- Pregătirea fișierelor înainte de încărcare ---------- */
  const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];
  const MAX_VIDEO_MB = 40, MAX_VIDEO_SEC = 60;
  function videoDuration(file) {
    return new Promise(ok => {
      const v = document.createElement('video'); v.preload = 'metadata'; v.muted = true;
      const url = URL.createObjectURL(file);
      v.onloadedmetadata = () => { URL.revokeObjectURL(url); ok(v.duration || 0); };
      v.onerror = () => { URL.revokeObjectURL(url); ok(-1); };
      v.src = url;
    });
  }
  async function prepareUpload(file) {
    if (VIDEO_TYPES.includes(file.type)) {
      if (file.size > MAX_VIDEO_MB * 1048576) throw new Error(file.name + ': clipul are ' + (file.size / 1048576).toFixed(0) + ' MB, maximul este ' + MAX_VIDEO_MB + ' MB');
      const d = await videoDuration(file);
      if (d > MAX_VIDEO_SEC + 0.5) throw new Error(file.name + ': clipul are ' + Math.round(d) + ' secunde, maximul este ' + MAX_VIDEO_SEC);
      if (d < 0 && file.type === 'video/quicktime') throw new Error(file.name + ': acest clip .MOV nu poate fi redat în browser. Salvează-l ca MP4 („Cel mai compatibil” pe iPhone) și reîncearcă');
      const ext = file.type === 'video/webm' ? 'webm' : file.type === 'video/quicktime' ? 'mov' : 'mp4';
      return { blob: file, contentType: file.type, ext, kind: 'video' };
    }
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error(file.name + ': format neacceptat (poze JPG/PNG/WEBP sau clipuri MP4/WEBM/MOV)');
    let bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch (e) { bmp = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(file); }); }
    const sc = Math.min(1, 1920 / Math.max(bmp.width, bmp.height));
    const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * sc); cv.height = Math.round(bmp.height * sc);
    cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
    const blob = await new Promise(ok => cv.toBlob(ok, 'image/jpeg', .85));
    return { blob, contentType: 'image/jpeg', ext: 'jpg', kind: 'image' };
  }
  const isMedia = f => /^image\//.test(f.type) || VIDEO_TYPES.includes(f.type);
  // miniatura din editor (poză sau clip care rulează fără sunet)
  const editorThumb = (p, i) => isVideo(p)
    ? '<video src="' + esc(p.url) + '" muted loop playsinline autoplay preload="metadata" data-act="zoom" data-i="' + i + '"></video><span class="vid-badge" style="top:auto;bottom:44px">🎬 Clip</span>'
    : '<img src="' + esc(p.url) + '" alt="Fotografia ' + (i + 1) + '" loading="lazy" data-act="zoom" data-i="' + i + '">';

  /* ---------- Galerie cu săgeți, puncte și glisare ---------- */
  function buildGallery(photos, title, opts = {}) {
    const g = document.createElement('div'); g.className = 'gallery';
    if (!photos.length) {
      g.innerHTML = '<div class="gal-empty"><div><b aria-hidden="true">🎄</b>Fotografiile clasei vor fi adăugate în curând</div></div>';
      return g;
    }
    const label = (p, i) => (isVideo(p) ? 'clipul ' : 'fotografia ') + (i + 1);
    g.innerHTML = '<div class="slides" tabindex="0" aria-label="Galeria ' + esc(title) + '">' +
      photos.map((p, i) => '<button class="slide" type="button" data-i="' + i + '" aria-label="Deschide ' + label(p, i) + ' pe tot ecranul">' +
        (isVideo(p) ? '' : '<span class="slide-bg" style="background-image:url(\'' + esc(p.url) + '\')"></span>') +
        mediaHTML(p, title + ' – ' + label(p, i), 'fg', i > 0) +
        (isVideo(p) ? '<span class="vid-badge">🎬 Clip</span>' : '') +
        (p.caption ? '<figcaption>' + esc(p.caption) + '</figcaption>' : '') + '</button>').join('') +
      '</div>' +
      '<button class="gal-btn prev" type="button" aria-label="Anterioara">‹</button>' +
      '<button class="gal-btn next" type="button" aria-label="Următoarea">›</button>' +
      '<div class="gal-top"><span class="gal-count">1 / ' + photos.length + '</span>' +
      '<button class="fs-btn" type="button" aria-label="Vezi pe tot ecranul">⛶ <span>Ecran complet</span></button></div>' +
      '<div class="dots">' + photos.map((_, i) => '<button type="button" aria-label="Elementul ' + (i + 1) + '" class="' + (i ? '' : 'on') + '"></button>').join('') + '</div>';
    const track = $('.slides', g), prev = $('.prev', g), next = $('.next', g), count = $('.gal-count', g), dots = [...g.querySelectorAll('.dots button')];
    let idx = 0;
    g.querySelectorAll('.slide').forEach((slide, i) => {
      const m = slide.querySelector('.fg');
      if (m.tagName === 'VIDEO') watchVideo(m);
      onMediaReady(m, () => {
        const col = avgColor(m); if (col) slide.style.backgroundColor = col;
        if (i === 0) { // cardul se adaptează primei poze: de la 3:4 (portret) la 16:9
          const [w, h] = mediaSize(m);
          if (w && h) g.style.aspectRatio = String(Math.min(16 / 9, Math.max(3 / 4, w / h)));
        }
      });
    });
    const go = i => { i = Math.max(0, Math.min(photos.length - 1, i)); track.scrollTo({ left: i * track.clientWidth, behavior: reduce ? 'auto' : 'smooth' }); };
    const sync = () => {
      idx = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
      count.textContent = (idx + 1) + ' / ' + photos.length;
      dots.forEach((d, i) => d.classList.toggle('on', i === idx));
      prev.disabled = idx === 0; next.disabled = idx === photos.length - 1;
    };
    let raf; track.addEventListener('scroll', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(sync); }, { passive: true });
    prev.onclick = () => go(idx - 1); next.onclick = () => go(idx + 1);
    dots.forEach((d, i) => d.onclick = () => go(i));
    track.addEventListener('keydown', e => { if (e.key === 'ArrowRight') { e.preventDefault(); go(idx + 1); } if (e.key === 'ArrowLeft') { e.preventDefault(); go(idx - 1); } });
    const open = i => lightbox.open(photos, title, i);
    track.addEventListener('click', e => { const s = e.target.closest('.slide'); if (s) open(+s.dataset.i); });
    $('.fs-btn', g).onclick = () => open(idx);
    if (photos.length < 2) { prev.hidden = next.hidden = true; $('.dots', g).hidden = true; }
    sync();
    return g;
  }

  /* ---------- Caseta unei clase (aceeași în pagina de vot și în previzualizare) ---------- */
  const THEMES = { verde: 'Verde brad', rosu: 'Roșu Crăciun', auriu: 'Auriu', albastru: 'Albastru iarnă', mov: 'Mov regal', zapada: 'Alb zăpadă', noapte: 'Noapte înstelată', roz: 'Roz bomboană' };
  const PATTERNS = { nimic: 'Simplu', fulgi: 'Fulgi de nea', stelute: 'Steluțe', dungi: 'Dungi de acadea' };
  const EMOJIS = ['🎄', '⭐', '🎁', '❄️', '🔔', '🎅', '🦌', '☃️', '🕯️', '🍪', '🧦', '🌟', '🎀', '🛷', '🍭', '🤶', '🎶', '✨'];
  function buildClassCard(c) {
    const card = document.createElement('article');
    card.className = 'class-card'; card.dataset.id = c.id || '';
    card.dataset.theme = THEMES[c.theme] ? c.theme : 'verde';
    card.dataset.pattern = PATTERNS[c.pattern] ? c.pattern : 'nimic';
    card.innerHTML = `<div class="class-head"><h2 class="class-name"><small>Clasa</small>${esc(c.name)}</h2><span class="class-tag" aria-hidden="true">${esc(c.emoji || '🎄')}</span></div>
      ${c.description ? `<p class="class-desc">${esc(c.description)}</p>` : ''}`;
    card.appendChild(buildGallery(c.photos || [], 'Clasa ' + c.name));
    return card;
  }

  /* ---------- Ecran complet ---------- */
  const lightbox = (() => {
    let el, img, vid, list = [], i = 0, title = '', lastFocus;
    function ensure() {
      if (el) return;
      el = document.createElement('div'); el.className = 'lightbox'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
      el.innerHTML = `<div class="lb-top"><div><span class="lb-title"></span><span class="lb-count"></span></div>
        <button class="lb-close" type="button" aria-label="Închide">✕</button></div>
        <div class="lb-stage"><img alt=""><video muted loop playsinline hidden></video><button class="gal-btn prev" type="button" aria-label="Anterioara">‹</button>
        <button class="gal-btn next" type="button" aria-label="Următoarea">›</button></div>
        <div class="lb-thumbs"></div><div class="lb-cap"></div>`;
      document.body.appendChild(el);
      img = $('.lb-stage img', el); vid = $('.lb-stage video', el); vid.muted = true;
      vid.addEventListener('click', () => vid.paused ? vid.play().catch(() => {}) : vid.pause());
      $('.lb-close', el).onclick = close;
      $('.prev', el).onclick = () => show(i - 1);
      $('.next', el).onclick = () => show(i + 1);
      $('.lb-stage', el).addEventListener('click', e => { if (e.target.classList.contains('lb-stage')) close(); });
      let x0 = null;
      el.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
      el.addEventListener('touchend', e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 45) show(i + (dx < 0 ? 1 : -1)); x0 = null; });
      document.addEventListener('keydown', e => {
        if (!el.classList.contains('open')) return;
        if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') show(i + 1); if (e.key === 'ArrowLeft') show(i - 1);
      });
    }
    function show(n) {
      if (n < 0 || n >= list.length) return;
      i = n;
      const p = list[i];
      if (isVideo(p)) {
        img.hidden = true; vid.hidden = false; vid.src = p.url; vid.setAttribute('aria-label', `${title} – clipul ${i + 1}`);
        vid.play().catch(() => {});
      } else {
        vid.pause(); vid.removeAttribute('src'); vid.load(); vid.hidden = true; img.hidden = false; img.classList.add('swap');
        const pre = new Image(); pre.onload = pre.onerror = () => { img.src = p.url; img.alt = `${title} – fotografia ${i + 1}`; img.classList.remove('swap'); }; pre.src = p.url;
      }
      $('.lb-title', el).textContent = title;
      $('.lb-count', el).textContent = `${i + 1} / ${list.length}`;
      $('.lb-cap', el).textContent = p.caption || '';
      $('.prev', el).disabled = i === 0; $('.next', el).disabled = i === list.length - 1;
      [...$('.lb-thumbs', el).children].forEach((b, k) => b.classList.toggle('on', k === i));
      const on = $('.lb-thumbs .on', el); if (on) on.scrollIntoView({ block: 'nearest', inline: 'center' });
    }
    function open(photos, t, start = 0) {
      ensure(); list = photos; title = t; lastFocus = document.activeElement;
      $('.lb-thumbs', el).innerHTML = list.map((p, k) => `<button type="button" aria-label="Elementul ${k + 1}">${isVideo(p) ? `<video src="${esc(p.url)}#t=0.1" muted playsinline preload="metadata"></video>` : `<img src="${esc(p.url)}" alt="" loading="lazy">`}</button>`).join('');
      [...$('.lb-thumbs', el).children].forEach((b, k) => b.onclick = () => show(k));
      $('.lb-thumbs', el).hidden = list.length < 2;
      el.classList.add('open'); document.body.style.overflow = 'hidden';
      show(start); $('.lb-close', el).focus();
      if (el.requestFullscreen && matchMedia('(max-width:700px)').matches) el.requestFullscreen().catch(() => {});
    }
    function close() {
      if (vid) vid.pause();
      el.classList.remove('open'); document.body.style.overflow = '';
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      if (lastFocus) lastFocus.focus();
    }
    return { open, close };
  })();

  /* ---------- Confetti festiv ---------- */
  function confetti(duration = 4500) {
    if (reduce) return;
    let c = document.getElementById('confetti');
    if (!c) { c = document.createElement('canvas'); c.id = 'confetti'; c.setAttribute('aria-hidden', 'true'); document.body.appendChild(c); }
    const ctx = c.getContext('2d'), dpr = Math.min(devicePixelRatio || 1, 2);
    c.width = innerWidth * dpr; c.height = innerHeight * dpr;
    const colors = ['#ffe29a', '#e9bd54', '#cf2f27', '#5de08a', '#ffffff', '#6ec4ff'];
    const parts = Array.from({ length: Math.min(220, innerWidth / 3) }, () => ({
      x: Math.random() * c.width, y: -Math.random() * c.height * .6, w: (6 + Math.random() * 7) * dpr, h: (8 + Math.random() * 10) * dpr,
      vx: (Math.random() - .5) * 2.2 * dpr, vy: (2 + Math.random() * 3.4) * dpr, r: Math.random() * 6, vr: (Math.random() - .5) * .25,
      col: colors[Math.random() * colors.length | 0], star: Math.random() < .18
    }));
    const t0 = performance.now();
    (function frame(t) {
      ctx.clearRect(0, 0, c.width, c.height);
      const fade = Math.max(0, 1 - Math.max(0, t - t0 - duration + 900) / 900);
      ctx.globalAlpha = fade;
      for (const p of parts) {
        p.x += p.vx + Math.sin((t + p.r * 400) / 400) * .6 * dpr; p.y += p.vy; p.r += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.col;
        if (p.star) { ctx.font = `${p.h * 1.6}px serif`; ctx.fillText('✦', -p.w / 2, p.h / 2); }
        else ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r)));
        ctx.restore();
      }
      if (t - t0 < duration) requestAnimationFrame(frame); else ctx.clearRect(0, 0, c.width, c.height);
    })(t0);
  }

  /* ---------- Secțiunea câștigătorului ---------- */
  async function renderWinner(section, st) {
    if (!section || !st || !st.winner) return false;
    const w = st.winner;
    let photos = [];
    try {
      const { data } = await sb.from('photos').select('url,caption,position,kind').eq('class_id', w.class_id).eq('published', true).order('position');
      photos = data || [];
    } catch (e) {}
    section.innerHTML = `
      <div class="trophy" aria-hidden="true">🏆</div>
      <p class="w-kicker">Câștigătorul Premiului de Popularitate</p>
      <h2 class="w-class">Clasa ${esc(w.name)}</h2>
      <span class="w-votes"><b>${Number(w.votes).toLocaleString('ro-RO')}</b> ${w.votes === 1 ? 'vot' : 'voturi'}</span>
      ${photos.length ? `<div class="w-photos">${photos.map((p, i) => `<button type="button" data-i="${i}" aria-label="Fotografia ${i + 1} pe tot ecranul">${mediaHTML(p, 'Clasa ' + w.name + ' – ' + (i + 1), 'w-media', true)}</button>`).join('')}</div>` : ''}
      <div class="voucher">
        <span class="v-top">Voucher VIP</span>
        <strong class="v-title">🎬 Movie &amp; Chill 🍿</strong>
        <p>O oră de dirigenție cu film și gustări pentru clasa ${esc(w.name)}</p>
      </div>
      <p class="callout" style="margin-top:14px">Felicitări și Crăciun fericit!</p>`;
    section.querySelectorAll('.w-photos video').forEach(watchVideo);
    section.querySelectorAll('.w-photos button').forEach(b => b.onclick = () => lightbox.open(photos, 'Clasa ' + w.name, +b.dataset.i));
    section.hidden = false;
    let fired = false;
    const io = new IntersectionObserver(es => { if (es[0].isIntersecting && !fired) { fired = true; confetti(); } }, { threshold: .35 });
    io.observe(section);
    return true;
  }

  window.Concurs = { prepareUpload, isMedia, editorThumb, isVideo, mediaHTML, watchVideo, THEMES, PATTERNS, EMOJIS, buildClassCard, sb, $, esc, pad, getState, statusAt, serverNow, splitTime, fmtDate, getClasses, buildGallery, lightbox, toast, confetti, renderWinner };
})();
