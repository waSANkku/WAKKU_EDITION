'use strict';
// 앨범 관리자 도구 (album.js의 state·api·toast·load·go를 그대로 써요)
//  · 드라이브에서 불러오기: 앨범에 없는 드라이브 이미지를 모두 등록해요(하위 폴더 = 폴더 이름의 묶음 글).
//  · 편집: 켜면 목록의 사진을 끌어 다른 글 위에 놓아 하나로 합쳐요. 화면(DB)에서만 합치고 드라이브는 건드리지 않아요.
async function driveImport() {
  const btn = $('f-pull'), status = $('f-status');
  btn.disabled = true; status.className = '';
  let made = 0;
  try {
    for (let i = 0; i < 50; i++) {      // 서버가 한 번에 일부만 처리하면 남은 만큼 이어서 불러요
      status.textContent = `드라이브에서 불러오는 중… ${made}개 등록`;
      const out = (await api('album_drive_import', { cat: state.cat })).data;
      made += out.made;
      if (!out.more || !out.made) break;
    }
    status.textContent = made ? `드라이브에서 ${made}개를 불러왔어요.` : '새로 불러올 이미지가 없어요.';
    if (made) { if (state.page !== 1) go(state.cat, 1); else await load(); }
  } catch (e) { status.className = 'err'; status.textContent = e.message; }
  btn.disabled = false;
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
