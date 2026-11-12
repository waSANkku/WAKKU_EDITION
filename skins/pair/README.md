# 페어 스킨 · 로컬 시안

- 기존 `board/`의 `NHPair` 스킨 훅으로 렌더링합니다. 공통 배경·내비게이션·테마·플레이어는 기존 홈이 담당합니다.
- 관리자 공간 설정에서 **캐릭터 페어** 스킨을 선택할 수 있습니다.
- `tools/pair-demo-init.php`는 로컬 DB에 `pair` 게시판과 메뉴만 추가합니다. 기존 게시판과 글은 수정하지 않습니다.
- 샘플 로그·별칭은 `data/pair-demo.sqlite`에 분리되어 있습니다. `data.php`는 AU, 참가자 이름과 별칭을 실제 조인하여 두 캐릭터가 모두 등장한 로그를 반환합니다.
- 프로필 편집은 로컬 시안 기능으로 브라우저 저장소에 저장됩니다. 현재 운영용 글 작성, 이미지 업로드, 서버 프로필 저장, 공개 권한 기능은 구현되어 있지 않습니다.
- 스포일러 접기는 화면 표시 기능입니다. 비공개 접근 제어를 대신하지 않습니다.
- 기존 `/skins/pair/` 주소는 홈 안의 페어 게시판으로 이동합니다.

로컬 주소: `http://127.0.0.1:8093/?p=board%2F%3Fboard%3Dpair`

두상 이미지는 편집 창에서 첨부할 수 있습니다(3MB 이하 PNG/JPG/WebP/GIF). 긴 변 640px 이하의 WebP로 변환하여 브라우저에 저장하며, 서버에는 업로드하지 않습니다. AU마다 나이·성별·키·직업 및 두상을 따로 저장합니다.

페어 목록: 기본 진입 시 두상·이름·관계·기념일을 보여주는 검색 가능한 목록이 표시됩니다. #/pair/1~3으로 상세에 진입하고 목록으로 돌아갈 수 있습니다. 샘플 페어별 브라우저 저장소는 분리됩니다. 기념일은 AU마다 이름과 날짜를 편집하며, 한국 날짜 기준으로 D+/D−/D-DAY를 계산합니다.


## 이미지 티켓
목록은 대표 이미지 배경 + 독립 SD 두 장 + 페어명/관계 + D-day 절취선 영역으로 구성됩니다. 프로필 편집의 ‘목록 티켓 이미지’에서 배경/각 SD를 첨부할 수 있으며(각 5MB 이하), AU별 브라우저 저장소에 저장됩니다. 목록은 오리지널 AU의 이미지를 사용합니다. SD 이미지는 상세와 AU 옷장에도 반영됩니다. 투명 PNG/WebP의 알파를 보존해 WebP로 저장합니다. 배경은 긴 변 1600px, SD는 640px 이하로 변환합니다.

### 샘플 배경 생성 기록
- 방식: 내장 imagegen 도구
- 저장 파일: `skins/pair/ticket-coast.png`
- 최종 프롬프트:

> Create a wide cinematic background illustration for a horizontal character-pair archive ticket. Quiet coastal railway at blue hour, distant ocean horizon, tiny warm station lights, pale blue evening sky with soft clouds. Restrained Japanese animation background painting, textured and atmospheric, deep navy and dusty teal. No people, no characters, no text, no typography, no logo, no frame. Landscape 3:1 composition. Left half darker and uncluttered for overlaid titles, right half scenic with empty foreground where two chibi characters will be composited by the application. This is a background asset only.

포스터형 업데이트: 목록의 절취선/분리 영역을 없애고 큰 캐릭터명·윤곽선 코드네임·SD를 대표 배경 위에 배치합니다. D-day는 목록과 상세 모두 숫자만 표시합니다. AU 선택과 프로필 편집은 상세 전체 너비의 상단 도구 영역으로 이동했습니다.

HUD 포스터: 페어명(가장 큰 타이포) / 두 캐릭터 이름 / 페어 캐치프레이즈를 구분합니다. 프로필 편집에서 AU별 페어명과 페어 캐치프레이즈를 저장할 수 있습니다. SD는 대형 페어명의 일부와 겹치며 D-day는 숫자만 표시합니다.

영문명 타이포 정리: 작은 페어 영문명은 윤곽선을 제거한 500 두께 글자로 표시하고, 큰 배경 코드네임만 0.45px 윤곽선을 사용합니다. 배지와 장식선은 포스터별 저채도 강조색을 공유합니다. 참고 작업: https://koikoi.me/Arknights-Characters-intro-copy . Pinterest 검색은 접근 제한으로 개별 핀을 확인하지 못했습니다.

말풍선은 AU·캐릭터별 배경색을 저장하며 WCAG 상대 휘도에 따라 흑백 텍스트를 자동 적용합니다. 목록과 상세에 표시됩니다. 커서 패럴랙스는 배경(역방향 7/4px)과 SD(정방향)에만 적용되고 글자·배지·D-day는 고정입니다. 터치/모션 감소 설정에서는 움직이지 않습니다. 배경 캐릭터 영문은 Allura 필기체, 불투명도 5%입니다. 글꼴은 Google Fonts에서 가져왔으며 Allura-OFL.txt 라이선스를 포함합니다.


목록 전용 및 다인 업데이트: 말풍선과 색상 입력을 제거했습니다. 깊이감은 배경과 주요 텍스트에만 적용하고 SD·배지·D-day는 고정합니다. 배경 필기체는 Pinyon Script로 교체했으며 캐릭터명이 아닌 페어 영문명을 Title Case로 표시합니다. `font-preview.html`에서 Pinyon Script와 Italianno를 비교할 수 있습니다. 두 글꼴의 OFL 라이선스를 포함했습니다.

각 포스터 아래 ‘목록 설정’에서 상세 페이지 없이 목록에만 표시하는 옵션, 페어명·영문명·캐치프레이즈·대표 이미지 및 2~5명 각각의 이름·코드네임·SD를 저장할 수 있습니다. 3인 이상은 목록 전용으로 처리하며 해당 상세 주소로 직접 들어가도 목록을 표시합니다. 이 설정은 현재 브라우저 저장소에 저장됩니다. 5인 샘플 ‘다섯 번째 새벽’을 추가했습니다.

다인 SD 자동 배치: 3/4/5인에 따라 SD 영역 폭을 단계적으로 넓히고, 슬롯 폭을 (영역 폭 + 겹침 × (인원-1)) / 인원으로 계산합니다. 인원이 많을수록 겹침을 늘립니다. SD는 제목/배경 영문보다 앞에 표시되며 커서 모션 대상에서 제외됩니다. 기본 샘플 SVG는 좌우 여백을 줄인 viewBox로 표시합니다.
