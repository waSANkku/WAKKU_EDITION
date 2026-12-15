'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const names = ['일','월','화','수','목','금','토'];
  const pad = n => String(n).padStart(2, '0');
  const dateKey = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
  const parseDate = value => new Date(value + 'T12:00:00');
  const today = dateKey(new Date());
  const state = { month: today.slice(0,7), selected: today, events: [], occurrences: [], holidays: {}, palette: [], admin: false, csrf: '', ready: false, edit: null, busy: false, open: false };
  const slug = new URLSearchParams(location.search).get('calendar') || 'calendar';
  const dialog = $('event-dialog');
  let request = 0, returnFocus;
  function node(tag, text, cls) {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  }
  function button(text, fn, cls = 'btn sm') {
    const el = node('button', text, cls); el.type = 'button'; el.addEventListener('click', fn); return el;
  }
  function softenColor(color) {
    const hex = /^#[0-9a-f]{6}$/i.test(color) ? color : '#BFD7FF';
    const channels = [1,3,5].map(i => parseInt(hex.slice(i,i+2),16));
    const gray = channels.reduce((sum, c, i) => sum + c*[.2126,.7152,.0722][i], 0);
    // 색상 구분은 남기고 채도를 낮춘 뒤 흰색을 섞어 부드럽게 표시해요.
    return '#' + channels.map(c => Math.round((gray + (c-gray)*.65)*.72 + 255*.28).toString(16).padStart(2,'0')).join('');
  }
  function paintEvent(el, color) {
    const hex = softenColor(color);
    el.style.backgroundColor = hex;
    const rgb = [1,3,5].map(i => parseInt(hex.slice(i,i+2),16)/255).map(c => c <= .04045 ? c/12.92 : ((c+.055)/1.055)**2.4);
    el.style.color = .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2] > .179 ? '#111111' : '#ffffff';
    // MONO는 막대에 grayscale 필터를 씌워요. 필터는 감마 값끼리 섞어서 밝기가 달라지므로 흑백이 된 배경 기준으로 글자색을 따로 정해요.
    const gray = [1,3,5].map(i => parseInt(hex.slice(i,i+2),16)/255).reduce((sum, c, i) => sum + c*[.2126,.7152,.0722][i], 0);
    const lin = gray <= .04045 ? gray/12.92 : ((gray+.055)/1.055)**2.4;
    el.style.setProperty('--fg-mono', lin > .179 ? '#111111' : '#ffffff');
  }
  function renderPalette() {
    $('color-options').replaceChildren();
    const colorNames = ['하늘','라벤더','라일락','로즈','코랄','피치','바닐라','세이지','민트','아쿠아','블루 그레이'];
    for (const [index,color] of [...state.palette,'custom'].entries()) {
      const label = node('label',null,'color-option');
      const input = document.createElement('input'); input.type = 'radio'; input.name = 'color_choice'; input.value = color;
      input.setAttribute('aria-label', color === 'custom' ? '사용자 지정' : colorNames[index]);
      const swatch = node('span',color === 'custom' ? '직접' : '', 'color-swatch');
      if (color !== 'custom') paintEvent(swatch, color);
      label.append(input,swatch); $('color-options').append(label);
    }
  }
  async function api(route, data, query = '') {
    let response, result;
    try {
      response = await fetch(`../api/index.php?r=${route}&calendar=${encodeURIComponent(slug)}${query}`, {
        method: data === undefined ? 'GET' : 'POST', credentials: 'same-origin',
        headers: data === undefined ? {} : { 'Content-Type': 'application/json', 'X-CSRF-Token': state.csrf },
        body: data === undefined ? undefined : JSON.stringify(data)
      });
    } catch (error) { throw new Error('서버에 연결하지 못했어요. 연결을 확인하고 다시 시도해 주세요.'); }
    try { result = await response.json(); }
    catch (error) { throw new Error('서버 응답을 읽지 못했어요. 새로고침해 주세요.'); }
    if (!response.ok || !result.success) {
      const err = new Error(result.error || '요청을 처리하지 못했어요.');
      err.status = response.status;
      throw err;
    }
    return result.data;
  }
  function eventsOn(date) {
    const occurrences = new Map(state.occurrences.filter(item => item.date === date).map(item => [item.id,item]));
    return state.events.filter(item => occurrences.has(item.id)).map(item => ({...item, occurrence: occurrences.get(item.id)}));
  }
  function timeValue(value) {
    const match = /^(\d{1,2})(?::([0-5]\d))?$/.exec(value.trim());
    return match && Number(match[1]) < 24 ? pad(Number(match[1])) + ':' + (match[2] || '00') : '';
  }
  function duration(start, end, allDay, from, to) {
    const days = (Date.parse(end+'T00:00:00Z')-Date.parse(start+'T00:00:00Z'))/86400000;
    if (allDay) return Number.isFinite(days) && days >= 0 ? `${days+1}일` : '';
    const a = timeValue(from), b = timeValue(to);
    if (!a || !b) return '';
    const midnight = days === 0 && b === '00:00' && a !== '00:00' ? 1440 : 0;
    const minutes = days*1440 + midnight + Number(b.slice(0,2))*60+Number(b.slice(3))-Number(a.slice(0,2))*60-Number(a.slice(3));
    return minutes > 0 ? [Math.floor(minutes/60) ? `${Math.floor(minutes/60)}시간` : '', minutes%60 ? `${minutes%60}분` : ''].filter(Boolean).join(' ') : '';
  }
  function eventTime(event) {
    const start = event.occurrence.start_date, end = event.occurrence.end_date;
    if (start !== (event.occurrence.display_end_date || end)) return `${start} ${event.all_day ? '' : event.start_time} ~ ${end} ${event.all_day ? '' : event.end_time}`;
    return event.all_day ? '하루 종일' : `${event.start_time} – ${event.end_time}`;
  }
  function repeatText(event) {
    const labels = { day:'매일', week:'매주 ' + event.weekdays.map(d => names[d]).join('·'), month:'매월 ' + Number(event.start_date.slice(8)) + '일', year:'매년 ' + Number(event.start_date.slice(5,7)) + '월 ' + Number(event.start_date.slice(8)) + '일' };
    return event.frequency === 'none' ? '반복 없음' : `${labels[event.frequency]} · ${event.until_date ? event.until_date + '까지' : '계속 반복'}`;
  }
  function renderAgenda() {
    const day = parseDate(state.selected);
    $('day-label').textContent = `${day.getMonth()+1}월 ${day.getDate()}일 (${names[day.getDay()]})` + (state.holidays[dateKey(day)] ? ' · ' + state.holidays[dateKey(day)] : '');
    $('day-events').replaceChildren();
    const items = state.ready ? eventsOn(state.selected) : [];
    if (!items.length) $('day-events').append(node('p', state.ready ? '등록된 일정이 없어요.' : '일정을 불러오는 중이에요…', 'agenda-empty'));
    for (const event of items) {
      const card = node('article', null, 'agenda-item');
      const time = node('div', eventTime(event), 'agenda-time');
      paintEvent(time,event.color);
      card.append(time, node('h3', event.title), node('p', repeatText(event)), node('p',duration(event.start_date,event.end_date,event.all_day,event.start_time,event.end_time)));
      if (event.note) card.append(node('p', event.note));
      const off = event.occurrence.cancelled;
      card.classList.toggle('cancelled', off);
      if (off) card.insertBefore(node('p', '취소된 일정', 'cancel-note'), card.children[1]);
      if (state.admin) card.append(button('수정', () => openEditor(event)), button(off ? '취소 해제' : '이 날 취소', () => setCancelled(event, !off)));
      $('day-events').append(card);
    }
    $('day-add').hidden = !state.open || !state.admin || !state.ready;
    const count = $('agenda-count');   // 접힌 상태에서도 고른 날에 일정이 있는지 알 수 있게 숫자를 보여줘요
    count.hidden = !items.length; count.textContent = items.length;
  }
  async function setCancelled(event, cancelled) {
    if (state.busy) return;
    state.busy = true;
    try { await api('calendar_cancel', { id: event.id, date: event.occurrence.start_date, cancelled }); await load(); }
    catch (error) { alert(error.message); }
    finally { state.busy = false; }
  }
  function renderMonth() {
    const first = parseDate(state.month + '-01');
    const days = new Date(first.getFullYear(), first.getMonth()+1, 0).getDate();
    $('month-label').textContent = `${first.getFullYear()}. ${pad(first.getMonth()+1)}`;
    const grid = $('month-grid'); grid.replaceChildren();
    const weeks = calendarWeeks(state.ready ? state.occurrences : [], first.getDay(), days);
    weeks.forEach((week, index) => {
      const row = node('div',null,'calendar-week');
      row.style.setProperty('--lanes',week.lanes);
      const dates = node('div',null,'week-days');
      for (let column=0; column<7; column++) dates.append(renderDate(index*7+column,first,days));
      const bars = node('div',null,'week-events');
      for (const segment of week.segments) {
        const event = state.events.find(item => item.id === segment.id);
        const text = (event.all_day ? '' : event.start_time+' ') + event.title;
        const bar = button(text, () => selectDate(segment.date),'event-bar');
        bar.classList.toggle('cancelled',segment.cancelled);
        bar.classList.toggle('continues-before',segment.before); bar.classList.toggle('continues-after',segment.after);
        bar.style.gridColumn = `${segment.start+1} / ${segment.end+2}`;
        bar.style.gridRow = segment.lane+1;
        bar.dataset.event = event.id;
        bar.setAttribute('aria-label',text + (segment.before ? ' · 이전 주에서 이어짐' : '') + (segment.after ? ' · 다음 날짜로 이어짐' : ''));
        bar.title = text; paintEvent(bar,event.color); bars.append(bar);
      }
      row.append(dates,bars); grid.append(row);
    });
    $('prev').disabled = state.month === '1900-01'; $('next').disabled = state.month === '9999-12';
    renderAgenda();
  }
  function renderDate(index,first,days) {
      const day = index - first.getDay() + 1;
      if (day < 1 || day > days) { const blank = node('div', null, 'day-cell blank'); blank.setAttribute('aria-hidden','true'); return blank; }
      const key = state.month + '-' + pad(day);
      const items = state.ready ? eventsOn(key) : [];
      const cell = button('', () => selectDate(key), 'day-cell');
      cell.dataset.date = key;
      cell.classList.toggle('selected', key === state.selected);
      cell.classList.toggle('is-today', key === today);
      cell.classList.toggle('sunday', index % 7 === 0);
      cell.setAttribute('aria-pressed', String(key === state.selected));
      cell.setAttribute('aria-label', `${key} ${names[index%7]}요일, 일정 ${items.length}개`);
      if (key === today) cell.setAttribute('aria-current','date');
      const holiday = state.holidays[key];                     // 공휴일: 날짜 숫자는 빨간색, 이름은 숫자 옆에
      cell.classList.toggle('holiday', !!holiday);
      const head = node('span', null, 'day-head');
      head.append(node('span', day, 'day-number'));
      if (holiday) { head.append(node('span', holiday, 'holiday-name')); cell.setAttribute('aria-label', cell.getAttribute('aria-label') + `, 공휴일 ${holiday}`); }
      cell.append(head);
      return cell;
  }
  // 날짜별 일정 목록은 기본으로 접혀 있고, 날짜를 고르면 펼쳐져요.
  function setAgenda(open) {
    state.open = open;
    document.querySelector('.calendar-layout').classList.toggle('agenda-collapsed', !open);
    const toggle = $('agenda-toggle');
    toggle.setAttribute('aria-expanded', String(open));
    toggle.title = toggle.ariaLabel = open ? '일정 접기' : '일정 보기';
    $('day-add').hidden = !open || !state.admin || !state.ready;
  }
  function selectDate(date) {
    state.selected = date;
    setAgenda(true);
    document.querySelectorAll('.day-cell[data-date]').forEach(el => {
      el.classList.toggle('selected', el.dataset.date === date);
      el.setAttribute('aria-pressed', String(el.dataset.date === date));
    });
    renderAgenda();
  }
  async function load() {
    const current = ++request;
    state.ready = false; state.holidays = {}; $('new-event').disabled = true;
    $('calendar-status').replaceChildren(node('span','일정을 불러오는 중이에요…'));
    renderMonth();
    try {
      const data = await api('calendar', undefined, '&month=' + state.month);
      if (current !== request) return;
      state.events = data.events;
      const timed = new Map(data.events.map(item => [item.id, item.all_day ? '' : item.start_time]));   // 월간 막대를 시간순으로 놓으려고 시작 시간을 붙여요 (종일은 맨 위)
      state.occurrences = data.occurrences.map(item => ({ ...item, time: timed.get(item.id) || '' })); state.holidays = data.holidays || {}; state.ready = true;
      state.palette = data.palette; renderPalette();
      document.querySelector('.head h1').textContent = data.board.title;
      if (data.board.label) document.querySelector('.crumb').textContent = data.board.label;
      document.body.dataset.skin = data.board.skin;
      $('new-event').disabled = false;
      $('calendar-status').textContent = '';
      renderMonth();
    } catch (error) {
      if (current !== request) return;
      $('calendar-status').replaceChildren(node('span',error.message + ' '), button('다시 불러오기',load));
      $('day-events').replaceChildren(node('p','일정을 불러오지 못했어요.', 'agenda-empty'));
    }
  }
  function moveMonth(amount) {
    const date = parseDate(state.month + '-01'); date.setMonth(date.getMonth()+amount);
    if (date.getFullYear() < 1900 || date.getFullYear() > 9999) return;
    state.month = dateKey(date).slice(0,7); state.selected = state.month + '-01'; load();
  }
  for (let day = 0; day < 7; day++) {
    const label = node('label'); const input = document.createElement('input');
    input.type = 'checkbox'; input.name = 'weekday'; input.value = String(day);
    label.append(input, node('span', names[day])); $('weekday-options').append(label);
  }
  function syncFields() {
    $('end-date').min = $('start-date').value || '1900-01-01';
    $('schedule-duration').textContent = duration($('start-date').value,$('end-date').value,$('all-day').checked,$('start-time').value,$('end-time').value);
    $('custom-color-field').hidden = $('event-form').elements.color_choice.value !== 'custom';
    const timed = !$('all-day').checked;
    $('time-fields').hidden = !timed;
    $('start-time').required = timed; $('end-time').required = timed;
    $('start-time').disabled = !timed; $('end-time').disabled = !timed;
    const frequency = $('frequency').value;
    $('repeat-fields').hidden = frequency === 'none';
    $('weekday-fields').hidden = frequency !== 'week';
    const until = frequency !== 'none' && $('event-form').elements.ending.value === 'until';
    $('until-field').hidden = !until; $('until-date').required = until;
    $('until-date').disabled = !until;
    $('until-date').min = $('start-date').value || '1900-01-01';
    const event = { frequency, start_date: $('start-date').value, weekdays: selectedWeekdays(), until_date: until ? $('until-date').value : null };
    let summary = event.start_date ? repeatText(event) : '시작 날짜를 선택하세요.';
    if (frequency === 'week' && !event.weekdays.length) summary = '반복할 요일을 하나 이상 선택하세요.';
    if (frequency === 'month' || frequency === 'year') summary += ' · 해당 날짜가 없는 달/해는 건너뜁니다.';
    $('repeat-summary').textContent = summary;
  }
  function selectedWeekdays() { return [...document.querySelectorAll('[name=weekday]:checked')].map(el => Number(el.value)); }
  function openEditor(event = null) {
    if (!state.admin || !state.ready || state.busy) return;
    returnFocus = document.activeElement; state.edit = event; $('event-form').reset();
    $('event-form').elements.color_choice.value = event ? (state.palette.includes(event.color) ? event.color : 'custom') : 'auto';
    $('custom-color').value = event ? event.color : '#BFD7FF';
    $('editor-title').textContent = event ? '일정 수정' : '일정 등록';
    $('event-title').value = event ? event.title : '';
    $('start-date').value = event ? event.start_date : state.selected;
    $('end-date').value = event ? event.end_date : state.selected;
    $('all-day').checked = event ? event.all_day : true;
    $('start-time').value = event && !event.all_day ? event.start_time : '09:00';
    $('end-time').value = event && !event.all_day ? event.end_time : '12:00';
    $('frequency').value = event ? event.frequency : 'none';
    const days = event && event.frequency === 'week' ? event.weekdays : [parseDate($('start-date').value).getDay()];
    document.querySelectorAll('[name=weekday]').forEach(el => { el.checked = days.includes(Number(el.value)); });
    $('event-form').elements.ending.value = event && event.until_date ? 'until' : 'forever';
    $('until-date').value = event && event.until_date ? event.until_date : $('start-date').value;
    $('event-note').value = event ? event.note : '';
    $('delete-event').hidden = !event;
    const canMerge = !!event && event.frequency === 'none' && event.start_date === event.end_date;
    $('merge-fields').hidden = !canMerge; $('merge-run').disabled = true; $('merge-summary').textContent = '';
    if (canMerge) mergePreview(true);
    $('series-notice').hidden = !event || event.frequency === 'none';
    $('form-error').textContent = ''; syncFields();
    dialog.showModal(); $('event-title').focus();
  }
  // 같은 제목 일정 묶기: 처음엔 전체 기간으로 미리 계산해 기간 칸을 채우고, 기간을 바꾸면 다시 계산해요.
  let mergeSeq = 0;
  async function mergePreview(initial) {
    const seq = ++mergeSeq, id = state.edit.id, summary = $('merge-summary');
    $('merge-run').disabled = true; summary.textContent = '같은 제목의 일정을 찾는 중이에요…';
    try {
      const plan = await api('calendar_merge', { id, from: initial ? '1900-01-01' : $('merge-from').value, to: initial ? '9999-12-31' : $('merge-to').value, apply: false });
      if (seq !== mergeSeq) return;
      if (initial) { $('merge-from').value = plan.from; $('merge-to').value = plan.to; }
      summary.textContent = `${plan.count}개 일정 → 매주 ${plan.weekdays.map(d => names[d]).join('·')} 반복 (${plan.from} ~ ${plan.to})` + (plan.skipped ? ` · 빠진 ${plan.skipped}일은 취소로 표시` : '');
      $('merge-run').disabled = false; $('merge-run').dataset.count = plan.count;
    } catch (error) { if (seq === mergeSeq) summary.textContent = error.message; }
  }
  for (const id of ['merge-from', 'merge-to']) $(id).addEventListener('change', () => { if ($('merge-from').value && $('merge-to').value) mergePreview(false); });
  $('merge-run').addEventListener('click', async () => {
    if (!state.edit || state.busy || !confirm(`제목이 같은 일정 ${$('merge-run').dataset.count}개를 하나의 반복 일정으로 묶을까요? 나머지 일정은 삭제돼요.`)) return;
    busy(true);
    try {
      const plan = await api('calendar_merge', { id: state.edit.id, from: $('merge-from').value, to: $('merge-to').value, apply: true });
      busy(false); dialog.close(); state.selected = plan.from; state.month = plan.from.slice(0,7); await load();
    } catch (error) { $('merge-summary').textContent = error.message; }
    finally { busy(false); }
  });
  // 반복 자동 정리: 캘린더 전체에서 제목·시간이 같은 하루짜리 일정을 주간 반복으로 묶어요 (먼저 결과를 보여주고 확인받아요).
  $('auto-repeat').addEventListener('click', async () => {
    if (state.busy) return;
    state.busy = true; $('auto-repeat').disabled = true;
    try {
      const plan = await api('calendar_autorepeat', { apply: false });
      if (!plan.series) { alert('묶을 수 있는 일정이 없어요.\n(제목과 시간이 같고, 같은 요일에 7일 간격으로 3번 이상 이어져야 해요.)'); return; }
      const names = plan.titles.join('\n· ');
      if (!confirm(`하루짜리 일정 ${plan.merged}개를 주간 반복 일정 ${plan.series}개로 묶을까요?\n중간에 빠진 주 ${plan.skipped}일은 취소로 표시돼요. 합쳐진 나머지 일정은 삭제돼요.\n\n· ${names}${plan.series > plan.titles.length ? '\n…' : ''}`)) return;
      await api('calendar_autorepeat', { apply: true }); await load();
    } catch (error) { alert(error.message); }
    finally { state.busy = false; $('auto-repeat').disabled = false; }
  });
  function closeEditor() { if (!state.busy) dialog.close(); }
  dialog.addEventListener('close', () => { if (returnFocus && returnFocus.isConnected) returnFocus.focus(); });
  dialog.addEventListener('cancel', event => { if (state.busy) event.preventDefault(); });
  function busy(value) {
    state.busy = value;
    $('event-form').querySelectorAll('button,input,select,textarea').forEach(el => { el.disabled = value; });
    $('save-event').textContent = value ? '처리 중…' : '저장';
    if (!value) syncFields();
  }
  $('event-form').addEventListener('submit', async event => {
    event.preventDefault(); if (state.busy) return;
    $('form-error').textContent = '';
    const frequency = $('frequency').value, weekdays = selectedWeekdays();
    if (frequency === 'week' && !weekdays.length) { $('form-error').textContent = '반복할 요일을 하나 이상 선택해 주세요.'; return; }
    const from = timeValue($('start-time').value), to = timeValue($('end-time').value);
    if (!$('all-day').checked && (!from || !to)) { $('form-error').textContent = '시간은 24시간 형식으로 입력해 주세요. 예: 09:00, 12:00'; return; }
    if (!$('all-day').checked && !duration($('start-date').value,$('end-date').value,false,from,to)) { $('form-error').textContent = '종료 일시가 시작 일시보다 빨라요. 종료 날짜와 시간을 확인해 주세요.'; return; }
    const payload = {
      id: state.edit ? state.edit.id : 0, title: $('event-title').value.trim(), note: $('event-note').value.trim(),
      start_date: $('start-date').value, end_date: $('end-date').value, all_day: $('all-day').checked, start_time: from, end_time: to,
      frequency, weekdays, until_date: frequency !== 'none' && $('event-form').elements.ending.value === 'until' ? $('until-date').value : null,
      color: $('event-form').elements.color_choice.value === 'auto' ? null : $('event-form').elements.color_choice.value === 'custom' ? $('custom-color').value : $('event-form').elements.color_choice.value
    };
    busy(true);
    try {
      await api('calendar_save', payload);
      busy(false); dialog.close();
      state.selected = payload.start_date; state.month = payload.start_date.slice(0,7); await load();
    } catch (error) { $('form-error').textContent = error.message; }
    finally { busy(false); }
  });
  $('delete-event').addEventListener('click', async () => {
    if (!state.edit || state.busy) return;
    if (!confirm(state.edit.frequency === 'none' ? '이 일정을 삭제할까요?' : '이 일정의 모든 반복 일정을 삭제할까요?')) return;
    busy(true);
    try { await api('calendar_delete', { id: state.edit.id }); busy(false); dialog.close(); await load(); }
    catch (error) { $('form-error').textContent = error.message; }
    finally { busy(false); }
  });
  $('event-form').addEventListener('change', syncFields);
  $('start-date').addEventListener('change', () => {
    if ($('end-date').value < $('start-date').value) $('end-date').value = $('start-date').value;
    syncFields();
  });
  // 시작 시간을 바꾸면 종료 시간을 +3시간으로 맞춰 줘요. 이미 종료 시간이 있던 일정도 시작 시간을 바꾸면 항상 다시 계산해요.
  // 자정을 넘기면 종료 날짜가 시작 날짜 다음 날이 돼요.
  $('start-time').addEventListener('change', () => {
    const start = timeValue($('start-time').value);
    if (!start) return;
    const minutes = Number(start.slice(0,2)) * 60 + Number(start.slice(3)) + 180;
    $('end-time').value = pad(Math.floor(minutes / 60) % 24) + ':' + pad(minutes % 60);
    if ($('start-date').value) { const day = parseDate($('start-date').value); day.setDate(day.getDate() + (minutes >= 1440 ? 1 : 0)); $('end-date').value = dateKey(day); }
  });
  for (const id of ['start-time','end-time']) {
    $(id).addEventListener('change', () => { const value = timeValue($(id).value); if (value) $(id).value = value; syncFields(); });
  }
  $('frequency').addEventListener('change', () => {
    if ($('frequency').value === 'week' && !selectedWeekdays().length && $('start-date').value) {
      document.querySelector(`[name=weekday][value="${parseDate($('start-date').value).getDay()}"]`).checked = true; syncFields();
    }
  });
  $('agenda-toggle').onclick = () => setAgenda(!state.open);
  setAgenda(false);
  $('prev').onclick = () => moveMonth(-1); $('next').onclick = () => moveMonth(1);
  $('today').onclick = () => { state.month = today.slice(0,7); state.selected = today; load(); };
  $('new-event').onclick = () => openEditor(); $('day-add').onclick = () => openEditor();
  $('close-editor').onclick = closeEditor; $('cancel-editor').onclick = closeEditor;
  async function init() {
    try {
      const user = await api('me'); state.admin = user.admin; state.csrf = user.csrf;
      $('new-event').hidden = !user.admin; $('auto-repeat').hidden = !user.admin;
      await load();
    } catch (error) {
      if (error.status === 401 && window.WakkuMemberOpen) {
        $('calendar-status').replaceChildren(node('span', error.message + ' '), button('회원 로그인 / 가입', () => window.WakkuMemberOpen('login'), 'btn solid sm'));
      } else {
        $('calendar-status').replaceChildren(node('span', error.message + ' '), button('다시 시도', init));
      }
    }
  }
  init();
})();
