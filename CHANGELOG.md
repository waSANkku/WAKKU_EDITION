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

## 1.2.8 — 2027-01-03

**핵심 요약**: 그누보드 SQL 가져오기가 **나뉜 로그를 깨지지 않게 합치고**, 이미지를 별도 표에 저장한 에디션도 읽습니다. TRPG 글에 **세션타래**를 달 수 있고, 후세터 방명록은 이미지를 **4장까지** 첨부할 수 있습니다. 커미션 앨범은 드라이브에서 **가져올 이미지를 골라** 불러옵니다.

- **업데이트 방식**: `1.2.7` 위에 덮어쓰기 (기존 글·설정·데이터 유지)
- **DB 변경**: 세션타래와 후세터 이미지를 저장할 표가 접속하면 자동으로 추가됩니다. 따로 할 일은 없습니다.
- 이미 가져온 글은 바뀌지 않습니다. 새 방식으로 다시 넣으려면 「공간 비우기」 후 다시 가져와 주세요.

### 데이터 가져오기
- 이미지를 별도 표(`bo_table`·`wr_id`·`image_url`)에 저장한 에디션 지원: 종류별로 썸네일·본문 이미지·무시 중에서 선택
- 첨부 폴더를 게시판마다 따로 고르고, 「이 게시판만 가져오기」로 하나씩 옮길 수 있음. 찾은 첨부 개수를 바로 표시
- HTML 태그가 섞인 칸은 태그를 빼고 텍스트만 가져오기 선택(줄바꿈 유지). 개요 등은 기본으로 켜져 있고, 본문은 원하면 켤 수 있음
- 화면 정리: 게시판 목록과 필드 매칭을 접어 두고, 건너뛰는 게시판은 한 줄로 표시. 글을 넘기면 원본 값과 미리보기가 함께 바뀜

### TRPG
- 「세션타래」 추가: 글 상세 화면에서 X(트위터) 타래를 함께 보기. 글 하나에 20개까지
- 긴 로그를 끌어서 빠르게 이동하는 스크롤 손잡이 추가(모바일 포함)

### 후세터 방명록
- 이미지 첨부를 1장에서 4장까지로 확대

### 커미션 앨범
- 구글 드라이브에서 가져오기 전에 이미지를 골라 선택. 뺀 이미지는 기억해 두고 다음부터 다시 나오지 않음(되돌리기 가능)

### 글쓰기 에디터
- 박스 메뉴에 왼쪽 선과 따옴표가 있는 「대사」 박스 추가

### 관리자
- 관리자 비밀번호 최소 길이를 12자에서 8자로 변경. 로그인 시도 제한은 그대로

### 버그 수정
- 나뉜 본문(`wr_1_txt` …)이 용량 단위로 잘렸거나, 따옴표에 `\"`가 붙었거나, 태그가 `&lt;`로 바뀐 경우 HTML이 깨지던 문제 수정
- 깨진 글자가 일부 섞인 UTF-8 백업을 EUC-KR로 잘못 읽어 한글이 모두 깨지던 문제 수정
- 박스·스포일러 안에 구분선을 넣으면 박스가 끊기던 문제 수정

바뀐 파일: `VERSION`, `admin/admin.css`, `admin/g5parse.js`, `admin/import-map.js`, `admin/import.js`, `admin/index.html`, `album/album.css`, `album/drive.js`, `album/index.html`, `api/activity.php`, `api/album.php`, `api/board.php`, `api/db.php`, `api/fuse.php`, `api/guestbook.php`, `api/import.php`, `api/index.php`, `api/secrets.php`, `api/skins.php`, `api/trpg_threads.php`, `assets/editor.css`, `assets/richeditor.js`, `board/board.js`, `board/index.html`, `guestbook/guestbook.js`, `guestbook/index.html`, `install/index.php`, `skins/fuse/fuse.css`, `skins/fuse/fuse.js`, `skins/trpg/trpg.css`, `skins/trpg/trpg.js`

## 1.2.7 — 2026-12-28

**핵심 요약**: 글쓰기 에디터에 **각주·스포일러·스포일러 주의 박스**가 생기고, 박스와 인용구 안에 여러 줄을 쓸 수 있습니다. 글쓰기 내용이 **자동으로 임시저장**되며, 페어 스킨 상세 화면에서는 **SD를 자유롭게 배치**할 수 있습니다.

- **업데이트 방식**: `1.2.6` 위에 덮어쓰기 (기존 글·설정·데이터 유지)
- **DB 변경**: 없음
- 박스·인용구·취소선 모양은 이미 쓴 글에도 바로 적용됩니다.

### 글쓰기 에디터
- 각주 추가: 번호는 자동으로 매겨지고 글 아래에 목록이 생김. 굵게·기울임·밑줄·취소선·글자색·형광펜 지정 가능
- 보기 화면에서 PC는 각주 번호에 마우스를 올리면 말풍선, 누르면 목록으로 이동. 터치 기기는 누르면 팝업
- 「스포일러」 버튼 추가: 표시한 줄이 보기 화면에서 접힌 상자로 보임. 에디터에서는 왼쪽 여백에 선으로 구간 표시
- 박스 메뉴에 「스포일러 주의」 안내 박스 추가
- 박스·인용구 안에서 엔터를 쳐도 줄마다 나뉘지 않고 한 덩어리로 이어짐
- 인용구·박스·구분선 메뉴에서 실제 모양을 미리 볼 수 있음
- 취소선을 그은 글자는 밝은 회색으로 표시(글자색을 따로 고르면 그 색 유지)
- 각주와 스포일러 버튼은 기본·간결·리뷰 게시판 글쓰기에서 사용. 스포일러 접기는 화면에서만 가리는 기능이라 비공개 수단이 아님

### 글쓰기 임시저장
- 기본·간결·리뷰·TRPG 글쓰기 내용을 3초마다, 화면을 떠날 때 자동 저장. 다시 열면 「이어 쓰기」 또는 지우기 선택
- 임시본은 글을 쓴 브라우저에만 저장되고, 글을 저장하면 삭제됨. TRPG 글 비밀번호는 저장하지 않음

### 페어 스킨
- 상세 화면에 「SD 자유배치」 추가(관리자): SD를 끌어서 옮기고 크기(50~200%) 조절. AU마다 따로 저장
- 이름·캐치프레이즈는 줄을 지키면서 SD의 좌우 순서를 따라 자리가 바뀜
- 3명 이상이 여러 줄로 접히는 좁은 화면에서는 기본 배치로 표시

### 버그 수정
- 페어 스킨에서 캐릭터가 3~5명일 때 말풍선이 왼쪽으로 쏠리고 두 번째 캐릭터가 내려가 보이던 문제 수정
- 일부 테마에서 박스 스타일 3의 글자가 배경에 묻혀 안 보이던 문제 수정
- 본문 인용구의 왼쪽 선이 디자인 색 대신 회색으로 나오던 문제 수정

바뀐 파일: `VERSION`, `api/skins.php`, `assets/activity.js`, `assets/draft.js`, `assets/editor.css`, `assets/richeditor.js`, `board/board.js`, `board/index.html`, `skins/pair/pair.css`, `skins/pair/pair.js`, `skins/pair/storage.php`, `skins/review/review.js`, `skins/review/review-editor.js`, `skins/trpg/trpg.js`, `skins/trpg/trpg-editor.js`

## 1.2.6 — 2026-12-24

**핵심 요약**: 그누보드 SQL 가져오기가 **여러 칸에 나뉜 본문을 하나로 합치고**, HTML 로그의 꾸밈과 글 비밀번호까지 옮깁니다. 가져오기 전에 실제 모습으로 미리 볼 수 있습니다. TRPG·페어 게시판에는 **카피라이트**를 달 수 있고, 페어 스킨의 편집창과 상세 화면도 새로 정리했습니다.

- **업데이트 방식**: `1.2.5` 위에 덮어쓰기 (기존 글·설정·데이터 유지)
- **DB 변경**: 카피라이트를 저장할 칸(`credits`)이 TRPG 게시판을 처음 열 때 자동으로 추가됩니다. 따로 할 일은 없습니다.
- 이미 가져온 글은 바뀌지 않습니다. 새 방식으로 다시 넣으려면 새 게시판으로 가져오거나, 「공간 비우기」 후 다시 가져와 주세요.

### 데이터 가져오기
- `wr_1_txt`, `wr_2_txt` … 처럼 나뉜 본문을 자동으로 찾아 번호순으로 합침. 다른 필드도 「본문」으로 여러 개 고르면 이어 붙임
- 조각 사이에 넣을 것(줄바꿈·없음·구분선) 선택. 일정한 글자 수로 잘린 로그는 「없음」을 자동 추천
- 원래 본문 칸이 64KB에서 잘린 중복본이면 자동으로 제외
- 본문과 필드 매칭 예시를 렌더링된 HTML 뷰어로 미리보기 (스크립트는 실행되지 않음)
- 미리보기의 필드 순서를 고정하고, 값이 없는 필드는 「비어 있음」으로 표시
- TRPG 게시판: 원본 필드를 「글 비밀번호」로 지정 가능. 비밀번호가 든 `wr_secret`은 자동 추천

### 카피라이트 (선택)
- TRPG 글쓰기의 「07 카피라이트」와 페어의 「기본 정보」에서 무엇·작가·링크를 여러 줄로 입력
- TRPG는 세션 로그 위, 페어는 상세 화면 맨 아래에 표시. 비워 두면 아무것도 나오지 않음

### 페어 스킨
- 상세 화면 배치 선택: 1안(탭과 내용이 양옆 프로필 사이, 기본값) / 2안(프로필 아래에 전체 폭)
- 「페어 목록」 링크를 다른 스킨과 같은 「← 목록」 버튼으로 변경
- 편집창 정리: 제목·저장 버튼 고정, 항목 묶음, 저장하지 않고 닫을 때 확인
- 두상·AU 배경 확대와 SD 크기(50~200%) 조절 추가
- 이미지 끌어다 놓기, 첨부 방식 기억, 이미지를 바꾸면 위치 초기화, 첨부에 실패하면 이전 이미지 유지

### 버그 수정
- 글 옵션에 HTML 표시가 없는 HTML 본문이 태그째 글자로 저장되던 문제 수정
- 기본·리뷰 스킨으로 가져올 때 `<style>` 등 로그의 꾸밈이 지워지던 문제 수정
- 여러 필드를 「본문」으로 고르면 마지막 것만 남던 문제 수정
- 나눠 보내는 큰 본문에서 「본문 아래에 붙이기」 항목이 본문 중간에 들어가던 문제 수정
- 페어 스킨에서 이미지를 확대한 상태로 끌 때 이동 거리가 어긋나던 문제와 SD 말풍선 높이 수정

바뀐 파일: `VERSION`, `admin/index.html`, `admin/admin.css`, `admin/import.js`, `admin/import-map.js`, `api/import.php`, `api/skins.php`, `api/trpg.php`, `assets/credits.js`, `board/index.html`, `skins/trpg/trpg.js`, `skins/trpg/trpg-editor.js`, `skins/pair/pair.css`, `skins/pair/pair.js`, `skins/pair/storage.php`

## 1.2.5 — 2026-12-24

**핵심 요약**: TRPG 세션 로그의 썸네일에서 **보일 위치와 확대**를 직접 지정할 수 있습니다. 페어 스킨의 상단 배경이 카드 밖으로 튀어나오던 문제도 고쳤습니다.

- **업데이트 방식**: `1.2.4` 위에 덮어쓰기 (기존 글·설정·데이터 유지)
- **DB 변경**: 위치를 저장할 칸(`thumb_pos`)이 TRPG 게시판을 처음 열 때 자동으로 추가됩니다. 따로 할 일은 없습니다.

### 썸네일 위치 지정
- 글 수정의 「04 썸네일」과 캠페인 설정의 「대표 썸네일」에서 미리보기를 끌거나 슬라이더로 가로·세로 위치와 확대(100~300%)를 조절
- 기본(16:9)과 와이드 보기(21:9) 미리보기를 함께 표시
- 목록 카드, 글 상단, 캠페인 페이지에 적용
- 원본 이미지는 잘리지 않으며, 위치를 지정하지 않은 기존 글은 지금처럼 가운데로 표시

### 버그 수정
- 세로로 긴 이미지의 편집기 미리보기가 실제 카드와 다르게 보이던 문제 수정
- 페어 스킨 상세의 상단 배경이 MONO·DASHBOARD·틀 테마에서 카드 밖으로 튀어나오던 문제 수정 (카드가 없는 기본 테마는 기존처럼 창 전체 폭으로 표시)

바뀐 파일: `VERSION`, `api/trpg.php`, `api/skins.php`, `skins/trpg/trpg.js`, `skins/trpg/trpg-editor.js`, `skins/trpg/trpg.css`, `skins/pair/pair.css`

## 1.2.4 — 2026-12-24

**핵심 요약**: TRPG 세션 로그를 **TXT 파일 첨부**로 올리면 본문을 DB가 아니라 서버의 비공개 파일로 저장합니다. 큰 본문을 DB에서 읽을 때 느려지는 호스팅에서 글 열람 지연을 줄이기 위한 변경입니다.

- **업데이트 방식**: `1.2.3` 위에 덮어쓰기 (DB 구조 변경 없음, 기존 글·설정·데이터 유지)
- **백업 주의**: 파일로 첨부한 본문은 DB에 사본이 없습니다. 백업하거나 서버를 옮길 때 `data/trpg-body/` 폴더도 함께 보관해 주세요.

### TRPG 본문 저장 위치 분리
- **RICH · HTML 코드 입력** 탭에서 저장: 기존처럼 DB에 저장
- **TXT 파일 첨부** 탭에서 저장: `data/trpg-body/`에 압축 파일로 저장 (외부에서 직접 열 수 없고, 비밀번호 확인 후에만 표시)
- **기존 글 옮기기**: 글 수정 → 「TXT 파일 첨부」 탭 → 그대로 저장 (파일을 다시 첨부하지 않아도 됨)
- 글 수정·삭제·일괄 삭제·공간 비우기·전체 초기화 시 본문 파일도 함께 정리

### 성능 개선
- 비밀번호로 잠긴 TRPG 글은 본문을 읽지 않고 잠금 화면을 표시
- 본문을 읽는 동안 같은 방문자의 다른 요청이 기다리지 않도록 개선

바뀐 파일: `VERSION`, `api/trpg.php`, `api/board.php`, `api/import.php`, `api/manage.php`, `api/skins.php`, `skins/trpg/trpg.js`, `skins/trpg/trpg-editor.js`

## 1.2.3 — 2026-12-24

**핵심 요약**: API 응답을 gzip으로 압축해 용량이 큰 TRPG 세션 로그의 전송량을 줄이고, 모바일 뮤직 플레이어와 OBI 테마 메뉴를 다듬었습니다.

- **업데이트 방식**: `1.2.2` 위에 덮어쓰기 (DB 구조 변경 없음, 기존 설정·데이터 유지)

### 성능 개선
- **API 응답 gzip 압축**: 서버가 API 응답을 압축해 주지 않는 호스팅에서도 1KB 이상의 응답을 압축해 전송(약 2.5MB TRPG 로그 예시: 약 0.15MB). gzip을 지원하지 않는 브라우저나 zlib 확장이 없는 서버에서는 기존처럼 원문으로 전송

### 모바일 UI 개선
- 뮤직 플레이어의 커버·제목·버튼 크기와 간격 축소
- OBI 테마 서랍 메뉴의 하위 메뉴 여백·구분선 조정 및 PC용 배경·그림자가 남던 문제 수정

### 저장소 정리
- 추가 스킨 `skins/movie`·`skins/clip`은 본체 저장소에서 빼고 [스킨 저장소](https://github.com/waSANkku/WAKKU_EDITION-skins)에서만 관리 (사이트에 이미 설치한 스킨은 그대로 유지)

바뀐 파일: `VERSION`, `api/lib.php`, `assets/frame-obi.css`, `assets/music.css`, `index.php`

## 1.2.2 — 2026-12-17

**핵심 요약**: 회원·관리자 프로필 아바타(댓글·방명록 원형 아바타 및 `관리자`/`작성자` 뱃지), 회원 모달 「내 활동」·「알림」·「회원 탈퇴」, 브라우저 이미지 자르기·90° 회전·자동 축소, 사이트 기본 OG 링크 썸네일과 후세터 비밀글 블라인드 썸네일을 추가했습니다.

- **업데이트 방식**: `1.2.1` 위에 덮어쓰기 (기존 설정·데이터 유지, 최초 접속 시 DB `v39`~`v40` 자동 마이그레이션)

### 신규 기능
- **회원 · 관리자 프로필 아바타 (`v39`)**
  - 회원 「내 정보」 및 관리자 「사이트 설정」에서 프로필 이미지를 설정·초기화할 수 있고, 교체·초기화·탈퇴·관리자 삭제 시 기존 이미지 파일을 즉시 삭제
  - 댓글과 방명록 작성자 영역에 설정된 원형 아바타(미설정 시 첫 글자 원형 폴백)와 알약형 `관리자`·`작성자` 뱃지 표시
  - `v1.2.0` 이전 기존 관리자 댓글·방명록·공지글에도 관리자 아바타·뱃지 자동 반영(비회원 닉네임 사칭 차단)
- **회원 모달 확장 (「내 활동」 · 「알림」 · 「회원 탈퇴」)**
  - 「내 활동」: 내가 쓴 게시글·방명록·댓글 모아보기 및 원글 바로가기
  - 「알림」: 내 게시글·방명록에 달린 새 댓글 알림, 계정 버튼 알림 점, 개별·전체 읽음 처리, 타인 비밀 댓글 본문 보호
  - 「회원 탈퇴」: 비밀번호 재확인 후 계정 삭제, 아바타 파일 삭제 및 글/댓글 작성자 연결 해제
- **이미지 자르기 · 90° 회전 · 자동 용량/해상도 축소 (`assets/image-crop.js`)**
  - 관리자 사이트 설정(프로필·OG 썸네일·파비콘·커서), 회원 프로필 이미지, 댓글·방명록 첨부, 관리자 소개 에디터 업로드 시 브라우저에서 자동 축소·압축해 저장 속도를 개선하고 대용량(5MB+) 이미지 업로드 실패를 방지
- **사이트 기본 OG 링크 썸네일 & 후세터 비밀글 블라인드**
  - 관리자 「사이트 설정」에서 기본 링크 썸네일(`og_image`) 설정 지원 (`index.php`, `page.php`, 후세터·앨범 공유 폴백 연동, 비공개 공간 OG 비노출)
  - 후세터(`fuse`) 방명록 비밀글·스포일러 글에 이미지가 첨부된 경우 블러 + 어두운 가림막 + 자물쇠 아이콘을 그린 `960×504` 블라인드 JPEG 썸네일 제공(기존 비밀글도 공유 시 자동 생성)

### 버그 수정 · UI 개선
- **댓글 · 방명록 작성자 UI 개편 및 공간별 표시 설정 (`v40`)**:
  - 네이버 블로그 스타일의 원형 아바타·2단 작성자/시각 배치·우측 편집/삭제 버튼 분리 적용
  - **관리자 → 게시판 관리 → 공간 설정**의 「작성자 표시」에서 게시판·방명록·앨범마다 **신버전 · 프로필 아바타형**과 **구버전 · 기존 간결형**을 선택 가능
- **페어 스킨 설치 및 TRPG 비밀번호 완화 반영**: 본체 내장 환경에서 페어 설치 시 불필요한 파일 패치 건너뛰기 및 오류 안내 개선, TRPG 글·후기 비밀번호 최소 길이 1자 이상 허용

새 파일: `assets/image-crop.js`

바뀐 파일: `VERSION`, `latest.json`, `CHANGELOG.md`, `index.php`, `page.php`, `admin/admin.css`, `admin/admin.js`, `admin/index.html`, `admin/member.js`, `album/index.html`, `api/activity.php`, `api/album.php`, `api/auth.php`, `api/comments.php`, `api/db.php`, `api/fuse.php`, `api/guestbook.php`, `api/index.php`, `api/ipban.php`, `api/lib.php`, `api/manage.php`, `api/member.php`, `api/skins.php`, `api/trpg.php`, `assets/activity.js`, `assets/comments.css`, `assets/comments.js`, `assets/site.js`, `assets/style.css`, `board/index.html`, `calendar/index.html`, `guestbook/guestbook.css`, `guestbook/guestbook.js`, `guestbook/index.html`, `skins/pair/install.php`, `skins/pair/pair.js`, `skins/trpg/trpg-editor.js`, `skins/trpg/trpg.js`, `themes/custom/index.html`, `themes/dashboard/dashboard.js`, `themes/dashboard/index.html`, `themes/mono/frame.html`, `themes/mono/intro.html`, `themes/mono/poster.html`

## 1.2.1 — 2026-12-16

**핵심 요약**: 후세터 방명록의 접은 글(`extra`) 수정 불가 문제와 누락된 수정 API 라우트를 고치고, 모바일 본문·접은 글 폰트 크기를 `14px`로 통일했습니다.

- **업데이트 방식**: `1.2.0` 위에 덮어쓰기 (DB 구조 변경 없음, 기존 설정·데이터 유지)

### 버그 수정
- **후세터 접은 글 수정 지원**: 공개 수정 폼(`guestbook/guestbook.js`)과 관리자 게시글 관리(`admin/admin.js`)에 접은 글(`extra`, 최대 5000자) 편집 입력칸 추가, `route_guestbook_edit`·`route_guestbook_edit_own` 백엔드 저장 및 본문 없는 접은 글 전용 수정 허용, 비밀글 열람 직후 원문 동기화
- **API 라우트 등록 복구**: `api/index.php`에 누락됐던 `guestbook_edit_own`·`comment_edit` 라우트 추가

### 모바일 UI 개선
- `assets/theme.js` 본문 글자 설정 대상(`BODY`)에 `.fuse-extra-body` 포함
- 모바일(`740px` 이하)에서 후세터 본문(`.guest-message`)과 접은 글(`.fuse-extra-body`) 기본 크기를 `14px`로 통일, 작성·수정창 접은 글 입력칸(`14px`) 정렬 및 `fuse.css` 캐시 버스터 추가

바뀐 파일: `admin/admin.js`, `api/guestbook.php`, `api/index.php`, `api/manage.php`, `assets/theme.js`, `guestbook/guestbook.css`, `guestbook/guestbook.js`, `skins/fuse/fuse.css`

## 1.2.0 — 2026-12-15

**핵심 요약**: 회원제·통합 로그인, 관리자 알림, 보안 설정(IP 차단·작성자 IP 기록), 이웃·외부 블로그 구독, 이모티콘 크기 설정을 추가하고, 전 테마 로그인/계정 UI와 주요 보안 취약점을 개선했습니다.

- **업데이트 방식**: `1.1.2` 위에 덮어쓰기 (기존 설정·데이터 유지, 최초 접속 시 DB `v36`~`v38` 자동 마이그레이션)
- **하위 호환성**: 회원제 기본값 `사용 안 함(off)` 유지, 기존 `/admin/` 비밀번호 로그인 그대로 동작

### 신규 기능
- **회원제 및 통합 로그인 (`v37`)**
  - 가입 방식 선택: `사용 안 함` / `자유 가입` / `관리자 승인제`, 가입 안내문 설정
  - 관리자 통합 로그인: 회원제 활성화 시 **관리자 로그인 아이디** 설정·변경 지원 (공개 API 비노출)
  - 공간별 권한 분리: 열람(`전체 공개` / `회원 공개` / `관리자 전용`), 작성(`관리자만` / `회원` / `누구나`)
  - 회원 활동 지원: 일반 게시판(기본·간결하게 스킨) 리치 텍스트 글쓰기, 본인 글·댓글·방명록 무비밀번호 수정·삭제, 내 정보 수정, 30일 자동 로그인
  - 회원 관리: 가입 승인·정지·메모·비밀번호 재설정, 비공개 공간 최근 글·이웃 피드 유출 차단
- **관리자 「알림」 탭**
  - 통합 조회: 새 댓글·방명록·회원 게시글·가입 승인 대기·받은 이웃 신청 (관리자 본인 작성 제외)
  - 관리 기능: 미확인 뱃지, 종류·기간 필터, 개별/전체 읽음 처리, 대상 글 바로 열기
- **「보안 설정」 탭 신설 및 IP 차단 (`v38`)**
  - 메뉴 분리: 사이드바 환경 설정에「보안 설정」신설, 기존 **스팸 방지 키워드**와 **IP 차단** 통합 관리
  - IP 차단 규칙: 단일 IPv4·IPv6, 와일드카드(`1.2.3.*`), CIDR(`1.2.3.0/24`), 기간(`영구`/`1일`/`7일`/`30일`), 사유 메모
  - IP별 차단 범위 선택: `쓰기·가입·로그인 차단` / `사이트 전체 접속 차단` (`/admin/` 로그인 복구 경로 예외)
  - 안전장치: 관리자 본인 IP 표시 및 실수 차단 방지
  - 작성자 IP 기록·원클릭 차단: 신규 댓글·방명록·회원 글·회원 계정에 IP 기록(관리자 전용 표시), 목록에서 원클릭 차단(기존 댓글·방명록은 `ip_hash` 기반 차단 지원)
- **이웃 · 외부 블로그 구독 (`v36`)**
  - 구독 지원: WAKKU 상호 이웃 신청/수락 및 외부 블로그(네이버·티스토리·RSS/Atom) 구독
  - 관리자 새글 피드: 이웃당 최신 10건 수집, 기간 범위 필터, 읽음 기준 관리
  - 배너 연동: 파도타기 배너 중복 없는 연결, 이웃 새글 `N` 뱃지 표시
- **이모티콘 표시 크기 설정**
  - 기본 크기 `100×100px` 상향, 관리자에서 `16~320px` 가로·세로 지정 및 미리보기 지원

### 디자인 · UI 개선
- **통합 로그인·회원가입 모달 리디자인**
  - 상단 탭 제거, 로그인 창 하단 `회원가입` 버튼 / 가입 창 하단 `로그인` 링크 전환 구조로 단순화
  - 테마 종이 카드 토큰(`--pbg`, `--pnk`, `--dash-radius`) 연동으로 전 테마 일관성 확보
  - 회원 전용 게시판 메뉴 자물쇠(`🔒`) 표시(로그인 시 자동 해제)
- **전 테마 계정 버튼(`.site-account`) PC/모바일 최적화**
  - SPACE ODDITY · MONO · DASHBOARD · DESKTOP · NEWSPAPER · KV · MAG · OBI · HUD · GRID 테마별 PC 메뉴 톤 맞춤 및 모바일 버튼 정렬 개선
- **틀 테마 5종(`GRID`·`HUD`·`KV`·`MAG`·`OBI`) 모바일 서랍 수정**
  - 하단 계정 영역 배경·여백·스크롤 여백 통일
  - `GRID` 틀 모바일에서 서랍 열림 시 상단 바 `backdrop-filter`로 서랍이 갇히던 현상 수정
- **관리자 화면 정리**
  - 배너·이웃 수정을 인라인 폼으로 통일
  - 목록 빈 상태 안내(`.hint`) 여백·테두리 디자인 통일

### 보안 및 버그 수정
- **리뷰 API 접근 통제**: 리뷰 스킨 게시판 외 접근 및 비밀번호 잠금 글 조회 차단
- **PDF 미리보기 보안**: `isEvalSupported: false` 적용으로 악성 PDF 스크립트 실행 차단(CVE-2024-4367)
- **이모티콘 등록 수정**: 신규 이모티콘 등록 시 ID 호환성 오류 해결

새 파일: `admin/member.js`, `admin/notifications.js`, `admin/security.js`, `api/ipban.php`, `api/member.php`, `api/neighbor.php`, `api/notifications.php`

바뀐 파일: `index.php`, `page.php`, `admin/admin.css`, `admin/admin.js`, `admin/emoticon.js`, `admin/index.html`, `album/album.js`, `album/index.html`, `api/activity.php`, `api/auth.php`, `api/board.php`, `api/comments.php`, `api/db.php`, `api/guestbook.php`, `api/home.php`, `api/index.php`, `api/lib.php`, `api/manage.php`, `api/review.php`, `assets/activity.js`, `assets/banner-panel.css`, `assets/banners.js`, `assets/comments.css`, `assets/comments.js`, `assets/dashboard.css`, `assets/frame-grid.css`, `assets/frame-hud.css`, `assets/frame-kv.css`, `assets/frame-mag.css`, `assets/frame-obi.css`, `assets/site.js`, `assets/style.css`, `board/board.css`, `board/board.js`, `board/index.html`, `calendar/calendar.js`, `calendar/index.html`, `guestbook/guestbook.js`, `guestbook/index.html`, `themes/custom/custom.css`, `themes/custom/index.html`, `themes/custom/render.js`, `themes/dashboard/dashboard.css`, `themes/dashboard/dashboard.js`, `themes/dashboard/index.html`, `themes/mono/frame-home.css`, `themes/mono/frame-home.js`, `themes/mono/frame.html`, `themes/mono/home.css`, `themes/mono/home.js`, `themes/mono/intro.html`, `themes/mono/poster.html`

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
