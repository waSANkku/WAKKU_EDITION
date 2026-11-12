<?php
declare(strict_types=1);
require __DIR__ . '/bootstrap.php';
try {
    $pdo = db();
    // Installation creates the schema; reads never run DDL as an anonymous visitor.
    $board = instance('board');
    if ($board['skin'] !== 'pair') { fail('페어 게시판이 아니에요.', 404); }
    $action = (string) ($_GET['action'] ?? 'list');
    if ($action === 'list' && $_SERVER['REQUEST_METHOD'] === 'GET') {
        $q = $pdo->prepare('SELECT id,document FROM pair_records WHERE board_id=? ORDER BY id'); $q->execute([$board['id']]);
        $rows = [];
        foreach ($q->fetchAll() as $row) { $rows[] = ['id'=>(string) $row['id'], 'document'=>json_decode($row['document'], true)]; }
        $q=$pdo->prepare('SELECT value FROM settings WHERE name=?');$q->execute(['pair-order:'.$board['id']]);
        $order=json_decode((string)$q->fetchColumn(),true);$rank=is_array($order)?array_flip(array_map('strval',$order)):[];
        usort($rows,function($a,$b)use($rank){$x=$rank[$a['id']]??PHP_INT_MAX;$y=$rank[$b['id']]??PHP_INT_MAX;return $x===$y?((int)$a['id']<=>(int)$b['id']):($x<=>$y);});
        ok(['records'=>$rows, 'admin'=>is_admin(), 'csrf'=>$_SESSION['csrf']]);
    }
    // 앨범 탭: 앨범 게시판의 카테고리(= 구글 드라이브 폴더)를 읽기 전용으로 연동해요.
    if ($action === 'album_cats' && $_SERVER['REQUEST_METHOD'] === 'GET') {
        $q = $pdo->query("SELECT c.id, c.name, b.title AS board, (SELECT COUNT(*) FROM album_photos p WHERE p.category_id = c.id) AS n
            FROM album_categories c JOIN boards b ON b.id = c.board_id AND b.type = 'album' AND b.enabled = 1 ORDER BY b.id, c.position, c.id");
        ok(['categories' => array_map(function ($r) { return ['id' => (int) $r['id'], 'name' => $r['name'], 'board' => $r['board'], 'count' => (int) $r['n']]; }, $q->fetchAll())]);
    }
    if ($action === 'album' && $_SERVER['REQUEST_METHOD'] === 'GET') {
        // 앨범 게시판과 같은 카드·라이트박스를 그리려고 같은 필드(종류·크기·장수·날짜·카테고리 이름)를 내려줘요.
        $q = $pdo->prepare("SELECT p.id, p.title, p.spoiler, p.file_id, p.mime, p.folder_id, p.width, p.height, p.big, p.created_at, c.name AS category FROM album_photos p
            JOIN boards b ON b.id = p.board_id AND b.type = 'album' AND b.enabled = 1 LEFT JOIN album_categories c ON c.id = p.category_id WHERE p.category_id = ? ORDER BY p.id DESC LIMIT 200");
        $q->execute([(int) ($_GET['category'] ?? 0)]);
        $rows = $q->fetchAll();
        $sets = [];
        foreach ($rows as $r) { if ((string) $r['folder_id'] !== '') { $sets[] = (int) $r['id']; } }
        $byPhoto = [];
        if ($sets) {
            $st = $pdo->prepare('SELECT photo_id, file_id, mime, width, height FROM album_files WHERE photo_id IN (' . implode(',', array_fill(0, count($sets), '?')) . ') ORDER BY photo_id, position, id');
            $st->execute($sets);
            foreach ($st->fetchAll() as $f) { $byPhoto[(int) $f['photo_id']][] = ['fid' => $f['file_id'], 'pdf' => $f['mime'] === 'application/pdf', 'kind' => $f['mime'] === 'application/pdf' ? 'pdf' : 'image', 'w' => (int) $f['width'], 'h' => (int) $f['height']]; }
        }
        $out = [];
        foreach ($rows as $r) {
            $files = $byPhoto[(int) $r['id']] ?? [['fid' => $r['file_id'], 'pdf' => $r['mime'] === 'application/pdf', 'kind' => $r['mime'] === 'application/pdf' ? 'pdf' : 'image', 'w' => (int) $r['width'], 'h' => (int) $r['height']]];
            $out[] = ['id' => (int) $r['id'], 'title' => $r['title'], 'spoiler' => !empty($r['spoiler']), 'category' => (string) ($r['category'] ?? ''),
                'created_at' => (string) $r['created_at'], 'big' => (int) ($r['big'] ?? -1), 'kind' => $files[0]['kind'], 'w' => (int) $r['width'], 'h' => (int) $r['height'], 'n' => count($files), 'files' => $files];
        }
        ok(['photos' => $out]);
    }
    if ($action === 'reorder' && $_SERVER['REQUEST_METHOD'] === 'POST') {
        require_admin();$in=json_body();$ids=$in['ids']??null;
        if(!is_array($ids)||count($ids)>10000){fail('페어 순서를 확인해 주세요.');}
        foreach($ids as $id){if(!is_int($id)||$id<1){fail('페어 순서를 확인해 주세요.');}}
        if(count(array_unique($ids))!==count($ids)){fail('페어가 중복되었어요.');}
        $q=$pdo->prepare('SELECT id FROM pair_records WHERE board_id=? ORDER BY id');$q->execute([$board['id']]);$actual=array_map('intval',$q->fetchAll(PDO::FETCH_COLUMN));$sorted=$ids;sort($sorted,SORT_NUMERIC);
        if($sorted!==$actual){fail('목록이 변경되었어요. 새로고침 후 순서를 다시 변경해 주세요.',409);}
        $key='pair-order:'.$board['id'];$pdo->beginTransaction();
        try{$pdo->prepare('DELETE FROM settings WHERE name=?')->execute([$key]);$pdo->prepare('INSERT INTO settings(name,value) VALUES(?,?)')->execute([$key,json_encode($ids)]);$pdo->commit();}catch(Throwable $e){if($pdo->inTransaction())$pdo->rollBack();throw $e;}
        ok(['ids'=>$ids]);
    }
    if ($action === 'save' && $_SERVER['REQUEST_METHOD'] === 'POST') {
        require_admin(); $in = json_body(28 * 1024 * 1024); $id = (int) ($in['id'] ?? 0);
        if ($id) { $q=$pdo->prepare('SELECT id FROM pair_records WHERE id=? AND board_id=?'); $q->execute([$id,$board['id']]); if (!$q->fetchColumn()) { fail('페어를 찾을 수 없어요.',404); } }
        $doc = pair_document(is_array($in['document'] ?? null) ? $in['document'] : []);
        $json = json_encode($doc, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if (strlen($json) > 3 * 1024 * 1024) { fail('프로필 데이터가 너무 커요.',413); }
        $at = gmdate('Y-m-d H:i:s');
        if ($id) { $pdo->prepare('UPDATE pair_records SET document=?,updated_at=? WHERE id=? AND board_id=?')->execute([$json,$at,$id,$board['id']]); }
        else { $pdo->prepare('INSERT INTO pair_records(board_id,document,updated_at) VALUES(?,?,?)')->execute([$board['id'],$json,$at]); $id=(int)$pdo->lastInsertId(); }
        ok(['id'=>(string)$id,'document'=>$doc]);
    }
    if ($action === 'delete' && $_SERVER['REQUEST_METHOD'] === 'POST') {
        require_admin(); $in=json_body(); $pdo->prepare('DELETE FROM pair_records WHERE id=? AND board_id=?')->execute([(int)($in['id']??0),$board['id']]); ok();
    }
    if ($action === 'logs' && $_SERVER['REQUEST_METHOD'] === 'GET') {
        $q=$pdo->prepare('SELECT document FROM pair_records WHERE id=? AND board_id=?'); $q->execute([(int)($_GET['id']??0),$board['id']]); $doc=json_decode((string)$q->fetchColumn(),true);
        $world=$doc[(string)($_GET['au']??'original')]??null; if (!is_array($doc)) { fail('페어를 찾을 수 없어요.',404); } if (!$world) { ok(['logs'=>[]]); }
        $aliases=[];
        foreach ($world['chars'] as $c) { $own=array_filter(array_map('trim',preg_split('/[,，
]/u',$c['alias']??'')), 'strlen'); /* 별칭이 있으면 별칭만, 없으면 이름·코드네임으로 연결 */ $aliases[]=array_values(array_unique($own?:array_filter(array_map('trim',[$c['name'],$c['code']]), 'strlen'))); }
        $q=$pdo->query("SELECT p.id,p.board_id,p.title,p.rule,p.date_start,p.pcs,p.spoiler,p.spoiler_syn,p.synopsis,p.pw_hash,p.thumb,p.spoiler_thumb,p.ep_no,b.slug FROM posts p JOIN boards b ON b.id=p.board_id AND b.enabled=1 AND b.skin='trpg' ORDER BY p.id DESC LIMIT 1000");
        $logs=[];
        foreach ($q as $r) {
            $pcs=array_map('trim',explode("\n",(string)$r['pcs'])); $matches=false;   // 두 캐릭터 중 하나라도 PC에 있으면 연결
            foreach($aliases as $names){ if (array_intersect($pcs,$names)){$matches=true;break;} }
            if (!$matches) { continue; }
            // TRPG 게시판과 같은 처리: 비밀번호 글은 일반 글처럼 보이고(잠금 표시만), 스포일러는 제목·썸네일·개요를 각각의 체크대로만 가려요.
            $admin=is_admin();$mask=function($t){return (string)preg_replace('/\S/u','■',(string)$t);};
            $logs[]=['id'=>(int)$r['id'],'title'=>(!empty($r['spoiler'])&&!$admin)?$mask($r['title']):$r['title'],'spoiler'=>!empty($r['spoiler']),'spoiler_thumb'=>!empty($r['spoiler_thumb']),'spoiler_syn'=>!empty($r['spoiler_syn']),'has_password'=>(string)$r['pw_hash']!=='','rule'=>$r['rule'],'ep_no'=>(int)$r['ep_no'],'thumb'=>(string)$r['thumb'],'played'=>$r['date_start'],'summary'=>(!empty($r['spoiler_syn'])&&!$admin)?$mask($r['synopsis']):$r['synopsis'],'url'=>'?board='.rawurlencode($r['slug']).'#/post/'.(int)$r['id']];
        }
        ok(['logs'=>$logs]);
    }
    fail('허용되지 않는 요청이에요.',405);
} catch (InvalidArgumentException $e) { fail($e->getMessage()); }
catch (Throwable $e) { error_log('[pair] '.$e->getMessage()); fail('페어 스킨 설치 상태와 서버 오류 로그를 확인해 주세요.',500); }
