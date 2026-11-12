<?php
declare(strict_types=1);
function pair_patch_plan(string $root): array
{
    $paths = ['board/board.js','api/manage.php','admin/admin.js','admin/index.html']; $changes=[];
    foreach ($paths as $path) {
        $file=$root.'/'.$path;
        if (!is_file($file)) { throw new RuntimeException('지원하는 홈 구조가 아니에요: '.$path); }
        $old=file_get_contents($file); $new=$old;
        if ($path==='board/board.js' && !preg_match('/pair\s*:\s*\[\s*[\'"]NHPair/', $new)) {
            if (strpos($new,'const SKINS = {')===false) { throw new RuntimeException('게시판 로더 버전을 확인해 주세요.'); }
            $new=str_replace('const SKINS = {',"const SKINS = { pair: ['NHPair', '페어'],",$new);
        }
        if ($path==='board/board.js') {
            $new=preg_replace('/\?v=(?:20261108-rich-default|20261109-pair-[0-9]+)/', '?v=20261109-pair-104', $new);
        }
        if ($path==='api/manage.php') {
            if (strpos($new,"'compact','trpg','fuse','review','pair'")===false && strpos($new,"'compact','trpg','fuse','review'")!==false) { $new=str_replace("'compact','trpg','fuse','review'","'compact','trpg','fuse','review','pair'",$new); }
            if (!preg_match('/[\'"]pair[\'"]\s*=>\s*[\'"]board/', $new)) {
                if (strpos($new,'$skinTypes = [')===false) { throw new RuntimeException('관리 API 버전을 확인해 주세요.'); }
                $new=str_replace('$skinTypes = [',"\$skinTypes = ['pair'=>'board',",$new);
            }
            if (!preg_match('/in_array\(\$skin,\s*\[[^\]]*[\'"]pair[\'"]/', $new)) { throw new RuntimeException('스킨 검증 코드를 자동 등록할 수 없는 버전이에요.'); }
            // Protect addon records when the site's normal board-deletion UI is used.
            if (strpos($new,'// pair-addon-delete-guard')===false) {
                $needle="    foreach (['posts','guestbook','calendar_events','album_photos'] as \$table) {";
                if (strpos($new,$needle)===false) { throw new RuntimeException('게시판 삭제 보호 코드를 등록할 수 없는 버전이에요.'); }
                $guard="    // pair-addon-delete-guard\n    if (is_file(dirname(__DIR__).'/skins/pair/endpoint.php')) {\n        try { \$pairCount=\$pdo->prepare('SELECT COUNT(*) FROM pair_records WHERE board_id=?'); \$pairCount->execute([\$id]); if ((int)\$pairCount->fetchColumn()) { fail('페어가 있는 게시판은 먼저 페어를 삭제하거나 비활성화해 주세요.',409); } } catch (PDOException \$e) { /* addon not installed */ }\n    }\n";
                $new=str_replace($needle,$guard.$needle,$new);
            }
        }
        if ($path==='admin/admin.js') {
            if (strpos($new,"pair:'board'")===false) {
                if (strpos($new,"review:'board'")===false) { throw new RuntimeException('관리자 스킨 선택 코드를 확인해 주세요.'); }
                $new=str_replace("review:'board'","review:'board',pair:'board'",$new);
            }
            $new=str_replace("b.skin==='review'?'리뷰':'기본'","b.skin==='review'?'리뷰':b.skin==='pair'?'페어':'기본'",$new);
        }
        if ($path==='admin/index.html' && strpos($new,'value="pair"')===false) {
            if (strpos($new,'<option value="review">')===false) { throw new RuntimeException('관리자 스킨 목록을 확인해 주세요.'); }
            $new=str_replace('<option value="review">','<option value="pair">캐릭터 페어 (게시판 전용)</option><option value="review">',$new);
        }
        if ($new!==$old) {
            if (!is_writable($file) || !is_writable(dirname($file))) { throw new RuntimeException($path.' 파일/폴더 쓰기 권한이 필요해요.'); }
            $changes[$path]=['old'=>$old,'new'=>$new];
        }
    }
    return $changes;
}
function pair_apply_patches(string $root, array $changes): string
{
    if (!$changes) { return ''; }
    $backup=$root.'/skins/pair/.install-data/backups/'.gmdate('Ymd-His').'-'.bin2hex(random_bytes(4));
    if (!mkdir($backup,0750,true)) { throw new RuntimeException('설치 백업 폴더를 만들 수 없어요.'); }
    file_put_contents($root.'/skins/pair/.install-data/.htaccess',"Require all denied\n");
    $done=[];
    try {
        foreach ($changes as $path=>$change) {
            $file=$root.'/'.$path;
            if (file_get_contents($file)!==$change['old']) { throw new RuntimeException('설치 중 파일이 변경됐어요: '.$path); }
            if (file_put_contents($backup.'/'.str_replace('/','__',$path).'.bak.php',"<?php http_response_code(403);exit;__halt_compiler(); ?>\n".$change['old'],LOCK_EX)===false) { throw new RuntimeException('백업에 실패했어요.'); }
            $tmp=$file.'.pair-'.bin2hex(random_bytes(4));
            if (file_put_contents($tmp,$change['new'],LOCK_EX)!==strlen($change['new'])) { @unlink($tmp); throw new RuntimeException('임시 파일 저장에 실패했어요.'); }
            @chmod($tmp,fileperms($file)&0777);
            if (!rename($tmp,$file)) { @unlink($tmp); throw new RuntimeException('파일 적용에 실패했어요.'); }
            $done[]=$path;
            if (function_exists('opcache_invalidate')) { @opcache_invalidate($file,true); }
        }
    } catch (Throwable $e) {
        foreach ($done as $path) { file_put_contents($root.'/'.$path,$changes[$path]['old'],LOCK_EX); }
        throw $e;
    }
    return substr($backup,strlen($root)+1);
}
