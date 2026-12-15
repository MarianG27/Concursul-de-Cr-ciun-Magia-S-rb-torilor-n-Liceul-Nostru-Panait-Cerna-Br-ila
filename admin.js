/* ============ Panoul de administrare ============
   Fără parole sau chei secrete în cod: fiecare acțiune e verificată în baza de date
   (tabelul admins + reguli RLS + funcții care verifică rolul). */
(function () {
  const K = window.Concurs, C = window.CONCURS;
  const { sb, $, esc } = K;
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const fmt = d => d ? new Date(d).toLocaleString('ro-RO', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Europe/Bucharest' }) : '–';
  const num = n => Number(n || 0).toLocaleString('ro-RO');
  const KIND = { duplicate: 'Vot repetat', rate_limit: 'Prea multe cereri', turnstile_fail: 'Anti-robot eșuat', outside_period: 'În afara perioadei', admin_unauthorized: 'Acces admin neautorizat', code_fail: 'Cod de clasă greșit', code_taken: 'Cod de clasă deja folosit' };

  let me = null, dash = null, classes = [], photos = [], view = 'dash', refreshT = null, openEditor = null;
  const isProf = () => me && me.role === 'profesor';

  /* ---------- Dialog ---------- */
  function ask({ title, text = '', icon = '❓', ok = 'Confirm', input = null, danger = false }) {
    return new Promise(res => {
      const d = $('#dlg'), inp = $('#dlg-input');
      $('#dlg-title').textContent = title; $('#dlg-text').textContent = text; $('#dlg-icon').textContent = icon;
      $('#dlg-yes').textContent = ok; $('#dlg-yes').className = 'btn ' + (danger ? '' : 'gold');
      inp.hidden = !input; if (input) { inp.value = input.value || ''; inp.placeholder = input.placeholder || ''; }
      d.classList.add('open'); setTimeout(() => (input ? inp : $('#dlg-yes')).focus(), 50);
      const done = v => { d.classList.remove('open'); $('#dlg-yes').onclick = $('#dlg-no').onclick = null; inp.onkeydown = null; res(v); };
      $('#dlg-yes').onclick = () => done(input ? inp.value.trim() : true);
      $('#dlg-no').onclick = () => done(input ? null : false);
      inp.onkeydown = e => { if (e.key === 'Enter') done(inp.value.trim()); };
      d.onclick = e => { if (e.target === d) done(input ? null : false); };
    });
  }
  const fail = (e, pre = '') => { console.error(e); K.toast(pre + (e && (e.message || e.error_description) || 'Eroare necunoscută'), true); };
  async function rpc(name, args) { const { data, error } = await sb.rpc(name, args); if (error) throw error; return data; }

  /* ---------- Autentificare ---------- */
  function show(id) { ['login-view', 'denied-view', 'app'].forEach(x => $('#' + x).hidden = x !== id); }
  $('#login-form').addEventListener('submit', async e => {
    e.preventDefault();
    const u = $('#lg-user').value.trim().toLowerCase(), p = $('#lg-pass').value;
    const email = u.includes('@') ? u : `${u}@${C.ADMIN_DOMAIN}`;
    $('#lg-err').textContent = ''; $('#lg-submit').disabled = true; $('#lg-submit').textContent = 'Se verifică…';
    const { error } = await sb.auth.signInWithPassword({ email, password: p });
    $('#lg-submit').disabled = false; $('#lg-submit').textContent = 'Conectare';
    if (error) { $('#lg-err').textContent = 'Nume de utilizator sau parolă greșită.'; return; }
    $('#lg-pass').value = '';
  });
  $('#lg-google').onclick = async () => {
    const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } } });
    if (error) $('#lg-err').textContent = 'Conectarea cu Google nu este încă activată în Supabase.';
  };
  const logout = async () => { await sb.auth.signOut(); location.reload(); };
  $('#logout').onclick = logout; $('#logout-m').onclick = logout; $('#denied-out').onclick = logout;

  let booting = false;
  async function boot(session) {
    if (!session) { show('login-view'); return; }
    if (booting || me) return; booting = true;
    try { await bootInner(session); } finally { booting = false; }
  }
  async function bootInner(session) {
    me = await rpc('admin_whoami').catch(() => null);
    if (!me) { $('#denied-email').textContent = session.user.email; show('denied-view'); return; }
    show('app');
    $('#me-name').textContent = me.name; $('#me-name-m').textContent = me.name;
    [$('#me-role'), $('#me-role-m')].forEach(r => { r.textContent = me.role === 'profesor' ? 'Profesor coordonator' : 'Administrator'; r.classList.toggle('profesor', isProf()); });
    await loadClasses();
    go(location.hash.slice(1) || 'dash');
  }

  /* ---------- Navigare ---------- */
  const TITLES = { dash: 'Dashboard', classes: 'Clase și fotografii', votes: 'Voturi', sec: 'Securitate', settings: 'Setări' };
  function go(v) {
    if (!TITLES[v]) v = 'dash';
    view = v; history.replaceState(null, '', '#' + v);
    $$('#nav button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
    $$('.view').forEach(s => s.hidden = s.id !== 'v-' + v);
    $('#view-title').textContent = TITLES[v];
    clearInterval(refreshT);
    loadDash().then(() => {
      if (v === 'dash') refreshT = setInterval(loadDash, 15000);
      if (v === 'classes') { renderClasses(); loadCodes(); }
      if (v === 'votes') loadVotes();
      if (v === 'sec') loadSecurity();
      if (v === 'settings') renderSettings();
    });
    window.scrollTo({ top: 0 });
  }
  $$('#nav button').forEach(b => b.onclick = () => go(b.dataset.v));
  document.addEventListener('click', e => { const g = e.target.closest('[data-go]'); if (g) go(g.dataset.go); });

  /* ---------- Dashboard ---------- */
  const STATUS = { before: ['Neînceput', 'before'], open: ['Deschisă', 'open'], closed: ['Închisă', 'closed'] };
  async function loadDash() {
    try { dash = await rpc('admin_dashboard'); } catch (e) { fail(e); return; }
    const s = dash.settings, st = STATUS[dash.status] || ['–', ''];
    // bara de sus
    $('#status-pill').className = 'pill ' + st[1];
    $('#status-text').textContent = 'Votare: ' + st[0] + (s.mode !== 'auto' ? ' (manual)' : '');
    $('#test-banner').hidden = !dash.test;
    $('#test-banner-text').textContent = `Versiune de test: există ${num(dash.test)} voturi fictive incluse în rezultate.`;
    if (view !== 'dash') return;
    $('#s-total').textContent = num(dash.total);
    $('#s-total-sub').textContent = `${num(dash.real)} reale · ${num(dash.test)} fictive`;
    $('#s-classes').textContent = dash.classes;
    const withPh = new Set(photos.filter(p => p.published).map(p => p.class_id)).size;
    $('#s-photos').textContent = `${withPh} cu galerie publicată`;
    $('#s-status').textContent = st[0];
    $('#s-status-sub').textContent = dash.status === 'before' ? 'Începe ' + K.fmtDate(s.vote_start) : dash.status === 'open' ? 'Se încheie ' + K.fmtDate(s.vote_end) : (s.winner_published ? 'Câștigător publicat 🏆' : s.results_validated ? 'Rezultate validate ✓' : 'Așteaptă validarea');
    $('#s-inv').textContent = num(dash.invalidated);
    renderRank(); renderChart();
  }
  function renderRank() {
    const list = dash.ranking, max = Math.max(1, ...list.map(r => r.votes)), tot = Math.max(1, dash.total);
    const prev = Object.fromEntries($$('#rank li').map(li => [li.dataset.id, +li.dataset.v]));
    const medals = ['🥇', '🥈', '🥉'];
    $('#rank').innerHTML = list.map((r, i) => `<li data-id="${r.id}" data-v="${r.votes}" class="${prev[r.id] !== undefined && prev[r.id] !== r.votes ? 'bump' : ''}">
      <span class="pos">${r.votes && i < 3 ? medals[i] : i + 1}</span><span class="nm">${esc(r.name)}</span>
      <span class="bar"><i style="width:${(r.votes / max * 100).toFixed(1)}%"></i></span>
      <span class="n">${num(r.votes)}<small>${(r.votes / tot * 100).toFixed(1)}%</small></span></li>`).join('');
    setTimeout(() => $$('#rank li.bump').forEach(li => li.classList.remove('bump')), 1200);
  }
  function renderChart() {
    const tl = dash.timeline;
    if (!tl.length) { $('#chart').innerHTML = '<div class="empty"><b>📈</b>Încă nu există voturi. Graficul apare după primele voturi.</div>'; return; }
    const H = 3600e3, start = new Date(tl[0].h).getTime(), end = Math.max(new Date(tl[tl.length - 1].h).getTime(), start);
    const map = new Map(tl.map(t => [new Date(t.h).getTime(), t.n]));
    const pts = []; let cum = 0;
    for (let t = start; t <= end; t += H) { const n = map.get(t) || 0; cum += n; pts.push({ t, n, cum }); }
    const W = 640, Hh = 240, L = 40, R = 46, T = 14, B = 30, iw = W - L - R, ih = Hh - T - B;
    const maxN = Math.max(1, ...pts.map(p => p.n)), maxC = Math.max(1, cum);
    const bw = iw / pts.length, x = i => L + i * bw;
    const yN = v => T + ih - v / maxN * ih, yC = v => T + ih - v / maxC * ih;
    const every = Math.ceil(pts.length / 8);
    let g = `<svg class="chart" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Evoluția voturilor pe ore"><defs><linearGradient id="cumfill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff6b5e" stop-opacity=".28"/><stop offset="1" stop-color="#ff6b5e" stop-opacity="0"/></linearGradient></defs>`;
    for (let k = 0; k <= 4; k++) { const y = T + ih * k / 4; g += `<line class="gridl" x1="${L}" x2="${W - R}" y1="${y}" y2="${y}"/><text x="${L - 6}" y="${y + 4}" text-anchor="end">${Math.round(maxN * (1 - k / 4))}</text><text x="${W - R + 6}" y="${y + 4}">${Math.round(maxC * (1 - k / 4))}</text>`; }
    pts.forEach((p, i) => {
      const h = Math.max(p.n ? 2 : 0, ih - (yN(p.n) - T));
      g += `<rect class="bar" x="${(x(i) + bw * .15).toFixed(1)}" y="${(T + ih - h).toFixed(1)}" width="${(bw * .7).toFixed(1)}" height="${h.toFixed(1)}" rx="2"><title>${fmt(p.t)} — ${p.n} voturi (total ${p.cum})</title></rect>`;
      if (i % every === 0) { const d = new Date(p.t); g += `<text x="${x(i) + bw / 2}" y="${Hh - 10}" text-anchor="middle">${d.toLocaleString('ro-RO', { day: '2-digit', hour: '2-digit', timeZone: 'Europe/Bucharest' }).replace(',', '')}</text>`; }
    });
    const line = pts.map((p, i) => `${(x(i) + bw / 2).toFixed(1)},${yC(p.cum).toFixed(1)}`).join(' ');
    g += `<polygon class="area" points="${x(0) + bw / 2},${T + ih} ${line} ${x(pts.length - 1) + bw / 2},${T + ih}"/><polyline class="line" points="${line}"/></svg>`;
    $('#chart').innerHTML = g;
  }

  /* ---------- Clase și fotografii ---------- */
  async function loadClasses() {
    const [a, b] = await Promise.all([
      sb.from('classes').select('*').order('sort'),
      sb.from('photos').select('*').order('position')
    ]);
    if (a.error || b.error) { fail(a.error || b.error); return; }
    classes = a.data; photos = b.data;
  }
  const phOf = id => photos.filter(p => p.class_id === id).sort((a, b) => a.position - b.position);
  function renderClasses() {
    const box = $('#cls-list');
    box.innerHTML = classes.map(c => {
      const ph = phOf(c.id), pub = ph.filter(p => p.published).length, draft = ph.length - pub;
      const tags = (!c.active ? '<span class="tag off">Inactivă</span>' : '') +
        (!ph.length ? '<span class="tag none">Fără poze</span>' : draft ? `<span class="tag draft">${draft} ciorne</span>` : '<span class="tag pub">Publicată</span>');
      return `<article class="cls ${openEditor === c.id ? 'open' : ''}" data-id="${c.id}">
        <div class="cls-head">
          ${ph[0] ? `<img class="cls-thumb" src="${esc(ph[0].url)}" alt="">` : '<span class="cls-thumb">🎄</span>'}
          <div class="cls-title"><b>${esc(c.name)}</b>${tags}<div class="muted">${ph.length} fotografii${pub ? ` · ${pub} pe site` : ''}</div></div>
          <button class="btn ghost" type="button" data-act="preview" ${ph.length ? '' : 'disabled'}>👁 Previzualizează</button>
          <button class="btn ${openEditor === c.id ? 'ghost' : 'gold'}" type="button" data-act="edit">${openEditor === c.id ? 'Închide' : '✏️ Editează'}</button>
        </div>
        ${openEditor === c.id ? editorHTML(c, ph) : ''}
      </article>`;
    }).join('');
    $$('.cls', box).forEach(bindClass);
  }
  function editorHTML(c, ph) {
    const n = ph.length, hint = n >= 5 && n <= 7 ? ['ok', `✓ ${n} fotografii — perfect`] : n < 5 ? ['warn', `${n} din 5–7 fotografii recomandate`] : ['warn', `${n} fotografii (recomandat 5–7)`];
    return `<div class="editor">
      <div class="ed-grid">
        <div>
          <label class="field"><span>Denumirea clasei</span><input class="input" data-f="name" value="${esc(c.name)}"></label>
          <label class="field"><span>Descriere / tema (opțional)</span><textarea data-f="description" placeholder="ex: Atelierul lui Moș Crăciun">${esc(c.description)}</textarea></label>
          <label class="switch"><input type="checkbox" data-f="active" ${c.active ? 'checked' : ''}> Participă în concurs</label>
        </div>
        <div>
          <div class="row" style="justify-content:space-between"><h3 style="margin:0">Fotografii</h3><span class="counter-hint ${hint[0]}">${hint[1]}</span></div>
          <div class="photos">
            ${ph.map((p, i) => `<div class="ph" data-pid="${p.id}">
              ${K.editorThumb(p, i)}
              <span class="num">${i + 1}</span>${p.published ? '<span class="tag pub">Pe site</span>' : '<span class="tag draft">Ciornă</span>'}
              <input class="input cap" data-act="cap" value="${esc(p.caption)}" placeholder="Descriere (opțional)" maxlength="140">
              <div class="tools">
                <button type="button" data-act="left" title="Mută la stânga" ${i ? '' : 'disabled'}>◀</button>
                <button type="button" data-act="right" title="Mută la dreapta" ${i < n - 1 ? '' : 'disabled'}>▶</button>
                <button type="button" data-act="replace" title="Înlocuiește">🔄</button>
                <button type="button" class="del" data-act="del" title="Șterge">🗑</button>
              </div></div>`).join('')}
            <label class="drop" data-act="drop"><b>📷</b><span><b style="font-size:1rem">Adaugă poze sau clipuri</b></span><small>Apasă sau trage fișierele aici · clipurile rulează fără sunet (max. 2 clipuri, 60 s, 40 MB)</small></label>
          </div>
          <div class="progress" hidden><i></i></div>
        </div>
      </div>
      <div class="ed-actions">
        <button class="btn ghost" type="button" data-act="unpublish" ${ph.some(p => p.published) ? '' : 'disabled'}>Ascunde galeria de pe site</button>
        <button class="btn ghost" type="button" data-act="del-class">Șterge clasa</button>
        <button class="btn gold" type="button" data-act="publish">💾 Salvează și publică</button>
      </div></div>`;
  }
  function bindClass(card) {
    const id = card.dataset.id, c = classes.find(x => x.id === id);
    card.addEventListener('click', async e => {
      const t = e.target.closest('[data-act]'); if (!t) return;
      const act = t.dataset.act, pid = t.closest('.ph') && t.closest('.ph').dataset.pid;
      if (act === 'edit') { openEditor = openEditor === id ? null : id; renderClasses(); if (openEditor) $(`.cls[data-id="${id}"]`).scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      if (act === 'preview') { const ph = phOf(id); K.lightbox.open(ph, 'Clasa ' + c.name + ' (previzualizare)', 0); }
      if (act === 'zoom') K.lightbox.open(phOf(id), 'Clasa ' + c.name, +t.dataset.i);
      if (act === 'left' || act === 'right') move(id, pid, act === 'left' ? -1 : 1);
      if (act === 'del') delPhoto(pid);
      if (act === 'replace') { replaceTarget = pid; $('#file-replace').click(); }
      if (act === 'drop') { e.preventDefault(); uploadTarget = id; $('#file-in').click(); }
      if (act === 'publish') publishClass(card, id);
      if (act === 'unpublish') { if (await ask({ title: 'Ascunzi galeria?', text: `Fotografiile clasei ${c.name} nu vor mai apărea pe site până le publici din nou.`, icon: '🙈', ok: 'Ascunde' })) { try { await rpc('admin_publish_gallery', { p_class: id, p_publish: false }); await loadClasses(); renderClasses(); K.toast('Galeria a fost ascunsă.'); } catch (er) { fail(er); } } }
      if (act === 'del-class') delClass(c);
    });
    card.addEventListener('change', async e => {
      if (e.target.dataset.act === 'cap') {
        const pid = e.target.closest('.ph').dataset.pid;
        const { error } = await sb.from('photos').update({ caption: e.target.value.trim() }).eq('id', pid);
        if (error) fail(error); else { photos.find(p => p.id === pid).caption = e.target.value.trim(); K.toast('Descriere salvată.'); }
      }
    });
    const drop = $('.drop', card);
    if (drop) {
      ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
      ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
      drop.addEventListener('drop', e => upload(id, [...e.dataTransfer.files]));
    }
  }
  let uploadTarget = null, replaceTarget = null;
  $('#file-in').onchange = e => { const f = [...e.target.files]; e.target.value = ''; if (uploadTarget && f.length) upload(uploadTarget, f); };
  $('#file-replace').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (replaceTarget && f) replacePhoto(replaceTarget, f); };

  // Micșorăm imaginea în browser (max 1920px, JPEG) ca galeria să se încarce repede pe telefon
  async function shrink(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error(`${file.name}: format neacceptat`);
    let bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch (e) { bmp = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(file); }); }
    const max = 1920, sc = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * sc); cv.height = Math.round(bmp.height * sc);
    cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
    return await new Promise(ok => cv.toBlob(ok, 'image/jpeg', .85));
  }
  async function putFile(classId, file) {
    const { blob, contentType, ext, kind } = await K.prepareUpload(file);
    const path = `${classId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await sb.storage.from(C.BUCKET).upload(path, blob, { contentType, cacheControl: '31536000' });
    if (error) throw error;
    return { path, kind, url: sb.storage.from(C.BUCKET).getPublicUrl(path).data.publicUrl };
  }
  async function upload(classId, files) {
    files = files.filter(K.isMedia);
    if (!files.length) return;
    const card = $(`.cls[data-id="${classId}"]`), bar = $('.progress', card);
    bar.hidden = false; let done = 0, pos = Math.max(-1, ...phOf(classId).map(p => p.position)) + 1;
    for (const f of files) {
      try {
        const { path, url, kind } = await putFile(classId, f);
        const { data, error } = await sb.from('photos').insert({ class_id: classId, storage_path: path, url, kind, position: pos++, published: false }).select().single();
        if (error) throw error;
        photos.push(data);
      } catch (e) { fail(e, 'Încărcare eșuată: '); }
      done++; $('i', bar).style.width = (done / files.length * 100) + '%';
    }
    K.toast(`${done} ${done === 1 ? 'fotografie încărcată' : 'fotografii încărcate'} ca ciornă. Apasă „Salvează și publică”.`);
    renderClasses();
  }
  async function replacePhoto(pid, file) {
    const p = photos.find(x => x.id === pid); const el = $(`.ph[data-pid="${pid}"]`); if (el) el.classList.add('busy');
    try {
      const { path, url, kind } = await putFile(p.class_id, file);
      const { error } = await sb.from('photos').update({ storage_path: path, url, kind, published: false }).eq('id', pid);
      if (error) throw error;
      await sb.storage.from(C.BUCKET).remove([p.storage_path]);
      Object.assign(p, { storage_path: path, url, kind, published: false });
      K.toast('Fotografie înlocuită (ciornă). Apasă „Salvează și publică”.');
    } catch (e) { fail(e); }
    renderClasses();
  }
  async function delPhoto(pid) {
    const p = photos.find(x => x.id === pid);
    if (!await ask({ title: 'Ștergi fotografia?', text: 'Fotografia va fi ștearsă definitiv, inclusiv de pe site.', icon: '🗑', ok: 'Șterge', danger: true })) return;
    const { error } = await sb.from('photos').delete().eq('id', pid);
    if (error) return fail(error);
    await sb.storage.from(C.BUCKET).remove([p.storage_path]);
    photos = photos.filter(x => x.id !== pid);
    await renumber(p.class_id); renderClasses(); K.toast('Fotografie ștearsă.');
  }
  async function move(classId, pid, dir) {
    const list = phOf(classId), i = list.findIndex(p => p.id === pid), j = i + dir;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    list.forEach((p, k) => p.position = k);
    renderClasses();
    await Promise.all([list[i], list[j]].map(p => sb.from('photos').update({ position: p.position }).eq('id', p.id)));
  }
  async function renumber(classId) {
    const list = phOf(classId);
    await Promise.all(list.map((p, k) => p.position !== k ? (p.position = k, sb.from('photos').update({ position: k }).eq('id', p.id)) : null));
  }
  async function publishClass(card, id) {
    const name = $('[data-f="name"]', card).value.trim(), description = $('[data-f="description"]', card).value.trim(), active = $('[data-f="active"]', card).checked;
    if (!name) return K.toast('Denumirea clasei nu poate fi goală.', true);
    try {
      const c = classes.find(x => x.id === id);
      if (c.name !== name || c.description !== description || c.active !== active) {
        const { error } = await sb.from('classes').update({ name, description, active }).eq('id', id);
        if (error) throw error;
      }
      const n = await rpc('admin_publish_gallery', { p_class: id, p_publish: true });
      await loadClasses(); openEditor = null; renderClasses();
      K.toast(`✓ Clasa ${name} a fost publicată (${n} fotografii pe site).`);
    } catch (e) { fail(e); }
  }
  async function delClass(c) {
    const v = await ask({ title: `Ștergi clasa ${c.name}?`, text: 'Se șterg și fotografiile ei. Dacă există voturi pentru clasă, ștergerea nu e posibilă — dezactiveaz-o în schimb. Scrie numele clasei pentru confirmare:', icon: '⚠️', ok: 'Șterge definitiv', danger: true, input: { placeholder: c.name } });
    if (v === null) return;
    if (v !== c.name) return K.toast('Numele nu se potrivește.', true);
    const paths = phOf(c.id).map(p => p.storage_path);
    const { error } = await sb.from('classes').delete().eq('id', c.id);
    if (error) return fail(error, error.code === '23503' ? 'Clasa are voturi. ' : '');
    if (paths.length) await sb.storage.from(C.BUCKET).remove(paths);
    openEditor = null; await loadClasses(); renderClasses(); K.toast('Clasa a fost ștearsă.');
  }
  $('#add-class').addEventListener('submit', async e => {
    e.preventDefault();
    const name = $('#new-class').value.trim().toUpperCase(); if (!name) return;
    const { data, error } = await sb.from('classes').insert({ name, sort: Math.max(0, ...classes.map(c => c.sort)) + 1 }).select().single();
    if (error) return fail(error, error.code === '23505' ? 'Clasa există deja. ' : '');
    $('#new-class').value = ''; classes.push(data); openEditor = data.id; renderClasses(); K.toast(`Clasa ${name} a fost adăugată.`);
  });

  /* ---------- Codurile șefilor de clasă ---------- */
  let codes = [];
  async function loadCodes() {
    try { codes = await rpc('admin_codes'); } catch (e) { return fail(e); }
    $('#codes-body').innerHTML = codes.map(c => `<tr data-cid="${c.class_id}">
      <td><b>${esc(c.name)}</b></td>
      <td>${c.code ? `<code style="font-size:1rem;letter-spacing:.14em;color:var(--gold-hi)">${esc(c.code)}</code> <button class="btn ghost" type="button" data-copy="${esc(c.code)}" title="Copiază">📋</button>` : '<span class="muted">fără cod</span>'}</td>
      <td>${c.claimed_email ? `${esc(c.claimed_email)}<div class="muted">${fmt(c.claimed_at)}</div>` : '<span class="tag none">Nefolosit</span>'}</td>
      <td><div class="row" style="gap:6px;flex-wrap:nowrap">
        <button class="btn ghost" type="button" data-newcode>${c.code ? 'Cod nou' : 'Generează cod'}</button>
        ${c.claimed_email ? '<button class="btn ghost" type="button" data-unclaim>Eliberează contul</button>' : ''}</div></td></tr>`).join('');
  }
  $('#codes-body').addEventListener('click', async e => {
    const tr = e.target.closest('tr'); if (!tr) return;
    const c = codes.find(x => x.class_id === tr.dataset.cid);
    if (e.target.dataset.copy) { try { await navigator.clipboard.writeText(e.target.dataset.copy); K.toast('Cod copiat.'); } catch (er) { K.toast(e.target.dataset.copy); } }
    if (e.target.hasAttribute('data-newcode')) {
      if (c.code && !await ask({ title: `Cod nou pentru ${c.name}?`, text: 'Codul vechi nu va mai funcționa, iar contul legat de el pierde accesul. Folosește asta dacă un cod a ajuns la cine nu trebuie.', icon: '🔑', ok: 'Generează' })) return;
      try { await rpc('admin_new_code', { p_class: c.class_id }); await loadCodes(); K.toast('Cod nou generat.'); } catch (er) { fail(er); }
    }
    if (e.target.hasAttribute('data-unclaim')) {
      if (!await ask({ title: 'Eliberezi contul?', text: `${c.claimed_email} pierde accesul la clasa ${c.name}. Același cod va putea fi folosit din nou, de alt cont.`, icon: '👤', ok: 'Eliberează' })) return;
      try { await rpc('admin_reset_claim', { p_class: c.class_id }); await loadCodes(); K.toast('Contul a fost eliberat.'); } catch (er) { fail(er); }
    }
  });
  $('#codes-copy').onclick = async () => {
    const txt = codes.filter(c => c.code).map(c => `${c.name}: ${c.code}`).join('\n');
    try { await navigator.clipboard.writeText(txt); K.toast('Toate codurile au fost copiate.'); } catch (e) { K.toast('Nu am putut copia automat.', true); }
  };
  $('#codes-csv').onclick = () => csv(`coduri-clase-${stamp()}.csv`, [['Clasa', 'Cod', 'Folosit de', 'Data'], ...codes.map(c => [c.name, c.code, c.claimed_email, c.claimed_at ? fmt(c.claimed_at) : ''])]);

  /* ---------- Voturi ---------- */
  let votes = [];
  async function loadVotes() {
    const sel = $('#f-class');
    if (sel.options.length <= 1) classes.forEach(c => sel.add(new Option(c.name, c.id)));
    const { data, error } = await sb.from('votes').select('id,email,class_id,created_at,ip_hash,is_test,invalidated,invalidated_reason,invalidated_by').order('created_at', { ascending: false }).limit(5000);
    if (error) return fail(error);
    votes = data; renderVotes();
  }
  function renderVotes() {
    const q = $('#f-q').value.trim().toLowerCase(), cl = $('#f-class').value, ty = $('#f-type').value;
    const name = id => (classes.find(c => c.id === id) || {}).name || '?';
    const list = votes.filter(v => (!q || (v.email || '').includes(q)) && (!cl || v.class_id === cl) &&
      (!ty || (ty === 'real' && !v.is_test) || (ty === 'test' && v.is_test) || (ty === 'inv' && v.invalidated)));
    const shown = list.slice(0, 400);
    $('#votes-count').textContent = `${num(list.length)} afișate din ${num(votes.length)}`;
    $('#votes-body').innerHTML = shown.length ? shown.map(v => `<tr class="${v.invalidated ? 'inv' : ''}">
      <td>${fmt(v.created_at)}</td><td>${esc(v.email || '–')}</td><td><b>${esc(name(v.class_id))}</b></td>
      <td><code>${esc((v.ip_hash || '–').slice(0, 10))}</code></td>
      <td>${v.is_test ? '<span class="kind">fictiv</span>' : '<span class="kind duplicate">real</span>'}${v.invalidated ? `<div class="muted">Invalidat: ${esc(v.invalidated_reason || '')}</div>` : ''}</td>
      <td>${isProf() ? (v.invalidated ? `<button class="btn ghost" data-restore="${v.id}">Restabilește</button>` : `<button class="btn" data-inv="${v.id}">Invalidează</button>`) : ''}</td></tr>`).join('')
      : '<tr><td colspan="6"><div class="empty"><b>🗳️</b>Niciun vot.</div></td></tr>';
    $('#votes-note').textContent = (list.length > 400 ? 'Se afișează primele 400 — folosește filtrele sau exportul CSV pentru toate. ' : '') + (isProf() ? '' : 'Doar domnul profesor poate invalida voturi.');
  }
  ['input', 'change'].forEach(ev => { $('#f-q').addEventListener(ev, renderVotes); $('#f-class').addEventListener(ev, renderVotes); $('#f-type').addEventListener(ev, renderVotes); });
  $('#votes-body').addEventListener('click', async e => {
    const inv = e.target.dataset.inv, res = e.target.dataset.restore;
    if (inv) {
      const reason = await ask({ title: 'Invalidezi votul?', text: 'Votul nu va mai fi numărat. Validarea rezultatelor se resetează. Motivul (obligatoriu):', icon: '🚫', ok: 'Invalidează', danger: true, input: { placeholder: 'ex: conturi multiple din aceeași sursă' } });
      if (!reason) return;
      try { await rpc('admin_invalidate_vote', { p_vote: inv, p_invalid: true, p_reason: reason }); K.toast('Vot invalidat.'); loadVotes(); loadDash(); } catch (er) { fail(er); }
    }
    if (res) { try { await rpc('admin_invalidate_vote', { p_vote: res, p_invalid: false, p_reason: null }); K.toast('Vot restabilit.'); loadVotes(); loadDash(); } catch (er) { fail(er); } }
  });

  /* ---------- Securitate ---------- */
  const table = (cols, rows, emptyMsg) => rows.length
    ? `<div class="table-wrap"><table class="t"><thead><tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`
    : `<div class="empty" style="padding:14px"><b style="font-size:1.4rem">✅</b>${emptyMsg}</div>`;
  async function loadSecurity() {
    let s, log;
    try {
      s = await rpc('admin_security');
      const r = await sb.from('admin_log').select('*').order('created_at', { ascending: false }).limit(300);
      if (r.error) throw r.error; log = r.data;
    } catch (e) { return fail(e); }
    const c = s.counts || {};
    $('#sec-stats').innerHTML = Object.entries(KIND).map(([k, l]) => `<div class="stat" data-ic="${{ duplicate: '🔁', rate_limit: '🚦', turnstile_fail: '🤖', outside_period: '⏰', admin_unauthorized: '🔒', code_fail: '🔑', code_taken: '🔐' }[k]}"><span>${l}</span><b>${num(c[k])}</b></div>`).join('');
    const dup = s.events.filter(e => e.kind === 'duplicate');
    $('#sec-dup').innerHTML = table(['Data', 'Cont', 'Votase deja', 'A încercat', 'Rețea'], dup.map(e => `<tr><td>${fmt(e.created_at)}</td><td>${esc(e.email)}</td><td>${esc(e.details.clasa_votata || '–')}</td><td>${esc(e.details.clasa_incercata || e.details.nota || '–')}</td><td><code>${esc((e.ip_hash || '').slice(0, 10))}</code></td></tr>`), 'Nicio încercare de vot repetat.');
    $('#sec-ips').innerHTML = table(['Rețea (anonimizată)', 'Conturi', 'Voturi', 'Clase votate', 'Interval'], s.shared_ips.map(r => `<tr><td><code>${esc(r.ip_hash.slice(0, 10))}</code></td><td><b>${r.users}</b></td><td>${r.votes}</td><td>${esc(r.clase.join(', '))}</td><td>${fmt(r.primul)} → ${fmt(r.ultimul)}</td></tr>`), 'Nicio rețea cu 3+ conturi.');
    $('#sec-new').innerHTML = table(['Cont', 'Clasa', 'Cont creat', 'Vot', 'Minute între'], s.new_accounts.map(r => `<tr><td>${esc(r.email)}</td><td>${esc(r.clasa)}</td><td>${fmt(r.cont_creat)}</td><td>${fmt(r.created_at)}</td><td><b>${r.minute_intre}</b></td></tr>`), 'Niciun cont nou suspect.');
    $('#sec-burst').innerHTML = table(['Clasa', 'Interval de 10 min', 'Voturi'], s.bursts.map(r => `<tr><td>${esc(r.clasa)}</td><td>${fmt(r.interval_start)}</td><td><b>${r.n}</b></td></tr>`), 'Niciun val neobișnuit de voturi.');
    const other = s.events.filter(e => e.kind !== 'duplicate');
    $('#sec-events').innerHTML = table(['Data', 'Tip', 'Cont', 'Detalii'], other.slice(0, 150).map(e => `<tr><td>${fmt(e.created_at)}</td><td><span class="kind ${e.kind}">${KIND[e.kind] || esc(e.kind)}</span></td><td>${esc(e.email || '–')}</td><td><code>${esc(JSON.stringify(e.details))}</code></td></tr>`), 'Niciun eveniment.');
    $('#sec-log').innerHTML = table(['Data', 'Administrator', 'Acțiune', 'Detalii'], log.map(l => `<tr><td>${fmt(l.created_at)}</td><td>${esc(l.admin_email || 'sistem')}</td><td><b>${esc(l.action)}</b></td><td><code>${esc(summ(l))}</code></td></tr>`), 'Jurnalul este gol.');
    const n = (c.duplicate || 0) + (c.rate_limit || 0) + (c.admin_unauthorized || 0);
    $('#sec-count').hidden = !n; $('#sec-count').textContent = n;
  }
  function summ(l) {
    const d = l.details || {};
    if (l.action.startsWith('photos.')) return `${(classes.find(c => c.id === d.class_id) || {}).name || ''} · poziția ${(d.position ?? 0) + 1}${d.published ? ' · publicată' : ''}`;
    if (l.action.startsWith('classes.')) return `${d.name || ''}${d.active === false ? ' · inactivă' : ''}`;
    return JSON.stringify(d).slice(0, 160);
  }

  /* ---------- Setări ---------- */
  const toLocal = d => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };
  async function renderSettings() {
    const s = dash.settings;
    $('#p-start').value = toLocal(s.vote_start); $('#p-end').value = toLocal(s.vote_end);
    $$('#mode-seg button').forEach(b => b.classList.toggle('on', b.dataset.m === s.mode));
    // validare
    const top = dash.ranking[0];
    $('#val-box').className = 'state-box' + (s.results_validated ? ' ok' : '');
    $('#val-box').innerHTML = s.results_validated
      ? `✓ Rezultate <b>validate</b> de ${esc(s.validated_by)} la ${fmt(s.validated_at)}.`
      : dash.status !== 'closed' ? 'Validarea devine disponibilă după închiderea votării.' : `Votarea e închisă. Lider: <b>${top ? esc(top.name) + ' (' + num(top.votes) + ' voturi)' : '–'}</b>. Verificați secțiunea Securitate, apoi validați.`;
    $('#val-yes').disabled = !isProf() || s.results_validated || dash.status !== 'closed';
    $('#val-no').disabled = !isProf() || !s.results_validated || s.winner_published;
    $('#val-lock').textContent = isProf() ? '' : '🔒 Validarea și invalidarea voturilor sunt în responsabilitatea domnului profesor.';
    // publicare
    const pc = $('#pub-class'); pc.length = 1; dash.ranking.forEach(r => pc.add(new Option(`${r.name} — ${num(r.votes)} voturi`, r.id)));
    const w = s.winner_published && classes.find(c => c.id === s.winner_class_id);
    $('#pub-box').className = 'state-box' + (w ? ' ok' : '');
    $('#pub-box').innerHTML = w ? `🏆 Publicat: <b>Clasa ${esc(w.name)}</b> cu ${num(s.winner_votes)} voturi, la ${fmt(s.published_at)}. Secțiunea festivă apare pe site.` : s.results_validated ? 'Rezultatele sunt validate. Poți publica câștigătorul.' : 'Câștigătorul se poate publica doar după validarea rezultatelor.';
    $('#pub-yes').disabled = !s.results_validated || s.winner_published;
    $('#pub-no').disabled = !s.winner_published;
    // admini
    const { data: admins } = await sb.from('admins').select('*').order('created_at');
    $('#admins').innerHTML = (admins || []).map(a => `<li><span><b>${esc(a.display_name || a.email)}</b><br><small class="muted">${esc(a.email)}</small></span><span class="role ${a.role}">${a.role === 'profesor' ? 'Profesor' : 'Admin'}</span>${isProf() && a.email !== me.email ? `<button class="btn ghost" type="button" data-rm="${esc(a.email)}">Elimină</button>` : ''}</li>`).join('');
    $('#add-admin').hidden = !isProf();
    $('#adm-lock').textContent = isProf() ? 'Conturile Google adăugate aici se pot conecta cu butonul „Conectare cu Google”.' : '🔒 Doar domnul profesor poate gestiona administratorii.';
  }
  $('#p-save').onclick = async () => {
    const a = $('#p-start').value, b = $('#p-end').value; if (!a || !b) return;
    try { await rpc('admin_set_period', { p_start: new Date(a).toISOString(), p_end: new Date(b).toISOString() }); await loadDash(); renderSettings(); K.toast('Perioada de votare a fost salvată.'); } catch (e) { fail(e); }
  };
  $('#mode-seg').onclick = async e => {
    const m = e.target.dataset.m; if (!m || m === dash.settings.mode) return;
    const txt = { auto: 'Votarea va urma perioada setată.', open: 'Votarea se deschide IMEDIAT pentru toată lumea.', closed: 'Votarea se închide IMEDIAT.' }[m];
    if (!await ask({ title: 'Schimbi starea votării?', text: txt, icon: m === 'closed' ? '🔒' : '🔓' })) return;
    try { await rpc('admin_set_mode', { p_mode: m }); await loadDash(); renderSettings(); K.toast('Starea votării a fost actualizată.'); } catch (er) { fail(er); }
  };
  $('#val-yes').onclick = async () => {
    if (!await ask({ title: 'Validezi rezultatele?', text: 'Confirmi că ai verificat voturile și activitatea suspectă și că clasamentul este corect.', icon: '✅', ok: 'Validez' })) return;
    try { await rpc('admin_validate', { p_valid: true }); await loadDash(); renderSettings(); K.toast('Rezultatele au fost validate.'); } catch (e) { fail(e); }
  };
  $('#val-no').onclick = async () => { try { await rpc('admin_validate', { p_valid: false }); await loadDash(); renderSettings(); K.toast('Validarea a fost retrasă.'); } catch (e) { fail(e); } };
  $('#pub-yes').onclick = async () => {
    const cid = $('#pub-class').value || null;
    if (!await ask({ title: 'Publici câștigătorul?', text: 'Secțiunea festivă cu clasa câștigătoare, numărul de voturi și voucherul va apărea pe site pentru toată lumea.', icon: '🏆', ok: 'Publică' })) return;
    try { await rpc('admin_publish', { p_publish: true, p_class: cid }); await loadDash(); renderSettings(); K.confetti(); K.toast('🎉 Câștigătorul a fost publicat pe site!'); } catch (e) { fail(e); }
  };
  $('#pub-no').onclick = async () => {
    if (!await ask({ title: 'Retragi publicarea?', text: 'Secțiunea câștigătorului dispare de pe site.', icon: '↩️' })) return;
    try { await rpc('admin_publish', { p_publish: false, p_class: null }); await loadDash(); renderSettings(); K.toast('Publicarea a fost retrasă.'); } catch (e) { fail(e); }
  };
  $('#seed').onclick = async () => {
    const n = +$('#seed-n').value || 100;
    try { await rpc('admin_seed_test_votes', { p_n: n }); await loadDash(); K.toast(`${n} voturi fictive generate.`); } catch (e) { fail(e); }
  };
  $('#clear-test').onclick = async () => {
    if (!await ask({ title: 'Ștergi voturile fictive?', text: 'Toate voturile de test sunt șterse definitiv. Voturile reale rămân.', icon: '🧹', ok: 'Șterge', danger: true })) return;
    try { const n = await rpc('admin_clear_test_votes'); await loadDash(); renderSettings(); K.toast(`${n} voturi fictive șterse.`); } catch (e) { fail(e); }
  };
  $('#add-admin').addEventListener('submit', async e => {
    e.preventDefault();
    try { await rpc('admin_add', { p_email: $('#adm-email').value, p_role: $('#adm-role').value, p_name: null }); $('#adm-email').value = ''; renderSettings(); K.toast('Administrator adăugat.'); } catch (er) { fail(er); }
  });
  $('#admins').addEventListener('click', async e => {
    const em = e.target.dataset.rm; if (!em) return;
    if (!await ask({ title: 'Elimini administratorul?', text: em, icon: '👤', ok: 'Elimină', danger: true })) return;
    try { await rpc('admin_remove', { p_email: em }); renderSettings(); K.toast('Administrator eliminat.'); } catch (er) { fail(er); }
  });

  /* ---------- Export CSV (deschis direct în Excel) ---------- */
  function csv(name, rows) {
    const body = rows.map(r => r.map(v => { v = String(v ?? ''); return /[";\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + body], { type: 'text/csv;charset=utf-8' }));
    a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    rpc('admin_log_action', { p_action: 'export.csv', p_details: { fisier: name } }).catch(() => {});
  }
  const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  $('#exp-rank').onclick = async () => {
    await loadDash();
    csv(`clasament-${stamp()}.csv`, [['Loc', 'Clasa', 'Voturi valide', 'Procent'], ...dash.ranking.map((r, i) => [i + 1, r.name, r.votes, (r.votes / Math.max(1, dash.total) * 100).toFixed(2).replace('.', ',') + '%']),
      [], ['Total voturi valide', dash.total], ['din care reale', dash.real], ['din care fictive (test)', dash.test], ['Voturi invalidate', dash.invalidated], ['Exportat la', fmt(new Date())]]);
  };
  $('#exp-votes').onclick = async () => {
    const { data, error } = await sb.from('votes').select('created_at,email,class_id,ip_hash,is_test,invalidated,invalidated_reason,invalidated_by').order('created_at').limit(20000);
    if (error) return fail(error);
    const name = id => (classes.find(c => c.id === id) || {}).name || '?';
    csv(`voturi-${stamp()}.csv`, [['Data', 'Cont', 'Clasa', 'Rețea (anonimizată)', 'Tip', 'Invalidat', 'Motiv', 'Invalidat de'],
      ...data.map(v => [fmt(v.created_at), v.email, name(v.class_id), v.ip_hash, v.is_test ? 'fictiv' : 'real', v.invalidated ? 'DA' : 'nu', v.invalidated_reason, v.invalidated_by])]);
  };

  /* ---------- Pornire ---------- */
  sb.auth.getSession().then(({ data }) => boot(data.session));
  sb.auth.onAuthStateChange((ev, s) => { if (ev === 'SIGNED_IN' && !me) boot(s); if (ev === 'SIGNED_OUT') { me = null; show('login-view'); } });
})();
