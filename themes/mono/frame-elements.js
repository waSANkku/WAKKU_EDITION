'use strict';
// DESKTOP·NEWSPAPER 복제본에서 고칠 수 있는 카드와 요소. 메인(frame-home.js)과 테마 스튜디오가 함께 써요.
window.WakkuFrameCards = [['intro', '소개'], ['music', '음악'], ['recent', '최근 글'], ['date', '오늘'], ['banners', '배너']];
window.WakkuFrameElements = {
  'intro-label':   { card: 'intro', name: '소개 카드 제목', selector: '[data-card="intro"] .w-title', kind: 'text', fixed: true },
  'intro-mark':    { card: 'intro', name: '프로필 이니셜 (신문)', selector: '#home-initials', kind: 'text' },
  'intro-title':   { card: 'intro', name: '사이트 이름', selector: '#home-name', kind: 'text' },
  'intro-body':    { card: 'intro', name: '소개 문구', selector: '.w-intro .lead', kind: 'text' },
  'intro-link':    { card: 'intro', name: '소개 링크 버튼', selector: '.w-intro .go', kind: 'link' },
  'music-label':   { card: 'music', name: '음악 카드 제목', selector: '[data-card="music"] .w-title', kind: 'text', fixed: true },
  'music-title':   { card: 'music', name: '재생 곡 제목', selector: '#m-title', kind: 'plain' },
  'recent-label':  { card: 'recent', name: '최근 글 카드 제목', selector: '[data-card="recent"] .w-title', kind: 'text', fixed: true },
  'recent-feed':   { card: 'recent', name: '최근 글 목록', selector: '#home-recent', kind: 'recent' },
  'date-label':    { card: 'date', name: '오늘 카드 제목', selector: '[data-card="date"] .w-title', kind: 'text', fixed: true },
  'date-today':    { card: 'date', name: '오늘 날짜 숫자', selector: '#today-day', kind: 'plain' },
  'date-events':   { card: 'date', name: '오늘 일정', selector: '#today-events', kind: 'plain' },
  'banners-label': { card: 'banners', name: '배너 카드 제목', selector: '[data-card="banners"] .w-title', kind: 'text', fixed: true },
  'banners-list':  { card: 'banners', name: '배너 목록', selector: '#home-banners', kind: 'banners' },
  'banners-open':  { card: 'banners', name: '배너 전체 보기 버튼', selector: '#banner-open', kind: 'text' },
};
