'use strict';
// 관리자 > 이모티콘 관리: 이미지를 올려 이름(@{이름})을 붙여 두면, 글·댓글·방명록에서 그 글자가 이미지로 바뀌어요.
(() => {
  const form = $('emoticon-form'), list = $('emoticon-list'), sizeForm = $('emoticon-size-form');
  const MAX = 2 * 1024 * 1024, TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
  const DEFAULT_SIZE = 100, MIN_SIZE = 16, MAX_SIZE = 320;
  let items = [];

  function clampSize(n) {
    const v = parseInt(n, 10);
    return Number.isFinite(v) ? Math.max(MIN_SIZE, Math.min(MAX_SIZE, v)) : DEFAULT_SIZE;
  }

  function renderSizePreview() {
    if (!sizeForm) return;
    const w = clampSize(sizeForm.elements.width.value);
    const h = clampSize(sizeForm.elements.height.value);
    const box = $('emoticon-size-box'), img = $('emoticon-size-img'), lbl = $('emoticon-size-label');
    if (box) { box.style.width = w + 'px'; box.style.height = h + 'px'; }
    const sample = items.find(i => i.enabled) || items[0];
    if (img && lbl) {
      if (sample) {
        img.src = sample.url; img.alt = sample.label || sample.code; img.hidden = false; lbl.hidden = true;
      } else {
        img.hidden = true; lbl.textContent = w + ' × ' + h; lbl.hidden = false;
      }
    }
    sizeForm.querySelectorAll('[data-esize]').forEach(btn => {
      const s = parseInt(btn.dataset.esize, 10);
      btn.setAttribute('aria-pressed', String(w === s && h === s));
    });
  }

  async function post(fd) {
    const res = await fetch('../api/index.php?r=emoticon_save', { method: 'POST', credentials: 'same-origin', headers: { 'X-CSRF-Token': csrf }, body: fd });
    let out; try { out = await res.json(); } catch { throw new Error('서버 응답을 확인할 수 없어요. 새로고침해 주세요.'); }
    if (!out.success) throw new Error(out.error);
    return out;
  }

  function reset() {
    form.reset(); form.elements.id.value = '';
    $('emoticon-submit').textContent = '추가'; $('emoticon-cancel').hidden = true;
    $('emoticon-image-hint').textContent = '새로 만들 때는 꼭 선택해 주세요.'; $('emoticon-token').textContent = '@{이름}';
  }

  function edit(item) {
    form.elements.id.value = item.id; form.elements.code.value = item.code; form.elements.label.value = item.label;
    form.elements.enabled.checked = item.enabled; form.elements.image.value = '';
    $('emoticon-submit').textContent = '수정 저장'; $('emoticon-cancel').hidden = false;
    $('emoticon-image-hint').textContent = '이미지를 바꾸지 않으려면 비워 두세요.';
    $('emoticon-token').textContent = '@{' + item.code + '}';
    form.scrollIntoView({ block: 'nearest' }); form.elements.code.focus();
  }

  function draw() {
    if (!items.length) { list.replaceChildren(node('p', '아직 등록한 이모티콘이 없어요.', 'hint')); return; }
    list.replaceChildren(...items.map(item => {
      const row = record('@{' + item.code + '}' + (item.enabled ? '' : ' (사용 안 함)'), item.label && item.label !== item.code ? item.label : '글에 이 글자를 적으면 이미지로 바뀌어요.', [
        action('복사', async () => { try { await navigator.clipboard.writeText('@{' + item.code + '}'); notice('복사했어요: @{' + item.code + '}'); } catch { notice('복사하지 못했어요. 직접 입력해 주세요.', true); } }),
        action('수정', () => edit(item)),
        action('삭제', async () => {
          if (!confirm('"' + item.code + '" 이모티콘을 삭제할까요? 이미 쓴 글에는 @{' + item.code + '} 글자가 그대로 보여요.')) return;
          await api('emoticon_delete', { id: item.id }); await load(); notice('이모티콘을 삭제했어요.');
        })
      ]);
      const img = node('img'); img.src = item.url; img.alt = item.label || item.code; img.loading = 'lazy';
      img.style.cssText = 'width:52px;height:52px;object-fit:contain;margin-right:14px;background:#f1f5fc;border:1px solid var(--line,#d5e0f1)';
      row.style.display = 'flex'; row.style.alignItems = 'center'; row.prepend(img);
      row.lastElementChild.style.marginLeft = 'auto';
      return row;
    }));
  }

  async function load() {
    const out = await api('emoticons', undefined, '&all=1');
    items = out.data;
    const size = out.meta?.size || { width: DEFAULT_SIZE, height: DEFAULT_SIZE };
    if (sizeForm) {
      sizeForm.elements.width.value = clampSize(size.width);
      sizeForm.elements.height.value = clampSize(size.height);
    }
    draw();
    renderSizePreview();
  }
  window.loadEmoticons = load;

  if (sizeForm) {
    sizeForm.elements.width.addEventListener('input', renderSizePreview);
    sizeForm.elements.height.addEventListener('input', renderSizePreview);
    sizeForm.querySelectorAll('[data-esize]').forEach(btn => btn.addEventListener('click', () => {
      const s = clampSize(btn.dataset.esize);
      sizeForm.elements.width.value = s; sizeForm.elements.height.value = s;
      renderSizePreview();
    }));
    $('emoticon-size-reset').onclick = () => {
      sizeForm.elements.width.value = DEFAULT_SIZE;
      sizeForm.elements.height.value = DEFAULT_SIZE;
      renderSizePreview();
    };
    sizeForm.onsubmit = e => {
      e.preventDefault();
      run(async () => {
        const w = parseInt(sizeForm.elements.width.value, 10);
        const h = parseInt(sizeForm.elements.height.value, 10);
        if (!Number.isInteger(w) || !Number.isInteger(h) || w < MIN_SIZE || w > MAX_SIZE || h < MIN_SIZE || h > MAX_SIZE) {
          throw new Error('이모티콘 크기는 가로·세로 ' + MIN_SIZE + '~' + MAX_SIZE + 'px 사이 숫자로 입력해 주세요.');
        }
        const saved = (await api('emoticon_settings_save', { width: w, height: h })).data;
        sizeForm.elements.width.value = saved.width;
        sizeForm.elements.height.value = saved.height;
        renderSizePreview();
        notice('이모티콘 표시 크기를 저장했어요 (' + saved.width + '×' + saved.height + 'px).');
      });
    };
  }

  form.elements.code.addEventListener('input', e => { $('emoticon-token').textContent = '@{' + (e.target.value.trim() || '이름') + '}'; });
  $('emoticon-cancel').onclick = reset;
  form.onsubmit = e => {
    e.preventDefault();
    run(async () => {
      const f = form.elements, file = f.image.files[0];
      if (file && (!TYPES.includes(file.type) || file.size > MAX)) throw new Error('JPG, PNG, GIF, WEBP 이미지를 2MB 이하로 선택해 주세요.');
      if (!f.id.value && !file) throw new Error('이모티콘 이미지를 선택해 주세요.');
      const fd = new FormData();
      fd.append('id', f.id.value || '0'); fd.append('code', f.code.value.trim()); fd.append('label', f.label.value.trim());
      fd.append('enabled', f.enabled.checked ? '1' : '0');
      if (file) fd.append('image', file, file.name);
      const editing = !!f.id.value;
      await post(fd); reset(); await load(); notice(editing ? '이모티콘을 수정했어요.' : '이모티콘을 추가했어요.');
    });
  };
})();
