'use strict';
// 관리자 > 보안 설정: IP·대역 차단 목록 조회·추가·해제 및 댓글·방명록·글·회원 원클릭 IP 차단.
(() => {
  const listEl = $('ipban-list');
  const countEl = $('ipban-count');
  const myIpEl = $('ipban-my-ip');
  const form = $('ipban-form');

  function formatExpiry(ts) {
    if (!ts) return '영구';
    return new Date(ts * 1000).toLocaleString('ko-KR') + '까지';
  }

  function render(data) {
    if (!data) return;
    if (myIpEl) {
      myIpEl.textContent = data.my_ip
        ? `현재 접속 중인 내 IP: ${data.my_ip} (실수 방지를 위해 본인 IP는 차단되지 않아요.)`
        : '현재 접속 중인 내 IP를 확인할 수 없어요.';
    }
    const bans = data.bans || [];
    if (countEl) countEl.textContent = `차단된 IP 목록 (${bans.length})`;
    if (!listEl) return;
    if (!bans.length) {
      listEl.replaceChildren(node('p', '현재 차단된 IP가 없어요.', 'hint'));
      return;
    }
    listEl.replaceChildren(...bans.map(b => {
      const title = b.target_type === 'hash'
        ? (b.label || '기존 작성자 (익명 해시)')
        : (b.label ? `${b.target} · ${b.label}` : b.target);
      const sub = [
        b.target_type === 'cidr' ? 'IP 대역' : (b.target_type === 'hash' ? '기존 글 작성자 해시' : '단일 IP'),
        formatExpiry(b.expires_at),
        b.reason ? `사유: ${b.reason}` : '',
        `등록 ${b.created_at}`
      ].filter(Boolean).join(' · ');
      const r = record(title, sub, [
        action('해제', async () => {
          if (!confirm(`"${title}" 차단을 해제할까요?`)) return;
          await api('ip_ban_delete', { id: b.id });
          await loadSecurity();
          notice('IP 차단을 해제했어요.');
        })
      ]);
      const strong = r.firstChild.querySelector('strong');
      strong.append(node('span', b.scope === 'all' ? '전체 접속 차단' : '쓰기 차단', b.scope === 'all' ? 'badge ban-all' : 'badge ban-write'));
      return r;
    }));
  }

  async function loadSecurity() {
    const data = (await api('ip_bans')).data;
    render(data);
  }
  window.loadSecurity = loadSecurity;

  window.banBySource = async (sourceType, sourceId, label) => {
    const what = label ? `“${label}”` : '이 작성자';
    if (!confirm(`${what}의 IP를 차단할까요?\n(쓰기·가입·로그인 차단 / 영구로 즉시 등록되며 「보안 설정」에서 범위·기간을 바꿀 수 있어요.)`)) return;
    const res = await api('ip_ban_save', {
      source_type: sourceType,
      source_id: sourceId,
      scope: 'write',
      duration: 'perm',
      reason: label ? `${label} 원클릭 차단` : ''
    });
    if (!$('security')?.hidden) await loadSecurity();
    const targetText = res.data.target_type === 'hash' ? '작성자 해시' : res.data.target;
    notice(`차단했어요 (${targetText}). 「보안 설정」 탭에서 해제하거나 범위를 바꿀 수 있어요.`);
  };

  if (form) {
    form.onsubmit = e => {
      e.preventDefault();
      run(async () => {
        const b = form.querySelector('button[type=submit]');
        b.disabled = true;
        try {
          await api('ip_ban_save', values(form));
          form.reset();
          await loadSecurity();
          notice('IP 차단을 등록했어요.');
        } finally {
          b.disabled = false;
        }
      });
    };
  }
})();
