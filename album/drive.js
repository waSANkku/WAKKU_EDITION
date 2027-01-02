'use strict';
// 앨범 관리자 도구 (album.js의 state·api·toast·load·go를 그대로 써요)
//  · 드라이브에서 불러오기: 앨범에 없는 드라이브 이미지를 찾아 고른 것만 등록해요(하위 폴더 = 폴더 이름의 묶음 글). 뺀 것은 제외 목록에 넣어요.
//  · 편집: 켜면 목록의 사진을 끌어 다른 글 위에 놓아 하나로 합쳐요. 화면(DB)에서만 합치고 드라이브는 건드리지 않아요.
async function driveImport() {
  const btn = $('f-pull'), status = $('f-status'), cat = state.cat;
  btn.disabled = true; status.className = '';
  let made = 0, left = 0;
  try {
    status.textContent = '드라이브에서 새 이미지를 찾는 중…';
    const found = (await api('album_drive_scan', { cat })).data;
    if (!found.length) { status.textContent = '새로 불러올 이미지가 없어요.'; return; }
    status.textContent = '';
    const choice = await pickImport(found);
    if (!choice) return;
    if (choice.skip.length) { await api('album_skip_add', { items: choice.skip.map(f => ({ id: f.id, name: f.name })) }); left = choice.skip.length; }
    for (let i = 0; choice.take.length && i < 200; i++) {      // 서버가 한 번에 일부만 처리하면 남은 만큼 이어서 불러요
      status.textContent = `드라이브에서 불러오는 중… ${made}/${choice.take.length}`;
      const out = (await api('album_drive_import', { cat, ids: choice.take.map(f => f.id) })).data;
      made += out.made;
      if (!out.more || !out.made) break;
    }
    status.textContent = [made ? `드라이브에서 ${made}개를 불러왔어요.` : '', left ? `${left}개는 제외 목록에 넣었어요.` : ''].filter(Boolean).join(' ') || '불러온 이미지가 없어요.';
    $('skip-box')?.remove();
    if (made) { if (state.page !== 1) go(state.cat, 1); else await load(); }
  } catch (e) { status.className = 'err'; status.textContent = e.message; }
  finally { btn.disabled = false; }
}

// 불러오기 전에 고르는 창. 전에 제외한 것과 이름이 같은 항목(드라이브에 다시 올린 파일)은 체크가 풀린 채로 나와요. 취소하면 null.
function pickImport(found) {
  return new Promise(done => {
    const dlg = el('dialog', null, 'pull'), list = el('div', null, 'pull-list'), count = el('b');
    dlg.setAttribute('aria-label', '드라이브에서 불러올 이미지 고르기');
    const rows = [...found].sort((x, y) => x.seen - y.seen).map(f => {
      const row = el('label', null, 'pull-item'), box = el('input'), pic = el('span', f.folder ? '묶음' : /\.pdf$/i.test(f.name) ? 'PDF' : '이미지', 'pull-pic'), text = el('span', null, 'pull-text');
      box.type = 'checkbox'; box.checked = !f.seen; box.onchange = sync;
      if (f.thumb) {      // 아직 비공개 파일이라 안 보일 수도 있어요. 그때는 글자만 남겨요
        const img = el('img'); img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer'; img.onerror = () => img.remove(); img.src = f.thumb; pic.append(img);
      }
      text.append(el('strong', f.name), el('small', [f.cat, f.folder ? `묶음 ${f.n}장` : ''].filter(Boolean).join(' · ')));
      if (f.seen) text.append(el('em', '전에 제외한 것과 이름이 같아요'));
      row.append(box, pic, text); list.append(row);
      return { f, box, row };
    });
    const button = (label, cls, fn) => { const b = el('button', label, cls); b.type = 'button'; b.onclick = fn; return b; };
    const all = on => () => { rows.forEach(r => { r.box.checked = on; }); sync(); };
    const keep = el('input'); keep.type = 'checkbox'; keep.checked = true; keep.onchange = sync;
    const keepRow = el('label', null, 'album-check'); keepRow.append(keep, ' 체크하지 않은 것은 제외 목록에 넣기 (다음부터 안 나와요)');
    const okBtn = button('', 'btn solid', () => {
      const take = rows.filter(r => r.box.checked).map(r => r.f), skip = keep.checked ? rows.filter(r => !r.box.checked).map(r => r.f) : [];
      finish({ take, skip });
    });
    function sync() {
      const n = rows.filter(r => r.box.checked).length;
      rows.forEach(r => r.row.classList.toggle('off', !r.box.checked));
      count.textContent = `${n}/${rows.length}개 선택`;
      okBtn.textContent = n ? `${n}개 불러오기` : '모두 제외하기';
      okBtn.disabled = !n && !keep.checked;
    }
    const finish = value => { done(value); dlg.close(); dlg.remove(); };
    dlg.oncancel = e => { e.preventDefault(); finish(null); };      // Esc = 취소
    const head = el('div', null, 'pull-head'), foot = el('div', null, 'pull-foot'), btns = el('div', null, 'pull-btns');
    head.append(el('h2', '불러올 이미지 고르기'), count, button('모두 선택', 'btn sm', all(true)), button('모두 해제', 'btn sm', all(false)));
    btns.append(button('취소', 'btn', () => finish(null)), okBtn); foot.append(keepRow, btns);
    dlg.append(head, list, foot); document.body.append(dlg); sync(); dlg.showModal();
  });
}

// 편집 모드: 카드를 눌러 여러 개 선택(다시 누르면 해제) → 선택한 것 중 하나를 다른 글 위로 끌면 선택한 전부가 그 글에 합쳐져요.
// 카드는 load()마다 새로 그려지므로 이벤트는 목록(#album-grid) 한 곳에서 받아요.
const picked = new Set();
function setupMerge() {
  const grid = $('album-grid');
  let from = [];
  const cardOf = e => e.target.closest('.album-card');
  const idOf = c => state.items[[...grid.children].indexOf(c)]?.id;
  const editing = () => document.body.classList.contains('editing');
  new MutationObserver(syncEdit).observe(grid, { childList: true });
  grid.addEventListener('dragstart', e => {
    const c = cardOf(e); if (!c || !editing()) return;
    const id = idOf(c);
    from = picked.has(id) ? [...picked] : [id];
    c.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', from.join(','));
  });
  grid.addEventListener('dragend', () => { from = []; grid.querySelectorAll('.dragging,.target').forEach(c => c.classList.remove('dragging', 'target')); });
  grid.addEventListener('dragover', e => {
    const c = cardOf(e); if (!c || !from.length) return;
    e.preventDefault(); grid.querySelectorAll('.target').forEach(t => t !== c && t.classList.remove('target'));
    if (!from.includes(idOf(c))) c.classList.add('target');
  });
  grid.addEventListener('drop', async e => {
    const c = cardOf(e); if (!c || !from.length) return;
    e.preventDefault();
    const to = idOf(c), srcs = from.filter(id => id !== to); from = [];
    if (!to || !srcs.length) return;
    let done = 0;
    try { for (const id of srcs) { await api('album_merge', { from: id, to }); done++; } toast(`${done + 1}개를 하나로 합쳤어요.`); }
    catch (err) { toast(done ? `${done}개만 합치고 멈췄어요: ${err.message}` : err.message); }
    picked.clear(); await load();
  });
  // 편집 중에는 카드를 눌러도 사진이 열리지 않고 선택만 바뀌어요. 카드 모서리의 ✕는 그 글 하나를 삭제해요(확인창 후).
  grid.addEventListener('click', async e => {
    const c = cardOf(e); if (!c || !editing()) return;
    e.stopImmediatePropagation(); e.preventDefault();
    const it = state.items[[...grid.children].indexOf(c)]; if (!it) return;
    if (e.target.closest('.card-big')) {
      try { await api('album_big', { id: it.id, big: !isBigCard(it) }); await load(); } catch (err) { toast(err.message); }
      return;
    }
    if (e.target.closest('.card-del')) { picked.delete(it.id); removePhoto(it, false); return; }
    picked.has(it.id) ? picked.delete(it.id) : picked.add(it.id); syncEdit();
  }, true);
}

async function removePicked() {
  const ids = [...picked];
  if (!ids.length || !confirm(`선택한 ${ids.length}개를 앨범에서 삭제할까요?
Google Drive의 원본 파일은 남고, 공개 링크만 해제돼요.`)) return;
  let done = 0;
  try { for (const id of ids) { await api('album_delete', { id }); done++; } toast(`${done}개를 삭제했어요.`); }
  catch (err) { toast(done ? `${done}개만 삭제하고 멈췄어요: ${err.message}` : err.message); }
  picked.clear(); await load();
}

// 편집 모드 켜기/끄기·선택 변경·목록 재그리기마다 카드(끌기·삭제 버튼·선택 표시)와 선택 막대를 맞춰요.
function syncEdit() {
  const on = document.body.classList.contains('editing');
  if (!on) picked.clear();
  const ids = new Set(state.items.map(it => it.id));
  for (const id of [...picked]) if (!ids.has(id)) picked.delete(id);   // 다른 페이지로 간 선택은 버려요
  [...$('album-grid').children].forEach((c, i) => {
    c.draggable = on;
    c.classList.toggle('sel', on && picked.has(state.items[i]?.id));
    const x = c.querySelector('.card-del');
    const sz = c.querySelector('.card-big');
    if (on && !sz) { const b = el('span', '⤢', 'card-big'); b.setAttribute('role', 'button'); b.setAttribute('aria-label', '크게/작게'); b.title = '목록에서 크게/작게 보기'; c.append(b); }
    else if (!on && sz) sz.remove();
    if (on && !x) { const d = el('span', '✕', 'card-del'); d.setAttribute('role', 'button'); d.setAttribute('aria-label', '삭제'); c.append(d); }
    else if (!on && x) x.remove();
  });
  const bar = $('sel-bar');
  bar.hidden = !on || !picked.size;
  bar.querySelector('b').textContent = `${picked.size}개 선택됨`;
}

// 제외 목록: 앨범에서 지운 드라이브 파일·폴더예요. "되돌리기"를 누르면 목록에서 빠져 다음 불러오기 때 다시 들어와요.
async function showSkipped() {
  let box = $('skip-box');
  if (box) { box.remove(); return; }
  box = el('div', null, 'skip-box'); box.id = 'skip-box';
  $('f-status').after(box);
  try {
    const rows = (await api('album_skipped', null, '')).data;
    if (!rows.length) { box.append(el('p', '제외한 항목이 없어요.')); return; }
    for (const r of rows) {
      const row = el('div', null, 'skip-row'), b = el('button', '되돌리기', 'btn sm'); b.type = 'button';
      b.onclick = async () => { try { await api('album_skipped_remove', { ref_id: r.ref_id }); row.remove(); } catch (e) { toast(e.message); } };
      row.append(el('span', r.label || r.ref_id), b); box.append(row);
    }
  } catch (e) { box.append(el('p', e.message)); }
}

function setupDrive() {
  $('f-pull').onclick = driveImport;
  $('f-skip').onclick = showSkipped;
  const bar = el('div', null, 'sel-bar'); bar.id = 'sel-bar'; bar.hidden = true;
  const del = el('button', '선택 삭제', 'btn sm danger'), clr = el('button', '선택 해제', 'btn sm');
  del.type = clr.type = 'button'; del.onclick = removePicked; clr.onclick = () => { picked.clear(); syncEdit(); };
  bar.append(el('b'), del, clr);
  $('cats').before(bar);
  $('f-edit').onclick = () => {
    const on = document.body.classList.toggle('editing');
    $('f-edit').setAttribute('aria-pressed', String(on)); $('f-edit').classList.toggle('solid', on);
    syncEdit();
    toast(on ? '편집 모드: 사진을 눌러 여러 개 선택하고, 다른 사진 위로 끌어다 놓으면 합쳐져요.' : '편집 모드를 껐어요.');
  };
  setupMerge();
}
