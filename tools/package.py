"""배포용 ZIP 생성: python tools/package.py  ->  dist/wakku-home.zip
허용 목록(ALLOW)에 있는 것만 담는다. config.php·DB·업로드·로그·개발도구는 구조상 들어갈 수 없다.
"""
import hashlib, pathlib, re, sys, zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
ALLOW = ['.htaccess', 'index.php', 'page.php', 'VERSION', 'board.html', 'guestbook.html', 'poster.html',
         'admin', 'album', 'api', 'assets', 'board', 'calendar', 'guestbook', 'install', 'skins', 'themes']
DENY_NAMES = {'config.php', 'local-admin.txt'}                   # 실제 설정·관리자 비밀번호
DENY_SUFFIX = ('.sqlite', '.log', '.db', '.md')                  # .md = 개발 메모·문서(서버에 불필요)
DENY_DIRS = ('themes/space-oddity/',                             # 비공개 테마: 빼면 MONO만 남음
             'skins/pair/font-preview.html', 'skins/pair/group-layout-preview.html')  # 개발용 미리보기
EMPTY_DIRS = {'uploads': ROOT / 'uploads' / '.htaccess', 'data': ROOT / 'data' / '.htaccess'}  # 폴더만 보존
def leak_pattern() -> re.Pattern:
    """새는 값 최종 검사. 실제 비밀번호를 소스에 적지 않고, 로컬 config.php가 있으면 그때그때 읽어 검사한다."""
    pats = [rb'[A-Za-z]:[\\/]Users[\\/]\w+', rb'\$2y\$\d\d\$[./A-Za-z0-9]{53}']
    conf = ROOT / 'api' / 'config.php'
    if conf.is_file():
        pats += [re.escape(m.group(1)) for m in re.finditer(rb"'db_pass' => '([^']{4,})'", conf.read_bytes())]
    return re.compile(b'|'.join(pats))

LEAK = leak_pattern()
ASSET = re.compile(rb'((?:src|href)=")([^"?#:]+\.(?:js|css))\?v=[^"]*(")')

def stamp(arc: str, data: bytes) -> bytes:
    """HTML에 손으로 적어 둔 ?v=값을 가리키는 파일의 내용 해시로 바꾼다. 파일을 고치면 값이 저절로 달라져서
    업데이트한 사용자의 브라우저가 옛 파일을 붙들고 있지 않는다. (ZIP에만 적용, 원본은 그대로)"""
    if not arc.endswith('.html'):
        return data
    base = (ROOT / arc).parent
    def sub(m: re.Match) -> bytes:
        target = (base / m.group(2).decode()).resolve()
        if not target.is_file() or ROOT not in target.parents:
            return m.group(0)
        return m.group(1) + m.group(2) + b'?v=' + hashlib.sha1(target.read_bytes()).hexdigest()[:8].encode() + m.group(3)
    return ASSET.sub(sub, data)

def is_addon_skin(rel: str) -> bool:
    """skins/<id>/skin.json이 있는 추가 스킨은 따로 배포해요(본체 ZIP에 넣지 않아요)."""
    parts = rel.split('/')
    return len(parts) > 2 and parts[0] == 'skins' and (ROOT / 'skins' / parts[1] / 'skin.json').is_file()

def files():
    for name in ALLOW:
        p = ROOT / name
        for f in ([p] if p.is_file() else sorted(p.rglob('*'))):
            rel = f.relative_to(ROOT).as_posix()
            if f.is_file() and not rel.startswith(DENY_DIRS) and not is_addon_skin(rel) and f.name not in DENY_NAMES and not f.name.endswith(DENY_SUFFIX):
                yield f.relative_to(ROOT).as_posix(), f
    for d, ht in EMPTY_DIRS.items():
        if ht.is_file():
            yield f'{d}/.htaccess', ht

def main():
    out = ROOT / (sys.argv[1] if len(sys.argv) > 1 else 'dist/wakku-home.zip')
    out.parent.mkdir(exist_ok=True)
    bad = []
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        for arc, f in files():
            data = f.read_bytes()
            if LEAK.search(data) and not arc.endswith('config.sample.php'):
                bad.append(arc)
            stamped = stamp(arc, data)
            if stamped == data:
                z.write(f, arc)
            else:
                z.writestr(arc, stamped)
    if bad:
        out.unlink()
        sys.exit('민감정보 의심 파일이 있어 ZIP을 만들지 않았어요: ' + ', '.join(bad))
    print(f'OK {out} ({out.stat().st_size // 1024} KB, {len(zipfile.ZipFile(out).namelist())} files)')

if __name__ == '__main__':
    main()
