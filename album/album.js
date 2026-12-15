'use strict';
// 앨범: 화면 문자열은 모두 textContent로 출력해요. 이미지는 Drive 파일 ID로 주소를 만들어요(주소 규칙은 이 파일의 URL 한 곳).
const SLUG = new URLSearchParams(location.search).get('album') || 'album';
const state = { admin: false, csrf: '', cat: 0, page: 1, items: [], cats: [], index: -1, files: [] };
const MAX_FILES = 30;   // 서버(ALBUM_MAX_FILES)와 같은 값
const FILE_OK = /^(image\/(jpeg|png|gif|webp)|application\/pdf)$/;
const $ = id => document.getElementById(id);
const URL_THUMB = fid => `https://drive.google.com/thumbnail?id=${encodeURIComponent(fid)}&sz=w480`;
const URL_STRIP = fid => `https://drive.google.com/thumbnail?id=${encodeURIComponent(fid)}&sz=w120`;
const URL_PDF = fid => `https://drive.google.com/file/d/${encodeURIComponent(fid)}/preview`;   // PDF는 우리 서버를 거치지 않고 Drive 미리보기를 그대로 끼워요
const URL_TINY = fid => `https://drive.google.com/thumbnail?id=${encodeURIComponent(fid)}&sz=w24`;   // 스포일러 가림용: 원본이 화면에 없어요
const URL_FULL = fid => `https://lh3.googleusercontent.com/d/${encodeURIComponent(fid)}`;
const el = (tag, text, cls) => { const n = document.createElement(tag); if (text != null) n.textContent = text; if (cls) n.className = cls; return n; };

async function api(route, data, extra = '') {
  const multipart = data instanceof FormData;
  let response;
  try {
    response = await fetch(`../api/index.php?r=${route}&album=${encodeURIComponent(SLUG)}${extra}`, {
      method: data ? 'POST' : 'GET', credentials: 'same-origin',
      headers: data ? { ...(multipart ? {} : { 'Content-Type': 'application/json' }), 'X-CSRF-Token': state.csrf } : {},
      body: data ? (multipart ? data : JSON.stringify(data)) : undefined
    });
  } catch (e) { throw new Error('서버에 연결할 수 없어요. 잠시 뒤 다시 시도해 주세요.'); }
  let out;
  try { out = await response.json(); } catch (e) { throw new Error('서버 응답을 읽을 수 없어요. 파일이 너무 크면 서버가 거절했을 수 있어요.'); }
  if (!response.ok || !out.success) {
    const err = new Error(out.error || '요청을 처리하지 못했어요.');
    err.status = response.status;
    throw err;
  }
  return out;
}

// ---------------------------------------------------------------- 주소 상태 (#/c/카테고리/p/페이지)
function readHash() {
  const m = /^#\/c\/(\d+)\/p\/(\d+)$/.exec(location.hash);
  state.cat = m ? +m[1] : 0; state.page = m ? Math.max(1, +m[2]) : 1;
}
const go = (cat, page) => { location.hash = `#/c/${cat}/p/${page}`; };

// ---------------------------------------------------------------- 목록
let loadSeq = 0;
async function load() {
  const seq = ++loadSeq;
  $('list-status').textContent = '사진을 불러오는 중이에요…';
  try {
    const out = await api('album', null, `&category=${state.cat}&page=${state.page}`);
    if (seq !== loadSeq) return;
    const pages = Math.max(1, Math.ceil(out.meta.total / out.meta.limit));
    if (state.page > pages) { go(state.cat, pages); return; }
    state.items = out.data; state.cats = out.meta.categories;
    renderCats(out.meta.all); renderGrid(); renderPager(pages); fillCategorySelects();
    $('list-status').textContent = out.data.length ? '' : (state.cats.length ? '아직 사진이 없어요.' : '카테고리가 아직 없어요. 관리자 → 콘텐츠 관리에서 먼저 만들어 주세요.');
    if (pendingPhoto) { const i = state.items.findIndex(x => x.id === pendingPhoto); pendingPhoto = 0; if (i >= 0) openLightbox(i); }   // 공유 링크로 들어온 사진
  } catch (e) {
    if (seq === loadSeq) {
      if (e.status === 401 && window.WakkuMemberOpen) {
        const b = el('button', '회원 로그인 / 가입', 'btn solid sm'); b.type = 'button'; b.onclick = () => window.WakkuMemberOpen('login');
        $('list-status').replaceChildren(el('span', e.message + ' '), b);
      } else {
        $('list-status').textContent = e.message;
      }
    }
  }
}

function renderCats(all) {
  const nav = $('cats');
  nav.replaceChildren();
  if (!state.cats.length) return;
  const chip = (label, count, id) => {
    const b = el('button', label, 'album-chip' + (state.cat === id ? ' on' : '')); b.type = 'button';
    b.append(el('small', String(count)));
    if (state.cat === id) b.setAttribute('aria-pressed', 'true'); else b.setAttribute('aria-pressed', 'false');
    b.onclick = () => go(id, 1);
    return b;
  };
  nav.append(chip('전체', all, 0), ...state.cats.map(c => chip(c.name, c.count, c.id)));
}

// 관리자: 카테고리 추가. 칩 줄 안에서 입력받아요. 폴더 주소를 비우면 내 Drive 최상위에 같은 이름의 폴더를 새로 만들어요.
function addCategory() {
  if (document.querySelector('.album-catform')) return;
  const f = document.createElement('form'); f.className = 'album-catform';
  const name = el('input', null, 'in'); name.placeholder = '새 카테고리 이름'; name.maxLength = 40; name.required = true; name.setAttribute('aria-label', '카테고리 이름');
  const folder = el('input', null, 'in'); folder.placeholder = '기존 드라이브 폴더 주소 (비우면 새 폴더 생성)'; folder.setAttribute('aria-label', '드라이브 폴더 주소');
  const ok = el('button', '추가', 'btn solid sm'), no = el('button', '취소', 'btn sm'); no.type = 'button'; no.onclick = () => f.remove();
  f.append(name, folder, ok, no);
  f.onsubmit = async e => {
    e.preventDefault(); ok.disabled = true;
    try { await api('album_cat_save', { name: name.value, folder: folder.value }); name.value = folder.value = ''; toast('카테고리를 추가했어요.'); await load(); name.focus(); }
    catch (err) { toast(err.message); }
    finally { ok.disabled = false; }
  };
  $('f-cat').closest('label').after(f); name.focus();
}

function renderGrid() {
  const grid = $('album-grid');
  grid.replaceChildren(...state.items.map((it, i) => card(it, i)));
}

const isBig = id => (Math.imul(id, 2654435761) >>> 0) % 100 < 18;   // 사진 번호로 정하는 고정된 무작위: 새로고침해도 같은 사진이 크고, 새 사진이 올라와도 기존 사진은 안 바뀌어요
const isBigCard = it => it.big >= 0 ? it.big === 1 : isBig(it.id);   // 관리자가 지정했으면 그대로, 아니면 무작위
function card(it, index) {
  const pdf = it.kind === 'pdf', set = it.n > 1;
  const b = el('button', null, 'album-card' + (it.spoiler ? ' spoiler' : '') + (set ? ' stack' : '') + (isBigCard(it) ? ' big' : '')); b.type = 'button';
  b.setAttribute('aria-label', it.title + (set ? ` (${it.n}장)` : '') + (pdf ? ' (PDF)' : '') + (it.spoiler ? ' (스포일러)' : ''));
  const ph = el('span', null, 'ph');
  if (pdf) ph.style.setProperty('--ar', '0.75');
  else if (it.w > 0 && it.h > 0) ph.style.setProperty('--ar', String(Math.min(2, Math.max(0.5, it.w / it.h))));
  const img = new Image();
  img.alt = ''; img.loading = 'lazy'; img.decoding = 'async'; img.referrerPolicy = 'no-referrer';
  img.src = it.spoiler ? URL_TINY(it.fid) : URL_THUMB(it.fid);
  img.onerror = () => { ph.replaceChildren(el('span', pdf ? 'PDF' : '불러오지 못했어요', 'broken')); };
  ph.append(img);
  b.append(ph);
  const cat = state.cats.find(c => c.id === it.category_id);
  const badges = el('span', null, 'album-badges'), right = el('span', null, 'r');
  badges.append(cat ? el('span', cat.name, 'album-badge solid') : el('span'), right);
  if (pdf) right.append(el('span', 'PDF', 'album-badge'));
  if (set) right.append(el('span', `${it.n}장`, 'album-badge'));
  b.append(badges);
  if (it.spoiler) b.append(el('span', 'SPOILER', 'tag'));
  else b.append(el('span', it.title, 'cap'));
  b.onclick = () => openLightbox(index);
  return b;
}

function renderPager(pages) {
  const nav = $('pager');
  nav.replaceChildren();
  if (pages <= 1) return;
  for (let p = 1; p <= pages; p++) {
    const a = el('a', String(p), 'pg' + (p === state.page ? ' on' : ''));
    a.href = `#/c/${state.cat}/p/${p}`;
    if (p === state.page) a.setAttribute('aria-current', 'page');
    nav.append(a);
  }
}

// ---------------------------------------------------------------- 라이트박스
let opener = null, revealed = false, fileIdx = 0, stopComments = null;
const curFile = () => { const it = state.items[state.index]; return it ? it.files[Math.min(fileIdx, it.files.length - 1)] : null; };
function openLightbox(i) {
  if (i < 0 || i >= state.items.length) return;
  opener = document.activeElement; state.index = i;
  $('lb').hidden = false; document.body.style.overflow = 'hidden';
  showPhoto(); $('lb-close').focus();
}
function closeLightbox() {
  $('lb').hidden = true; document.body.style.overflow = ''; $('lb-img').removeAttribute('src'); $('lb-pdf').removeAttribute('src');
  unmountComments();
  $('lb-edit').hidden = true; state.index = -1;
  if (opener && opener.focus) opener.focus();
}
let followComments = null;
function unmountComments() {
  if (stopComments) { stopComments(); stopComments = null; }
  if (followComments) { followComments.disconnect(); followComments = null; }
  $('lb-comments').replaceChildren();
}
// 채팅처럼 댓글 목록이 바뀔 때마다 가장 아래(최신 댓글)로 내려요.
function mountComments(it) {
  const host = $('lb-comments');
  stopComments = NHComments.mount(host, { target: 'album_photo', id: it.id, session: () => state });
  followComments = new MutationObserver(() => { const list = host.querySelector('.comment-list'); if (list) list.scrollTop = list.scrollHeight; });
  followComments.observe(host, { childList: true, subtree: true });
}
function showPhoto() {
  const it = state.items[state.index];
  if (!it) return;
  revealed = false; fileIdx = 0; $('lb-edit').hidden = true; $('lb').scrollTop = 0;   // (좁은 화면에서는 .lb가 스크롤돼요)
  const cat = state.cats.find(c => c.id === it.category_id);
  $('lb-title').textContent = it.title;
  $('lb-meta').textContent = `${cat ? cat.name : ''} · ${it.created_at.slice(0, 10)}${it.files.length > 1 ? ` · ${it.files.length}장` : ''}`;
  showFile();
  $('lb-prev').hidden = state.index === 0; $('lb-next').hidden = state.index === state.items.length - 1;
  const box = $('lb-admin'); box.replaceChildren();
  if (state.admin) {
    const edit = el('button', '수정', 'btn sm'); edit.type = 'button'; edit.onclick = () => startEdit(it);
    const del = el('button', '삭제', 'btn sm danger'); del.type = 'button'; del.onclick = () => removePhoto(it);
    if (it.files.length > 1) {
      const cv = el('button', '대표로 지정', 'btn sm'); cv.type = 'button'; cv.onclick = () => setCover(it); cv.hidden = curFile().fid === it.fid; cv.id = 'lb-cover'; box.append(cv);
      const rm = el('button', '이 사진 빼기', 'btn sm danger'); rm.type = 'button'; rm.onclick = () => removeFile(it); box.append(rm);
    }
    box.append(edit, del);
  }
  unmountComments();
  mountComments(it);
}
// 글 안에서 파일을 바꿀 때(묶음) · 스포일러를 펼칠 때 다시 그려요.
function showFile() {
  const it = state.items[state.index];
  const cv = $('lb-cover'); if (cv) cv.hidden = curFile().fid === it.fid;   // 이미 대표면 숨겨요
  $('lb-img').alt = it.title;
  setReveal(it);
  const strip = $('lb-strip');
  strip.hidden = it.files.length < 2;
  strip.classList.toggle('spoiler', it.spoiler && !revealed);
  strip.replaceChildren(...(it.files.length < 2 ? [] : it.files.map((f, i) => {
    const b = el('button', null, i === fileIdx ? 'on' : ''); b.type = 'button';
    b.setAttribute('aria-label', `${i + 1} / ${it.files.length}${f.kind === 'pdf' ? ' (PDF)' : ''}`);
    if (i === fileIdx) b.setAttribute('aria-current', 'true');
    const img = new Image(); img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
    img.src = it.spoiler && !revealed ? URL_TINY(f.fid) : URL_STRIP(f.fid);
    b.append(img);
    if (f.kind === 'pdf') b.append(el('span', 'PDF', 'pdf'));
    b.onclick = () => { fileIdx = i; showFile(); };
    return b;
  })));
}
function setReveal(it) {
  const f = curFile(), hide = it.spoiler && !revealed, pdf = f.kind === 'pdf' && !hide;
  $('lb-fig').classList.toggle('spoiler', hide);
  $('lb-reveal').hidden = !hide;
  $('lb-pdf').hidden = !pdf; $('lb-img').hidden = pdf;
  if (pdf) { const src = URL_PDF(f.fid); if ($('lb-pdf').getAttribute('src') !== src) $('lb-pdf').src = src; }
  else { $('lb-pdf').removeAttribute('src'); $('lb-img').src = hide ? URL_TINY(f.fid) : URL_FULL(f.fid); }   // 가리는 동안은 24px 축소본만 받아요(PDF 포함)
}
$('lb-reveal').onclick = () => { revealed = true; showFile(); };
$('lb-close').onclick = closeLightbox;
$('lb-prev').onclick = () => { if (state.index > 0) { state.index--; showPhoto(); } };
$('lb-next').onclick = () => { if (state.index < state.items.length - 1) { state.index++; showPhoto(); } };
$('lb').addEventListener('click', e => { if (e.target === $('lb-fig')) closeLightbox(); });   // 바깥 여백을 눌러도 닫히면 쓰던 댓글이 날아가서 사진 배경만 닫기로 써요
document.addEventListener('keydown', e => {
  if ($('lb').hidden) return;
  if (e.target.closest && e.target.closest('input,select,textarea')) {      // 입력 중 Esc: 내용이 있으면 입력칸만 벗어나고, 비어 있으면 닫아요
    if (e.key === 'Escape') { if (e.target.value) e.target.blur(); else closeLightbox(); }
    return;
  }
  if (e.key === 'Escape') closeLightbox();
  else if (e.key === 'ArrowLeft') $('lb-prev').click();
  else if (e.key === 'ArrowRight') $('lb-next').click();
  else if (e.key === 'Tab') {                                            // 포커스가 뒤쪽 페이지로 새지 않게 가둬요
    const f = [...$('lb').querySelectorAll('button,input,select,textarea,summary,iframe,a[href]')].filter(n => !n.hidden && !n.closest('[hidden]') && !n.disabled);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
});

// ---------------------------------------------------------------- 수정·삭제 (관리자)
function categoryOptions(select, selected) {
  select.replaceChildren(...state.cats.map(c => { const o = new Option(c.name, String(c.id)); o.selected = c.id === selected; return o; }));
}
function startEdit(it) {
  const f = $('lb-edit');
  f.elements.title.value = it.title; categoryOptions(f.elements.category_id, it.category_id); f.elements.spoiler.checked = it.spoiler;
  f.hidden = false; f.elements.title.focus();
}
$('lb-edit-cancel').onclick = () => { $('lb-edit').hidden = true; $('lb-close').focus(); };
$('lb-edit').onsubmit = async e => {
  e.preventDefault();
  const it = state.items[state.index], f = e.target, btn = f.querySelector('button[type=submit]');
  btn.disabled = true;
  try {
    await api('album_save', { id: it.id, title: f.elements.title.value, category_id: +f.elements.category_id.value, spoiler: f.elements.spoiler.checked });
    const keep = state.index; await load(); state.index = Math.min(keep, state.items.length - 1);
    if (state.index >= 0) showPhoto(); else closeLightbox();
    toast('저장했어요.');
  } catch (err) { toast(err.message); } finally { btn.disabled = false; }
};
// 지금 보는 사진을 목록에 보이는 대표 사진으로 지정해요.
async function setCover(it) {
  const f = curFile(); if (!f) return;
  try {
    await api('album_cover', { photo_id: it.id, file_id: f.fid });
    const keep = state.index, idx = fileIdx; await load(); state.index = Math.min(keep, state.items.length - 1);
    if (state.index >= 0) { showPhoto(); fileIdx = idx; showFile(); }
    toast('대표 사진으로 지정했어요.');
  } catch (err) { toast(err.message); }
}
// 묶음에서 지금 보는 사진 한 장만 빼요(앨범에서만, Drive 원본은 남아요).
async function removeFile(it) {
  const f = curFile(); if (!f) return;
  if (!confirm(`이 사진(${fileIdx + 1}/${it.files.length})을 묶음에서 뺄까요?
Google Drive의 원본 파일은 남고, 공개 링크만 해제돼요.`)) return;
  try {
    await api('album_file_remove', { photo_id: it.id, file_id: f.fid });
    const keep = state.index; await load(); state.index = Math.min(keep, state.items.length - 1);
    if (state.index >= 0) showPhoto(); else closeLightbox();
    toast('묶음에서 뺐어요.');
  } catch (err) { toast(err.message); }
}
async function removePhoto(it, ask = true) {
  if (ask && !confirm(`“${it.title}”을(를) 앨범에서 삭제할까요?\nGoogle Drive의 원본 파일은 남고, 공개 링크만 해제돼요.`)) return;
  try {
    await api('album_delete', { id: it.id });
    closeLightbox(); await load(); toast('삭제했어요.');
  } catch (err) { toast(err.message); }
}
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 3500);
}

// ---------------------------------------------------------------- 업로드 폼 (관리자)
function fillCategorySelects() {
  const sel = $('f-cat'), keep = sel.value;
  sel.replaceChildren(...state.cats.map(c => new Option(c.name, String(c.id))));
  if (keep && state.cats.some(c => String(c.id) === keep)) sel.value = keep; else if (state.cat) sel.value = String(state.cat);
  $('f-send').disabled = !state.cats.length;
}
// 여러 개를 고르면 한 묶음(글 하나)으로 올라가요. 서버는 파일을 하나씩 받아요(호스팅의 요청 크기 제한을 피하려고).
function pickFiles(list) {
  const status = $('f-status'); status.className = ''; status.textContent = '';
  if (!list || !list.length) return;
  const all = [...list], ok = all.filter(f => FILE_OK.test(f.type));
  if (!ok.length) { status.className = 'err'; status.textContent = 'JPG, PNG, GIF, WEBP 이미지나 PDF만 올릴 수 있어요.'; return; }
  const files = ok.slice(0, MAX_FILES);
  state.files = files;
  const first = files[0], isImage = first.type.startsWith('image/');
  const prev = $('drop-prev'); if (prev.src) URL.revokeObjectURL(prev.src);
  if (isImage) { prev.src = URL.createObjectURL(first); prev.hidden = false; $('drop').classList.add('has'); }
  else { prev.removeAttribute('src'); prev.hidden = true; $('drop').classList.remove('has'); }
  const count = $('drop-count'); count.hidden = false; count.textContent = files.length > 1 ? `${files.length}개 선택됨` : first.name;
  if (!$('f-title').value) $('f-title').value = first.name.replace(/\.[^.]+$/, '').slice(0, 100);
  const notes = [];
  if (all.length > ok.length) notes.push(`지원하지 않는 파일 ${all.length - ok.length}개는 뺐어요.`);
  if (ok.length > MAX_FILES) notes.push(`한 번에 ${MAX_FILES}개까지라서 앞의 ${MAX_FILES}개만 골랐어요.`);
  status.textContent = notes.join(' ');
}
function resetForm() {
  const prev = $('drop-prev'); if (prev.src) URL.revokeObjectURL(prev.src);
  prev.removeAttribute('src'); prev.hidden = true; $('drop').classList.remove('has'); $('drop-count').hidden = true;
  state.files = []; $('f-title').value = ''; $('f-spoiler').checked = false;
}
function setupForm() {
  $('album-form').hidden = false;
  $('f-catadd').onclick = addCategory;
  if (typeof setupDrive === 'function') setupDrive();   // drive.js: 드라이브에서 불러오기 · 편집
  const drop = $('drop');
  drop.onclick = () => {
    const input = document.createElement('input'); input.type = 'file'; input.multiple = true; input.accept = 'image/jpeg,image/png,image/gif,image/webp,application/pdf';
    input.onchange = () => pickFiles(input.files); input.click();
  };
  for (const t of ['dragenter', 'dragover']) drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); });
  for (const t of ['dragleave', 'drop']) drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove('over'); });
  drop.addEventListener('drop', e => pickFiles(e.dataTransfer.files));
  $('f-title').addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });   // Enter로 의도치 않게 올라가는 것 방지, 업로드는 버튼으로만
  $('album-form').onsubmit = async e => {
    e.preventDefault();
    const status = $('f-status'), btn = $('f-send');
    status.className = '';
    if (!state.files.length) { status.className = 'err'; status.textContent = '올릴 파일을 선택해 주세요.'; return; }
    const files = state.files, total = files.length;
    btn.disabled = true;
    let done = 0, photoId = 0, failure = '';
    for (const file of files) {
      status.textContent = `Drive에 올리는 중… ${done + 1}/${total} · 큰 파일은 시간이 걸려요.`;
      const fd = new FormData(); fd.append('file', file);
      try {
        if (!photoId) {
          fd.append('title', $('f-title').value); fd.append('category_id', $('f-cat').value);
          fd.append('spoiler', $('f-spoiler').checked ? '1' : '0'); fd.append('count', String(total));
          photoId = (await api('album_upload', fd)).data.id;
        } else { fd.append('photo_id', String(photoId)); await api('album_file_add', fd); }
        done++;
      } catch (err) { failure = err.message; break; }
    }
    btn.disabled = !state.cats.length;
    if (done) resetForm();      // 일부라도 올라갔으면 다시 보내 중복되지 않게 비워요
    if (failure) { status.className = 'err'; status.textContent = done ? `${total}개 중 ${done}개만 올렸어요. 나머지 실패: ${failure}` : failure; }
    else status.textContent = total > 1 ? `${total}개를 한 묶음으로 올렸어요.` : '올렸어요.';
    if (done) { if (state.cat !== 0 || state.page !== 1) go(0, 1); else await load(); }
  };
}

// ---------------------------------------------------------------- 공유 (링크 카드가 나오는 주소를 복사해요)
const shareUrl = () => new URL(`../api/index.php?r=album_share&album=${encodeURIComponent(SLUG)}&id=${state.items[state.index].id}`, location.href).href;
function setupShare() {
  $('lb-share').append(NHShare.button({ cls: 'btn sm icon', url: shareUrl, done: toast }));
}
// 공유 링크(?photo=번호)로 들어오면 그 사진이 지금 몇 페이지에 있는지 물어 그 페이지를 열어요(새 사진이 올라와도 링크는 유효해요).
let pendingPhoto = 0;
async function resolvePhoto() {
  const id = +(new URLSearchParams(location.search).get('photo') || 0);
  if (!(id > 0)) return;
  try {
    const out = await api('album_photo', null, `&id=${id}`);
    pendingPhoto = out.data.id; state.cat = 0; state.page = out.data.page;
    history.replaceState(null, '', `${location.pathname}?album=${encodeURIComponent(SLUG)}#/c/0/p/${out.data.page}`);   // 다시 열리지 않게 ?photo는 지워요
  } catch (e) { toast('공유된 사진을 찾을 수 없어요. 삭제되었을 수 있어요.'); }
}

// ---------------------------------------------------------------- 시작
window.addEventListener('hashchange', () => { readHash(); load(); });
(async () => {
  try { const me = (await api('me')).data; state.admin = !!me.admin; state.csrf = me.csrf; } catch (e) { /* 방문자로 계속해요 */ }
  if (state.admin) setupForm();
  setupShare();
  readHash(); await resolvePhoto(); await load();
})();
