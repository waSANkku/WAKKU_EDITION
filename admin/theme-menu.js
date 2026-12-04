// 테마 스튜디오 > 메뉴 탭: 관리자 > 메뉴와 같은 API(menu_save · menu_delete)를 써서 상단 메뉴를 바로 고쳐요.
// 메뉴는 테마가 아니라 사이트 전체 설정이라 저장 즉시 실제 사이트에 반영되고, 미리보기는 다시 불러와요.
const MENU = { menus: [], boards: [], pages: [], editing: null, site: {} };
// 메뉴 스타일 프리셋(사이트 설정의 nav 값). 관리자 > 사이트 설정과 같은 목록이에요.
const NAV_PRESETS = [['상단', [['top', '상단 고정 (글자)'], ['top-icon', '상단 고정 (아이콘 + 글자)'], ['top-center', '상단 중앙 정렬 (글자)'], ['top-float', '상단 떠 있는 바 (아이콘 + 글자)']]],
  ['좌·우측', [['side', '좌측 작게 (글자)'], ['side-icon', '좌측 작게 (아이콘만)'], ['side-right', '우측 작게 (글자)']]],
  ['하단', [['bottom', '하단 바 (아이콘 + 글자)'], ['bottom-text', '하단 바 (글자)']]],
  ['절제된 스타일', [['editorial', '에디토리얼 (상단 중앙, 가는 선)'], ['index', '목차 (좌측, 번호 붙은 세로 메뉴)'], ['dock', '플로팅 독 (하단 유리, 아이콘 + 글자)'], ['dock-text', '플로팅 독 (하단 유리, 글자)'], ['drawer', '서랍 (버튼 → 전체 화면 큰 타이포)'], ['command', '팔레트 (Ctrl+K 로 검색해서 이동)']]],
  ['유동형 (버튼을 누르면 펼쳐짐)', [['float', '좌상단 버튼'], ['float-right', '우하단 버튼']]]];
function navPresetRow() {
  const saved = MENU.site.nav || 'top', pick = S.navPreview || saved, sel = el('select');
  for (const [group, opts] of NAV_PRESETS) { const g = el('optgroup', { label: group }); opts.forEach(([v, l]) => g.append(new Option(l, v))); sel.append(g); }
  sel.value = pick;
  sel.onchange = () => { S.navPreview = sel.value === saved ? '' : sel.value; loadFrame(true); menuDraw(); };   // 고르면 미리보기에만 먼저 보여요
  const dirty = pick !== saved;
  return el('div', { className: 'tm-props' }, row('메뉴 스타일', sel),
    hint(dirty ? '미리보는 중이에요. 저장해야 실제 사이트에 반영돼요.' : '지금 사이트에 쓰는 스타일이에요. 다른 걸 고르면 미리보기에서 먼저 볼 수 있어요.'),
    ...(dirty ? [el('div', { className: 'tm-row2' }, btn('이 스타일로 저장', async () => {
      const s = MENU.site; await api('settings_save', { title: s.title, home: s.home, nav: pick, admin_nick: s.admin_nick, favicon: s.favicon || '', cursor: s.cursor || '' });
      S.navPreview = ''; await menuReload(); loadFrame(true); notice('메뉴 스타일을 저장했어요. 실제 사이트에도 바로 반영돼요.');
    }, 'primary'), btn('취소', () => { S.navPreview = ''; loadFrame(true); menuDraw(); }))] : []));
}
const menuTargetName = m => m.target === 'home' ? '메인 화면' : m.target === 'group' ? '묶음 (드롭다운)'
  : MENU.boards.find(b => 'board:' + b.id === m.target)?.title || MENU.pages.find(p => 'page:' + p.slug === m.target)?.title || '삭제된 공간';
async function menuReload() {
  const [site, pages] = await Promise.all([api('manage'), api('pages')]);
  Object.assign(MENU, { menus: site.menus, boards: site.boards, pages: pages.pages || [], site: site.site || {} });
  menuDraw();
}
async function menuSave(m, patch = {}) {   // 저장 후 목록·미리보기 새로 고침
  const v = { ...m, ...patch };
  await api('menu_save', { id: v.id || 0, label: v.label, target: v.target, parent_id: +v.parent_id || 0, position: +v.position || 0, visible: +v.visible ? 1 : 0, icon: v.icon || '' });
  await menuReload(); loadFrame(true);
}
async function menuMove(m, step) {   // 같은 줄(최상위 또는 같은 묶음)끼리 순서를 바꿔 10 단위로 다시 매겨요
  const sibs = MENU.menus.filter(x => +x.parent_id === +m.parent_id), i = sibs.indexOf(m), j = i + step;
  if (j < 0 || j >= sibs.length) return;
  sibs.splice(j, 0, sibs.splice(i, 1)[0]);
  for (const [k, x] of sibs.entries()) if (+x.position !== k * 10) await api('menu_save', { ...x, parent_id: +x.parent_id, position: k * 10, visible: +x.visible ? 1 : 0 });
  await menuReload(); loadFrame(true);
}
function menuForm(m) {
  const f = { id: 0, label: '', target: 'home', parent_id: 0, position: 0, visible: 1, icon: '', ...m };
  const name = el('input', { value: f.label, maxLength: 40 }), icon = el('input', { value: f.icon, maxLength: 60, placeholder: 'fa-solid fa-house' });
  const target = el('select'), parent = el('select'), vis = el('input', { type: 'checkbox', checked: !!+f.visible });
  [['home', '메인 화면'], ['group', '묶음 (드롭다운)'], ...MENU.pages.map(p => ['page:' + p.slug, '페이지: ' + p.title]), ...MENU.boards.map(b => ['board:' + b.id, b.title])]
    .forEach(([v, l]) => target.append(new Option(l, v)));
  parent.append(new Option('최상위', '0'), ...MENU.menus.filter(x => x.target === 'group' && +x.id !== +f.id).map(x => new Option('「' + x.label + '」 안', String(x.id))));
  target.value = f.target; parent.value = String(f.parent_id);
  const sync = () => { parent.disabled = target.value === 'group'; if (parent.disabled) parent.value = '0'; }; target.onchange = sync; sync();
  return el('div', { className: 'tm-props' }, row('이름', name), row('연결', target), row('넣을 곳', parent), row('아이콘', icon),
    el('label', { className: 'tm-check' }, vis, '메뉴 표시'),
    el('div', { className: 'tm-row2' },
      btn('저장', () => { if (!name.value.trim()) throw new Error('메뉴 이름을 적어 주세요.'); MENU.editing = null;
        return menuSave(f, { label: name.value.trim(), target: target.value, parent_id: parent.value, icon: icon.value.trim(), visible: vis.checked ? 1 : 0 }).then(() => notice('메뉴를 저장했어요. 실제 사이트에도 바로 반영돼요.')); }, 'primary'),
      btn('취소', () => { MENU.editing = null; menuDraw(); }),
      ...(f.id ? [btn('삭제', async () => { if (!confirm('이 메뉴를 삭제할까요?')) return; await api('menu_delete', { id: f.id }); MENU.editing = null; await menuReload(); loadFrame(true); notice('메뉴를 삭제했어요.'); }, 'danger')] : [])));
}
function menuDraw() {
  const p = $('pane-menus'); p.replaceChildren(navPresetRow(), h3('상단 메뉴', btn('+ 메뉴 추가', () => { MENU.editing = { id: 0 }; menuDraw(); })),
    hint('메뉴는 테마가 아니라 사이트 전체 설정이에요. 저장하면 테마 “적용”과 상관없이 실제 사이트에 바로 반영돼요.'));
  // 메뉴 색·표시 여부는 테마에 저장돼요(테마 저장·적용 때 같이 반영). 기본 테마는 값을 바꿀 수 없어요.
  p.append(S.draft && !S.builtin ? el('div', { className: 'tm-menu-theme' }, h3('메뉴 모양 (테마)'), hint('여기 색과 표시 여부는 이 테마에 저장돼요. 위쪽 메뉴 스타일·항목과 달리 테마의 “저장·적용”을 눌러야 반영돼요.'), ...UI.menuTheme())
    : hint('기본 테마(SPACE ODDITY · MONO)는 메뉴 색을 바꿀 수 없어요. 복제해서 내 테마로 만들면 바꿀 수 있어요.'));
  if (MENU.editing && !MENU.editing.id) p.append(menuForm({}));
  const rows = [];
  for (const top of MENU.menus.filter(m => !+m.parent_id)) { rows.push([top, 0]); if (top.target === 'group') MENU.menus.filter(c => +c.parent_id === +top.id).forEach(c => rows.push([c, 1])); }
  for (const [m, depth] of rows) {
    const eye = btn(+m.visible ? '●' : '○', () => menuSave(m, { visible: +m.visible ? 0 : 1 })); eye.title = +m.visible ? '숨기기' : '보이기';
    const up = btn('↑', () => menuMove(m, -1)), down = btn('↓', () => menuMove(m, 1));
    const item = el('div', { className: 'tm-item' + (+m.visible ? '' : ' off') }, el('span', { className: 'tm-item-name', textContent: m.label, title: menuTargetName(m) }),
      el('span', { className: 'hint', style: 'margin:0;font-size:11px', textContent: menuTargetName(m) }), up, down, eye, btn('수정', () => { MENU.editing = m; menuDraw(); }));
    if (depth) item.style.marginLeft = '14px';
    p.append(item);
    if (MENU.editing && +MENU.editing.id === +m.id) p.append(menuForm(m));
  }
  if (!rows.length) p.append(el('p', { className: 'tm-empty', textContent: '메뉴가 없어요.' }));
}
const menuTab = document.querySelector('[data-pane="menus"]');
menuTab.onclick = () => { UI.show('menus'); run(menuReload); };
