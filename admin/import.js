'use strict';
// 데이터 가져오기: 그누보드5(아보카도 에디션) SQL 백업 → 게시판·방명록. 파일은 이 브라우저에서만 읽어요.
// admin.js의 $, api, node, run, notice, model, refresh, csrf, TYPE_NAMES와 G5Parse·G5Map을 써요.
const imp = { data: null, file: '', report: '', files: new Map(), maps: [] };
const IMPORT_BYTES = 1500000;      // 한 번에 보낼 JSON 크기 (서버 json_body 한도 3MB 안쪽)
const IMPORT_CHUNK = 400000;       // 큰 로그를 나눠 보낼 글자 수 (UTF-8 3바이트·JSON 이스케이프를 감안해도 3MB 안쪽)
const SKIN_NAMES = { default: '기본', trpg: 'TRPG', review: '리뷰' };
const TEXT_EXT = /\.(txt|html?|log)$/i, IMAGE_EXT = /\.(png|jpe?g|gif|webp)$/i;
const importBytes = s => new TextEncoder().encode(s).length;
const importSnip = s => String(s).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 30);
const importEsc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// HTML의 앞부분만 잘라 내요. 스크립트는 빼고, 글자 수가 차면 그 뒤를 모두 지워요. (DOMParser 문서는 실행되지 않아요)
const IMPORT_SCAN = 300000;        // 앞부분만 볼 때 읽는 최대 글자 수
// 앞부분을 자를 자리. <style> 안에 이미지가 통째로 든 로그가 있어서 <style>은 글자 수에 넣지 않아요.
function importScanEnd(html) {
  const css = /<style\b[\s\S]*?<\/style>/gi;
  let end = 0, left = IMPORT_SCAN;
  for (let m; (m = css.exec(html)) && m.index - end < left;) { left -= m.index - end; end = css.lastIndex; }
  return end + left;
}
function importHead(html, max) {
  const all = max === Infinity, end = importScanEnd(html), doc = new DOMParser().parseFromString(all ? html : html.slice(0, end), 'text/html');
  doc.querySelectorAll('script,noscript,iframe,frame,object,embed,meta,base,title,audio,video,form,link:not([rel="stylesheet"])').forEach(x => x.remove());
  const css = [...doc.querySelectorAll('style,link')].map(x => { x.remove(); return x.outerHTML; }).join('\n');
  const site = $('import-url').value.trim().replace(/\/+$/, '');
  doc.querySelectorAll('img').forEach(x => {            // 옛 사이트의 /data/… 이미지는 「이전 사이트 주소」를 적었을 때만 열 수 있어요
    const src = x.getAttribute('src') || '', at = src.startsWith('data/') ? 0 : src.indexOf('/data/') + 1;
    if (!src || /^(https?:|data:image\/)/i.test(src)) { return; }
    if (/^https:\/\//i.test(site) && (at || src.startsWith('data/'))) { x.src = site + '/' + src.slice(at); }
    else { x.replaceWith(doc.createTextNode('[이미지]')); }
  });
  let left = max, cut = !all && html.length > end;
  const walk = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  while (!all && walk.nextNode()) {
    const n = walk.currentNode, size = n.data.trim().length;
    if (size <= left) { left -= size; continue; }
    n.data = n.data.trimStart().slice(0, left) + '…'; cut = true;
    for (let x = n; x !== doc.body; x = x.parentNode) { while (x.nextSibling) { x.nextSibling.remove(); } }
    break;
  }
  return { css, body: doc.body, cut };
}
// HTML 뷰어: 실제 글처럼 그려요. sandbox와 CSP로 스크립트는 막아요.
function importFrame(head, cls, title) {
  const frame = node('iframe', undefined, cls);
  frame.setAttribute('sandbox', ''); frame.referrerPolicy = 'no-referrer'; frame.title = title; frame.loading = 'lazy';
  frame.srcdoc = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: http: data:; style-src 'unsafe-inline' https:; font-src https: data:"><style>body{margin:12px;font:14px/1.7 sans-serif;overflow-wrap:anywhere}img{max-width:100%}</style>${head.css}${head.body.outerHTML}`;
  return frame;
}
// 매칭 줄의 값(지금 보고 있는 글의 값): 태그를 뺀 글자로 짧게 보여줘요. 실제 모양은 미리보기에서 봐요.
function importSample(s) {
  s = s.slice(0, 5000);
  if (G5Map.looksHtml(s)) { s = G5Map.htmlToText(s.replace(/<style\b(?![\s\S]*<\/style)[\s\S]*$/i, '').replace(/<[^>]*$/, '')) || '(꾸밈만 있는 조각)'; }
  return s.replace(/\s+/g, ' ').trim().slice(0, 120);
}
// 본문 미리보기: 먼저 앞부분만 그리고, 누르면 전체를 그려요.
function importBodyPreview(body, html) {
  if (!html) { return node('div', body.length > 5000 ? body.slice(0, 5000) + '…' : body, 'import-body-text'); }
  const wrap = node('div');
  const show = max => {
    const head = importHead(body, max), note = node('p', head.cut ? '앞부분만 보여요. ' : '', 'hint');
    if (head.cut) { const more = node('button', '전체 보기'); more.type = 'button'; more.onclick = () => show(Infinity); note.append(more); }
    wrap.replaceChildren(importFrame(head, 'import-body-frame', '본문 미리보기'), note);
  };
  show(5000);
  return wrap;
}

$('import-file').onchange = e => run(async () => {
  const f = e.target.files[0];
  if (!f) { return; }
  $('import-step').hidden = $('import-result').hidden = true;
  notice('파일을 읽는 중…');
  const { text, encoding } = G5Parse.decode(await f.arrayBuffer());
  const data = G5Parse.analyze(G5Parse.parse(text));
  if (!data.boards.length) { throw new Error('그누보드 게시판 표(…write_게시판)를 찾지 못했어요. 그누보드5 DB 전체 백업(.sql)인지 확인해 주세요.'); }
  imp.data = data; imp.file = f.name; imp.maps = data.boards.map(() => null);
  $('import-summary').textContent = `${f.name} · ${encoding} · 접두어 ${data.prefix || '(없음)'} · 게시판 ${data.boards.length}개` + (data.unknown.length ? ` · 가져오지 않는 표 ${data.unknown.length}개` : '');
  imp.files = new Map(); $('import-folder').value = '';
  importBoards(); importFilesInfo();
  $('import-step').hidden = false;
  notice('파일을 읽었어요. 게시판마다 가져올 곳과 필드 매칭을 확인해 주세요.');
});

// 옛 서버에서 FTP로 받은 data/file 폴더(또는 그 안의 게시판 폴더). 저장 파일 이름(bf_file)이 고유해서 이름으로 맞춰요.
// 전체 폴더 하나를 고르거나, 게시판마다 그 게시판 폴더를 따로 고를 수 있어요. 게시판에서 고른 폴더를 먼저 찾고, 없으면 전체 폴더에서 찾아요.
function importFolder(list) {           // 이름 → 파일. 여러 게시판에 같은 이름이 있을 수 있어서 "게시판 폴더/이름"으로도 넣어요
  const map = new Map();
  for (const f of list) { map.set(f.name, f); map.set((f.webkitRelativePath || f.name).split('/').slice(-2).join('/'), f); }
  return map;
}
function importFile(b, name) {
  for (const map of [b.folder, imp.files]) { const f = map && (map.get(b.bo_table + '/' + name) || map.get(name)); if (f) { return f; } }
  return undefined;
}
$('import-folder').onchange = e => {
  if (!e.target.files.length) { return; }
  imp.files = importFolder(e.target.files);
  importFilesInfo();
};
const importFileNames = b => [...new Set([...b.files.map(f => f.file), ...b.imageFiles])];      // 이 게시판 글이 옛 서버에서 쓰는 파일 이름
function importFilesInfo() {
  if (!imp.data) { return; }
  let all = 0, found = 0;
  const on = [...document.querySelectorAll('#import-boards select[data-k]')].filter(s => s.value !== 'skip').length;
  $('import-count').textContent = on ? `게시판 ${on}개를 가져와요` : '가져올 게시판을 골라 주세요';
  imp.data.boards.forEach((b, k) => {
    if (document.querySelector(`#import-boards select[data-k="${k}"]`)?.value === 'skip') { return; }
    const names = importFileNames(b), n = names.filter(x => importFile(b, x)).length, info = document.querySelector(`.import-folder-info[data-k="${k}"]`);
    all += names.length; found += n;
    if (info) { info.textContent = `첨부 ${names.length}개 중 ${n}개 찾음`; info.classList.toggle('ok', n === names.length); }
  });
  $('import-files-info').textContent = all ? `가져올 게시판의 첨부·이미지 ${all}개 중 ${found}개를 찾았어요.` : '가져올 게시판에 첨부파일이 없어요.';
}

// 가져올 곳: 'skip' | 'new:board:스킨' | 'new:guestbook:default' | 'id:번호'
function importTarget(value) {
  if (value === 'skip') { return null; }
  if (value.startsWith('new:')) { const [, type, skin] = value.split(':'); return { isNew: true, type, skin }; }
  const s = model.boards.find(x => 'id:' + x.id === value);
  return { isNew: false, id: +s.id, type: s.type, skin: s.skin === 'trpg' || s.skin === 'review' ? s.skin : 'default', title: s.title };
}

function importBoards() {
  const spaces = model.boards.filter(s => s.type === 'board' || s.type === 'guestbook' || s.type === 'calendar');
  const cal = model.boards.find(s => s.type === 'calendar');
  $('import-boards').replaceChildren(...imp.data.boards.map((b, k) => {
    const row = node('div', undefined, 'import-row'), info = node('div', undefined, 'import-info'), name = node('p', undefined, 'import-name');
    const secret = b.posts.filter(p => p.secret).length, replies = b.posts.filter(p => p.reply).length;
    const counts = [['글', b.posts.length], ['댓글', b.comments], ['비밀글', secret], ['답글', replies], ['첨부', b.files.length], ['이미지', b.images], ['글에 연결되지 않은 이미지', b.imagesLost]];
    name.append(node('strong', b.subject), node('code', b.bo_table));
    info.append(name, node('p', counts.filter(([n, v]) => v || n === '글').map(([n, v]) => `${n} ${v.toLocaleString()}`).join(' · ') + (b.skin ? ` · 원래 스킨 ${b.skin}` : ''), 'import-meta'));
    const sel = node('select');
    sel.dataset.k = k; sel.setAttribute('aria-label', `${b.subject} 가져올 곳`);
    sel.append(new Option('건너뛰기', 'skip'), ...Object.entries(SKIN_NAMES).map(([s, n]) => new Option(`새 게시판 (${n})`, 'new:board:' + s)),
      new Option('새 방명록', 'new:guestbook:default'), ...spaces.map(s => new Option(`기존 ${TYPE_NAMES[s.type]}: ${s.title}`, 'id:' + s.id)));
    sel.value = !b.posts.length ? 'skip' : b.guess === 'calendar' && cal ? 'id:' + cal.id : b.guess === 'guestbook' ? 'new:guestbook:default' : 'new:board:' + (b.guess === 'board' ? 'default' : b.guess);
    const label = node('label', undefined, 'check'), box = node('input');
    box.type = 'checkbox'; box.checked = true; box.className = 'import-comments'; box.dataset.k = k;
    label.append(box, document.createTextNode('댓글 포함'));
    const main = node('div', undefined, 'import-main'), opts = node('div', undefined, 'import-opts'), map = node('div', undefined, 'import-map');
    const only = node('button', '이 게시판만 가져오기');
    only.type = 'button'; only.onclick = () => importRun(k);
    const pick = node('div', undefined, 'import-folder');
    if (importFileNames(b).length) {
      const label = node('label', undefined, 'import-pick'), file = node('input'), count = node('span', '', 'import-folder-info');
      file.type = 'file'; file.webkitdirectory = true; file.multiple = true; count.dataset.k = k;
      file.onchange = () => { if (file.files.length) { b.folder = importFolder(file.files); importFilesInfo(); } };
      label.title = `옛 서버의 data/file/${b.bo_table} 폴더`;
      label.append(file, node('span', '첨부 폴더 고르기')); pick.append(label, count);
    }
    main.append(info, sel); opts.append(label, pick, only); row.append(main, opts, map);
    const sync = () => {
      const t = importTarget(sel.value), cal = t?.type === 'calendar';
      row.classList.toggle('skip', !t);
      opts.hidden = !t; label.hidden = cal || !b.comments; pick.hidden = cal || !pick.childElementCount;
      importMapUi(k, sel.value, map); importFilesInfo();
    };
    sel.onchange = sync;
    sync();
    return row;
  }));
}

// 원본 필드마다 한 줄: 이름 · 예시 값 · 넣을 곳. 게시판마다 스킨이 달라도 하나씩 직접 고를 수 있어요.
// 「@로 나누기」를 고르면 "앞@뒤"의 앞과 뒤를 각각 어디에 넣을지 따로 골라요 (GM@PC, 회차@캠페인 등).
function importTargetName(skin, to) {
  if (to === 'ignore') { return '무시'; }
  if (to === 'append') { return '본문 아래에 붙이기'; }
  if (to === 'split') { return '키워드로 나누기 (기본 @)'; }
  const f = G5Map.FIELDS[skin].find(([key]) => key === to) || G5Map.CORE.find(([key]) => key === to);
  return f ? f[1] : to;
}
function importSelect(skin, value, aria, withSplit) {
  const sel = node('select');
  sel.setAttribute('aria-label', aria);
  const group = (label, keys) => { const g = document.createElement('optgroup'); g.label = label; g.append(...keys.map(key => new Option(importTargetName(skin, key), key))); return g; };
  sel.append(...['ignore', 'append', ...(withSplit ? ['split'] : [])].map(key => new Option(importTargetName(skin, key), key)));
  if (G5Map.FIELDS[skin].length) { sel.append(group(`${SKIN_NAMES[skin === 'board' ? 'default' : skin] || ''} 필드`.trim(), G5Map.FIELDS[skin].map(([key]) => key))); }
  sel.append(group('글 기본 항목', G5Map.CORE.map(([key]) => key)));
  sel.value = value;
  return sel;
}
function importMapUi(k, value, box) {
  const b = imp.data.boards[k], t = importTarget(value);
  box.replaceChildren();
  imp.maps[k] = null;
  if (!t || t.type === 'guestbook' || t.type === 'calendar' || !b.posts.length) { return; }
  const skin = t.skin === 'default' ? 'board' : t.skin, maps = G5Map.suggest(b, skin);
  imp.maps[k] = maps;
  const fold = node('details'), list = node('div', undefined, 'import-fields'), rest = node('div', undefined, 'import-fields'), preview = node('div', undefined, 'import-preview');
  const grid = node('div', undefined, 'import-grid'), left = node('div'), used = maps.filter(m => !m.base && m.to !== 'ignore').length;
  const head = node('summary', '필드 매칭');
  head.append(node('span', used ? `여분 필드 ${used}개를 자동으로 연결했어요. 열어서 확인해 주세요` : '기본 항목만 가져와요', 'import-note'));
  left.append(list);
  // 글 넘기기는 맨 위에 하나만: 왼쪽 값과 오른쪽 미리보기가 같은 글로 함께 바뀌어요.
  const nav = node('div', undefined, 'import-nav'), title = node('strong'), count = node('span'), prev = node('button', '◀'), next = node('button', '▶'), cells = [];
  prev.type = next.type = 'button';
  prev.setAttribute('aria-label', '이전 글'); next.setAttribute('aria-label', '다음 글');
  prev.onclick = () => { at--; draw(); }; next.onclick = () => { at++; draw(); };
  nav.append(title, prev, count, next); grid.append(nav, left, preview);
  fold.append(head, grid);
  const posts = b.posts.filter(p => maps.some(m => !m.base && G5Map.val(p, m.key)));
  let at = 0;
  // 본문으로 고른 필드가 둘 이상일 때만 조각 사이에 넣을 것을 골라요.
  const joinRow = node('label', undefined, 'import-join'), joinSel = node('select');
  joinSel.append(...G5Map.BODY_SEPS.map(([key, name]) => new Option(name, key)));
  joinSel.value = maps.bodySep;
  joinSel.onchange = () => { maps.bodySep = joinSel.value; draw(); };
  joinRow.append(node('span', '본문 조각 사이에 넣을 것'), joinSel);
  const textRow = node('label', undefined, 'check'), textBox = node('input');
  textBox.type = 'checkbox'; textBox.checked = maps.bodyText;
  textBox.onchange = () => { maps.bodyText = textBox.checked; draw(); };
  textRow.append(textBox, document.createTextNode('본문도 HTML 태그 빼고 텍스트만 (줄바꿈은 유지)'));
  left.append(joinRow, textRow);
  const toBody = m => m.to === 'body' || (m.to === 'split' && (m.left === 'body' || m.right === 'body'));
  const draw = () => {
    textRow.hidden = !maps.some(m => m.tagged && toBody(m));
    joinRow.hidden = maps.filter(toBody).length < 2;
    const all = posts.length ? posts : b.posts, p = all[at];
    title.textContent = p.title || '(제목 없음)'; count.textContent = `${at + 1} / ${all.length}`;
    prev.disabled = at === 0; next.disabled = at >= all.length - 1;
    for (const [m, cell] of cells) { const text = importSample(G5Map.val(p, m.key)); cell.textContent = text || '비어 있음'; cell.title = text; cell.classList.toggle('empty', !text); }
    importPreview(preview, skin, p, maps);
  };
  const pieces = maps.filter(m => G5Map.BODY_PART.test(m.key)), pieceList = node('div', undefined, 'import-fields'), baseList = node('div', undefined, 'import-fields');
  for (const m of maps) {
    const row = node('div', undefined, 'import-field'), sel = importSelect(skin, m.to, `${m.key} 넣을 곳`, true), label = node('input');
    const split = node('div', undefined, 'import-split'), left = importSelect(skin, m.left, `${m.key} @ 앞을 넣을 곳`), right = importSelect(skin, m.right, `${m.key} @ 뒤를 넣을 곳`);
    const plain = node('label', undefined, 'check import-plain'), plainBox = node('input');       // 개요처럼 태그가 그대로 보이는 자리에 넣을 때
    plainBox.type = 'checkbox'; plainBox.checked = m.text;
    plainBox.onchange = () => { m.text = plainBox.checked; draw(); };
    plain.append(plainBox, document.createTextNode('HTML 태그 빼고 텍스트만 (줄바꿈은 유지)'));
    const plainSync = () => { plain.hidden = !m.tagged || ['ignore', 'body', 'images', 'thumb'].includes(m.to); };
    const sync = () => {
      plainSync();
      split.hidden = m.to !== 'split';
      label.hidden = !(m.to === 'append' || (m.to === 'split' && (m.left === 'append' || m.right === 'append')));
      draw();
    };
    label.value = m.label; label.maxLength = 40; label.setAttribute('aria-label', `${m.key} 붙일 때 이름`); label.placeholder = '붙일 때 이름';
    sel.onchange = () => { m.to = sel.value; sync(); };
    left.onchange = () => { m.left = left.value; sync(); };
    right.onchange = () => { m.right = right.value; sync(); };
    label.oninput = () => { m.label = label.value; draw(); };
    const lw = node('label'), rw = node('label');
    const sepIn = node('input'), sw = node('label'), lbl = (a, s) => { a.textContent = `${m.sep || '@'} ${s} →`; };
    sepIn.value = m.sep || '@'; sepIn.maxLength = 20; sepIn.placeholder = '@'; sepIn.setAttribute('aria-label', `${m.key} 나눌 키워드`);
    const lt = node('span'), rt = node('span'); lbl(lt, '앞'); lbl(rt, '뒤');
    sepIn.oninput = () => { m.sep = sepIn.value; lbl(lt, '앞'); lbl(rt, '뒤'); draw(); };
    sw.append(node('span', '나눌 키워드'), sepIn); sw.className = 'import-sep';
    lw.append(lt, left); rw.append(rt, right);
    split.append(sw, lw, rw);
    const samples = node('span', undefined, 'import-samples');
    cells.push([m, samples]);
    row.append(node('code', m.base ? m.label : m.key), samples, sel, label, split, plain);
    (m.optional ? rest : pieces.length > 1 && pieces.includes(m) ? pieceList : m.base && m.to !== 'split' ? baseList : list).append(row);
    plainSync();
    split.hidden = m.to !== 'split';
    label.hidden = !(m.to === 'append' || (m.to === 'split' && (m.left === 'append' || m.right === 'append')));
  }
  // 자주 안 바꾸는 것은 접어 둬요: 수십 칸으로 나뉜 본문, 제목·작성일 같은 기본 항목, 원본에만 있는 그 밖의 컬럼
  const folded = (title, note, rows) => { const d = node('details'), s = node('summary', title); s.append(node('span', note, 'import-note')); d.append(s, rows); left.append(d); };
  if (pieceList.childElementCount) { folded(`나뉜 본문 ${pieces.length}칸`, '번호순으로 하나로 합쳐요', pieceList); }
  if (baseList.childElementCount) { folded(`기본 항목 ${baseList.childElementCount}개`, '제목·본문·작성일은 그대로 들어가요', baseList); }
  if (rest.childElementCount) { folded(`그 밖의 원본 컬럼 ${rest.childElementCount}개`, '고르지 않으면 가져오지 않아요', rest); }
  if (!list.childElementCount) { list.remove(); }
  draw(); box.append(fold);
}

// 미리보기: 글 하나가 어떤 필드에 어떤 값으로 들어가는지 표로 보여줘요.
function importPreview(box, skin, p, maps) {
  const { meta, append, core, images, parts } = G5Map.apply(p, maps);
  if (images.length) { meta.images = images; }
  if (core) { for (const key of ['title', 'created', 'updated', 'hit']) { if (core[key]) { meta[key] = core[key]; } } }   // 미리보기에는 기본 항목도 같이 보여줘요
  // 글을 넘기거나 매칭을 바꿔도 자리가 안 바뀌게: 매칭한 필드는 값이 없어도 줄을 남기고, 순서는 항상 제목 → NAMES 순서예요.
  const targets = maps.flatMap(m => (m.to === 'split' ? [m.left, m.right] : [m.to])).flatMap(to => (to === 'period' ? ['date_start', 'date_end'] : [to]));
  const keys = [...new Set(['title', ...Object.keys(G5Map.NAMES)])].filter(key => key !== 'body' && (key in meta || targets.includes(key)));
  const table = node('dl', undefined, 'import-preview-list');
  const row = (name, value) => { const dd = node('dd'); dd.append(value); table.append(node('dt', name), dd); };
  for (const key of keys) {
    const v = meta[key];
    if (v === undefined || v === '') { row(G5Map.NAMES[key], node('span', '비어 있음', 'hint')); }
    else if (Array.isArray(v)) {
      const chips = node('span', undefined, 'import-chips');
      chips.append(...v.map(x => node('span', x, 'import-chip')));
      row(G5Map.NAMES[key] || key, chips);
    } else {
      row(G5Map.NAMES[key] || key, document.createTextNode(typeof v === 'boolean' ? (v ? '예' : '아니오') : String(v).length > 120 ? String(v).slice(0, 120) + '…' : String(v)));
    }
  }
  if (!keys.length) { table.append(node('p', skin === 'board' ? '기본 스킨에는 따로 넣을 필드가 없어요.' : '스킨 필드로 들어가는 값이 없어요.', 'hint')); }
  box.replaceChildren(node('h4', '스킨 필드'), table);
  const body = core ? core.body : p.body, html = core && core.html !== undefined ? core.html : p.html;
  box.append(node('h4', `본문 · ${html ? 'HTML' : '일반 글'} · 총 ${body.length.toLocaleString()}자` + (parts > 1 ? ` · ${parts}조각 합침` : '')),
    body ? importBodyPreview(body, html) : node('p', '비어 있음', 'hint'));
  const tail = node('dl', undefined, 'import-preview-list');
  for (const a of append) { const dd = node('dd'); dd.textContent = a.value.length > 120 ? a.value.slice(0, 120) + '…' : a.value; tail.append(node('dt', a.label), dd); }
  if (append.length) { box.append(node('h4', '본문 아래에 붙는 항목'), tail); }
}

// 새 공간은 비활성으로 만들어요. 가져온 내용을 확인한 뒤 직접 공개하도록.
async function importCreate(b, t, taken) {
  const base = b.bo_table.toLowerCase().replace(/[^a-z0-9_-]/g, '_').replace(/^[^a-z]+/, '').slice(0, 34) || 'imported';
  let slug = base, n = 2;
  while (taken.has(slug)) { slug = `${base}-${n++}`; }
  taken.add(slug);
  const out = await api('board_save', { slug, title: String(b.subject).slice(0, 80), label: '', type: t.type, skin: t.skin,
    write_policy: t.type === 'guestbook' ? 'public' : 'admin', enabled: false, show_recent: 0 });
  return out.data.id;
}

async function importUpload(file) {
  const fd = new FormData();
  fd.append('file', file);
  const res = await fetch('../api/index.php?r=upload', { method: 'POST', credentials: 'same-origin', headers: { 'X-CSRF-Token': csrf }, body: fd });
  const out = await res.json().catch(() => ({ error: '응답을 읽지 못했어요.' }));
  if (!out.success) { throw new Error(out.error); }
  return out.data.url;
}

// 이미지 주소 → 쓸 수 있는 주소. 옛 서버의 /data/… 이미지는 고른 첨부 폴더에 있으면 올리고, 없으면 「이전 사이트 주소」로 연결해요. 둘 다 안 되면 빈 값.
async function importImage(b, src, sum, sent) {
  src = src.trim().replace(/&amp;/g, '&');
  const abs = /^(https?:)?\/\//i.test(src), at = src.search(/(^|\/)data\//), name = src.replace(/[?#].*$/, '').split('/').pop();
  if (abs && at < 0) { return src.startsWith('//') ? 'https:' + src : src; }
  const file = importFile(b, name), site = $('import-url').value.trim().replace(/\/+$/, '');
  if (file) {
    if (sent.has(name)) { return sent.get(name); }
    try { const url = await importUpload(file); sent.set(name, url); sum.uploaded++; return url; } catch (e) { /* 아래 주소로 넘어가요 */ }
  }
  if (/^https:\/\//i.test(site)) { return site + '/' + (at >= 0 ? src.slice(at).replace(/^\//, '') : src.includes('/') ? src.replace(/^[./]+/, '') : `data/file/${b.bo_table}/${src}`); }
  return abs ? src : '';
}

// 글 하나 → 보낼 항목. 첨부 로그(.txt/.html)는 본문이 비어 있으면 본문으로, 이미지는 서버에 올려 썸네일 또는 본문 이미지로.
// ponytail: 다시 실행하면 이미 있는 글의 이미지도 또 올라가요(서버에서 건너뛰기 전에 올리므로). 필요하면 공간 비우기 후 실행.
async function importItem(b, p, t, comments, maps, sum) {
  const { meta, append, core, images: linked, parts } = maps ? G5Map.apply(p, maps) : { meta: {}, append: [], core: null, images: [], parts: 0 };
  const it = { title: p.title, body: p.body, html: p.html, secret: p.secret, hit: p.hit, created: p.created, updated: p.updated, name: p.name,
    comments: comments ? p.comments : [], meta, append };
  if (core) { Object.assign(it, core); }       // 기본 항목 매칭 결과 (제목·본문·작성일·수정일·조회수)
  if (parts > 1) { sum.merged++; }
  const images = [], body = new Set(), sent = new Map();
  for (const src of meta.thumb ? [meta.thumb, ...linked] : linked) {
    const url = await importImage(b, src, sum, sent);
    if (!url) { sum.noimage.push({ wr_id: p.id, src }); }
    if (src === meta.thumb) { if (url) { meta.thumb = url; } else { delete meta.thumb; } } else if (url) { body.add(url); }
  }
  for (const f of p.files) {
    if (sent.has(f.file)) { continue; }       // 이미지 서브 표와 첨부 표에 같이 적힌 파일
    const file = importFile(b, f.file);
    if (!file) { sum.missing.push(f); continue; }
    if (TEXT_EXT.test(f.source) && !importSnip(it.body) && t.type === 'board') {
      const text = G5Parse.decode(await file.arrayBuffer()).text;
      it.body = /^\s*</.test(text) ? text :     // ccfolia 등 HTML 로그는 < 로 시작, 그 외는 일반 텍스트로 보여요
 `<pre style="white-space:pre-wrap">${importEsc(text)}</pre>`;
      it.as_html = true; sum.logs++;
    } else if (IMAGE_EXT.test(f.source)) {
      try { images.push(await importUpload(file)); sum.uploaded++; } catch (e) { sum.failed.push({ ...f, why: e.message }); }
    } else { sum.unsupported.push(f); }
  }
  for (const url of images) {
    if (t.skin !== 'default' && !meta.thumb) { meta.thumb = url; } else { body.add(url); }
  }
  for (const url of body) {
    if (!it.html && !it.as_html) { it.body = importEsc(it.body).replace(/\r?\n/g, '<br>'); it.html = true; }
    it.body += `<p><img src="${importEsc(url)}" alt=""></p>`;
  }
  // HTML 글로 넣는 경우: TRPG의 큰 본문, 다른 스킨에서는 서버의 2MB 제한에 잘리거나 <style> 등 일반 글로는 지워지는 태그가 있을 때.
  const styled = it.html && /<(?:!doctype|html|head|meta|style|script|link)\b/i.test(it.body);
  if (t.type === 'board' && !it.as_html && (t.skin === 'trpg' ? it.body.length > IMPORT_CHUNK : styled || importBytes(it.body) > 2 * 1024 * 1024)) {
    const site = $('import-url').value.trim().replace(/\/+$/, '');      // 일반 글은 서버가 하는 이미지 주소 바꾸기를 여기서 해요
    if (it.html && /^https:\/\//i.test(site)) { it.body = it.body.replace(/(<img\b[^>]*?\bsrc\s*=\s*["'])(?!data:)(?:[^"'>]*?\/)?data\/(?=[^"'>]*["'])/gi, (_, a) => `${a}${site}/data/`); }
    if (!it.html) { it.body = G5Map.textToHtml(it.body); }
    it.as_html = true;
    if (t.skin !== 'trpg') { sum.converted++; }
  }
  return it;
}

function importSplit(s) {           // 서로게이트 쌍을 자르지 않게 나눠요
  const out = [];
  for (let i = 0; i < s.length;) {
    let end = Math.min(s.length, i + IMPORT_CHUNK);
    if (end < s.length && /[\uD800-\uDBFF]/.test(s[end - 1])) { end--; }
    out.push(s.slice(i, end)); i = end;
  }
  return out;
}

async function importSend(b, boardId, t, comments, url, maps) {
  const sum = { added: 0, skipped: 0, comments: 0, cut: 0, images: 0, dropped: 0, passwords: 0, locked: 0, merged: 0, converted: 0, logs: 0, uploaded: 0, big: 0, missing: [], noimage: [], failed: [], unsupported: [] };
  let batch = [], rests = [], size = 0, done = 0;
  const flush = async () => {
    if (!batch.length) { return; }
    const r = (await api('import_batch', { board_id: boardId, old_url: url, items: batch })).data;
    for (const key of ['added', 'skipped', 'comments', 'cut', 'images', 'dropped']) { sum[key] += r[key]; }
    for (const [k, pieces] of rests.entries()) {
      if (!pieces.length || !r.ids[k]) { continue; }
      for (const chunk of pieces) { await api('import_append', { board_id: boardId, id: r.ids[k], chunk }); }
      sum.big++;
    }
    done += batch.length; batch = []; rests = []; size = 0;
    notice(`${b.subject}: ${done} / ${b.posts.length}`);
  };
  for (const p of b.posts) {
    const it = await importItem(b, p, t, comments, maps, sum);
    let pieces = [];
    if (it.as_html && it.body.length > IMPORT_CHUNK) {
      // 서버는 첫 조각 바로 뒤에 붙임 항목을 넣으므로, 나눠 보낼 때는 여기서 본문 맨 끝에 붙여요.
      if (it.append.length) { it.body += '<hr>' + it.append.map(a => `<p><strong>${importEsc(a.label)}</strong> ${G5Map.textToHtml(a.value)}</p>`).join(''); it.append = []; }
      pieces = importSplit(it.body); it.body = pieces.shift();
    }
    const bytes = importBytes(JSON.stringify(it));
    if (it.meta.password) { sum.passwords++; } else if (it.secret) { sum.locked++; }
    if (size + bytes > IMPORT_BYTES || (it.meta.password && batch.length >= 50)) { await flush(); }      // 비밀번호는 서버에서 하나씩 암호화하느라 오래 걸려서 적게 묶어요
    batch.push(it); rests.push(pieces); size += bytes;
  }
  await flush();
  return sum;
}

// 일정표(아보카도 다이어리) 행 → 일정. 컬럼 이름이 변형마다 달라 자리로 읽어요: 9 시작일('todo'면 할일) · 10 종료일(할일은 날짜) · 11 제목 · 12 색.
// 색이 없는 행은 일기 글이고 날짜가 아닌 행은 설정이라 일정이 아니에요.
function importCalendarItems(b) {
  const col = name => b.cols.indexOf(name), T = col('wr_time'), Y = col('wr_type'), C = col('wr_content'), K = col('wr_content_detail'), D = col('is_deco');
  if (T < 0 || Y < 0 || C < 0) { throw new Error('일정표 컬럼(wr_time·wr_type·wr_content)을 찾지 못했어요. 이 표의 CREATE TABLE이 덤프에 있어야 해요.'); }
  const items = [], sum = { diary: 0, other: 0, nodate: 0 };
  for (const { cells: c } of b.posts) {
    // 옛 diary API(todos.php)와 같은 규칙: wr_type이 month·week·nodate이고 is_deco가 0인 행만, 날짜는 wr_time 하나예요.
    // 고칠 때 바뀌는 건 wr_time뿐이라(wr_subject의 처음 날짜는 그대로) 기간처럼 보이는 행도 모두 wr_time 하루짜리가 맞아요.
    if (D >= 0 && c[D] !== '0') { sum.other++; continue; }
    if (c[Y] === 'nodate') { sum.nodate++; continue; }
    if (c[Y] !== 'month' && c[Y] !== 'week') { c[Y] === 'day' ? sum.diary++ : sum.other++; continue; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(c[T])) { sum.other++; continue; }
    items.push({ title: c[C], start_date: c[T], end_date: c[T], color: /^#[0-9a-f]{6}$/i.test(c[K]) ? c[K] : '', rec: c.find(v => /^REC_/.test(v)) || '' });
  }
  const merged = importCalendarRepeat(items);
  return { items: merged.map(({ rec, ...it }) => it), repeats: merged.filter(x => x.frequency).length, ...sum };
}

// 같은 반복 묶음(REC_…)에서 7의 배수 일 간격으로 이어진 3개 이상은 주간 반복 하나로 합쳐요.
// 중간에 빠진 주(지운 회차)는 반복에서 취소한 날짜(skip_dates)로 넣어서, 흑백 취소 표시로 남아요.
function importCalendarRepeat(rows) {
  const groups = new Map(), out = [], DAY = 864e5, at = d => Date.parse(d + 'T00:00:00Z'), fmt = ms => new Date(ms).toISOString().slice(0, 10);
  for (const it of rows) {
    if (!it.rec || it.start_date !== it.end_date) { out.push(it); continue; }
    const key = [it.rec, it.title, it.color].join('|');
    if (!groups.has(key)) { groups.set(key, []); }
    groups.get(key).push(it);
  }
  for (const list of groups.values()) {
    list.sort((a, b) => at(a.start_date) - at(b.start_date));
    for (let i = 0, j; i < list.length; i = j + 1) {
      for (j = i; j + 1 < list.length && (at(list[j + 1].start_date) - at(list[j].start_date)) % (7 * DAY) === 0 && list[j + 1].start_date !== list[j].start_date; j++);
      if (j - i < 2) { out.push(...list.slice(i, j + 1)); continue; }
      const have = new Set(list.slice(i, j + 1).map(x => x.start_date)), skip = [];
      for (let t = at(list[i].start_date); t <= at(list[j].start_date); t += 7 * DAY) { if (!have.has(fmt(t))) { skip.push(fmt(t)); } }
      out.push({ ...list[i], frequency: 'week', until_date: list[j].start_date, skip_dates: skip });
    }
  }
  return out;
}

async function importCalendar(b, boardId) {
  const { items, diary, other, repeats } = importCalendarItems(b), sum = { added: 0, skipped: 0, dropped: 0, diary, other, repeats };
  for (let i = 0; i < items.length; i += 500) {
    const r = (await api('import_calendar', { board_id: boardId, items: items.slice(i, i + 500) })).data;
    for (const key of ['added', 'skipped', 'dropped']) { sum[key] += r[key]; }
    notice(`${b.subject}: ${Math.min(i + 500, items.length)} / ${items.length}`);
  }
  return sum;
}

function importCalendarLines(b, target, sum) {
  const out = [`[${b.subject} (${b.bo_table}) → ${target}]`, `  일정 추가 ${sum.added} · 이미 있어 건너뜀 ${sum.skipped}`];
  if (sum.diary) { out.push(`  일기 글 ${sum.diary}개는 일정이 아니라 옮기지 않았어요.`); }
  if (sum.nodate) { out.push(`  날짜 없는 할일 ${sum.nodate}개는 캘린더에 둘 곳이 없어 옮기지 않았어요.`); }
  if (sum.other) { out.push(`  설정·장식 등 일정이 아닌 행 ${sum.other}개는 옮기지 않았어요.`); }
  if (sum.dropped) { out.push(`  제목이나 날짜가 비어 버린 일정 ${sum.dropped}개.`); }
  out.push(`  주간 반복으로 합쳐진 일정 ${sum.repeats}개 (7일 간격으로 이어진 3회 이상). 중간에 빠진 주는 「취소된 일정」으로 표시돼요. 시간은 원본에 없어 모두 종일이에요.`);
  return out;
}

function importLines(b, target, sum, comments, maps) {
  const out = [`[${b.subject} (${b.bo_table}) → ${target}]`, `  추가 ${sum.added} · 이미 있어 건너뜀 ${sum.skipped} · 댓글 ${sum.comments}`];
  const replies = b.posts.filter(p => p.reply).length;
  if (maps) {
    const skin = Object.keys(G5Map.FIELDS).find(x => x !== 'board' && maps.some(m => G5Map.FIELDS[x].some(([key]) => key === m.to || key === m.left || key === m.right))) || 'board';
    const used = maps.filter(m => m.to !== 'ignore' && !(m.base && m.to === m.key)).map(m => `${m.key}→${m.to === 'split' ? `${m.sep || '@'} 앞 ${importTargetName(skin, m.left)} / ${m.sep || '@'} 뒤 ${importTargetName(skin, m.right)}` : importTargetName(skin, m.to)}`), skipped = maps.filter(m => m.to === 'ignore' && !m.optional).map(m => m.key);
    if (used.length) { out.push(`  필드 매칭: ${used.join(', ')}`); }
    if (skipped.length) { out.push(`  무시한 필드: ${skipped.join(', ')}`); }
  } else if (b.extras.length) { out.push(`  여분 필드 ${b.extras.join(', ')}는 옮기지 않았어요 (방명록·여분 필드 없는 대상).`); }
  if (sum.dropped) { out.push(`  형식이 맞지 않아 버린 필드 값 ${sum.dropped}개 (날짜·주소 형식 확인).`); }
  if (!comments && b.comments) { out.push(`  댓글 ${b.comments}개는 고르지 않아서 옮기지 않았어요.`); }
  if (replies) { out.push(`  답글 ${replies}개는 일반 글로 들어갔어요 (답글 묶음 구조는 없어요).`); }
  if (sum.passwords) { out.push(`  글 비밀번호를 넣은 글 ${sum.passwords}개 (이미 있어 건너뛴 글은 바뀌지 않아요).`); }
  if (sum.locked) { out.push(`  비밀번호 없는 비밀글 ${sum.locked}개는 관리자만 볼 수 있어요.`); }
  if (sum.cut) { out.push(`  글자 수 제한으로 잘린 항목 ${sum.cut}개 (제목 200자 · 닉네임 20자 · 댓글 300자. 방명록 300자 넘는 부분은 접은 글로 옮겨 후세터 스킨에서 보여요).`); }
  if (sum.images) { out.push(`  본문 이미지 ${sum.images}개가 빠졌어요 (https가 아닌 주소이거나 이전 사이트 주소를 넣지 않음).`); }
  if (sum.logs) { out.push(`  첨부 로그 ${sum.logs}개를 본문으로 넣었어요.`); }
  if (sum.merged) { out.push(`  나뉜 본문을 하나로 합친 글 ${sum.merged}개.`); }
  if (sum.big) { out.push(`  큰 본문 ${sum.big}개는 나눠 보냈어요. 2MB가 넘는 글은 에디터에서 다시 저장하면 2MB 제한에 걸려요.`); }
  if (sum.converted) { out.push(`  꾸밈(<style> 등)이 있거나 2MB가 넘어 HTML 글로 넣은 글 ${sum.converted}개.`); }
  if (sum.uploaded) { out.push(`  첨부 이미지 ${sum.uploaded}개를 올렸어요 (썸네일 또는 본문 이미지).`); }
  const list = (title, files, why) => { if (files.length) { out.push(`  ${title} ${files.length}개:`); for (const f of files) { out.push(`    - 원래 글 #${f.wr_id}: ${f.source} (data/file/${b.bo_table}/${f.file})${why ? ' · ' + why(f) : ''}`); } } };
  list('폴더에서 못 찾은 첨부', sum.missing);
  if (sum.noimage.length) { out.push(`  연결하지 못한 이미지 ${sum.noimage.length}개 (「첨부파일 폴더」를 고르거나 「이전 사이트 주소」를 적으면 연결돼요):`, ...sum.noimage.map(x => `    - 원래 글 #${x.wr_id}: ${x.src}`)); }
  list('올리지 못한 첨부', sum.failed, f => f.why);
  list('옮기지 않는 형식의 첨부 (직접 올려 주세요)', sum.unsupported);
  for (const p of b.posts.filter(x => x.files.some(f => TEXT_EXT.test(f.source))).filter(x => importSnip(x.body))) { out.push(`  본문이 이미 있어 로그 첨부를 넣지 않은 글: #${p.id} ${p.title}`); }
  return out;
}

$('import-run').onclick = () => importRun();
// only: 게시판 하나만 가져올 때 그 번호
const importRun = only => run(async () => {
  const url = $('import-url').value.trim(), list = $('import-boards');
  const jobs = [...list.querySelectorAll('select[data-k]')].map(s => ({ k: +s.dataset.k, b: imp.data.boards[+s.dataset.k], t: importTarget(s.value),
    comments: list.querySelector(`.import-comments[data-k="${s.dataset.k}"]`).checked, sel: s })).filter(j => j.t && (only === undefined || j.k === only));
  if (!jobs.length) { notice('가져올 게시판을 하나 이상 골라 주세요.', true); return; }
  const missing = jobs.reduce((n, j) => n + importFileNames(j.b).filter(x => !importFile(j.b, x)).length, 0);
  if (!confirm(`게시판 ${jobs.length}개를 가져올까요? 새 공간은 비활성으로 만들어져요.` + (missing ? `\n폴더에서 찾지 못한 첨부 ${missing}개는 빠져요.` : ''))) { return; }
  const lines = [`그누보드 가져오기 결과 · ${new Date().toLocaleString()} · ${imp.file}`, ''];
  const taken = new Set(model.boards.map(s => s.slug));
  let made = 0;
  $('import-run').disabled = true; list.querySelectorAll('button').forEach(x => { x.dataset.was = x.disabled ? '1' : ''; x.disabled = true; });
  try {
    for (const j of jobs) {
      try {
        const id = j.t.isNew ? await importCreate(j.b, j.t, taken) : j.t.id;
        if (j.t.isNew) {             // 다시 누르면 새로 또 만들지 않고 방금 만든 곳에 이어서 넣어요
          made++;
          j.sel.append(new Option(`방금 만든 ${TYPE_NAMES[j.t.type]}: ${j.b.subject}`, 'id:' + id)); j.sel.value = 'id:' + id;
        }
        const name = `${TYPE_NAMES[j.t.type]}${j.t.type === 'board' ? ` · ${SKIN_NAMES[j.t.skin]}` : ''} ${j.t.isNew ? '(새로 만듦 · 비활성)' : `「${j.t.title}」`}`;
        if (j.t.type === 'calendar') { lines.push(...importCalendarLines(j.b, name, await importCalendar(j.b, id)), ''); continue; }
        const sum = await importSend(j.b, id, j.t, j.comments, url, imp.maps[j.k]);
        lines.push(...importLines(j.b, name, sum, j.comments, imp.maps[j.k]), '');
      } catch (e) {
        lines.push(`[${j.b.subject} (${j.b.bo_table})] 실패: ${e.message}`, '  이 게시판부터는 멈췄어요. 원인을 고친 뒤 다시 실행하면 이미 들어간 글은 건너뛰어요.', '');
        break;
      }
    }
  } finally {
    $('import-run').disabled = false; list.querySelectorAll('button').forEach(x => { x.disabled = x.dataset.was === '1'; });
    if (made) { await refresh(); importClearList(); }
  }
  lines.push('공통 안내',
    '  - 댓글의 원래 비밀번호는 옮길 수 없어서, 가져온 댓글은 관리자만 삭제할 수 있어요.',
    '  - 회원 정보·비밀번호·IP·이메일은 옮기지 않았어요.',
    '  - 새로 만든 공간은 비활성이에요. 게시판·방명록 관리에서 확인 후 공개하고, 메뉴 관리에서 연결해 주세요.',
    '  - 매칭을 바꿔 다시 넣으려면 관리 메뉴의 「공간 비우기」로 비운 뒤 다시 실행하세요.');
  if (imp.data.unknown.length) { lines.push('  - 가져오지 않은 표: ' + imp.data.unknown.map(t => `${t.name} (${t.count}행)`).join(', ')); }
  imp.report = lines.join('\n');
  $('import-report').textContent = imp.report;
  $('import-result').hidden = false;
  notice('가져오기를 마쳤어요. 결과를 확인해 주세요.');
});

$('import-download').onclick = () => {
  const a = node('a');
  a.href = URL.createObjectURL(new Blob([imp.report], { type: 'text/plain;charset=utf-8' }));
  a.download = 'import-report.txt'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

// 공간 비우기(초기화): 글·방명록·댓글만 지우고 공간 설정은 남겨요. 주소를 그대로 입력해야 실행돼요.
function importClearList() {
  const sel = $('clear-board'), old = sel.value;
  sel.replaceChildren(...model.boards.filter(s => s.type === 'board' || s.type === 'guestbook' || s.type === 'calendar').map(s => new Option(`${s.title} (${s.slug})${+s.enabled ? '' : ' · 비활성'}`, s.id)));
  if ([...sel.options].some(o => o.value === old)) { sel.value = old; }
}
$('clear-form').onsubmit = e => {
  e.preventDefault();
  run(async () => {
    const s = model.boards.find(x => String(x.id) === $('clear-board').value);
    if (!s) { return; }
    if ($('clear-confirm').value !== s.slug) { notice(`확인 칸에 공간 주소 “${s.slug}”를 그대로 입력해 주세요.`, true); return; }
    if (!confirm(`“${s.title}”의 ${s.type === 'calendar' ? '일정을' : '글·방명록·댓글을'} 모두 지울까요? 되돌릴 수 없어요.`)) { return; }
    const r = (await api('board_clear', { id: s.id, confirm: $('clear-confirm').value })).data;
    $('clear-confirm').value = '';
    notice(s.type === 'calendar' ? `비웠어요. 일정 ${r.events}개를 지웠어요.` : `비웠어요. 글 ${r.posts}개 · 방명록 ${r.guestbook}개를 지웠어요.`);
  });
};
