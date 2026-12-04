# 변경 내역

버전은 루트의 `VERSION` 파일과 관리자 화면 맨 아래에 표시돼요.

## 업데이트하는 방법

1. 새 버전의 ZIP을 **PC에서 먼저 압축 해제**해요.
2. 압축을 푼 내용을 사이트 폴더에 **그대로 덮어써요.** (`.htaccess`도 포함)
3. 끝이에요. 관리자 화면 맨 아래의 버전이 바뀌었는지 확인해 보세요.

- **설정과 데이터는 지워지지 않아요.** ZIP에는 `api/config.php`, DB, 올려 둔 파일이 들어 있지 않아서, 덮어써도 DB 연결 정보와 글·사진이 그대로예요.
- DB 구조가 바뀌는 업데이트도 **접속하면 자동으로 적용**돼요. 따로 할 일은 없어요.
- `.htaccess`를 직접 고쳐서 쓰고 있다면(예: HTTPS 강제 이동) 덮어쓰기 전에 **백업**해 두세요.
- 바뀐 파일만 올리고 싶다면 아래 버전별 "바뀐 파일"만 덮어써도 돼요.

## 1.0.4 — 2026-12-04

1.0.3 위에 올리는 업데이트예요. 1.0.3 기능(큰 요청 나눠 올리기, 링크 미리보기, MONO 화면 깜빡임 방지 등)은 그대로 두고 아래 내용을 더했어요.

- 새 기본 테마: **대시보드**, MONO 게시판 + 바깥 틀(**DESKTOP**·**NEWSPAPER**)
- 테마 스튜디오: 대시보드 요소 편집, 프레임 홈 편집, 배경 효과 **자연(나뭇잎 사이로)** 추가
- 클립·영화 같은 추가 게시판 스킨은 본체 ZIP에서 빠지고 따로 배포돼요. 이미 설치한 스킨은 그대로 남아요.
- 캘린더 화면 개선, 음악 플레이어 재생 위치·표시 개선
- 서버(API) 일부 수정 — DB 구조 변경 없음

바뀐 파일: `.htaccess`, `index.php`, `page.php`, `admin/index.html`, `admin/admin.js`, `admin/theme.css`, `admin/theme.html`, `admin/theme.js`, `admin/theme-ui.js`, `album/index.html`, `api/index.php`, `api/manage.php`, `api/music.php`, `api/skins.php`, `api/theme.php`, `assets/bg-deep.js`, `assets/music.css`, `assets/music.js`, `assets/shell.js`, `assets/site.js`, `assets/theme.js`, `board/index.html`, `calendar/calendar.css`, `calendar/calendar.js`, `calendar/index.html`, `guestbook/index.html`, `skins/content.css`, `skins/review/review.css`, `themes/custom/custom.css`, `themes/custom/index.html`, `themes/custom/render.js`, `themes/mono/intro.html`, `themes/mono/poster.html`, 새 파일 `assets/bg-nature.js`, `assets/dashboard.css`, `assets/frame-desktop.css`, `assets/frame-news.css`, `themes/dashboard/*`, `themes/mono/frame.html`, `themes/mono/frame-edit.js`, `themes/mono/frame-elements.js`, `themes/mono/frame-home.css`, `themes/mono/frame-home.js`

- `.htaccess`가 바뀌었어요(대시보드 주소 추가). 직접 고쳐 쓰고 있다면 8번째 줄 `RewriteRule`에 `themes/dashboard|`만 더해 주세요.
- 더 이상 쓰지 않는 `assets/bg-summer.js`는 서버에 남아 있어도 괜찮아요.

## 1.0.1 — 2026-11-24

- 글 발췌 카드 이미지 저장 기능 추가
- 앨범, 음악, 에디터·게시판, TRPG 스킨 개선
- 서버(API) 일부 수정

바뀐 파일: `admin/index.html`, `album/drive.js`, `album/index.html`, `api/album.php`, `api/db.php`, `api/index.php`, `assets/editor.css`, `assets/music.css`, `assets/music.js`, `assets/richeditor.js`, `board/board.js`, `board/index.html`, `skins/trpg/trpg.css`, `skins/trpg/trpg.js`, `themes/mono/intro.html`, `themes/mono/poster.html`, 새 파일 `assets/excerpt.js`, `assets/excerpt-card.js`, `assets/html-to-image.js`

## 1.0.0 — 2026-11-12

첫 공개 버전.

- 게시판(리치·HTML·PDF 에디터), 방명록, 댓글, 캘린더(반복·여러 날 일정, 공휴일), 앨범
- 관리자: 게시판·메뉴·페이지 관리, 글 관리, 메인 꾸미기, 배너, 사이트 설정
- 관리자 비밀번호 변경(저장된 API 키 유지), API 키 암호화 저장·삭제
- 설치 마법사(서버 환경 점검, DB 연결 안내)
- 그누보드5 데이터 가져오기
- MONO 기본 테마
