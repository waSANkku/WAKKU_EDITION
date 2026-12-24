# WAKKU HOME

바이브 코딩으로 어디까지 만들 수 있을까? 로 제작한 **개인 홈페이지**입니다. 
기본 구성: TRPG 백업 게시판, 페어 게시판, 후세터, 방명록, 캘린더, 앨범(구글 드라이브 API 연동)

- PHP 7.4+ / MariaDB(MySQL)
아보카도 에디션에서 넘어오실 경우 본인 호스팅사이트(가비아/카페24/아이비 등)에서 서버이전 신청하셔야 합니다
(* 무료 호스팅 쓰고 있으면 이전 지원이 안될 확률이 높음...!!! 참고하세요) 

- 혹시라도 이전하는 경우 **계정/DB 백업** 무조건 신청하시고, FTP에서 백업 파일 다운로드 받아두셔야 합니다.
  이전하다가 데이터 날아갔어요: 저한테 물어보시면 안됩니다~!~!!
  이전하시는 분들은 별도로 연락주시면 힘닿는 선에서 최대한 백업 도와드립니다
 
## 화면

| | |
|---|---|
| <img src="docs/screenshots/01-home.png" alt="메인 화면"> **메인 화면** | <img src="docs/screenshots/02-board-list.png" alt="게시판 목록"> **게시판** |
| <img src="docs/screenshots/03-board-post.png" alt="게시글"> **게시글 보기** | <img src="docs/screenshots/04-guestbook.png" alt="방명록"> **방명록** |
| <img src="docs/screenshots/05-calendar.png" alt="캘린더"> **캘린더**  | <img src="docs/screenshots/08-write-editor.png" alt="글쓰기 편집기"> **글쓰기** (RICH · HTML · PDF) |


<img src="docs/screenshots/06-mobile-home.png" alt="모바일 메인" width="240"> <img src="docs/screenshots/07-mobile-calendar.png" alt="모바일 캘린더" width="240">

### 관리자

| | |
|---|---|
| <img src="docs/screenshots/09-admin-boards.png" alt="게시판 관리"> **게시판 관리** | <img src="docs/screenshots/10-admin-site-settings.png" alt="사이트 설정"> **사이트 설정** |
| <img src="docs/screenshots/11-theme-studio.png" alt="꾸미기"> **꾸미기** (메인 화면 디자인) | |

## 할 수 있는 것

- **게시판** — 리치 에디터(굵게·색·정렬·이미지·링크), HTML 직접 입력, PDF 올리기. 
- **방명록·댓글** — 방문자가 닉네임과 삭제 비밀번호로 남겨요. 스팸 키워드 차단과 도배 방지가 있어요.
- **캘린더** — 월간 달력, 여러 날 일정, 반복 일정(매일·매주·매월·매년), 색상 지정, 공휴일 표시.
- **앨범** — 사진 묶음 올리기. Google Drive 연동 지원.
- **스킨** — 기본 / 간결, 그리고 방명록 후세터·리뷰·TRPG·캐릭터 페어 같은 특수 스킨. 박제 카드·영화 티켓 같은 추가 스킨은 [WAKKU_EDITION-skins](https://github.com/waSANkku/WAKKU_EDITION-skins)에서 따로 받아요.
- **관리자** — 게시판·메뉴·페이지 관리, 글 관리, 메인 화면 꾸미기(테마 스튜디오), 배너, 사이트 설정.
- **보안** — 외부 서비스 API 키는 암호화해 DB에 저장하고 화면에는 다시 보여주지 않아요. 관리자 비밀번호는 관리자 화면에서 바꿀 수 있고, 바꿔도 저장된 API 키는 유지돼요.
- **가져오기** — 그누보드5 DB 백업(.sql)의 게시판·방명록 글을 옮겨올 수 있어요. (회원 정보·회원 비밀번호·IP는 옮기지 않아요.)

## 설치 (호스팅)

필요한 것: PHP 7.4 이상, MariaDB(MySQL) 빈 DB 1개, FTP. 서버 확장은 `pdo_mysql`, `mbstring`이 필수이고 `openssl`, `gd`, `fileinfo`, `curl`이 있으면 모든 기능을 쓸 수 있어요.

1. 호스팅에서 이 사이트 전용 **빈 DB**를 만들고 DB 아이디·비밀번호를 적어 둬요.
2. 파일을 사이트 폴더(`public_html` 등)에 올려요. **`.htaccess`도 꼭 같이** 올려야 해요(숨김 파일 표시를 켜야 보여요).
3. 사이트 주소로 접속하면 설치 화면이 열려요. 서버 점검 결과를 확인하고 DB 정보와 관리자 비밀번호(12자 이상)를 입력해요.
4. 설치가 끝나면 `내주소/admin/`에서 로그인해요.
5. 호스팅에서 HTTPS(SSL)를 켜요.

> `api/config.php`에는 DB 비밀번호가 들어 있어요. 절대 공개 저장소나 메신저로 보내지 마세요.

더 자세한 그림 설명은 저장소의 [`INSTALL-GUIDE.html`](INSTALL-GUIDE.html)(설치)과 [`ADMIN-GUIDE.html`](ADMIN-GUIDE.html)(관리자 사용법)에 있어요. GitHub에서는 열리지 않으니 내려받아서 브라우저로 열어 보세요. 관리자 기능 설명은 [`INSTALL.md`](INSTALL.md)에도 있어요.

## 라이선스

[PolyForm Noncommercial License 1.0.0](LICENSE) 
— 개인·취미·비영리 목적으로는 자유롭게 쓰고 고치세요
**판매나 영리 목적의 사용 ❌❌❌**

이 저장소에 포함된 외부 글꼴(`skins/pair/*-OFL.txt` 등)과 CDN으로 불러오는 라이브러리(Quill, CodeMirror, pdf.js, Font Awesome 등)는 각자의 라이선스를 따라요.
