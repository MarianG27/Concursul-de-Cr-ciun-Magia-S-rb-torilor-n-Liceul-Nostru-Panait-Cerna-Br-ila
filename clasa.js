/* ============ Pagina șefului de clasă ============
   Accesul e verificat în baza de date: contul Google + codul clasei (legat de cont la prima folosire). */
(function () {
  const K = window.Concurs, C = window.CONCURS;
  const { sb, $, esc } = K;
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  let session = null, st = null, photos = [], booting = false;
  const look = { theme: 'verde', emoji: '🎄', pattern: 'nimic' };
  const SW = { verde: 'linear-gradient(135deg,#1d8a4e,#06351f)', rosu: 'linear-gradient(135deg,#d93a32,#5c0b0e)', auriu: 'linear-gradient(135deg,#ffe8a6,#c38d2c)', albastru: 'linear-gradient(135deg,#3f8ad6,#0b2a4f)', mov: 'linear-gradient(135deg,#9b5ad6,#2e0f4f)', zapada: 'linear-gradient(135deg,#ffffff,#c9d8e3)', noapte: 'linear-gradient(135deg,#2a4170,#050b18)', roz: 'linear-gradient(135deg,#ff9cc0,#9c1f55)' };

  const show = id => ['v-login', 'v-code', 'v-edit'].forEach(v => $('#' + v).hidden = v !== id);
  const fail = (e, pre = '') => { console.error(e); K.toast(pre + ((e && e.message) || 'Eroare necunoscută'), true); };

  function ask(title, text, icon = '❓', ok = 'Confirm') {
    return new Promise(res => {
      const d = $('#dlg');
      $('#dlg-title').textContent = title; $('#dlg-text').textContent = text; $('#dlg-icon').textContent = icon; $('#dlg-yes').textContent = ok;
      d.classList.add('open');
      const done = v => { d.classList.remove('open'); res(v); };
      $('#dlg-yes').onclick = () => done(true); $('#dlg-no').onclick = () => done(false);
      d.onclick = e => { if (e.target === d) done(false); };
    });
  }

  /* ---------- Autentificare ---------- */
  $('#btn-google').onclick = async () => {
    const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } } });
    if (error) $('#login-err').textContent = 'Conectarea cu Google nu este încă activă.';
  };
  const logout = async () => { await sb.auth.signOut(); location.reload(); };
  $('#out-1').onclick = logout; $('#out-2').onclick = logout;

  async function boot() {
    if (booting) return; booting = true;
    try {
      session = (await sb.auth.getSession()).data.session;
      if (!session) { show('v-login'); return; }
      const { data, error } = await sb.rpc('leader_state');
      if (error) throw error;
      st = data;
      if (!st) { $('#code-email').textContent = session.user.email; show('v-code'); setTimeout(() => $('#code').focus(), 100); return; }
      await openEditor();
    } catch (e) { fail(e); show('v-login'); }
    finally { booting = false; }
  }

  /* ---------- Codul: mereu cu litere mari, 10 caractere ---------- */
  const code = $('#code');
  code.addEventListener('input', () => {
    const pos = code.selectionStart;
    const clean = code.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
    if (clean !== code.value) { code.value = clean; try { code.setSelectionRange(pos, pos); } catch (e) {} }
    $('#code-count').textContent = `${clean.length} / 10`;
    $('#code-count').classList.toggle('full', clean.length === 10);
    $('#code-ok').disabled = clean.length !== 10;
    $('#code-err').textContent = '';
  });
  $('#code-form').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = $('#code-ok'); btn.disabled = true; btn.textContent = 'Se verifică…';
    const { data, error } = await sb.rpc('leader_claim', { p_code: code.value });
    btn.textContent = 'Deschide clasa'; btn.disabled = code.value.length !== 10;
    if (error) { if (error.code === '42501') { $('#code-err').textContent = 'Sesiunea a expirat. Conectează-te din nou cu Google.'; return; } return fail(error); }
    if (!data.ok) { $('#code-err').textContent = data.message; return; }
    K.toast('✓ Cod corect! Bine ai venit.');
    boot();
  });

  /* ---------- Editorul ---------- */
  async function openEditor() {
    $('#cls-name').textContent = st.name;
    $('#lead-email').textContent = session.user.email;
    $('#msg').value = st.description || ''; countMsg();
    Object.assign(look, { theme: st.theme || 'verde', emoji: st.emoji || '🎄', pattern: st.pattern || 'nimic' });
    buildOptions(); setDirty(false);
    const lock = $('#lock-box');
    lock.hidden = st.can_edit;
    lock.innerHTML = '🔒 <b>Votarea s-a încheiat.</b> Galeria și mesajul nu mai pot fi modificate.';
    $('#msg').disabled = !st.can_edit; $('#publish').disabled = !st.can_edit;
    const { data, error } = await sb.from('photos').select('*').eq('class_id', st.class_id).order('position');
    if (error) return fail(error);
    photos = data; render(); show('v-edit');
  }
  const countMsg = () => { $('#msg-count').textContent = `${$('#msg').value.length} / 400`; };
  $('#msg').addEventListener('input', () => { countMsg(); setDirty(true); preview(); });
  const setDirty = v => { $('#dirty').hidden = !v; };

  /* ---------- Personalizare: culoare, emoji, decor ---------- */
  function buildOptions() {
    const dis = st.can_edit ? '' : 'disabled';
    $('#swatches').innerHTML = Object.entries(K.THEMES).map(([k, l]) => `<button type="button" class="swatch" data-theme="${k}" aria-pressed="${look.theme === k}" ${dis}><i style="background:${SW[k]}"></i>${l}</button>`).join('');
    $('#emojis').innerHTML = K.EMOJIS.map(e => `<button type="button" class="emo" data-emoji="${e}" aria-pressed="${look.emoji === e}" aria-label="Emoji ${e}" ${dis}>${e}</button>`).join('');
    $('#patterns').innerHTML = Object.entries(K.PATTERNS).map(([k, l]) => `<button type="button" class="pat" data-pattern="${k}" aria-pressed="${look.pattern === k}" ${dis}>${l}</button>`).join('');
  }
  ['#swatches', '#emojis', '#patterns'].forEach(sel => $(sel).addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.theme) look.theme = b.dataset.theme;
    if (b.dataset.emoji) look.emoji = b.dataset.emoji;
    if (b.dataset.pattern) look.pattern = b.dataset.pattern;
    $$('button', $(sel)).forEach(x => x.setAttribute('aria-pressed', x === b));
    setDirty(true); preview();
  }));

  /* ---------- Previzualizare live (aceeași casetă ca în pagina de vot) ---------- */
  function preview() {
    const card = K.buildClassCard({ name: st.name, description: $('#msg').value.trim(), theme: look.theme, emoji: look.emoji, pattern: look.pattern, photos });
    const foot = document.createElement('div'); foot.className = 'class-foot';
    foot.innerHTML = `<span class="hint">${photos.length ? photos.length + ' fotografii' : ''}</span><button class="btn gold vote-btn" type="button" tabindex="-1" aria-disabled="true">Votează această clasă</button>`;
    card.appendChild(foot);
    $('#preview').replaceChildren(card);
  }

  function render() {
    const n = photos.length, edit = st.can_edit;
    const h = $('#ph-hint');
    h.className = 'counter-hint ' + (n >= 5 && n <= 7 ? 'ok' : 'warn');
    h.textContent = n >= 5 && n <= 7 ? `✓ ${n} fotografii — perfect` : n < 5 ? `${n} din 5–7 fotografii recomandate` : `${n} fotografii (recomandat 5–7)`;
    $('#photos').innerHTML = photos.map((p, i) => `<div class="ph" data-pid="${p.id}">
        ${K.editorThumb(p, i)}
        <span class="num">${i + 1}</span>${p.published ? '<span class="tag pub">Pe site</span>' : '<span class="tag draft">Ciornă</span>'}
        <input class="input cap" data-act="cap" value="${esc(p.caption)}" placeholder="Descriere (opțional)" maxlength="140" ${edit ? '' : 'disabled'}>
        ${edit ? `<div class="tools">
          <button type="button" data-act="left" title="Mută la stânga" ${i ? '' : 'disabled'}>◀</button>
          <button type="button" data-act="right" title="Mută la dreapta" ${i < n - 1 ? '' : 'disabled'}>▶</button>
          <button type="button" data-act="replace" title="Înlocuiește">🔄</button>
          <button type="button" class="del" data-act="del" title="Șterge">🗑</button></div>` : ''}
      </div>`).join('') +
      (edit ? '<label class="drop" data-act="drop"><b>📷</b><span><b style="font-size:1rem">Adaugă poze sau clipuri</b></span><small>Apasă sau trage fișierele aici · clipurile rulează fără sunet (max. 2 clipuri, 60 s, 40 MB)</small></label>' : '');
    const drop = $('.drop');
    if (drop) {
      ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
      ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
      drop.addEventListener('drop', e => upload([...e.dataTransfer.files]));
    }
    preview();
  }

  let replaceTarget = null;
  $('#photos').addEventListener('click', async e => {
    const t = e.target.closest('[data-act]'); if (!t) return;
    const act = t.dataset.act, pid = t.closest('.ph') && t.closest('.ph').dataset.pid;
    if (act === 'zoom') K.lightbox.open(photos, 'Clasa ' + st.name, +t.dataset.i);
    if (act === 'drop') { e.preventDefault(); $('#file-in').click(); }
    if (act === 'replace') { replaceTarget = pid; $('#file-replace').click(); }
    if (act === 'left' || act === 'right') move(pid, act === 'left' ? -1 : 1);
    if (act === 'del') delPhoto(pid);
  });
  $('#photos').addEventListener('change', async e => {
    if (e.target.dataset.act !== 'cap') return;
    const pid = e.target.closest('.ph').dataset.pid, v = e.target.value.trim();
    const { error } = await sb.from('photos').update({ caption: v }).eq('id', pid);
    if (error) fail(error); else { photos.find(p => p.id === pid).caption = v; preview(); K.toast('Descriere salvată.'); }
  });
  $('#file-in').onchange = e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) upload(f); };
  $('#file-replace').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f && replaceTarget) replacePhoto(replaceTarget, f); };

  async function shrink(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error(`${file.name}: format neacceptat (folosește JPG, PNG sau WEBP)`);
    let bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch (e) { bmp = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(file); }); }
    const sc = Math.min(1, 1920 / Math.max(bmp.width, bmp.height));
    const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * sc); cv.height = Math.round(bmp.height * sc);
    cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
    return await new Promise(ok => cv.toBlob(ok, 'image/jpeg', .85));
  }
  async function putFile(file) {
    const { blob, contentType, ext, kind } = await K.prepareUpload(file);
    const path = `${st.class_id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await sb.storage.from(C.BUCKET).upload(path, blob, { contentType, cacheControl: '31536000' });
    if (error) throw error;
    return { path, kind, url: sb.storage.from(C.BUCKET).getPublicUrl(path).data.publicUrl };
  }
  async function upload(files) {
    files = files.filter(K.isMedia);
    if (!files.length) return;
    if (photos.length + files.length > 12) return K.toast('Poți avea cel mult 12 fotografii.', true);
    const bar = $('#progress'); bar.hidden = false; $('i', bar).style.width = '0';
    let done = 0, ok = 0, pos = Math.max(-1, ...photos.map(p => p.position)) + 1;
    for (const f of files) {
      try {
        const { path, url, kind } = await putFile(f);
        const { data, error } = await sb.from('photos').insert({ class_id: st.class_id, storage_path: path, url, kind, position: pos++, published: false }).select().single();
        if (error) throw error;
        photos.push(data); ok++;
      } catch (e) { fail(e, 'Încărcare eșuată: '); }
      done++; $('i', bar).style.width = (done / files.length * 100) + '%';
    }
    setTimeout(() => { bar.hidden = true; }, 800);
    if (ok) setDirty(true);
    if (ok) K.toast(`${ok} ${ok === 1 ? 'fotografie încărcată' : 'fotografii încărcate'}. Apasă „Salvează și publică”.`);
    render();
  }
  async function replacePhoto(pid, file) {
    const p = photos.find(x => x.id === pid), el = $(`.ph[data-pid="${pid}"]`); if (el) el.classList.add('busy');
    try {
      const { path, url, kind } = await putFile(file);
      const { error } = await sb.from('photos').update({ storage_path: path, url, kind, published: false }).eq('id', pid);
      if (error) throw error;
      await sb.storage.from(C.BUCKET).remove([p.storage_path]);
      Object.assign(p, { storage_path: path, url, kind, published: false }); setDirty(true);
      K.toast('Fotografie înlocuită. Apasă „Salvează și publică”.');
    } catch (e) { fail(e); }
    render();
  }
  async function delPhoto(pid) {
    const p = photos.find(x => x.id === pid);
    if (!await ask('Ștergi fotografia?', 'Fotografia va fi ștearsă definitiv, inclusiv din pagina de vot.', '🗑', 'Șterge')) return;
    const { error } = await sb.from('photos').delete().eq('id', pid);
    if (error) return fail(error);
    await sb.storage.from(C.BUCKET).remove([p.storage_path]);
    photos = photos.filter(x => x.id !== pid);
    await Promise.all(photos.map((x, k) => x.position !== k ? (x.position = k, sb.from('photos').update({ position: k }).eq('id', x.id)) : null));
    render(); K.toast('Fotografie ștearsă.');
  }
  async function move(pid, dir) {
    const i = photos.findIndex(p => p.id === pid), j = i + dir;
    if (j < 0 || j >= photos.length) return;
    [photos[i], photos[j]] = [photos[j], photos[i]];
    photos.forEach((p, k) => p.position = k);
    render();
    await Promise.all([photos[i], photos[j]].map(p => sb.from('photos').update({ position: p.position }).eq('id', p.id)));
  }
  $('#publish').onclick = async () => {
    if (!photos.length && !await ask('Publici fără poze?', 'Nu ai încărcat nicio fotografie. Se salvează doar mesajul.', '📷', 'Salvează')) return;
    const btn = $('#publish'); btn.disabled = true; btn.textContent = 'Se publică…';
    try {
      const { data, error } = await sb.rpc('leader_save', { p_message: $('#msg').value, p_publish: true, p_theme: look.theme, p_emoji: look.emoji, p_pattern: look.pattern });
      if (error) throw error;
      photos.forEach(p => p.published = true); render(); setDirty(false);
      K.toast(`✓ Publicat! ${data} ${data === 1 ? 'fotografie apare' : 'fotografii apar'} în pagina de vot.`);
      K.confetti(1800);
    } catch (e) { fail(e); }
    btn.disabled = false; btn.textContent = '💾 Salvează și publică';
  };

  boot();
  sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_IN' && !st) boot(); });
})();
