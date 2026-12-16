<?php
declare(strict_types=1);
require __DIR__.'/bootstrap.php';
require __DIR__.'/installer-lib.php';
$error=''; $done=false; $backup=''; $slug='pair'; $title='페어'; $plan=[];
header('Content-Type: text/html; charset=utf-8'); header('Cache-Control: no-store');
if (is_admin()) {
    try {
        // 최신 홈은 페어 스킨을 기본 포함해요(api/skins.php). 그때는 파일 패치 없이 DB 테이블과 게시판만 만들어요.
        $builtin=function_exists('skin_catalog') && isset(skin_catalog()['pair']);
        $plan=$builtin?[]:pair_patch_plan($pairRoot);
        if ($_SERVER['REQUEST_METHOD']==='POST') {
            if (!hash_equals($_SESSION['csrf'],(string)($_POST['csrf']??''))) { throw new RuntimeException('새로고침 후 다시 시도해 주세요.'); }
            $slug=trim((string)($_POST['slug']??'')); $title=trim((string)($_POST['title']??''));
            if (!preg_match('/^[a-z][a-z0-9_-]{0,39}$/D',$slug) || $title==='' || mb_strlen($title)>80) { throw new RuntimeException('게시판 주소와 이름을 확인해 주세요.'); }
            $pdo=db(); $q=$pdo->prepare('SELECT id,skin,type FROM boards WHERE slug=?'); $q->execute([$slug]); $board=$q->fetch();
            if ($board && ($board['skin']!=='pair'||$board['type']!=='board')) { throw new RuntimeException('이미 다른 공간이 쓰는 주소예요. 새 주소를 입력해 주세요.'); }
            if (!is_writable($pairRoot.'/uploads') || !is_writable(__DIR__)) { throw new RuntimeException('uploads와 skins/pair 폴더의 PHP 쓰기 권한을 확인해 주세요.'); }
            $private=__DIR__.'/.install-data';if(!is_dir($private)&&!mkdir($private,0750)){throw new RuntimeException('설치 백업 폴더를 만들 수 없어요.');}file_put_contents($private.'/.htaccess',"Require all denied\n");
            $lock=fopen($private.'/install.lock','c');
            if (!$lock || !flock($lock,LOCK_EX|LOCK_NB)) { throw new RuntimeException('다른 설치가 진행 중이에요.'); }
            try {
                pair_schema($pdo); $plan=$builtin?[]:pair_patch_plan($pairRoot); $backup=pair_apply_patches($pairRoot,$plan);
                $pdo->beginTransaction();
                if (!$board) { $pdo->prepare("INSERT INTO boards(slug,title,label,type,skin,enabled,write_policy,show_recent) VALUES(?,?,'PAIR','board','pair',1,'admin',0)")->execute([$slug,$title]); $id=(int)$pdo->lastInsertId(); }
                else { $id=(int)$board['id']; }
                $q=$pdo->prepare('SELECT id FROM menus WHERE target=?'); $q->execute(['board:'.$id]);
                if (!$q->fetchColumn()) { $position=(int)$pdo->query('SELECT MAX(position) FROM menus')->fetchColumn()+1; $pdo->prepare('INSERT INTO menus(label,target,position,visible) VALUES(?,?,?,1)')->execute([$title,'board:'.$id,$position]); }
                $pdo->commit(); $done=true;
            } finally { if ($pdo->inTransaction()) { $pdo->rollBack(); } flock($lock,LOCK_UN); fclose($lock); }
        }
    } catch (Throwable $e) { $error=$e->getMessage(); }
}
$h=function($v){return htmlspecialchars((string)$v,ENT_QUOTES,'UTF-8');};
?>
<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>페어 스킨 설치</title>
<style>body{max-width:650px;margin:60px auto;padding:0 22px;font:15px/1.8 system-ui,sans-serif;background:#f5f6f2;color:#202d31}h1{font-size:27px}label{display:block;margin:18px 0}input{box-sizing:border-box;display:block;padding:10px;width:100%;font:inherit;border:1px solid #bdc7c4}button,a.button{display:inline-block;background:#243e43;color:white;padding:11px 22px;border:0;text-decoration:none;font:inherit;cursor:pointer}.error{padding:15px;background:#f9e5e0}.success{padding:15px;background:#e1ecdc}small{color:#65716e}code{word-break:break-all}</style>
<h1>페어 스킨 설치</h1>
<?php if (!is_admin()): ?>
<p>기존 홈의 관리자 계정으로 로그인한 후 이 페이지를 다시 열어 주세요.</p><a class="button" href="<?= $h($pairWebRoot) ?>/admin/">관리자 로그인</a>
<?php elseif ($done): ?>
<p class="success">설치가 완료됐어요. 기존 데이터는 유지됩니다.</p>
<?php if ($backup): ?><p>변경 전 파일 백업: <code><?= $h($backup) ?></code></p><?php endif ?>
<a class="button" href="<?= $h($pairWebRoot) ?>/?p=<?= rawurlencode('board/?board='.$slug) ?>">페어 게시판 열기</a>
<p>게시판에서 ‘새 페어’를 눌러 등록하세요. 설치 파일은 관리자 로그인 상태에서만 실행됩니다. 설치 후 <code>install.php</code>를 삭제해도 스킨은 계속 동작합니다.</p>
<?php else: ?>
<?php if ($error): ?><p class="error"><?= $h($error) ?></p><?php endif ?>
<p>WAKKU HOME에 페어 스킨을 등록하고, 서버 DB 테이블과 메뉴를 생성합니다. 기존 설정·글·이미지는 덮어쓰지 않습니다.</p>
<p>관리자·게시판 연결 파일 <?= count($plan) ?>개를 자동 반영합니다. 변경 전 파일은 <code>skins/pair/.install-data/backups/</code>에 백업합니다.</p>
<form method="post"><input type="hidden" name="csrf" value="<?= $h($_SESSION['csrf']) ?>"><label>게시판 이름<input name="title" maxlength="80" value="<?= $h($title) ?>" required></label><label>게시판 주소 ID<input name="slug" pattern="[a-z][a-z0-9_-]{0,39}" maxlength="40" value="<?= $h($slug) ?>" required></label><button>설치 / 등록</button></form>
<p><small>같은 주소로 재실행해도 기존 페어와 메뉴를 중복 생성하지 않습니다. PHP 7.4 이상, 기존 홈 DB 연결과 uploads 쓰기 권한이 필요합니다.</small></p>
<?php endif ?></html>
