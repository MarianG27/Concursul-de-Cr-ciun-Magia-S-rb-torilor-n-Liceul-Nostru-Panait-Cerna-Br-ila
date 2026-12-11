/* ============ Pagina șefului de clasă ============
   Accesul e verificat în baza de date: contul Google + codul clasei (legat de cont la prima folosire). */
(function () {
  const K = window.Concurs, C = window.CONCURS;
  const { sb, $, esc } = K;
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  let session = null, st = null, photos = [], booting = false;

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
    if (error) return fail(error);
    if (!data.ok) { $('#code-err').textContent = data.message; return; }
    K.toast('✓ Cod corect! Bine ai venit.');
    boot();
  });

  /* ---------- Editorul ---------- */
  async function openEditor() {
    $('#cls-name').textContent = st.name;
    $('#lead-email').textContent = session.user.email;
    $('#msg').value = st.description || ''; countMsg();
    const lock = $('#lock-box');
    lock.hidden = st.can_edit;
    lock.innerHTML = '🔒 <b>Votarea s-a încheiat.</b> Galeria și mesajul nu mai pot fi modificate.';
    $('#msg').disabled = !st.can_edit; $('#publish').disabled = !st.can_edit;
    const { data, error } = await sb.from('photos').select('*').eq('class_id', st.class_id).order('position');
    if (error) return fail(error);
    photos = data; render(); show('v-edit');
  }
  const countMsg = () => { $('#msg-count').textContent = `${$('#msg').value.length} / 400`; };
  $('#msg').addEventListener('input', countMsg);

  function render() {
    const n = photos.length, edit = st.can_edit;
    const h = $('#ph-hint');
    h.className = 'counter-hint ' + (n >= 5 && n <= 7 ? 'ok' : 'warn');
    h.textContent = n >= 5 && n <= 7 ? `✓ ${n} fotografii — perfect` : n < 5 ? `${n} din 5–7 fotografii recomandate` : `${n} fotografii (recomandat 5–7)`;
    $('#photos').innerHTML = photos.map((p, i) => `<div class="ph" data-pid="${p.id}">
        <img src="${esc(p.url)}" alt="Fotografia ${i + 1}" loading="lazy" data-act="zoom" data-i="${i}">
        <span class="num">${i + 1}</span>${p.published ? '<span class="tag pub">Pe site</span>' : '<span class="tag draft">Ciornă</span>'}
        <input class="input cap" data-act="cap" value="${esc(p.caption)}" placeholder="Descriere (opțional)" maxlength="140" ${edit ? '' : 'disabled'}>
        ${edit ? `<div class="tools">
          <button type="button" data-act="left" title="Mută la stânga" ${i ? '' : 'disabled'}>◀</button>
          <button type="button" data-act="right" title="Mută la dreapta" ${i < n - 1 ? '' : 'disabled'}>▶</button>
          <button type="button" data-act="replace" title="Înlocuiește">🔄</button>
          <button type="button" class="del" data-act="del" title="Șterge">🗑</button></div>` : ''}
      </div>`).join('') +
      (edit ? '<label class="drop" data-act="drop"><b>📷</b><span><b style="font-size:1rem">Adaugă fotografii</b></span><small>Apasă sau trage imaginile aici (JPG, PNG, WEBP)</small></label>' : '');
    const drop = $('.drop');
    if (drop) {
      ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
      ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
      drop.addEventListener('drop', e => upload([...e.dataTransfer.files]));
    }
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
    if (error) fail(error); else { photos.find(p => p.id === pid).caption = v; K.toast('Descriere salvată.'); }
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
    const blob = await shrink(file);
    const path = `${st.class_id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
    const { error } = await sb.storage.from(C.BUCKET).upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
    if (error) throw error;
    return { path, url: sb.storage.from(C.BUCKET).getPublicUrl(path).data.publicUrl };
  }
  async function upload(files) {
    files = files.filter(f => f.type.startsWith('image/'));
    if (!files.length) return;
    if (photos.length + files.length > 12) return K.toast('Poți avea cel mult 12 fotografii.', true);
    const bar = $('#progress'); bar.hidden = false; $('i', bar).style.width = '0';
    let done = 0, ok = 0, pos = Math.max(-1, ...photos.map(p => p.position)) + 1;
    for (const f of files) {
      try {
        const { path, url } = await putFile(f);
        const { data, error } = await sb.from('photos').insert({ class_id: st.class_id, storage_path: path, url, position: pos++, published: false }).select().single();
        if (error) throw error;
        photos.push(data); ok++;
      } catch (e) { fail(e, 'Încărcare eșuată: '); }
      done++; $('i', bar).style.width = (done / files.length * 100) + '%';
    }
    setTimeout(() => { bar.hidden = true; }, 800);
    if (ok) K.toast(`${ok} ${ok === 1 ? 'fotografie încărcată' : 'fotografii încărcate'}. Apasă „Salvează și publică”.`);
    render();
  }
  async function replacePhoto(pid, file) {
    const p = photos.find(x => x.id === pid), el = $(`.ph[data-pid="${pid}"]`); if (el) el.classList.add('busy');
    try {
      const { path, url } = await putFile(file);
      const { error } = await sb.from('photos').update({ storage_path: path, url, published: false }).eq('id', pid);
      if (error) throw error;
      await sb.storage.from(C.BUCKET).remove([p.storage_path]);
      Object.assign(p, { storage_path: path, url, published: false });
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
      const { data, error } = await sb.rpc('leader_save', { p_message: $('#msg').value, p_publish: true });
      if (error) throw error;
      photos.forEach(p => p.published = true); render();
      K.toast(`✓ Publicat! ${data} ${data === 1 ? 'fotografie apare' : 'fotografii apar'} în pagina de vot.`);
      K.confetti(1800);
    } catch (e) { fail(e); }
    btn.disabled = false; btn.textContent = '💾 Salvează și publică';
  };

  boot();
  sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_IN' && !st) boot(); });
})();
