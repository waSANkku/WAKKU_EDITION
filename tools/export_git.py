"""Git에 올릴 깨끗한 폴더 만들기·갱신: python tools/export_git.py <폴더 경로>
허용 목록에 있는 파일만 복사한다. config.php·DB·업로드·로그·비공개 테마·내장 PHP는 들어갈 수 없고,
복사하기 전에 원본에서 비밀번호·개인 경로가 있는지 먼저 검사한다.
대상은 비어 있거나 없는 폴더이거나, 이미 만든 Git 폴더(.git이 있는 폴더)여야 한다. Git 폴더면 바뀐 파일만
덮어쓰고 목록에서 빠진 옛 파일은 지운다(.git은 건드리지 않는다). 그 뒤 `git status`로 바뀐 것만 확인하면 된다.
"""
import pathlib, shutil, sys

sys.dont_write_bytecode = True
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import package as pkg  # DENY 규칙·누출 검사 재사용

ROOT = pkg.ROOT
FILES = ['.gitignore', '.htaccess', 'index.php', 'page.php', 'board.html', 'guestbook.html', 'poster.html',
         'php-releases.json', 'README.md', 'LICENSE', 'VERSION', 'latest.json', 'CHANGELOG.md', 'INSTALL.md', 'INSTALL-GUIDE.html', 'ADMIN-GUIDE.html',
         'data/.htaccess', 'uploads/.htaccess']
DIRS = ['admin', 'album', 'api', 'assets', 'board', 'calendar', 'guestbook', 'install', 'skins', 'themes',
        'docs/screenshots', 'tools']
SKIP_PREFIX = ('themes/space-oddity/', 'tools/php/', 'tools/php.zip')          # 비공개 테마 · 내장 PHP(대용량)
SKIP_SUFFIX = ('.sqlite', '.log', '.db', '.pyc')


def files():
    for name in FILES:
        if (ROOT / name).is_file():
            yield name
    for d in DIRS:
        for f in sorted((ROOT / d).rglob('*')):
            rel = f.relative_to(ROOT).as_posix()
            if (f.is_file() and f.name not in pkg.DENY_NAMES and '__pycache__' not in rel
                    and not rel.startswith(SKIP_PREFIX) and not rel.endswith(SKIP_SUFFIX)):
                yield rel


def sync_stale(out: pathlib.Path, keep: set) -> int:
    """이번 목록에 없는 옛 파일을 지운다(.git은 건드리지 않는다). 지운 파일 수를 돌려준다."""
    removed = 0
    for f in sorted(out.rglob('*'), reverse=True):
        rel = f.relative_to(out).as_posix()
        if rel.split('/')[0] == '.git':
            continue
        if f.is_file() and rel not in keep:
            f.unlink()
            removed += 1
        elif f.is_dir() and not any(f.iterdir()):
            f.rmdir()
    return removed


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit('사용법: python tools/export_git.py <폴더 경로>')
    out = pathlib.Path(sys.argv[1]).resolve()
    if out == ROOT or ROOT in out.parents:
        sys.exit('작업 폴더 안에는 만들 수 없어요. 밖의 폴더를 지정해 주세요.')
    exists = out.exists() and any(out.iterdir())
    if exists and not (out / '.git').exists():
        sys.exit(f'비어 있지 않고 Git 폴더도 아니라서 덮어쓰지 않아요: {out}')
    names = list(files())
    bad = [rel for rel in names if rel != 'api/config.sample.php' and pkg.LEAK.search((ROOT / rel).read_bytes())]
    if bad:                                                       # 복사하기 전에 원본에서 먼저 검사해요
        sys.exit('민감정보 의심 파일이 있어 아무것도 만들지 않았어요: ' + ', '.join(bad))
    for rel in names:
        dst = out / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / rel, dst)
    removed = sync_stale(out, set(names)) if exists else 0
    print(f'OK {out} ({len(names)} files' + (f', 옛 파일 {removed}개 삭제' if removed else '') + ')')


if __name__ == '__main__':
    main()
