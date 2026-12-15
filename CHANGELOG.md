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

## 1.1.2 — 2026-12-15

- **테마 스튜디오 플레이어**에서 스킨 7종과 색·버튼 설정을 PC·모바일에서 바로 미리 볼 수 있어요.
- **뮤직 플레이어**에 기본 플레이리스트 지정 버튼과 배지를 추가하고, 재생 버튼에 마우스를 올렸을 때 아이콘이 흐려지는 문제를 고쳤어요.
- **이미지 이모티콘**을 관리하고 게시글·댓글·방명록에서 사용할 수 있어요.
- **DESKTOP 1안** 독에 지정한 메뉴 아이콘이 표시돼요.
- 별도 DB 작업 없이 적용할 수 있어요.

## 1.1.1 — 2026-12-08

1.1.0 위에 올리는 업데이트예요. DB 구조·`.htaccess` 변경 없음.

- **테마 스튜디오**: PC·모바일 전환 스위치와 모바일 전용 편집 안내, 위치·크기 슬라이더(끌기와 숫자 입력으로 정확히 맞춤)를 더했어요. 음악 미리보기도 테마에 맞춰져요.
- **본문 글자·여백**을 PC와 모바일 따로 정해요. 비워 두면 테마 기본값이 그대로 쓰여요.
- **배너**: 항목 모양(이미지만·상자)·모서리 반경·비율·이미지 맞춤을 고를 수 있고, 열 수는 최대 6열까지예요. 배너 코드는 공통 파일로 합쳤어요.
- **TRPG 세션 로그**: 본문이 내용 높이만큼 늘어나서 안쪽 스크롤이 생기지 않아요.
- **음악 미니 플레이어**가 화면 아래 내용을 가리지 않도록 높이를 반영해요.
- **글 발췌**에서 글자 선택을 풀었을 때 선택 표시가 남던 문제를 고쳤어요.
- 홈 기준 화면 높이, 틀·대시보드 표시, 메뉴 그룹 화살표 정렬을 다듬었어요.

바뀐 파일: `admin/theme-ui.js`, `admin/theme.css`, `admin/theme.html`, `admin/theme.js`, `api/skins.php`, `api/theme.php`, `assets/banner-panel.css`, `assets/banners.js`, `assets/excerpt.js`, `assets/frame-grid.css`, `assets/frame-hud.css`, `assets/frame-kv.css`, `assets/frame-mag.css`, `assets/frame-obi.css`, `assets/music.css`, `assets/music.js`, `assets/site.js`, `assets/style.css`, `assets/theme.js`, `board/board.js`, `page.php`, `skins/trpg/trpg.css`, `skins/trpg/trpg.js`, `themes/custom/banners.js`, `themes/custom/custom.css`, `themes/custom/index.html`, `themes/custom/render.js`, `themes/dashboard/dashboard.css`, `themes/dashboard/dashboard.js`, `themes/dashboard/index.html`, `themes/mono/frame-home.css`, `themes/mono/frame-home.js`, `themes/mono/frame.html`, `themes/mono/home.js`, `themes/mono/poster.html`

## 1.1.0 — 2026-12-07

1.0.8 위에 올리는 업데이트예요. DB 구조·`.htaccess` 변경 없음.

- **프리셋 8종**(MAG COVER·OBI·HUD·KEY VISUAL·GRID·DESKTOP·NEWSPAPER·DASHBOARD)을 1안(기본 화면 그대로)과 2안(모던 재구성) 두 가지로 불러와 요소 단위로 편집해요.
- **모듈형 홈**: 요소를 그룹으로 묶고 가로·세로·격자로 자동 배치해요. 앵커, 모바일 따로 배치, 데스크톱 창 그룹 제목을 쓸 수 있어요.
- **위젯 확장**: 날짜 위젯, 사이트 메뉴 위젯, 음악 위젯(가로 바·가로 앨범·커버 비율), 장식 도형, 최근 글 스타일을 더했어요. 인트로 팝업도 모듈형 홈에서 똑같이 동작해요.
- **요소 편집 패널**을 기본·스타일·배치 탭으로 정리하고, 그룹 안 요소는 그룹 크기 기준 %로 배치해요.
- 모듈형 홈에서 틀(KV·MAG·OBI)의 장식이 겹쳐 보이던 문제를 고쳤어요.
- 테마 저장 때 비어 있는 값을 읽다가 서버 로그에 경고가 남던 문제를 고쳤어요.
- 영화 티켓 스킨은 버그 수정판(1.0.1)을 [스킨 저장소](https://github.com/waSANkku/WAKKU_EDITION-skins/releases)에서 따로 받아요.

바뀐 파일: `admin/theme-ui.js`, `admin/theme.css`, `admin/theme.html`, `admin/theme.js`, `api/theme.php`, `assets/frame-kv.css`, `assets/frame-mag.css`, `assets/frame-obi.css`, `assets/site.js`, `index.php`, `page.php`, `themes/custom/custom.css`, `themes/custom/index.html`, `themes/custom/render.js`, 새 파일 `admin/theme-presets.js`

## 1.0.8 — 2026-12-06

- PC 미리보기가 브라우저 창 크기를 따라가도록 조정했어요. 모바일 미리보기는 별도로 선택할 수 있어요.
- 프리셋 카드·위젯과 하위 요소를 복제하고, 요소 목록과 미리보기의 우클릭 메뉴에서 복제·삭제할 수 있어요.
- 개별 요소의 드래그 크기 조절·회전, 다중 선택 크기 지정, 크기 조절 격자 스냅을 개선했어요.
- 배너 목록을 별도 위젯으로 추가해 전체 보기 버튼과 독립적으로 배치할 수 있어요. 인트로 팝업은 등록된 페이지를 선택할 수 있어요.
- KEY VISUAL의 캐치프레이즈 설정과 배경 이미지 위치 미리보기를 개선했어요.

## 1.0.7 — 2026-12-05

1.0.6 위에 올리는 업데이트예요. DB 구조 변경 없음.

- 새 틀의 작은 라벨·버튼 글꼴을 틀마다 성격에 맞게 바꿨어요(KEY VISUAL·MAG COVER·GRID 프리텐다드, OBI 명조, HUD Chakra Petch). 예전엔 모두 IBM Plex Mono였어요.
- 새 프리셋에서 캘린더가 흑백으로 나오던 문제를 고쳤어요. 일정 색이 그대로 나오고, 오늘 표시는 프리셋 색을 따라요.
- 배경 이미지: 가로·세로 위치 슬라이더, 맞춤 “직접 크기”(너비·높이 %, 높이 0 = 비율 유지)
- 장식 묶음(OBI 권수 명패 상자, KV 세로 캐치프레이즈 묶음, HUD 아래 흐르는 띠)도 테마 스튜디오 요소로 편집해요.
- 스크린 효과마다 불투명도와 “카드·게시판 아래에 표시(배경으로)”를 정해요.
- “본문 영역 · 종이 카드 · 버튼” 설정이 MONO·틀 테마에서 적용되지 않던 문제를 고쳤어요.

바뀐 파일: `admin/theme.html`, `admin/theme.js`, `admin/theme-ui.js`, `api/theme.php`, `assets/frame-grid.css`, `assets/frame-hud.css`, `assets/frame-kv.css`, `assets/frame-mag.css`, `assets/frame-news.css`, `assets/frame-obi.css`, `assets/mono.css`, `assets/site.js`, `assets/theme.js`, `themes/mono/frame-elements.js`

## 1.0.6 — 2026-12-05

1.0.5 위에 올리는 업데이트예요. DB 구조 변경 없음.

- 새 틀 5종(KEY VISUAL·MAG COVER·OBI·HUD·GRID)을 처음 시안과 같게 다듬었어요. 특히 OBI는 번호 붙은 책갈피 탭, 띠지 머리말, 종이 한 장 안의 목차·오늘·BGM·바코드 구성으로 바뀌었어요.
- 새 기본 틀의 게시판·방명록 같은 안쪽 화면도 틀의 강조색을 포인트 색으로 따라가요. HUD·GRID는 종이 위에서 읽히게 진한 색을 쓰고, 형광 강조색은 틀 장식에만 써요(복제본은 “보조 포인트” 색).
- 테마 스튜디오: 요소 목록 접기(카드·그룹별, 모두 접기), 복제본(틀·대시보드) 카드 순서 바꾸기, 글자 크기 슬라이더가 지금 보이는 크기에서 시작, 요소를 골라도 설정 패널로 자동 스크롤하지 않음
- 사이트 “기본 글꼴”을 바꿔도 메인에서 요소마다 고른 글꼴은 유지돼요.
- 배경 효과 “우주”가 MONO·틀 테마(메인·게시판)에서 나오지 않던 문제를 고쳤어요.
- TRPG 게시판의 채운 배지(규칙 이름 등) 바탕이 포인트 색을 따라가요.
- 복제본 카드 순서 바꾸기는 자유 배치(미리보기에서 카드를 끌어 옮긴 화면)에서도 두 카드의 위치·크기를 맞바꿔요. 새 틀을 자유 배치하면 화면보다 140px 길어져 늘 스크롤이 생기던 문제도 고쳤어요.
- 새 틀의 “오늘 날짜 숫자” 요소에서 날짜 형식을 골라요(기본 / 5 / 05 / 12.05 / 12월 5일 / 2026.12.05).
- 관리자 화면에 새 버전이 있으면 “새 업데이트가 있어요” 팝업이 떠요(릴리즈 페이지로 바로 가기, “나중에”는 그 버전을 다시 안 띄움). 업데이트 확인은 6시간마다, 실패하면 1시간 뒤 다시 해요.

바뀐 파일: `page.php`, `admin/admin.css`, `admin/admin.js`, `admin/index.html`, `api/manage.php`, `admin/theme.css`, `admin/theme.html`, `admin/theme.js`, `admin/theme-ui.js`, `api/theme.php`, `assets/bg.js`, `assets/dashboard.css`, `assets/frame-grid.css`, `assets/frame-hud.css`, `assets/frame-kv.css`, `assets/frame-mag.css`, `assets/frame-obi.css`, `assets/mono.css`, `assets/site.js`, `assets/theme.js`, `themes/dashboard/dashboard.js`, `themes/mono/frame.html`, `themes/mono/frame-edit.js`, `themes/mono/frame-elements.js`, `themes/mono/frame-home.css`, `themes/mono/frame-home.js`

## 1.0.5 — 2026-12-05

1.0.4 위에 올리는 업데이트예요. **보안 수정이 들어 있어서 꼭 올려 주세요.**

- **보안 수정 (방명록·후세터)**: 비밀글을 열람 비밀번호로 열기만 한 방문자가 관리자 글이나 다른 사람의 비밀글을 수정·삭제할 수 있던 문제를 막았어요. 이제 이 브라우저에서 직접 쓴 글이거나 글 비밀번호로 연 글만 수정·삭제할 수 있어요. (업데이트 후에는 이미 열어 둔 방문자도 권한이 사라져요.)
- 새 기본 테마 5종: 그림 위 오버레이 틀 **KEY VISUAL**(극장판)·**MAG COVER**(잡지)·**OBI**(단행본 띠지)·**HUD**(게임 티저)·**GRID**(투명 그리드). DESKTOP·NEWSPAPER처럼 MONO 게시판에 바깥 틀만 더한 테마예요.
- 테마 스튜디오: 새 틀을 복제해 전체 수정 가능. 캐치프레이즈·크레딧·티커 같은 장식 문구를 요소로 고치고, 포인트 색이 틀 강조색, “배경” 탭 이미지가 그림이 돼요.
- 새 틀은 모바일에서 ☰ 버튼과 오른쪽 메뉴 패널로 바뀌어요.
- DB 구조 변경 없음

바뀐 파일: `index.php`, `page.php`, `admin/index.html`, `admin/theme.css`, `admin/theme.html`, `admin/theme.js`, `admin/theme-ui.js`, `api/activity.php`, `api/fuse.php`, `api/guestbook.php`, `api/manage.php`, `api/theme.php`, `assets/site.js`, `themes/mono/frame.html`, `themes/mono/frame-edit.js`, `themes/mono/frame-elements.js`, `themes/mono/frame-home.css`, `themes/mono/frame-home.js`, 새 파일 `assets/frame-kv.css`, `assets/frame-mag.css`, `assets/frame-obi.css`, `assets/frame-hud.css`, `assets/frame-grid.css`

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
