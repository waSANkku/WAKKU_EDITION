'use strict';
// 프리셋 블루프린트 (v2 모듈형): 8개 기본 프리셋(MAG·OBI·HUD·KV·GRID·DESKTOP·NEWSPAPER·DASHBOARD)을
// 1안(기본 미리보기 1:1 복제)과 2안(모던 재구성) 두 가지 버전의 통합 그룹·요소 트리로 제공합니다.
window.WakkuThemePresets = (() => {
  const newId = () => Math.random().toString(36).slice(2, 10);
  const baseLayer = (type, name, o = {}) => ({
    id: newId(), parent: '', cardSlot: 0, locked: false, type, name, hidden: false,
    bgc: '', bga: 100, pad: [0, 0, 0, 0], bw: 0, bc: '', bstyle: 'solid', bsides: null,
    rad: 0, shd: 0, shx: 0, shy: 0, shc: '', blur: 0, clip: '', clipSize: 18,
    anchor: '', deco: false, mHidden: false, grow: 0, maxW: 0, mobileIndependent: false,
    d: { x: 0, y: 0, w: 100, r: 0 }, m: null,
    opacity: 100, anim: 'none', amp: 30, speed: 100, depth: 0, link: '',
    ...o,
  });
  const mkGroup = (name, o = {}, children = []) => {
    const g = baseLayer('group', name, {
      groupShape: '', ar: 60, gc: '', gc2: '', gang: 135, ga: 100, gfit: 'cover', gimg: '', gs: '',
      layout: 'col', hMode: 'auto', gap: 10, gAlign: 'stretch', gJustify: 'start', gWrap: false,
      cols: 2, colTemplate: '', mStack: true, winTitle: '',
      d: { x: 0, y: 0, w: 100, r: 0 },
      ...o,
    });
    const list = [g];
    for (const child of children) {
      if (Array.isArray(child)) {
        const [first, ...rest] = child;
        first.parent = g.id;
        list.push(first, ...rest);
      } else {
        child.parent = g.id;
        list.push(child);
      }
    }
    return list;
  };
  const mkText = (name, text, o = {}) => baseLayer('text', name, {
    text, size: 14, ms: 0, color: '', font: '', weight: 400, align: 'left',
    spacing: 0, lh: 140, glow: '', italic: false, vertical: false,
    strokeW: 0, strokeC: '', skewX: 0, binding: '', openMode: 'page',
    ...o,
  });
  const mkWidget = (name, kind, o = {}) => baseLayer('widget', name, {
    kind, text: '', due: '', mode: 'marquee', shape: 'line', sh: 2,
    fmt: '24', look: '', sec: false, rows: 4, board: true, date: true,
    recentStyle: '', dateFmt: '', dateSub: false, menuStyle: '',
    eventLimit: 3, eventTime: true, eventStyle: '',
    musicLayout: 'bar', musicCover: 'square', musicCoverSize: 0,
    bannerCount: 4, bannerLines: 1,
    size: 14, ms: 0, color: '', font: '', weight: 400, align: 'left',
    spacing: 0, lh: 140, glow: '', italic: false, vertical: false,
    strokeW: 0, strokeC: '', skewX: 0, binding: '', openMode: 'page',
    ...o,
  });
  const mkShape = (name, shape, o = {}) => mkWidget(name, 'shape', {
    shape, sh: shape === 'barcode' ? 28 : shape === 'stripes' ? 10 : 2, ...o,
  });

  const flat = (...items) => items.flat(Infinity);

  // ==================== 1안: 기본 미리보기와 동일한 구성·배치 ====================
  const BLUEPRINTS_V1 = {
    // 1. MAG COVER 1안
    j: () => ({
      name: 'MAG COVER 편집본',
      frame: 'j',
      bg: { color: '#2a3150', grad: '#3a2440', angle: 160 },
      colors: { paper: '#faf8f3', ink: '#111111', pt: '#e6261f', pt2: '#666666', pa: '#e6261f', pbg: '#faf8f3', pnk: '#111111' },
      layers: flat(
        mkText('호수 · 계절 (제호 위)', 'NO.00 · 호수와 계절을 적어 주세요', {
          anchor: 'top-left', size: 10.5, weight: 700, spacing: 14, color: '#ffffffe6',
          d: { x: 2.2, y: 1.7, w: 38, r: 0 },
        }),
        mkGroup('표지 왼쪽 칼럼', {
          anchor: 'bottom-left', layout: 'col', gap: 16, gAlign: 'start', maxW: 300,
          d: { x: 2.2, y: 24, w: 28, r: 0 },
        }, [
          mkGroup('날짜 스티커 그룹', {
            layout: 'row', gap: 14, gAlign: 'center',
          }, [
            mkGroup('날짜 도형 그룹', {
              groupShape: 'circle', gc: 'token:fa', ga: 100, maxW: 78,
              shd: 20, shy: 8, shc: '#000000',
              layout: 'col', gap: 0, gAlign: 'stretch', gJustify: 'center',
            }, [
              mkWidget('오늘 날짜 숫자', 'date', {
                dateFmt: 'badge', size: 28, weight: 900, font: 'Playfair Display',
                color: '#ffffff', align: 'center',
              }),
            ]),
            mkWidget('오늘 일정', 'events', {
              grow: 1, size: 12, color: '#ffffffd9', eventLimit: 3, eventTime: true,
            }),
          ]),
          mkGroup('표지 소개 그룹', {
            layout: 'col', gap: 8, gAlign: 'start',
          }, [
            mkText('표지 헤드라인', '표지 헤드라인을 적어 주세요', {
              size: 24, weight: 900, lh: 125, font: 'Noto Serif KR', color: '#ffffff',
            }),
            mkText('소개 문구', '나만의 홈페이지에 오신 것을 환영해요.', {
              size: 13, lh: 160, color: '#ffffffe6',
            }),
            mkWidget('소개 읽기 버튼', 'button', {
              text: '소개 읽기', size: 11, weight: 600, color: '#ffffff',
              bgc: '#00000073', bsides: [1, 1, 1, 1], bc: '#ffffffb3', pad: [7, 13, 7, 13],
              openMode: 'popup', link: 'themes/mono/intro.html',
            }),
          ]),
        ]),
        mkGroup('오른쪽 목차 그룹', {
          anchor: 'bottom-right', layout: 'col', gap: 8, gc: '#0f0f12', ga: 58, blur: 12,
          bsides: [1, 1, 1, 1], bc: '#ffffff38', pad: [14, 16, 14, 16], maxW: 270,
          d: { x: 2.2, y: 24, w: 22, r: 0 },
        }, [
          mkText('목차 제목', 'RECENT CONTENTS · 최근 글', {
            size: 10, weight: 700, spacing: 14, color: 'token:fa',
          }),
          mkWidget('최근 글 목차', 'recent', {
            recentStyle: 'card', rows: 5, size: 12.5, color: '#ffffff',
          }),
        ]),
        mkGroup('하단 띠지 그룹', {
          anchor: 'bottom-full', layout: 'grid', colTemplate: 'minmax(0, 1fr) 310px',
          gap: 0, gAlign: 'stretch', gc: 'token:paper', ga: 100, bsides: [3, 0, 0, 0], bc: 'token:fa',
          d: { x: 0, y: 0, w: 100, r: 0 },
        }, [
          mkGroup('하단 음악 칸', {
            layout: 'col', gap: 8, pad: [14, 24, 16, 28],
          }, [
            mkText('음악 제목', '음악', {
              size: 10, weight: 700, spacing: 14, color: 'token:fa',
            }),
            mkWidget('음악 바', 'music', {
              musicLayout: 'bar', size: 13, color: 'token:ink',
            }),
          ]),
          mkGroup('하단 배너 칸', {
            layout: 'col', gap: 8, gAlign: 'start', pad: [14, 28, 16, 24],
            bsides: [0, 0, 0, 1], bc: 'token:line',
          }, [
            mkText('배너 제목', '배너', {
              size: 10, weight: 700, spacing: 14, color: 'token:fa',
            }),
            mkWidget('배너 목록', 'banner-list', {
              bannerCount: 4, bannerLines: 1, size: 11, color: 'token:ink',
            }),
            mkWidget('배너 전체 보기', 'banner', {
              text: '배너 전체 보기 ↗', size: 11, weight: 700, color: 'token:fa',
              bgc: '#00000000', bsides: [0, 0, 0, 0],
            }),
          ]),
        ]),
      ),
    }),

    // 2. OBI 1안
    o: () => ({
      name: 'OBI 편집본',
      frame: 'o',
      bg: { color: '#3a3550', grad: '#2a2622', angle: 160 },
      colors: { paper: '#f5f0e4', ink: '#111111', pt: '#c83e2b', pt2: '#5a554c', pa: '#c83e2b', pbg: '#f5f0e4', pnk: '#111111' },
      layers: flat(
        mkGroup('권수 명패 그룹', {
          anchor: 'top-right', layout: 'row', gap: 10, gAlign: 'start', mStack: false,
          gc: 'token:paper', ga: 100, bsides: [2, 2, 2, 2], bc: '#111111',
          shx: 7, shy: 7, shd: 0, shc: 'token:fa', pad: [18, 14, 16, 14], maxW: 104,
          d: { x: 2.3, y: 4.2, w: 8, r: 0 },
        }, [
          mkText('명패 지은이', '지은이 이름을 적어 주세요', {
            vertical: true, size: 10.5, weight: 600, spacing: 20, lh: 120,
            font: 'Noto Serif KR', color: 'token:pt2',
          }),
          mkText('명패 제목 (세로)', '', {
            binding: 'site.title', vertical: true, size: 28, weight: 900, spacing: 10, lh: 110,
            font: 'Noto Serif KR', color: 'token:ink',
          }),
          mkGroup('권수 도형 그룹', {
            anchor: 'bottom-left', d: { x: -14, y: -16, w: 50, r: 0 },
            groupShape: 'circle', gc: 'token:fa', ga: 100, maxW: 50,
            shd: 10, shy: 4, shc: '#000000',
            layout: 'col', gap: 2, gAlign: 'center', gJustify: 'center',
          }, [
            mkText('권수 숫자', '1', {
              size: 19, weight: 900, lh: 100, font: 'Noto Serif KR', color: '#fff8ec', align: 'center',
            }),
            mkText('권수 단위', '권', {
              size: 8.5, weight: 700, lh: 100, color: '#fff8ec', align: 'center',
            }),
          ]),
        ]),
        mkGroup('하단 띠지 그룹', {
          anchor: 'bottom-full', layout: 'grid', colTemplate: 'minmax(0, 1fr) minmax(0, 1.04fr) minmax(0, .8fr)',
          gap: 0, gAlign: 'stretch', gc: 'token:fa', ga: 100,
          shd: 28, shy: -12, shc: '#000000', pad: [22, 30, 22, 30],
          d: { x: 0, y: 0, w: 100, r: 0 },
        }, [
          mkGroup('띠지 캐치카피 그룹', {
            layout: 'col', gap: 10, gAlign: 'start', gJustify: 'center', pad: [0, 26, 0, 0],
          }, [
            mkText('띠지 머리말 (VOL.)', 'VOL.00 · 수록 내용을 적어 주세요', {
              size: 10.5, weight: 700, spacing: 20, lh: 130, font: 'Noto Serif KR', color: '#fff8ec',
            }),
            mkText('띠지 큰 문구', '띠지에 들어갈 큰 문구를 적어 주세요', {
              size: 28, weight: 900, lh: 125, spacing: -3, font: 'Noto Serif KR', color: '#fff8ec',
            }),
            mkText('소개 문구', '나만의 홈페이지에 오신 것을 환영해요.', {
              size: 13, lh: 170, color: '#fff8ecea',
            }),
            mkWidget('소개 읽기', 'button', {
              text: '소개 읽기', size: 12, weight: 700, font: 'Noto Serif KR', color: '#fff8ec',
              bgc: '#00000000', bsides: [0, 0, 2, 0], bc: '#fff8ec', pad: [0, 0, 3, 0],
              openMode: 'popup', link: 'themes/mono/intro.html',
            }),
          ]),
          mkGroup('수록 목차 칸', {
            layout: 'col', gap: 10, pad: [16, 18, 16, 18], gc: 'token:paper', ga: 100,
          }, [
            mkText('목차 제목', '수록 목차 · 최근 글', {
              size: 10.5, weight: 700, spacing: 12, font: 'Noto Serif KR', color: 'token:fa',
            }),
            mkWidget('점선 최근 글', 'recent', {
              recentStyle: 'dotted', rows: 5, size: 12.5, color: 'token:ink',
            }),
          ]),
          mkGroup('오늘 · 음악 · 바코드 칸', {
            layout: 'col', gap: 0, gc: 'token:paper', ga: 100, bsides: [0, 0, 0, 1], bc: 'token:line',
          }, [
            mkGroup('오늘 칸', {
              layout: 'row', gap: 10, gAlign: 'start', gJustify: 'between', pad: [16, 18, 12, 18],
            }, [
              mkGroup('오늘 일정 칸', {
                grow: 1, layout: 'col', gap: 4,
              }, [
                mkText('오늘 라벨', '오늘 · 일정', {
                  size: 10.5, weight: 700, spacing: 12, font: 'Noto Serif KR', color: 'token:fa',
                }),
                mkWidget('오늘 일정', 'events', {
                  eventLimit: 2, eventTime: true, size: 12, color: 'token:pt2',
                }),
              ]),
              mkWidget('오늘 날짜', 'date', {
                dateFmt: 'dd', dateSub: true, size: 42, weight: 900, lh: 90,
                font: 'Noto Serif KR', color: 'token:fa', align: 'right',
              }),
            ]),
            mkGroup('음악 칸', {
              layout: 'col', gap: 4, pad: [10, 18, 12, 18], bsides: [1, 0, 0, 0], bc: 'token:line',
            }, [
              mkText('음악 제목', '음악', {
                size: 10.5, weight: 700, spacing: 12, font: 'Noto Serif KR', color: 'token:fa',
              }),
              mkWidget('음악 바', 'music', {
                musicLayout: 'bar', size: 12, color: 'token:ink',
              }),
            ]),
            mkGroup('바코드 · 배너 칸', {
              layout: 'row', gap: 10, gAlign: 'end', gJustify: 'between', pad: [12, 18, 16, 18],
              bsides: [1, 0, 0, 0], bc: 'token:line',
            }, [
              mkShape('바코드', 'barcode', {
                color: 'token:ink', sh: 28, maxW: 118,
              }),
              mkGroup('바코드 안내 칸', {
                layout: 'col', gap: 2, gAlign: 'end',
              }, [
                mkText('바코드 아래 문구', 'ISBN 000-0-0000-0000-0', {
                  size: 9, weight: 500, spacing: 6, lh: 135,
                  font: 'Noto Serif KR', color: 'token:pt2', align: 'right',
                }),
                mkWidget('배너 전체 보기', 'banner', {
                  text: '배너 전체 보기 ↗', size: 10, weight: 700, font: 'Noto Serif KR',
                  color: 'token:fa', bgc: '#00000000', bsides: [0, 0, 0, 0],
                }),
              ]),
            ]),
          ]),
        ]),
      ),
    }),

    // 3. HUD 1안
    s: () => ({
      name: 'HUD 편집본',
      frame: 's',
      bg: { color: '#12182b', grad: '#0b0d10', angle: 155 },
      colors: { paper: '#f3f4f1', ink: '#111111', pt: '#557200', pt2: '#d6ff38', pa: '#557200', pbg: '#ffffff', pnk: '#111111' },
      layers: flat(
        mkShape('HUD 모서리 프레임', 'corners', {
          anchor: 'full', deco: true, pad: [14, 14, 54, 14], color: 'token:fa',
        }),
        mkShape('HUD 왼쪽 눈금자', 'ruler', {
          anchor: 'top-left', deco: true, color: 'token:fa', opacity: 85,
          d: { x: 1.25, y: 16, w: 2, h: 420, r: 0 },
        }),
        mkShape('HUD 중앙 조준선', 'crosshair', {
          anchor: '', deco: true, color: 'token:fa',
          maxW: 170, d: { x: 45.5, y: 28, w: 13.3, r: 0 },
        }),
        mkGroup('왼쪽 위 배지', {
          anchor: 'top-left', layout: 'row', gap: 7, gAlign: 'center', mStack: false,
          d: { x: 2.8, y: 11.5, w: 28, r: 0 },
        }, [
          mkShape('상태 점', 'circle', {
            maxW: 7, sh: 7, color: 'token:fa',
          }),
          mkText('배지 글자', 'ARCHIVE // 2026', {
            size: 10, weight: 600, spacing: 14, font: 'Chakra Petch', color: '#ffffff',
          }),
        ]),
        mkGroup('워터마크 날짜 · 일정', {
          anchor: 'top-left', layout: 'col', gap: 6, maxW: 560,
          d: { x: 2.8, y: 15, w: 42, r: 0 },
        }, [
          mkWidget('외곽선 날짜', 'date', {
            dateFmt: 'm.dd', dateSub: false, font: 'Syne', size: 150, weight: 800, lh: 85,
            spacing: -5, color: '', strokeW: 2, strokeC: '#ffffff44',
          }),
          mkWidget('오늘 날짜 보조', 'date', {
            dateFmt: 'ko', font: 'Chakra Petch', size: 11, weight: 600, spacing: 12, color: '#ffffffb3',
          }),
          mkWidget('오늘 일정', 'events', {
            eventLimit: 2, eventTime: true, font: 'Chakra Petch', size: 11, weight: 600, color: 'token:fa',
          }),
        ]),
        mkGroup('하단 HUD 2단 패널', {
          anchor: 'bottom-full', layout: 'grid', colTemplate: 'minmax(0, 1.1fr) minmax(0, 1fr)',
          gap: 16, gAlign: 'end', pad: [0, 36, 26, 36],
          d: { x: 0, y: 40, w: 100, r: 0 },
        }, [
          mkGroup('소개 리본 그룹', {
            layout: 'col', gap: 12, gAlign: 'start',
          }, [
            mkGroup('에피소드 머리말 행', {
              layout: 'row', gap: 10, gAlign: 'center', mStack: false,
            }, [
              mkShape('사선 띠', 'stripes', {
                maxW: 34, color: 'token:fa',
              }),
              mkText('타이틀 위 에피소드 문구', 'EP.00 — 진행 중인 이야기를 적어 주세요', {
                grow: 1, size: 10.5, weight: 700, spacing: 14, font: 'Chakra Petch', color: '#ffffff',
              }),
            ]),
            mkText('사이트 이름 리본', '', {
              binding: 'site.title', font: 'Syne', size: 36, weight: 800, lh: 95, spacing: -4,
              color: '#0d1008', bgc: 'token:fa', clip: 'skew-r', pad: [10, 20, 10, 20],
              shx: 9, shy: 9, shd: 0, shc: '#ffffff',
            }),
            mkText('소개 문구', '나만의 홈페이지에 오신 것을 환영해요.', {
              size: 13.5, lh: 165, color: '#ffffff',
            }),
            mkWidget('소개 읽기', 'button', {
              text: '소개 읽기', size: 11.5, weight: 800, spacing: 6, font: 'Chakra Petch',
              color: '#111111', bgc: '#ffffff', bsides: [0, 0, 0, 0],
              clip: 'cut-br', clipSize: 12, pad: [9, 24, 9, 14],
              openMode: 'popup', link: 'themes/mono/intro.html',
            }),
          ]),
          mkGroup('최근 글 HUD 패널', {
            layout: 'col', gap: 9, gc: '#0a0c0e', ga: 76, blur: 14,
            clip: 'cut-tr', clipSize: 20, pad: [16, 18, 14, 18],
          }, [
            mkText('최근 글 제목', '● 최근 글', {
              size: 10, weight: 700, spacing: 14, font: 'Chakra Petch', color: 'token:fa',
            }),
            mkWidget('최근 글 목록', 'recent', {
              recentStyle: 'hud', rows: 5, size: 12.5, color: '#ffffff',
            }),
          ]),
          mkGroup('음악 HUD 바', {
            layout: 'col', gap: 6, gc: '#0a0c0e', ga: 76, blur: 10,
            bsides: [0, 0, 0, 3], bc: 'token:fa', pad: [11, 14, 11, 14],
          }, [
            mkText('음악 제목', '음악', {
              size: 10, weight: 700, spacing: 14, font: 'Chakra Petch', color: 'token:fa',
            }),
            mkWidget('음악 바', 'music', {
              musicLayout: 'bar', size: 12.5, color: '#ffffff',
            }),
          ]),
          mkGroup('배너 HUD 바', {
            layout: 'col', gap: 8, gc: '#0a0c0e', ga: 76, blur: 10, pad: [10, 14, 10, 14],
          }, [
            mkText('배너 제목', '배너', {
              size: 10, weight: 700, spacing: 14, font: 'Chakra Petch', color: 'token:fa',
            }),
            mkGroup('배너 줄', {
              layout: 'row', gap: 8, gAlign: 'center', gJustify: 'between',
            }, [
              mkWidget('배너 목록', 'banner-list', {
                grow: 1, bannerCount: 4, bannerLines: 1, size: 10.5, color: '#ffffff',
              }),
              mkWidget('배너 전체 보기', 'banner', {
                text: '배너 전체 보기 ↗', size: 11, weight: 700, font: 'Chakra Petch',
                color: 'token:fa', bgc: '#00000000', bsides: [0, 0, 0, 0],
              }),
            ]),
          ]),
        ]),
        mkGroup('아래 흐르는 띠 그룹', {
          anchor: 'bottom-full', layout: 'col', gc: 'token:fa', ga: 100, pad: [10, 0, 10, 0],
          d: { x: 0, y: 0, w: 100, r: 0 },
        }, [
          mkWidget('아래 흐르는 띠 문구', 'ticker', {
            mode: 'marquee', text: '흐르는 소식 문구를 적어 주세요 ✦ Lorem ipsum dolor sit amet ✦',
            size: 12, weight: 800, spacing: 10, font: 'Chakra Petch', color: '#0d1008',
          }),
        ]),
      ),
    }),

    // 4. KEY VISUAL 1안
    k: () => ({
      name: 'KEY VISUAL 편집본',
      frame: 'k',
      bg: { color: '#12182b', grad: '#3a2233', angle: 155 },
      colors: { paper: '#f4f2ee', ink: '#111111', pt: '#e63946', pt2: '#a8b3cf', pa: '#e63946', pbg: '#ffffff', pnk: '#111111' },
      layers: flat(
        mkShape('상단 레터박스', 'letterbox', {
          anchor: 'top-full', deco: true, sh: 12, color: '#000000',
          d: { x: 0, y: 0, w: 100, r: 0 },
        }),
        mkShape('하단 레터박스', 'letterbox', {
          anchor: 'bottom-full', deco: true, sh: 12, color: '#000000',
          d: { x: 0, y: 0, w: 100, r: 0 },
        }),
        mkText('머리말 (왼쪽 위)', 'PRESENTS — 머리말을 적어 주세요', {
          anchor: 'top-left', size: 10, weight: 600, spacing: 32, lh: 190, color: '#ffffffb8',
          d: { x: 3.1, y: 16, w: 28, r: 0 },
        }),
        mkGroup('세로 캐치프레이즈 그룹', {
          anchor: 'top-right', layout: 'row', gap: 14, gAlign: 'start', mStack: false,
          d: { x: 3.6, y: 14.5, w: 22, r: 0 },
        }, [
          mkText('세로 부제', '세로 부제를 적어 주세요', {
            vertical: true, font: 'Noto Serif KR', size: 12.5, weight: 500, spacing: 14, lh: 190,
            color: '#ffffffd0',
          }),
          mkText('세로 캐치프레이즈', '여기에 캐치프레이즈를 적어 주세요', {
            vertical: true, font: 'Noto Serif KR', size: 21, weight: 700, spacing: 10, lh: 160,
            color: '#ffffff', bsides: [0, 2, 0, 0], bc: 'token:fa', pad: [0, 12, 0, 0],
            d: { x: 0, y: 0, w: 100, h: 235, r: 0 },
          }),
        ]),
        mkGroup('하단 포스터 무대', {
          anchor: 'bottom-full', layout: 'col', gap: 18, pad: [0, 40, 22, 40],
          d: { x: 0, y: 12, w: 100, r: 0 },
        }, [
          mkGroup('포스터 상단 행', {
            layout: 'grid', colTemplate: 'minmax(0, 1.15fr) minmax(0, 1.62fr)', gap: 24, gAlign: 'end',
          }, [
            mkGroup('포스터 타이틀 그룹', {
              layout: 'col', gap: 10, gAlign: 'start',
            }, [
              mkText('타이틀 머리말', 'ARCHIVE THE MOVIE ────', {
                size: 10.5, weight: 600, spacing: 30, color: 'token:fa',
              }),
              mkText('메인 타이틀', '', {
                binding: 'site.title', font: 'Noto Serif KR', size: 58, weight: 900, lh: 95,
                spacing: -5, color: '#ffffff',
              }),
              mkText('영문 부제', 'Lorem ipsum dolor sit amet', {
                font: 'Instrument Serif', italic: true, size: 21, lh: 110, spacing: 2, color: '#ffffffe6',
              }),
              mkText('소개 문구', '나만의 홈페이지에 오신 것을 환영해요.', {
                size: 14, lh: 170, color: '#ffffffe0',
              }),
              mkWidget('소개 읽기', 'button', {
                text: '소개 읽기 →', size: 11.5, weight: 600, spacing: 8, color: '#ffffff',
                bgc: '#00000000', bsides: [1, 1, 1, 1], bc: '#ffffffb3', pad: [9, 18, 9, 18],
                openMode: 'popup', link: 'themes/mono/intro.html',
              }),
            ]),
            mkGroup('우하단 독 그룹', {
              layout: 'grid', colTemplate: 'minmax(0, 1fr) minmax(0, .62fr)', gap: 0,
              gc: '#0c0d12', ga: 62, blur: 16, bsides: [2, 0, 0, 0], bc: 'token:fa',
            }, [
              mkGroup('독 최근 글 칸', {
                layout: 'col', gap: 8, pad: [16, 18, 16, 18],
              }, [
                mkText('최근 글 제목', '최근 글', {
                  size: 10, weight: 700, spacing: 16, color: 'token:fa',
                }),
                mkWidget('최근 글 목록', 'recent', {
                  rows: 5, size: 12.5, color: '#ffffff',
                }),
              ]),
              mkGroup('독 음악 칸', {
                layout: 'col', gap: 8, pad: [16, 18, 16, 18], bsides: [0, 0, 0, 1], bc: '#ffffff1f',
              }, [
                mkText('음악 제목', '음악', {
                  size: 10, weight: 700, spacing: 16, color: 'token:fa',
                }),
                mkWidget('음악', 'music', {
                  musicLayout: 'bar', size: 12, color: '#ffffff',
                }),
              ]),
            ]),
          ]),
          mkGroup('하단 빌링 블록', {
            layout: 'grid', colTemplate: 'minmax(0, 1.75fr) minmax(0, 1.05fr)', gap: 24, gAlign: 'center',
            bsides: [1, 0, 0, 0], bc: '#ffffff38', pad: [16, 0, 0, 0],
          }, [
            mkGroup('크레딧 · 배너 칸', {
              layout: 'col', gap: 8, gAlign: 'start',
            }, [
              mkText('크레딧 문구', '기획 ○○○ · 기록 ○○○ · 음악 ○○○ — 크레딧을 적어 주세요', {
                font: 'Bebas Neue', size: 15, spacing: 6, color: '#ffffffc2',
              }),
              mkWidget('배너 목록', 'banner-list', {
                bannerCount: 4, bannerLines: 1, size: 12, color: '#ffffff',
              }),
              mkWidget('배너 전체 보기', 'banner', {
                text: '배너 전체 보기 ↗', size: 11, weight: 600, color: '#ffffffd0',
                bgc: '#00000000', bsides: [0, 0, 1, 0], bc: '#ffffff80', pad: [0, 0, 2, 0],
              }),
            ]),
            mkGroup('개봉일 칸', {
              layout: 'row', gap: 12, gAlign: 'center',
            }, [
              mkWidget('오늘 날짜', 'date', {
                dateFmt: 'm.dd-w', font: 'Bebas Neue', size: 38, lh: 85, color: '#ffffff',
              }),
              mkWidget('오늘 일정', 'events', {
                grow: 1, eventStyle: 'highlight', eventLimit: 2, eventTime: true, size: 11, color: '#ffffffbf',
              }),
            ]),
          ]),
        ]),
      ),
    }),

    // 5. GRID 1안
    g: () => ({
      name: 'GRID 편집본',
      frame: 'g',
      bg: { color: '#2a3040', grad: '#141820', angle: 160 },
      colors: { paper: '#f6f5f1', ink: '#111111', pt: '#8a5a00', pt2: '#ffd166', pa: '#8a5a00', pbg: '#ffffff', pnk: '#111111' },
      layers: flat(
        mkShape('4열 헤어라인 그리드', 'gridlines', {
          anchor: 'full', deco: true, color: '#ffffff47',
        }),
        mkGroup('열린 소개 칸 (2열)', {
          anchor: 'top-left', layout: 'row', gap: 16, gAlign: 'start', gJustify: 'between',
          bsides: [0, 0, 1, 0], bc: '#ffffff47', pad: [26, 24, 30, 24],
          d: { x: 0, y: 7.2, w: 50, h: 270, r: 0 },
        }, [
          mkGroup('소개 본문 칸', {
            grow: 1, layout: 'col', gap: 12, gAlign: 'start',
          }, [
            mkText('사이트 이름', '', {
              binding: 'site.title', font: 'Syne', size: 30, weight: 800, lh: 96, spacing: -4, color: '#ffffff',
            }),
            mkText('소개 문구', '나만의 홈페이지에 오신 것을 환영해요.', {
              size: 13, lh: 165, color: '#ffffffe6',
            }),
            mkWidget('소개 읽기', 'button', {
              text: '소개 읽기', size: 11.5, weight: 700, color: '#ffffff',
              bgc: '#00000000', bsides: [0, 0, 2, 0], bc: 'token:fa', pad: [0, 0, 2, 0],
              openMode: 'popup', link: 'themes/mono/intro.html',
            }),
          ]),
          mkText('세로 부제', '세로 부제를 적어 주세요', {
            vertical: true, font: 'Noto Serif KR', size: 11.5, weight: 700, lh: 160, spacing: 18,
            color: 'token:fa',
          }),
        ]),
        mkGroup('하단 반투명 지면 밴드', {
          anchor: 'bottom-full', layout: 'grid', colTemplate: 'minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1fr)',
          gap: 0, gAlign: 'stretch', gc: 'token:paper', ga: 90, blur: 12,
          bsides: [1, 0, 0, 0], bc: '#ffffff47',
          d: { x: 0, y: 0, w: 100, r: 0 },
        }, [
          mkGroup('최근 글 칸', {
            layout: 'col', gap: 10, pad: [20, 20, 20, 20], bsides: [0, 1, 0, 0], bc: '#ffffff47',
          }, [
            mkText('최근 글 제목', '최근 글', {
              size: 10, weight: 700, spacing: 12, color: 'token:pt',
            }),
            mkWidget('최근 글 목록', 'recent', {
              rows: 5, size: 12.5, color: 'token:ink',
            }),
          ]),
          mkGroup('오늘 칸', {
            layout: 'col', gap: 8, pad: [20, 20, 20, 20], bsides: [0, 1, 0, 0], bc: '#ffffff47',
          }, [
            mkText('오늘 제목', '오늘', {
              size: 10, weight: 700, spacing: 12, color: 'token:pt',
            }),
            mkWidget('오늘 날짜', 'date', {
              dateFmt: 'dd', dateSub: true, font: 'Syne', size: 46, weight: 800, lh: 95, color: 'token:ink',
            }),
            mkWidget('오늘 일정', 'events', {
              eventLimit: 3, eventTime: true, size: 12, color: 'token:ink',
            }),
          ]),
          mkGroup('음악 · 배너 칸', {
            layout: 'col', gap: 0,
          }, [
            mkGroup('음악 칸', {
              layout: 'col', gap: 8, pad: [20, 20, 18, 20],
            }, [
              mkText('음악 제목', '음악', {
                size: 10, weight: 700, spacing: 12, color: 'token:pt',
              }),
              mkWidget('음악 바', 'music', {
                musicLayout: 'bar', size: 13, color: 'token:ink',
              }),
            ]),
            mkGroup('배너 칸', {
              layout: 'col', gap: 8, gAlign: 'start', pad: [18, 20, 20, 20], bsides: [1, 0, 0, 0], bc: 'token:line',
            }, [
              mkText('배너 제목', '배너', {
                size: 10, weight: 700, spacing: 12, color: 'token:pt',
              }),
              mkWidget('배너 목록', 'banner-list', {
                bannerCount: 4, bannerLines: 1, size: 10.5, color: 'token:ink',
              }),
              mkWidget('배너 전체 보기', 'banner', {
                text: '배너 전체 보기 ↗', size: 11, weight: 700, color: 'token:ink',
                bgc: '#00000000', bsides: [0, 0, 0, 0],
              }),
            ]),
          ]),
        ]),
      ),
    }),

    // 6. DESKTOP 1안
    w: () => ({
      name: 'DESKTOP 편집본',
      frame: 'w',
      bg: { color: '#dedcd5', grad: '', angle: 180 },
      colors: { paper: '#ffffff', ink: '#111111', pt: '#111111', pt2: '#555550', pa: '#111111', pbg: '#ffffff', pnk: '#111111' },
      layers: flat(
        mkGroup('데스크톱 창 보드', {
          anchor: 'flow', layout: 'grid', colTemplate: 'minmax(0, 2.15fr) minmax(0, .9fr)',
          gap: 20, maxW: 1120, d: { x: 0, y: 58, w: 100, r: 0 },
        }, [
          mkGroup('소개 창', {
            gs: 'window', winTitle: '소개', layout: 'col', gap: 10, gAlign: 'center', gJustify: 'center',
            gc: 'token:pt', ga: 100, rad: 11, bsides: [2, 2, 2, 2], bc: '#111111',
            shx: 6, shy: 6, shd: 0, shc: '#1111112e', pad: [30, 20, 30, 20],
          }, [
            mkText('사이트 이름', '', {
              binding: 'site.title', size: 46, weight: 900, lh: 115, spacing: -4, color: 'token:pbg', align: 'center',
            }),
            mkText('소개 문구', '나만의 홈페이지에 오신 것을 환영해요.', {
              size: 14, lh: 165, color: 'token:pbg', align: 'center',
            }),
            mkWidget('소개 읽기', 'button', {
              text: '소개 읽기', size: 13, weight: 700, color: 'token:ink',
              bgc: 'token:pbg', bsides: [2, 2, 2, 2], bc: 'token:pbg', rad: 7, pad: [8, 16, 8, 16],
              openMode: 'popup', link: 'themes/mono/intro.html',
            }),
          ]),
          mkGroup('음악 창', {
            gs: 'window', winTitle: '음악', layout: 'col', gap: 12,
            gc: '#ffffff', ga: 100, rad: 11, bsides: [2, 2, 2, 2], bc: '#111111',
            shx: 6, shy: 6, shd: 0, shc: '#1111112e', pad: [16, 16, 16, 16],
          }, [
            mkWidget('음악', 'music', {
              musicLayout: 'bar', size: 13, color: '#111111',
            }),
          ]),
          mkGroup('최근 글 창', {
            gs: 'window', winTitle: '최근 글', layout: 'col', gap: 8,
            gc: '#ffffff', ga: 100, rad: 11, bsides: [2, 2, 2, 2], bc: '#111111',
            shx: 6, shy: 6, shd: 0, shc: '#1111112e', pad: [16, 16, 16, 16],
          }, [
            mkWidget('최근 글 목록', 'recent', {
              rows: 5, size: 13, color: '#111111',
            }),
          ]),
          mkGroup('오른쪽 창 칼럼', {
            layout: 'col', gap: 20,
          }, [
            mkGroup('오늘 창', {
              gs: 'window', winTitle: '오늘', layout: 'col', gap: 8, gAlign: 'center',
              gc: '#ffffff', ga: 100, rad: 11, bsides: [2, 2, 2, 2], bc: '#111111',
              shx: 6, shy: 6, shd: 0, shc: '#1111112e', pad: [14, 14, 14, 14],
            }, [
              mkWidget('오늘 날짜', 'date', {
                dateFmt: 'dd', dateSub: true, size: 44, weight: 900, lh: 115, color: '#111111', align: 'center',
              }),
              mkWidget('오늘 일정', 'events', {
                eventLimit: 3, eventTime: true, size: 12.5, color: '#111111', align: 'center',
              }),
            ]),
            mkGroup('배너 창', {
              gs: 'window', winTitle: '배너', layout: 'col', gap: 10, gAlign: 'stretch',
              gc: '#ffffff', ga: 100, rad: 11, bsides: [2, 2, 2, 2], bc: '#111111',
              shx: 6, shy: 6, shd: 0, shc: '#1111112e', pad: [14, 16, 16, 16],
            }, [
              mkWidget('배너 목록', 'banner-list', {
                bannerCount: 4, bannerLines: 2, size: 12, color: '#111111',
              }),
              mkWidget('배너 전체 보기', 'banner', {
                text: '배너 전체 보기 ↗', size: 12, weight: 600, color: '#111111', align: 'center',
                bgc: '#f2f1ed', bsides: [2, 2, 2, 2], bc: '#111111', rad: 7, pad: [6, 12, 6, 12], maxW: 136,
              }),
            ]),
          ]),
        ]),
      ),
    }),

    // 7. NEWSPAPER 1안
    n: () => ({
      name: 'NEWSPAPER 편집본',
      frame: 'n',
      bg: { color: '#111111', grad: '', angle: 180 },
      colors: { paper: '#f2f1ed', ink: '#111111', pt: '#111111', pt2: '#555550', pa: '#111111', pbg: '#ffffff', pnk: '#111111' },
      layers: flat(
        mkGroup('신문 본문 지면', {
          anchor: 'flow', layout: 'col', gap: 18, maxW: 1240,
          gc: 'token:paper', ga: 100, pad: [30, 48, 60, 48],
          d: { x: 0, y: 0, w: 100, r: 0 },
        }, [
          mkGroup('상단 3단 지면', {
            layout: 'grid', colTemplate: 'minmax(0, 300px) minmax(0, 1fr) minmax(0, 220px)', gap: 0,
          }, [
            mkGroup('1단 · 소개', {
              layout: 'col', gap: 10, gAlign: 'stretch',
              bsides: [0, 1, 0, 0], bc: '#111111', pad: [0, 18, 0, 0],
            }, [
              mkText('소개 머리말', '소개', {
                size: 14, weight: 900, font: 'Noto Serif KR', color: '#111111',
                bsides: [0, 0, 1, 0], bc: '#111111', pad: [0, 0, 3, 0],
              }),
              mkGroup('프로필 이니셜 상자', {
                layout: 'col', gAlign: 'center', gJustify: 'center',
                gc: 'token:pt', ga: 100, pad: [42, 16, 42, 16],
              }, [
                mkText('프로필 이니셜', '', {
                  binding: 'site.initials', font: 'Noto Serif KR', size: 64, weight: 900, lh: 100,
                  color: 'token:paper', align: 'center',
                }),
              ]),
              mkText('소개 리드문', '나만의 홈페이지에 오신 것을 환영해요.', {
                font: 'Noto Serif KR', size: 19, weight: 700, lh: 155, color: '#111111',
              }),
              mkWidget('소개 읽기', 'button', {
                text: '소개 읽기', size: 13, weight: 700, font: 'Noto Serif KR', color: '#111111',
                bgc: '#00000000', bsides: [0, 0, 1, 0], bc: '#111111', pad: [0, 0, 2, 0],
                maxW: 64, align: 'left', openMode: 'popup', link: 'themes/mono/intro.html',
              }),
            ]),
            mkGroup('2단 · 음악 · 배너', {
              layout: 'col', gap: 14, pad: [0, 18, 0, 18],
            }, [
              mkGroup('음악 칸', {
                layout: 'col', gap: 10, pad: [0, 0, 12, 0],
              }, [
                mkText('음악 제목', '음악', {
                  size: 14, weight: 900, font: 'Noto Serif KR', color: '#111111',
                  bsides: [0, 0, 1, 0], bc: '#111111', pad: [0, 0, 3, 0],
                }),
                mkWidget('음악', 'music', {
                  musicLayout: 'bar', size: 14, font: 'Noto Serif KR', color: '#111111',
                }),
              ]),
              mkGroup('배너 칸', {
                layout: 'col', gap: 10, gAlign: 'stretch',
                bstyle: 'double', bsides: [3, 0, 0, 0], bc: '#111111', pad: [12, 0, 0, 0],
              }, [
                mkText('배너 제목', '배너', {
                  size: 14, weight: 900, font: 'Noto Serif KR', color: '#111111',
                  bsides: [0, 0, 1, 0], bc: '#111111', pad: [0, 0, 3, 0],
                }),
                mkWidget('배너 목록', 'banner-list', {
                  bannerCount: 4, bannerLines: 2, size: 13, color: '#111111',
                }),
                mkWidget('배너 전체 보기', 'banner', {
                  text: '배너 전체 보기 ↗', size: 12, weight: 600, color: '#111111', align: 'center',
                  bgc: '#00000000', bsides: [1, 1, 1, 1], bc: '#111111', pad: [6, 12, 6, 12], maxW: 130,
                }),
              ]),
            ]),
            mkGroup('3단 · 오늘', {
              layout: 'col', gap: 12, gAlign: 'stretch',
              bsides: [0, 0, 0, 1], bc: '#111111', pad: [0, 0, 0, 18],
            }, [
              mkText('오늘 제목', '오늘', {
                size: 14, weight: 900, font: 'Noto Serif KR', color: '#111111',
                bsides: [0, 0, 1, 0], bc: '#111111', pad: [0, 0, 3, 0],
              }),
              mkWidget('오늘 날짜', 'date', {
                dateFmt: 'dd', dateSub: true, font: 'Noto Serif KR', size: 100, weight: 900, lh: 110,
                color: '#111111', align: 'center',
              }),
              mkWidget('오늘 일정', 'events', {
                eventLimit: 3, eventTime: true, size: 13, color: '#111111', align: 'center',
              }),
            ]),
          ]),
          mkGroup('하단 최근 글 단', {
            layout: 'col', gap: 10,
            bstyle: 'double', bsides: [3, 0, 0, 0], bc: '#111111', pad: [12, 0, 0, 0],
          }, [
            mkText('최근 글 제목', '최근 글', {
              size: 14, weight: 900, font: 'Noto Serif KR', color: '#111111',
              bsides: [0, 0, 1, 0], bc: '#111111', pad: [0, 0, 3, 0],
            }),
            mkWidget('최근 글 목록', 'recent', {
              rows: 5, size: 14, font: 'Noto Serif KR', color: '#111111',
            }),
          ]),
        ]),
      ),
    }),

    // 8. DASHBOARD 1안
    d: () => ({
      name: 'DASHBOARD 편집본',
      frame: '',
      layout: 'dashboard',
      nav: false,
      bannerElement: true,
      bg: { color: '#f2f1ed', grad: '', angle: 180 },
      colors: { paper: '#ffffff', ink: '#111111', pt: '#111111', pt2: '#77756f', pa: '#111111', pbg: '#ffffff', pnk: '#111111' },
      layers: flat(
        mkGroup('대시보드 전체 틀', {
          anchor: 'flow', layout: 'grid', colTemplate: '196px minmax(0, 1fr)',
          gap: 18, gAlign: 'stretch', maxW: 1160, d: { x: 0, y: 24, w: 100, r: 0 },
        }, [
          mkGroup('대시보드 사이드바', {
            layout: 'col', gap: 16, gc: '#ffffff', ga: 100, rad: 14,
            bsides: [1, 1, 1, 1], bc: 'token:line', pad: [20, 14, 20, 14],
          }, [
            mkGroup('브랜드 로고 영역', {
              layout: 'col', gap: 10, gAlign: 'start', pad: [0, 8, 0, 8],
            }, [
              mkGroup('이니셜 아이콘', {
                groupShape: 'square', gc: '#111111', ga: 100, rad: 11, maxW: 44,
                layout: 'col', gAlign: 'center', gJustify: 'center',
              }, [
                mkText('이니셜', '', {
                  binding: 'site.initials', size: 15, weight: 800, color: '#ffffff', align: 'center',
                }),
              ]),
              mkText('사이트 이름', '', {
                binding: 'site.title', size: 15, weight: 800, color: '#111111',
              }),
            ]),
            mkWidget('사이트 메뉴', 'menu', {
              menuStyle: 'vertical', size: 13, weight: 600, color: 'token:ink',
            }),
          ]),
          mkGroup('대시보드 메인 카드 묶음', {
            layout: 'grid', colTemplate: 'minmax(0, 7fr) minmax(0, 5fr)', gap: 16,
          }, [
            mkGroup('시계 · 인사 카드', {
              layout: 'col', gap: 8, gc: '#111111', ga: 100, rad: 14, pad: [24, 26, 22, 26],
            }, [
              mkWidget('시계', 'clock', {
                fmt: '12', sec: false, size: 64, weight: 800, lh: 100, color: '#ffffff',
              }),
              mkText('인사말', 'GOOD MORNING', {
                size: 15, weight: 800, spacing: 2, color: '#ffffff',
              }),
              mkText('사이트 부제', '', {
                binding: 'site.title', size: 12, weight: 600, color: '#ffffff8c',
              }),
            ]),
            mkGroup('날짜 · 일정 카드', {
              layout: 'col', gap: 12, gc: '#ffffff', ga: 100, rad: 14,
              bsides: [1, 1, 1, 1], bc: 'token:line', pad: [22, 22, 20, 22],
            }, [
              mkWidget('날짜', 'date', {
                dateFmt: 'en', size: 32, weight: 900, lh: 105, color: 'token:ink',
              }),
              mkGroup('일정 영역', {
                layout: 'col', bsides: [1, 0, 0, 0], bc: 'token:line', pad: [12, 0, 0, 0],
              }, [
                mkWidget('오늘 일정', 'events', {
                  eventLimit: 2, eventTime: true, size: 12.5, color: 'token:ink',
                }),
              ]),
            ]),
            mkGroup('소개 카드', {
              layout: 'col', gap: 10, gAlign: 'start', gc: '#e4e2dc', ga: 100, rad: 14,
              bsides: [1, 1, 1, 1], bc: 'token:line', pad: [22, 22, 22, 22],
            }, [
              mkText('소개 라벨', 'INTRO', {
                size: 22, weight: 900, color: 'token:ink',
              }),
              mkText('소개 본문', '나만의 홈페이지에 오신 것을 환영해요.', {
                size: 13.5, lh: 165, color: 'token:ink',
              }),
              mkWidget('소개 팝업 버튼', 'button', {
                text: 'OPEN INTRO ↗', size: 12, weight: 700, color: '#ffffff',
                bgc: '#111111', bsides: [0, 0, 0, 0], rad: 999, pad: [8, 18, 8, 18],
                openMode: 'popup', link: 'themes/mono/intro.html',
              }),
            ]),
            mkGroup('음악 카드', {
              layout: 'col', gap: 8, gc: '#ffffff', ga: 100, rad: 14,
              bsides: [1, 1, 1, 1], bc: 'token:line', pad: [20, 22, 20, 22],
            }, [
              mkText('음악 라벨', 'NOW PLAYING', {
                size: 11, weight: 800, spacing: 10, color: 'token:ink',
              }),
              mkWidget('대시보드 음악', 'music', {
                musicLayout: 'dashboard', musicCover: 'square', musicCoverSize: 96, size: 13, color: 'token:ink',
              }),
            ]),
            mkGroup('최근 글 카드', {
              layout: 'col', gap: 10, gc: '#ffffff', ga: 100, rad: 14,
              bsides: [1, 1, 1, 1], bc: 'token:line', pad: [20, 22, 20, 22],
            }, [
              mkText('최근 글 라벨', 'RECENT SIGNALS', {
                size: 11, weight: 800, spacing: 10, color: 'token:ink',
              }),
              mkWidget('최근 글 목록', 'recent', {
                rows: 5, size: 13, color: 'token:ink',
              }),
            ]),
            mkGroup('배너 카드', {
              layout: 'col', gap: 12, gc: '#ffffff', ga: 100, rad: 14,
              bsides: [1, 1, 1, 1], bc: 'token:line', pad: [20, 22, 20, 22],
            }, [
              mkText('배너 라벨', 'BANNERS', {
                size: 11, weight: 800, spacing: 10, color: 'token:ink',
              }),
              mkWidget('배너 목록', 'banner-list', {
                bannerCount: 4, bannerLines: 2, size: 12, color: 'token:ink',
              }),
              mkWidget('배너 전체 보기', 'banner', {
                text: '배너 전체 보기 ↗', size: 12, weight: 600, color: 'token:ink',
                bgc: '#00000000', bsides: [1, 1, 1, 1], bc: 'token:line', pad: [7, 12, 7, 12],
              }),
            ]),
          ]),
        ]),
      ),
    }),
  };

  // ==================== 2안: 모던 재구성 커스텀 프리셋 ====================
  const BLUEPRINTS_V2 = {
    j: () => ({
      name: 'MAG COVER 2안',
      frame: 'j',
      bg: { color: '#2a3150', grad: '#3a2440', angle: 155 },
      colors: { paper: '#faf8f3', ink: '#111111', pt: '#e6261f', pt2: '#666666', pa: '#e6261f', pbg: '#ffffff', pnk: '#111111' },
      layers: flat(
        mkText('호수 · 계절 (제호 위)', 'NO.00 · 호수와 계절을 적어 주세요', {
          anchor: 'top-left', size: 11, weight: 700, spacing: 14, color: '#ffffffe6',
          d: { x: 2.2, y: 2.2, w: 36, r: 0 },
        }),
        mkGroup('표지 왼쪽 칼럼', {
          anchor: 'bottom-left', layout: 'col', gap: 16, gAlign: 'start', maxW: 360,
          d: { x: 2.2, y: 9.5, w: 30, r: 0 },
        }, [
          mkGroup('날짜 스티커 그룹', {
            layout: 'row', gap: 14, gAlign: 'center',
          }, [
            mkWidget('오늘 날짜 스티커', 'date', {
              dateFmt: 'badge', size: 28, weight: 900, font: 'Playfair Display',
              color: '#ffffff', maxW: 74, pad: [6, 10, 6, 10],
            }),
            mkWidget('오늘 일정', 'events', {
              grow: 1, size: 12, color: '#ffffffd9', eventLimit: 3, eventTime: true,
            }),
          ]),
          mkGroup('표지 소개 그룹', {
            layout: 'col', gap: 8, gAlign: 'start',
          }, [
            mkText('표지 헤드라인', '표지 헤드라인을 적어 주세요', {
              size: 24, weight: 900, lh: 125, font: 'Noto Serif KR', color: '#ffffff',
            }),
            mkText('소개 문구', '나만의 홈페이지에 오신 것을 환영해요.', {
              size: 13, lh: 160, color: '#ffffffe6',
            }),
            mkWidget('소개 읽기 버튼', 'button', {
              text: '소개 읽기', size: 11, weight: 600, color: '#ffffff',
              bgc: '#00000073', bsides: [1, 1, 1, 1], bc: '#ffffffb3', pad: [7, 13, 7, 13],
              openMode: 'popup', link: 'themes/mono/intro.html',
            }),
          ]),
        ]),
        mkGroup('오른쪽 목차 그룹', {
          anchor: 'bottom-right', layout: 'col', gap: 8, gc: '#0f0f12', ga: 58, blur: 12,
          bsides: [1, 1, 1, 1], bc: '#ffffff38', pad: [14, 16, 14, 16], maxW: 290,
          d: { x: 2.2, y: 9.5, w: 23, r: 0 },
        }, [
          mkText('목차 제목', 'RECENT CONTENTS', {
            size: 10, weight: 700, spacing: 14, color: 'token:fa',
          }),
          mkWidget('최근 글 목차', 'recent', {
            recentStyle: 'card', rows: 4, size: 12, color: '#ffffff',
          }),
        ]),
        mkGroup('하단 띠지 그룹', {
          anchor: 'bottom-full', layout: 'grid', colTemplate: 'minmax(0,1.4fr) auto auto',
          gap: 0, gAlign: 'stretch', gc: '#e6261f', ga: 100, bsides: [1, 0, 0, 0], bc: '#ffffff33',
          d: { x: 0, y: 0, w: 100, r: 0 },
        }, [
          mkGroup('하단 전광판 칸', {
            layout: 'col', gJustify: 'center', pad: [11, 20, 11, 22], bsides: [0, 1, 0, 0], bc: '#ffffff33',
          }, [
            mkWidget('하단 전광판', 'ticker', {
              mode: 'marquee', text: 'WELCOME TO WAKKU MAG · ISSUE 00 · NEW STORIES & LOGS',
              size: 12, weight: 700, spacing: 8, color: '#ffffff',
            }),
          ]),
          mkGroup('하단 음악 칸', {
            layout: 'row', gap: 10, gAlign: 'center', pad: [8, 18, 8, 18],
            bsides: [0, 1, 0, 0], bc: '#ffffff33',
          }, [
            mkWidget('하단 음악 바', 'music', {
              musicLayout: 'bar', size: 12, color: '#ffffff',
            }),
          ]),
          mkWidget('하단 배너 버튼', 'banner', {
            text: 'BANNERS ↑', size: 11, weight: 700, spacing: 10, color: '#ffffff',
            bgc: '#00000000', bsides: [0, 0, 0, 0], pad: [11, 20, 11, 20],
          }),
        ]),
      ),
    }),

    o: () => ({
      name: 'OBI 2안',
      frame: 'o',
      bg: { color: '#efeee8', grad: '', angle: 180 },
      colors: { paper: '#faf9f5', ink: '#111111', pt: '#c84b31', pt2: '#66635b', pa: '#c84b31', pbg: '#faf9f5', pnk: '#111111' },
      layers: flat(
        mkText('왼쪽 세로 스탬프', 'WAKKU EDITION · 띠지 책장', {
          anchor: 'top-left', vertical: true, font: 'Noto Serif KR', size: 13, weight: 700,
          spacing: 16, color: 'token:pt2', d: { x: 2.4, y: 14, w: 4, r: 0 },
        }),
        mkGroup('소개 · 최근 글 칼럼', {
          anchor: 'top-right', layout: 'col', gap: 18, gAlign: 'stretch', maxW: 380,
          d: { x: 3.2, y: 18, w: 32, r: 0 },
        }, [
          mkGroup('소개 그룹', {
            layout: 'col', gap: 10, gAlign: 'start',
          }, [
            mkText('책 제목 (헤드라인)', '여백 위의 작은 기록집', {
              font: 'Noto Serif KR', size: 24, weight: 800, lh: 135, color: 'token:ink',
            }),
            mkText('책 소개 글', '조용한 서가 한쪽에 띠지를 두른 홈페이지입니다.', {
              size: 13, lh: 165, color: 'token:pt2',
            }),
            mkWidget('서문 읽기', 'button', {
              text: '서문 읽기 →', size: 11, weight: 700, color: 'token:ink',
              bgc: '#00000000', bsides: [1, 1, 1, 1], bc: 'token:ink', pad: [8, 14, 8, 14],
              openMode: 'popup', link: 'themes/mono/intro.html',
            }),
          ]),
          mkGroup('최근 글 목차 그룹', {
            layout: 'col', gap: 8, bsides: [1, 0, 0, 0], bc: 'token:line', pad: [14, 0, 0, 0],
          }, [
            mkText('목차 머리말', 'INDEX · 최근 글', {
              size: 10, weight: 700, spacing: 14, color: 'token:pt',
            }),
            mkWidget('점선 최근 글', 'recent', {
              recentStyle: 'dotted', rows: 4, size: 13, color: 'token:ink',
            }),
          ]),
        ]),
        mkGroup('하단 띠지 그룹', {
          anchor: 'bottom-full', layout: 'grid', colTemplate: 'auto minmax(0,1.2fr) minmax(0,1fr) auto',
          gap: 22, gAlign: 'center', gc: '#faf9f5', ga: 100, bsides: [1, 0, 0, 0], bc: 'token:ink',
          pad: [16, 28, 16, 28], d: { x: 0, y: 0, w: 100, r: 0 },
        }, [
          mkGroup('권수 배지 그룹', {
            groupShape: 'circle', gc: '#111111', ga: 100, maxW: 88,
            layout: 'col', gap: 0, gAlign: 'center', gJustify: 'center', pad: [8, 8, 8, 8],
          }, [
            mkText('권수 라벨', 'VOL.', {
              size: 9, weight: 700, spacing: 14, color: '#ffffffb3', align: 'center',
            }),
            mkWidget('오늘 날짜', 'date', {
              dateFmt: 'dd', size: 20, weight: 900, font: 'Playfair Display',
              color: '#ffffff', align: 'center',
            }),
          ]),
          mkGroup('띠지 카피 · 일정 그룹', {
            layout: 'col', gap: 4,
          }, [
            mkWidget('띠지 오늘 일정', 'events', {
              eventLimit: 2, eventTime: false, size: 13, color: 'token:ink',
            }),
            mkWidget('띠지 디데이', 'dday', {
              due: '2026-12-31', text: 'UNTIL YEAR END', size: 11, weight: 700, color: 'token:pt',
            }),
          ]),
          mkWidget('띠지 음악 바', 'music', {
            musicLayout: 'bar', size: 12, color: 'token:ink',
          }),
          mkWidget('띠지 배너', 'banner', {
            text: 'BANNERS ↑', size: 11, weight: 700, color: 'token:ink',
            bgc: '#00000000', bsides: [1, 1, 1, 1], bc: 'token:ink', pad: [8, 14, 8, 14],
          }),
        ]),
      ),
    }),

    s: () => ({
      name: 'HUD 2안',
      frame: 's',
      bg: { color: '#05060f', grad: '#081022', angle: 180 },
      colors: { paper: '#0b0f1e', ink: '#e8ecff', pt: '#d6ff38', pt2: '#33fff8', pa: '#d6ff38', pbg: '#0b0f1e', pnk: '#e8ecff' },
      layers: flat(
        mkShape('HUD 모서리 프레임', 'corners', {
          anchor: 'full', deco: true, pad: [18, 22, 18, 22], color: '#33fff8a6',
        }),
        mkShape('HUD 중앙 조준선', 'crosshair', {
          anchor: 'center', deco: true, color: '#33fff8', opacity: 38,
          maxW: 300, d: { x: 50, y: 50, w: 24, r: 0 },
        }),
        mkShape('HUD 왼쪽 눈금자', 'ruler', {
          anchor: 'top-left', deco: true, color: '#d6ff38', opacity: 70,
          d: { x: 1.5, y: 17, w: 2, h: 380, r: 0 },
        }),
        mkGroup('왼쪽 상태 패널', {
          anchor: 'bottom-left', layout: 'col', gap: 10, gAlign: 'start', maxW: 380,
          gc: '#050914', ga: 74, blur: 8, bsides: [1, 1, 1, 3], bc: 'token:pt', pad: [16, 18, 16, 18],
          d: { x: 3.5, y: 12.5, w: 30, r: 0 },
        }, [
          mkText('상태 라벨', 'SYS // STATUS ONLINE', {
            size: 10, weight: 700, spacing: 18, color: 'token:pt', font: 'JetBrains Mono',
          }),
          mkText('홈 이름', 'WAKKU TERMINAL', {
            binding: 'site.title', size: 22, weight: 800, color: '#e8ecff',
          }),
          mkText('소개 한줄', '전파와 기록이 모이는 개인 관제실입니다.', {
            size: 13, lh: 160, color: '#e8ecffcc',
          }),
          mkWidget('소개 로그 버튼', 'button', {
            text: 'OPEN INTRO_LOG →', size: 11, weight: 700, font: 'JetBrains Mono',
            color: 'token:pt', bgc: '#00000000', bsides: [1, 1, 1, 1], bc: 'token:pt', pad: [7, 14, 7, 14],
            openMode: 'popup', link: 'themes/mono/intro.html',
          }),
        ]),
        mkGroup('오른쪽 관제 패널', {
          anchor: 'bottom-right', layout: 'col', gap: 10, maxW: 350,
          gc: '#050914', ga: 74, blur: 8, bsides: [1, 1, 1, 1], bc: '#33fff844', pad: [16, 18, 16, 18],
          d: { x: 3.5, y: 12.5, w: 28, r: 0 },
        }, [
          mkWidget('디지털 시계', 'clock', {
            fmt: '24', sec: true, font: 'JetBrains Mono', size: 28, weight: 700, color: '#33fff8',
          }),
          mkText('로그 제목', 'RECENT SIGNALS', {
            size: 10, weight: 700, spacing: 16, color: 'token:pt', font: 'JetBrains Mono',
          }),
          mkWidget('최근 로그 목록', 'recent', {
            recentStyle: 'hud', rows: 4, size: 12, color: '#e8ecff',
          }),
        ]),
        mkGroup('하단 HUD 띠지 그룹', {
          anchor: 'bottom-full', layout: 'grid', colTemplate: 'minmax(0,1fr) auto auto',
          gap: 18, gAlign: 'center', gc: '#070b18', ga: 92, blur: 10,
          bsides: [1, 0, 0, 0], bc: '#33fff844', pad: [10, 26, 10, 26],
          d: { x: 0, y: 0, w: 100, r: 0 },
        }, [
          mkWidget('하단 일정', 'events', {
            eventLimit: 2, eventTime: true, size: 11, font: 'JetBrains Mono', color: '#e8ecffd9',
          }),
          mkWidget('하단 음악 바', 'music', {
            musicLayout: 'bar', size: 12, font: 'JetBrains Mono', color: '#e8ecff',
          }),
          mkWidget('하단 배너', 'banner', {
            text: '[ BANNERS ]', size: 11, weight: 700, font: 'JetBrains Mono',
            color: 'token:pt', bgc: '#00000000', bsides: [1, 1, 1, 1], bc: 'token:pt', pad: [6, 12, 6, 12],
          }),
        ]),
      ),
    }),

    k: () => ({
      name: 'KEY VISUAL 2안',
      frame: 'k',
      bg: { color: '#0f1626', grad: '#1c233a', angle: 165 },
      colors: { paper: '#ffffff', ink: '#111111', pt: '#ffbe0b', pt2: '#a8b3cf', pa: '#ffbe0b', pbg: '#ffffff', pnk: '#111111' },
      layers: flat(
        mkText('상단 캐치프레이즈', 'KEY VISUAL · CHAPTER 01', {
          anchor: 'top-left', size: 12, weight: 700, spacing: 18, color: '#ffffffcc',
          d: { x: 3.5, y: 10.5, w: 40, r: 0 },
        }),
        mkGroup('키비주얼 타이틀 그룹', {
          anchor: 'bottom-left', layout: 'col', gap: 10, gAlign: 'start', maxW: 440,
          d: { x: 3.5, y: 12, w: 38, r: 0 },
        }, [
          mkText('메인 카피', '장면 너머의\n조용한 기록', {
            font: 'Noto Serif KR', size: 32, weight: 900, lh: 120, color: '#ffffff',
          }),
          mkText('서브 소개', '이미지와 여백이 주인공이 되는 키비주얼 무대입니다.', {
            size: 13, lh: 160, color: '#ffffffcc',
          }),
          mkWidget('프롤로그 버튼', 'button', {
            text: 'PROLOGUE ↗', size: 11, weight: 700, color: 'token:pt',
            bgc: '#00000066', bsides: [1, 1, 1, 1], bc: 'token:pt', pad: [8, 16, 8, 16],
            openMode: 'popup', link: 'themes/mono/intro.html',
          }),
        ]),
        mkGroup('오른쪽 업데이트 그룹', {
          anchor: 'bottom-right', layout: 'col', gap: 8, maxW: 320,
          gc: '#0b101d', ga: 64, blur: 10, bsides: [0, 0, 0, 2], bc: 'token:pt', pad: [14, 16, 14, 16],
          d: { x: 3.5, y: 12, w: 26, r: 0 },
        }, [
          mkText('업데이트 머리말', 'LATEST UPDATES', {
            size: 10, weight: 700, spacing: 14, color: 'token:pt',
          }),
          mkWidget('최근 글', 'recent', {
            rows: 3, size: 12, color: '#ffffffe6',
          }),
        ]),
        mkGroup('하단 레터박스 띠지', {
          anchor: 'bottom-full', layout: 'grid', colTemplate: 'minmax(0,1fr) auto auto',
          gap: 20, gAlign: 'center', gc: '#07090f', ga: 100, bsides: [1, 0, 0, 0], bc: '#ffffff24',
          pad: [12, 28, 12, 28], d: { x: 0, y: 0, w: 100, r: 0 },
        }, [
          mkWidget('레터박스 음악 바', 'music', {
            musicLayout: 'bar', size: 12, color: '#ffffff',
          }),
          mkWidget('디데이', 'dday', {
            due: '2026-12-31', text: 'FINALE', size: 12, weight: 700, color: 'token:pt',
          }),
          mkWidget('레터박스 배너', 'banner', {
            text: 'BANNERS ↑', size: 11, weight: 600, color: '#ffffff',
            bgc: '#00000000', bsides: [1, 1, 1, 1], bc: '#ffffff4d', pad: [6, 12, 6, 12],
          }),
        ]),
      ),
    }),

    g: () => ({
      name: 'GRID 2안',
      frame: 'g',
      bg: { color: '#f4f3ee', grad: '', angle: 180 },
      colors: { paper: '#ffffff', ink: '#111111', pt: '#0044ff', pt2: '#666666', pa: '#0044ff', pbg: '#ffffff', pnk: '#111111' },
      layers: flat(
        mkShape('배경 그리드선', 'gridlines', {
          anchor: 'full', deco: true, color: '#11111114',
        }),
        mkGroup('모듈 그리드 보드', {
          anchor: 'flow', layout: 'grid', cols: 3, colTemplate: 'repeat(3, minmax(0, 1fr))',
          gap: 0, gc: '#ffffff', ga: 60, bsides: [1, 1, 1, 1], bc: '#111111', maxW: 1320,
          d: { x: 0, y: 64, w: 100, r: 0 },
        }, [
          mkGroup('칸 01 · 소개', {
            layout: 'col', gap: 12, gAlign: 'start', bsides: [0, 1, 1, 0], bc: '#111111', pad: [24, 24, 24, 24],
          }, [
            mkText('번호 01', '01 // OVERVIEW', {
              size: 11, weight: 700, spacing: 14, color: 'token:pt',
            }),
            mkText('소개 제목', '정돈된 격자 위의 기록', {
              size: 24, weight: 800, lh: 125, color: 'token:ink',
            }),
            mkText('소개 문구', '스위스 타이포그래피 그리드 위에 각 모듈을 자유롭게 배치해 보세요.', {
              size: 13, lh: 165, color: 'token:pt2',
            }),
            mkWidget('소개 열기', 'button', {
              text: 'READ INTRO →', size: 11, weight: 700, color: '#ffffff',
              bgc: 'token:pt', bsides: [0, 0, 0, 0], pad: [8, 14, 8, 14],
              openMode: 'popup', link: 'themes/mono/intro.html',
            }),
          ]),
          mkGroup('칸 02 · 시계/일정', {
            layout: 'col', gap: 12, bsides: [0, 1, 1, 0], bc: '#111111', pad: [24, 24, 24, 24],
          }, [
            mkText('번호 02', '02 // TIME & EVENTS', {
              size: 11, weight: 700, spacing: 14, color: 'token:pt',
            }),
            mkWidget('그리드 시계', 'clock', {
              fmt: '24', sec: true, size: 36, weight: 800, color: 'token:ink',
            }),
            mkWidget('오늘 일정', 'events', {
              eventLimit: 4, eventTime: true, size: 13, color: 'token:ink',
            }),
          ]),
          mkGroup('칸 03 · 캘린더', {
            layout: 'col', gap: 12, bsides: [0, 0, 1, 0], bc: '#111111', pad: [24, 24, 24, 24],
          }, [
            mkText('번호 03', '03 // CALENDAR', {
              size: 11, weight: 700, spacing: 14, color: 'token:pt',
            }),
            mkWidget('달력', 'calendar', {
              look: 'line', size: 13, color: 'token:ink',
            }),
          ]),
          mkGroup('칸 04 · 최근 글', {
            grow: 2, layout: 'col', gap: 10, bsides: [0, 1, 0, 0], bc: '#111111', pad: [24, 24, 24, 24],
          }, [
            mkText('번호 04', '04 // RECENT POSTS', {
              size: 11, weight: 700, spacing: 14, color: 'token:pt',
            }),
            mkWidget('최근 글', 'recent', {
              rows: 5, size: 13, color: 'token:ink',
            }),
          ]),
          mkGroup('칸 05 · 음악/배너', {
            layout: 'col', gap: 14, pad: [24, 24, 24, 24],
          }, [
            mkText('번호 05', '05 // SOUND & LINKS', {
              size: 11, weight: 700, spacing: 14, color: 'token:pt',
            }),
            mkWidget('음악 플레이어', 'music', {
              musicLayout: 'cover-row', musicCoverSize: 56, size: 12, color: 'token:ink',
            }),
            mkWidget('배너 모음', 'banner-list', {
              bannerCount: 4, bannerLines: 1, size: 12, color: 'token:ink',
            }),
            mkWidget('배너 팝업', 'banner', {
              text: 'BANNERS ↗', size: 11, weight: 700, color: 'token:ink',
              bgc: '#00000000', bsides: [0, 0, 0, 0],
            }),
          ]),
        ]),
      ),
    }),

    w: () => ({
      name: 'DESKTOP 2안',
      frame: 'w',
      bg: { color: '#ece9e1', grad: '', angle: 180 },
      colors: { paper: '#ffffff', ink: '#111111', pt: '#2d5bff', pt2: '#555550', pa: '#2d5bff', pbg: '#ffffff', pnk: '#111111' },
      layers: flat(
        mkGroup('데스크톱 창 보드', {
          anchor: 'flow', layout: 'grid', colTemplate: 'minmax(0, 1.35fr) minmax(0, 1fr)',
          gap: 20, maxW: 1140, d: { x: 0, y: 66, w: 100, r: 0 },
        }, [
          mkGroup('왼쪽 창 칼럼', {
            layout: 'col', gap: 20,
          }, [
            mkGroup('환영 창', {
              gs: 'window', winTitle: 'README.TXT', layout: 'col', gap: 12, gAlign: 'start',
              gc: '#ffffff', ga: 100, bsides: [2, 2, 2, 2], bc: '#111111',
              shx: 6, shy: 6, shd: 0, shc: '#111111', pad: [18, 20, 18, 20],
            }, [
              mkText('창 제목', '데스크톱에 오신 것을 환영해요', {
                size: 22, weight: 800, lh: 130, color: '#111111',
              }),
              mkText('창 본문', '각 창을 그룹 단위로 자유롭게 옮기거나 패딩·테두리·그림자를 손볼 수 있습니다.', {
                size: 14, lh: 165, color: 'token:pt2',
              }),
              mkWidget('창 열기 버튼', 'button', {
                text: 'OPEN INTRO', size: 12, weight: 700, color: '#ffffff',
                bgc: 'token:pt', bsides: [2, 2, 2, 2], bc: '#111111',
                shx: 3, shy: 3, shd: 0, shc: '#111111', pad: [8, 16, 8, 16],
                openMode: 'popup', link: 'themes/mono/intro.html',
              }),
            ]),
            mkGroup('최근 글 창', {
              gs: 'window', winTitle: 'RECENT_LOG.SYS', layout: 'col', gap: 8,
              gc: '#ffffff', ga: 100, bsides: [2, 2, 2, 2], bc: '#111111',
              shx: 6, shy: 6, shd: 0, shc: '#111111', pad: [16, 20, 18, 20],
            }, [
              mkWidget('창 최근 글', 'recent', {
                rows: 5, size: 13, color: '#111111',
              }),
            ]),
          ]),
          mkGroup('오른쪽 창 칼럼', {
            layout: 'col', gap: 20,
          }, [
            mkGroup('시계 · 음악 창', {
              gs: 'window', winTitle: 'PLAYER_CLOCK.APP', layout: 'col', gap: 12,
              gc: '#ffffff', ga: 100, bsides: [2, 2, 2, 2], bc: '#111111',
              shx: 6, shy: 6, shd: 0, shc: '#111111', pad: [16, 20, 18, 20],
            }, [
              mkWidget('데스크톱 시계', 'clock', {
                fmt: '24', sec: true, size: 32, weight: 800, color: '#111111',
              }),
              mkWidget('데스크톱 음악', 'music', {
                musicLayout: 'cover-row', musicCoverSize: 56, size: 13, color: '#111111',
              }),
            ]),
            mkGroup('일정 · 배너 창', {
              gs: 'window', winTitle: 'LINKS.DIR', layout: 'col', gap: 12,
              gc: '#ffffff', ga: 100, bsides: [2, 2, 2, 2], bc: '#111111',
              shx: 6, shy: 6, shd: 0, shc: '#111111', pad: [16, 20, 18, 20],
            }, [
              mkWidget('일정', 'events', {
                eventLimit: 3, eventTime: true, size: 13, color: '#111111',
              }),
              mkWidget('배너 목록', 'banner-list', {
                bannerCount: 4, bannerLines: 1, size: 12, color: '#111111',
              }),
              mkWidget('배너 창 버튼', 'banner', {
                text: 'ALL BANNERS ↗', size: 11, weight: 700, color: '#111111',
                bgc: '#00000000', bsides: [0, 0, 0, 0],
              }),
            ]),
          ]),
        ]),
      ),
    }),

    n: () => ({
      name: 'NEWSPAPER 2안',
      frame: 'n',
      bg: { color: '#f3efe6', grad: '', angle: 180 },
      colors: { paper: '#fbf8f1', ink: '#171614', pt: '#9e1b1b', pt2: '#5a564f', pa: '#9e1b1b', pbg: '#fbf8f1', pnk: '#171614' },
      layers: flat(
        mkGroup('신문 지면 전체', {
          anchor: 'flow', layout: 'col', gap: 0, maxW: 1160,
          d: { x: 0, y: 18, w: 100, r: 0 },
        }, [
          mkGroup('발행 정보 줄', {
            layout: 'row', gJustify: 'between', gAlign: 'center',
            bsides: [2, 0, 1, 0], bc: '#171614', pad: [8, 4, 8, 4],
          }, [
            mkText('신문 호수', 'VOL. 01 · MORNING EDITION', {
              size: 11, weight: 700, spacing: 14, font: 'JetBrains Mono', color: 'token:ink',
            }),
            mkWidget('발행 날짜', 'date', {
              dateFmt: 'en', size: 12, weight: 700, font: 'Noto Serif KR', color: 'token:ink',
            }),
          ]),
          mkGroup('3단 지면 그리드', {
            layout: 'grid', colTemplate: 'minmax(0,1.35fr) minmax(0,1.45fr) minmax(0,1fr)',
            gap: 0, bsides: [0, 0, 2, 0], bc: '#171614',
          }, [
            mkGroup('1단 · 사설', {
              layout: 'col', gap: 12, gAlign: 'start',
              bsides: [0, 1, 0, 0], bc: '#17161433', pad: [20, 22, 20, 0],
            }, [
              mkText('기사 분류', 'LEAD STORY', {
                size: 10, weight: 700, spacing: 14, color: 'token:pt',
              }),
              mkText('1면 헤드라인', '활자 위에 쌓이는\n작은 생활의 기록들', {
                font: 'Noto Serif KR', size: 28, weight: 900, lh: 125, color: 'token:ink',
              }),
              mkText('사설 본문', '각 칼럼의 구분선과 여백, 폰트 크기를 그대로 유지한 채 원하는 대로 재구성할 수 있습니다.', {
                font: 'Noto Serif KR', size: 14, lh: 175, color: 'token:pt2',
              }),
              mkWidget('사설 버튼', 'button', {
                text: '사설 전체 읽기 →', size: 12, weight: 700, color: 'token:ink',
                bgc: '#00000000', bsides: [1, 1, 1, 1], bc: '#171614', pad: [7, 14, 7, 14],
                openMode: 'popup', link: 'themes/mono/intro.html',
              }),
            ]),
            mkGroup('2단 · 최신 기사', {
              layout: 'col', gap: 14,
              bsides: [0, 1, 0, 0], bc: '#17161433', pad: [20, 22, 20, 22],
            }, [
              mkText('최신 기사 제목', 'LATEST DISPATCH', {
                size: 10, weight: 700, spacing: 14, color: 'token:pt',
              }),
              mkWidget('기사 목록', 'recent', {
                recentStyle: 'card', rows: 4, size: 13, color: 'token:ink',
              }),
              mkText('단신 제목', 'TODAY BRIEFING', {
                size: 10, weight: 700, spacing: 14, color: 'token:pt',
              }),
              mkWidget('오늘 일정', 'events', {
                eventLimit: 3, eventTime: true, size: 13, color: 'token:ink',
              }),
            ]),
            mkGroup('3단 · 사이드바', {
              layout: 'col', gap: 14, pad: [20, 0, 20, 22],
            }, [
              mkText('음악 칸 제목', 'NOW PLAYING', {
                size: 10, weight: 700, spacing: 14, color: 'token:pt',
              }),
              mkWidget('음악', 'music', {
                musicLayout: 'cover-row', musicCoverSize: 56, size: 12, color: 'token:ink',
              }),
              mkText('달력 칸 제목', 'CALENDAR', {
                size: 10, weight: 700, spacing: 14, color: 'token:pt',
              }),
              mkWidget('달력', 'calendar', {
                look: 'line', size: 12, color: 'token:ink',
              }),
              mkWidget('배너 링크', 'banner', {
                text: 'CLASSIFIED BANNERS ↗', size: 11, weight: 700, color: 'token:ink',
                bgc: '#00000000', bsides: [1, 0, 0, 0], bc: '#17161433', pad: [10, 0, 0, 0],
              }),
            ]),
          ]),
        ]),
      ),
    }),

    d: () => ({
      name: 'DASHBOARD 2안',
      frame: '',
      layout: 'dashboard',
      nav: false,
      bannerElement: true,
      bg: { color: '#f2f1ed', grad: '', angle: 180 },
      colors: { paper: '#ffffff', ink: '#111111', pt: '#111111', pt2: '#77756f', pa: '#111111', pbg: '#ffffff', pnk: '#111111' },
      layers: flat(
        mkGroup('대시보드 전체 틀', {
          anchor: 'flow', layout: 'grid', colTemplate: '196px minmax(0, 1fr)',
          gap: 18, gAlign: 'stretch', maxW: 1160, d: { x: 0, y: 24, w: 100, r: 0 },
        }, [
          mkGroup('대시보드 사이드바', {
            layout: 'col', gap: 14, gc: '#ffffff', ga: 100, rad: 14,
            bsides: [1, 1, 1, 1], bc: 'token:line', pad: [18, 16, 18, 16],
          }, [
            mkText('사이드바 라벨', 'NAVIGATION', {
              size: 10, weight: 700, spacing: 16, color: 'token:pt2',
            }),
            mkWidget('사이트 메뉴', 'menu', {
              size: 13, weight: 500, color: 'token:ink',
            }),
          ]),
          mkGroup('대시보드 메인 카드 묶음', {
            layout: 'grid', colTemplate: 'minmax(0, 7fr) minmax(0, 5fr)', gap: 16,
          }, [
            mkGroup('시계 카드', {
              layout: 'col', gap: 8, gc: '#ffffff', ga: 100, rad: 14,
              bsides: [1, 1, 1, 1], bc: 'token:line', pad: [20, 20, 20, 20],
            }, [
              mkText('시계 라벨', 'CLOCK', {
                size: 11, weight: 700, spacing: 14, color: 'token:pt2',
              }),
              mkWidget('시계', 'clock', {
                fmt: '24', sec: true, size: 36, weight: 800, color: 'token:ink',
              }),
            ]),
            mkGroup('날짜 강조 카드', {
              layout: 'col', gap: 8, gs: 'accent', rad: 14, pad: [20, 20, 20, 20],
            }, [
              mkText('날짜 라벨', 'TODAY', {
                size: 11, weight: 700, spacing: 14, color: '#ffffffb3',
              }),
              mkWidget('날짜', 'date', {
                dateFmt: 'ko', dateSub: true, size: 22, weight: 800, color: '#ffffff',
              }),
              mkWidget('디데이', 'dday', {
                due: '2026-12-31', text: 'YEAR END', size: 12, color: '#ffffffcc',
              }),
            ]),
            mkGroup('소개 카드', {
              layout: 'col', gap: 10, gAlign: 'start', gc: '#ffffff', ga: 100, rad: 14,
              bsides: [1, 1, 1, 1], bc: 'token:line', pad: [20, 20, 20, 20],
            }, [
              mkText('소개 라벨', 'ABOUT', {
                size: 11, weight: 700, spacing: 14, color: 'token:pt2',
              }),
              mkText('소개 제목', '내 공간에 오신 것을 환영해요', {
                binding: 'site.title', size: 20, weight: 800, color: 'token:ink',
              }),
              mkText('소개 본문', '각 카드를 눌러 안쪽 요소와 여백, 테두리, 배치를 마음대로 바꿔 보세요.', {
                size: 13, lh: 165, color: 'token:pt2',
              }),
              mkWidget('소개 팝업 버튼', 'button', {
                text: '소개 보기 ↗', size: 12, weight: 700, color: '#ffffff',
                bgc: 'token:pt', bsides: [0, 0, 0, 0], rad: 8, pad: [8, 14, 8, 14],
                openMode: 'popup', link: 'themes/mono/intro.html',
              }),
            ]),
            mkGroup('음악 카드', {
              layout: 'col', gap: 10, gc: '#ffffff', ga: 100, rad: 14,
              bsides: [1, 1, 1, 1], bc: 'token:line', pad: [20, 20, 20, 20],
            }, [
              mkText('음악 라벨', 'NOW PLAYING', {
                size: 11, weight: 700, spacing: 14, color: 'token:pt2',
              }),
              mkWidget('대시보드 음악', 'music', {
                musicLayout: 'dashboard', musicCover: 'square', musicCoverSize: 120, size: 13, color: 'token:ink',
              }),
            ]),
            mkGroup('최근 글 카드', {
              layout: 'col', gap: 10, gc: '#ffffff', ga: 100, rad: 14,
              bsides: [1, 1, 1, 1], bc: 'token:line', pad: [20, 20, 20, 20],
            }, [
              mkText('최근 글 라벨', 'RECENT SIGNALS', {
                size: 11, weight: 700, spacing: 14, color: 'token:pt2',
              }),
              mkWidget('최근 글 목록', 'recent', {
                rows: 5, size: 13, color: 'token:ink',
              }),
            ]),
            mkGroup('배너 카드', {
              layout: 'col', gap: 10, gc: '#111111', ga: 100, rad: 14, pad: [20, 20, 20, 20],
            }, [
              mkText('배너 라벨', 'BANNERS', {
                size: 11, weight: 700, spacing: 14, color: '#ffffffa6',
              }),
              mkWidget('배너 목록', 'banner-list', {
                bannerCount: 4, bannerLines: 1, size: 12, color: '#ffffff',
              }),
              mkWidget('배너 전체 보기', 'banner', {
                text: '배너 전체 보기 ↗', size: 12, weight: 600, color: '#ffffff',
                bgc: '#00000000', bsides: [1, 1, 1, 1], bc: '#ffffff44', pad: [7, 12, 7, 12],
              }),
            ]),
          ]),
        ]),
      ),
    }),
  };

  const SETS = { v1: BLUEPRINTS_V1, v2: BLUEPRINTS_V2 };

  function build(key, variant = 'v1') {
    const fn = (SETS[variant] || SETS.v1)[key] || BLUEPRINTS_V1[key];
    if (!fn) return null;
    const spec = fn();
    const baseBg = { color: '#f2f1ed', grad: '', angle: 180, image: '', fit: 'cover', dim: 0, module: '' };
    const baseColors = { paper: '#ffffff', ink: '#111111', pt: '#111111', pt2: '#555555', pa: '#111111', pbg: '#ffffff', pnk: '#111111' };
    return {
      name: spec.name,
      data: {
        v: 1,
        homeMode: 'layers',
        frame: spec.frame || '',
        layout: spec.layout || '',
        nav: spec.nav !== false,
        bannerElement: !!spec.bannerElement,
        dashboard: null,
        bg: { ...baseBg, ...(spec.bg || {}) },
        colors: { ...baseColors, ...(spec.colors || {}) },
        font: '',
        fx: [],
        layers: spec.layers,
        page: {},
      },
    };
  }

  return { build, keys: Object.keys(BLUEPRINTS_V1), variants: ['v1', 'v2'] };
})();
