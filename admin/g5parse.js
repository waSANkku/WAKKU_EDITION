'use strict';
// 그누보드5(아보카도 에디션 포함) SQL 덤프 읽기. SQL은 실행하지 않고 CREATE TABLE의 컬럼 순서와 INSERT 행만 뽑아요.
// mysqldump · phpMyAdmin 형식(백슬래시 이스케이프, 여러 행 INSERT, /*! */ 주석)을 기준으로 해요.
const G5Parse = (() => {
  const ESC = { '0': '\0', n: '\n', r: '\r', t: '\t', b: '\b', Z: '\x1a', '%': '\\%', _: '\\_' };
  const LEAD = /^(?:\s+|--[^\n]*(?:\n|$)|#[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)+/;
  const NAME = '(?:[`"]?[^`"\\s.(]+[`"]?\\.)?[`"]?([^`"\\s(]+)[`"]?';
  const CREATE = new RegExp('^CREATE\\s+TABLE\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?' + NAME + '\\s*\\(', 'i');
  const INSERT = new RegExp('^(?:INSERT|REPLACE)\\s+(?:(?:LOW_PRIORITY|DELAYED|HIGH_PRIORITY|IGNORE)\\s+)*INTO\\s+' + NAME + '\\s*(?:\\(([^)]*)\\))?\\s*VALUES\\s*', 'i');

  function quoteEnd(s, i) {            // 따옴표 위치 i에서 시작한 문자열이 끝난 다음 위치
    const q = s[i];
    for (let j = i + 1; j < s.length; j++) {
      const c = s[j];
      if (c === '\\' && q !== '`') { j++; continue; }
      if (c === q) { if (s[j + 1] === q) { j++; continue; } return j + 1; }
    }
    return s.length;
  }

  function* statements(text) {         // 문자열·주석 안의 ;는 문장 끝으로 보지 않아요
    const special = /['"`;#]|--[ \t\r\n]|\/\*/g;
    let start = 0, m;
    while ((m = special.exec(text))) {
      const t = m[0], i = m.index;
      if (t === ';') { yield text.slice(start, i).replace(LEAD, ''); start = i + 1; continue; }
      let end;
      if (t === '/*') { end = text.indexOf('*/', i + 2); end = end < 0 ? text.length : end + 2; }
      else if (t === '#' || t[0] === '-') { end = text.indexOf('\n', i); end = end < 0 ? text.length : end + 1; }
      else { end = quoteEnd(text, i); }
      special.lastIndex = end;
    }
    const rest = text.slice(start).replace(LEAD, '');
    if (rest) { yield rest; }
  }

  function createCols(sql) {
    const h = CREATE.exec(sql);
    if (!h) { return null; }
    // 괄호·따옴표 밖의 쉼표로 정의를 나눠요 (한 줄에 여러 컬럼이 있어도, set('a','b') 같은 타입이 있어도 안전).
    const s = sql.slice(h[0].length), parts = [];
    let depth = 0, start = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === "'" || c === '"' || c === '`') { i = quoteEnd(s, i) - 1; }
      else if (c === '(') { depth++; }
      else if (c === ')') { if (!depth) { parts.push(s.slice(start, i)); break; } depth--; }
      else if (c === ',' && !depth) { parts.push(s.slice(start, i)); start = i + 1; }
    }
    const cols = parts.map(p => /^\s*[`"]([^`"]+)[`"]\s+\w/.exec(p)).filter(Boolean).map(x => x[1]);
    return { name: h[1], cols };
  }

  function insertRows(sql) {
    const h = INSERT.exec(sql);
    if (!h) { return null; }
    const s = sql;
    let i = h[0].length;
    const ws = () => { while (i < s.length && /\s/.test(s[i])) { i++; } };
    const str = () => {
      const q = s[i];
      let out = '', k = i + 1;
      for (let j = k; j < s.length; j++) {
        const c = s[j];
        if (c === '\\') { out += s.slice(k, j); const n = s[j + 1]; out += ESC[n] !== undefined ? ESC[n] : n; j++; k = j + 1; }
        else if (c === q) {
          if (s[j + 1] === q) { out += s.slice(k, j) + q; j++; k = j + 1; }
          else { i = j + 1; return out + s.slice(k, j); }
        }
      }
      throw new Error('닫히지 않은 문자열이 있어요.');
    };
    const value = () => {
      ws();
      if (s[i] === '_' && /^_\w+\s*'/.test(s.slice(i, i + 24))) { i = s.indexOf("'", i); }   // _binary '...', _utf8mb4 '...'
      if (s[i] === "'" || s[i] === '"') { return str(); }
      const m = /^[^,)\s]+/.exec(s.slice(i, i + 4096));
      if (!m) { throw new Error('값을 읽을 수 없어요.'); }
      i += m[0].length;
      return /^null$/i.test(m[0]) ? null : m[0];
    };
    const rows = [];
    for (;;) {
      ws();
      if (s[i] !== '(') { throw new Error('INSERT 형식이 올바르지 않아요.'); }
      i++;
      const row = [];
      for (;;) {
        row.push(value()); ws();
        if (s[i] === ',') { i++; continue; }
        if (s[i] === ')') { i++; break; }
        throw new Error('INSERT 값 구분이 올바르지 않아요.');
      }
      rows.push(row); ws();
      if (s[i] === ',') { i++; continue; }
      break;
    }
    const cols = h[2] ? h[2].split(',').map(c => c.trim().replace(/^[`"]|[`"]$/g, '')) : null;
    return { name: h[1], cols, rows };
  }

  // 표: { 이름: { cols, count, rows } }. 게시판 관련 표(bo_table · wr_is_comment 컬럼)만 행을 보관하고, 나머지는 개수만 세요.
  function parse(text) {
    const tables = {};
    const table = n => (tables[n] = tables[n] || { cols: [], count: 0, rows: null });
    for (const sql of statements(text)) {
      const head = sql.slice(0, 7).toUpperCase();
      if (head.startsWith('CREATE')) {
        const c = createCols(sql);
        if (c) { table(c.name).cols = c.cols; }
      } else if (head.startsWith('INSERT') || head.startsWith('REPLACE')) {
        const ins = insertRows(sql);
        if (!ins) { continue; }
        const t = table(ins.name), cols = ins.cols || t.cols;
        if (!t.cols.length) { t.cols = cols; }
        t.count += ins.rows.length;
        if (!cols.includes('bo_table') && !cols.includes('wr_is_comment')) { continue; }
        t.rows = t.rows || [];
        for (const r of ins.rows) { const o = {}; cols.forEach((c, k) => { o[c] = r[k]; }); t.rows.push(o); }
      }
    }
    return tables;
  }

  const EXTRA = ['ca_name', 'wr_1', 'wr_2', 'wr_3', 'wr_4', 'wr_5', 'wr_6', 'wr_7', 'wr_8', 'wr_9', 'wr_10'];
  const STANDARD = new Set(['wr_id', 'wr_num', 'wr_reply', 'wr_parent', 'wr_is_comment', 'wr_comment', 'wr_comment_reply', 'wr_option', 'wr_subject', 'wr_content',
    'wr_hit', 'wr_good', 'wr_nogood', 'mb_id', 'wr_password', 'wr_name', 'wr_email', 'wr_homepage', 'wr_datetime', 'wr_file', 'wr_last', 'wr_ip',
    'wr_facebook_user', 'wr_twitter_user', 'wr_link1_hit', 'wr_link2_hit']);
  const opt = (r, flag) => String(r.wr_option || '').split(',').includes(flag);

  // 원본 게시판별로 글·댓글·첨부를 묶어요. 접두어(g5_ 등)는 bo_subject 컬럼이 있는 표에서 역산해요.
  function analyze(tables) {
    const names = Object.keys(tables);
    const boardT = names.find(n => /board$/.test(n) && tables[n].cols.includes('bo_subject'));
    const writeT = names.filter(n => /write_/.test(n) && tables[n].cols.includes('wr_is_comment'));
    const prefix = boardT ? boardT.slice(0, -5) : writeT.length ? writeT[0].slice(0, writeT[0].indexOf('write_')) : '';
    const fileT = tables[prefix + 'board_file'];
    const meta = {};
    for (const r of (boardT && tables[boardT].rows) || []) { meta[r.bo_table] = r; }
    const used = new Set([boardT, prefix + 'board_file']);
    // 이미지를 서브 표에 따로 둔 에디션(bo_table · wr_id · image_url · image_type · img_use · file_order). 표 이름은 달라질 수 있어서 컬럼으로 찾아요.
    const images = {};                 // 게시판 → 글 번호 → [{ key, url }]
    for (const n of names.filter(x => ['bo_table', 'wr_id', 'image_url'].every(c => tables[x].cols.includes(c)))) {
      used.add(n);
      const rows = (tables[n].rows || []).filter(r => r.image_url), off = r => /^(0|n|no|off|false)$/i.test(String(r.img_use ?? '')), mixed = rows.some(off) && !rows.every(off);
      rows.sort((a, b) => (+a.file_order || 0) - (+b.file_order || 0) || (+a.id || 0) - (+b.id || 0));
      for (const r of rows) {
        const key = ['이미지', r.image_type, mixed && off(r) ? '사용 안 함' : ''].filter(Boolean).join(' · '), bo = images[r.bo_table] = images[r.bo_table] || {};
        (bo[r.wr_id] = bo[r.wr_id] || []).push({ key, url: String(r.image_url).trim() });
      }
    }
    const boards = [];
    for (const name of writeT.filter(n => n.startsWith(prefix + 'write_'))) {
      used.add(name);
      const bo = name.slice((prefix + 'write_').length), m = meta[bo] || {}, rows = tables[name].rows || [];
      const posts = rows.filter(r => String(r.wr_is_comment) === '0').sort((a, b) => a.wr_id - b.wr_id);
      const byParent = {};
      for (const c of rows.filter(r => String(r.wr_is_comment) !== '0').sort((a, b) => a.wr_id - b.wr_id)) {
        (byParent[c.wr_parent] = byParent[c.wr_parent] || []).push(c);
      }
      // 표준 컬럼이 아닌 것(아보카도 전용 wr_time·wr_content_detail 등)도 값이 있으면 원본 필드로 띄워요. 기본은 무시, 매칭은 사용자가 골라요.
      const has = v => v && v !== '0' && !/^0000-00-00/.test(v);
      const extras = EXTRA.filter(k => posts.some(p => p[k])).concat((tables[name].cols || []).filter(k => !STANDARD.has(k) && !EXTRA.includes(k) && posts.some(p => has(p[k]))));
      const pics = images[bo] || {}, picKeys = [...new Set(posts.flatMap(p => (pics[p.wr_id] || []).map(x => x.key)))];
      const picCount = posts.reduce((n, p) => n + (pics[p.wr_id] || []).length, 0), extra = p => Object.fromEntries([
        ...picKeys.map(k => [k, (pics[p.wr_id] || []).filter(x => x.key === k).map(x => x.url).join('\n')]), ...extras.map(k => [k, String(p[k] || '')])]);
      const files = ((fileT && fileT.rows) || []).filter(f => f.bo_table === bo && f.bf_file)
        .map(f => ({ wr_id: f.wr_id, source: f.bf_source || f.bf_file, file: f.bf_file, size: +f.bf_filesize || 0 }));
      boards.push({
        bo_table: bo, subject: m.bo_subject || bo, skin: m.bo_skin || '',
        posts: posts.map(p => ({ id: +p.wr_id, title: p.wr_subject || '', body: p.wr_content || '', html: opt(p, 'html1') || opt(p, 'html2'),
          secret: opt(p, 'secret'), hit: +p.wr_hit || 0, created: p.wr_datetime || '', updated: p.wr_last || '', name: p.wr_name || '',
          reply: !!p.wr_reply, cells: Object.values(p), extra: extra(p),
          files: files.filter(f => String(f.wr_id) === String(p.wr_id)),
          comments: (byParent[p.wr_id] || []).map(c => ({ name: c.wr_name || '', msg: c.wr_content || '', secret: opt(c, 'secret'), created: c.wr_datetime || '' })) })),
        comments: rows.length - posts.length,
        files, extras: [...picKeys, ...extras], images: picCount,
        // 옛 서버 안에 있는 이미지의 파일 이름 (다른 사이트 주소는 폴더에서 찾지 않아요)
        imageFiles: posts.flatMap(p => (pics[p.wr_id] || []).map(x => x.url)).filter(u => !/^(https?:)?\/\//i.test(u) || /\/data\//.test(u)).map(u => u.replace(/[?#].*$/, '').split('/').pop()).filter(Boolean),
        imagesLost: Object.values(pics).flat().length - picCount, cols: tables[name].cols || [],
        guess: /diary|calendar|다이어리|일정/i.test((m.bo_skin || '') + bo) ? 'calendar' : /memo|guest|mmb|chat|방명/i.test((m.bo_skin || '') + bo) ? 'guestbook' : /trpg/i.test((m.bo_skin || '') + bo) ? 'trpg' : /review/i.test((m.bo_skin || '') + bo) ? 'review' : 'board',
      });
    }
    const unknown = names.filter(n => !used.has(n) && tables[n].count).map(n => ({ name: n, count: tables[n].count }));
    return { prefix, boards, unknown };
  }

  // UTF-8이 아니면 예전 그누보드 기본값인 EUC-KR로 다시 읽어요. 본문을 바이트 단위로 잘라 저장한 에디션은 UTF-8인데도
  // 글자가 반쪽씩 섞여 있어서, 두 방식으로 읽어 보고 깨진 글자가 적은 쪽을 골라요.
  function decode(buffer) {
    try { return { text: new TextDecoder('utf-8', { fatal: true }).decode(buffer), encoding: 'UTF-8' }; }
    catch (e) {
      const utf = new TextDecoder('utf-8').decode(buffer), kr = new TextDecoder('euc-kr').decode(buffer);
      const broken = s => { let n = 0; for (let i = -1; (i = s.indexOf('\ufffd', i + 1)) >= 0;) { n++; } return n; };
      return broken(utf) < broken(kr) ? { text: utf, encoding: 'UTF-8' } : { text: kr, encoding: 'EUC-KR' };
    }
  }

  return { statements, insertRows, createCols, parse, analyze, decode };
})();
if (typeof module !== 'undefined') { module.exports = G5Parse; }
