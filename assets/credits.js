'use strict';
// 카피라이트(저작권·커미션) 표기: TRPG·페어 스킨이 같이 써요. 선택 입력이라 비어 있으면 아무것도 나오지 않아요.
// 캐릭터 스킨과 같은 형식이에요. 한 줄에 '무엇 | 작가 | 링크' 하나씩 저장해요.
window.NHCredits = (() => {
  const CSS = `
.nh-credits{margin:24px 0;padding-top:14px;border-top:1px solid var(--line);color:var(--dim);font-size:12.5px;line-height:1.6;text-align:left}
.nh-credits h3{margin:0 0 6px;font-size:11px;font-weight:700;letter-spacing:.12em;color:inherit}
.nh-credits ul{display:flex;flex-wrap:wrap;gap:4px 20px;margin:0;padding:0;list-style:none}
.nh-credits li{display:flex;gap:7px;min-width:0;margin:0;color:var(--ink);overflow-wrap:anywhere}
.nh-credits li>span:first-child:not(:only-child){flex:none;max-width:16em;color:var(--dim)}
.nh-credits a{color:inherit;text-decoration:underline;text-underline-offset:3px}
.nh-credits p{margin:6px 0 0;font-size:11.5px;color:inherit}
.nh-credit-rows{display:grid;gap:8px;margin-bottom:10px}
.nh-credit-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr) minmax(0,2fr) 42px;gap:8px;align-items:stretch}
.nh-credit-row>button{width:100%;min-height:42px;margin:0!important;padding:0!important}
.nh-credit-row>input{min-width:0;margin:0!important}
@media(max-width:640px){.nh-credit-rows{gap:16px}.nh-credit-row{grid-template-columns:minmax(0,1fr) minmax(0,1fr) 42px}.nh-credit-row>[type=url]{grid-column:1/-1;grid-row:2}}`;
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) { if (v != null && v !== false) e.setAttribute(k, v); }
    e.append(...kids.filter(k => k != null));
    return e;
  }
  function style() {
    if (!document.getElementById('nh-credits-css')) document.head.append(el('style', { id: 'nh-credits-css' }, CSS));
  }
  const safeHref = v => { try { const u = new URL(v); return /^https?:$/.test(u.protocol) ? u.href : ''; } catch (e) { return ''; } };
  const parse = raw => String(raw || '').split('\n').map(line => {
    const [label = '', artist = '', url = ''] = line.split('|').map(t => t.trim());
    return { label, artist, url };
  }).filter(c => c.label || c.artist || c.url);
  const format = list => list
    .map(c => [c.label, c.artist, c.url].map(t => String(t || '').replace(/\s*\|\s*/g, '/').trim()))
    .filter(parts => parts.some(Boolean)).map(parts => parts.join(' | ')).join('\n');

  // 표시용 상자. 내용이 없으면 null
  function box(raw) {
    const list = parse(raw);
    if (!list.length) return null;
    style();
    return el('section', { class: 'nh-credits', 'aria-label': '카피라이트' }, el('h3', null, '© COPYRIGHT'),
      el('ul', null, ...list.map(c => {
        const href = safeHref(c.url), name = c.artist || (href ? new URL(href).hostname.replace(/^www\./, '') : c.url);
        return el('li', null, c.label ? el('span', null, c.label) : null,
          name ? (href ? el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, name) : el('span', null, name)) : null);
      })),
      el('p', null, '저작권은 각 작가에게 있어요. 무단 사용과 재배포를 금지해요.'));
  }

  // 입력 줄. opts: { input, remove, add } = 스킨에 맞춘 클래스, examples = [무엇, 작가] 예시
  function field(raw, opts = {}) {
    style();
    const [what, who] = opts.examples || ['그림', '@artist'], rows = el('div', { class: 'nh-credit-rows' });
    const addRow = (c = { label: '', artist: '', url: '' }) => {
      const input = (key, placeholder, attrs) => { const i = el('input', { type: 'text', class: opts.input, 'data-credit': key, placeholder, 'aria-label': placeholder, maxlength: 120, autocomplete: 'off', ...attrs }); i.value = c[key]; return i; };
      const del = el('button', { type: 'button', class: opts.remove, 'aria-label': '카피라이트 줄 삭제', title: '삭제' }, '✕');
      const row = el('div', { class: 'nh-credit-row' }, input('label', `무엇 (예: ${what})`), input('artist', `작가 (예: ${who})`), input('url', '링크 https://… (선택)', { type: 'url', maxlength: 500 }), del);
      del.addEventListener('click', () => { row.remove(); if (!rows.children.length) addRow(); });
      rows.append(row);
      return row;
    };
    const saved = parse(raw);
    if (saved.length) saved.forEach(c => addRow(c)); else addRow();
    const add = el('button', { type: 'button', class: opts.add }, '+ 카피라이트 추가');
    add.addEventListener('click', () => addRow().querySelector('input').focus());
    return {
      el: el('div', { class: 'nh-credit-field' }, rows, add),
      get value() { return format([...rows.children].map(row => Object.fromEntries([...row.querySelectorAll('[data-credit]')].map(i => [i.dataset.credit, i.value])))); }
    };
  }
  return { box, field };
})();
