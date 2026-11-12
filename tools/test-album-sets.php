<?php
// In-memory check: album sets (여러 장), PDF kind, album comments. Never touches the installed DB or Google Drive.
// Run: tools\php\php.exe tools\test-album-sets.php
declare(strict_types=1);
class TestResponse extends Exception { public $data; public function __construct($data) { $this->data = $data; } }
class TestFailure extends Exception {}
$GLOBALS['test_admin'] = false;
$GLOBALS['test_input'] = [];
function cfg($key, $default = null) { return ['db_dsn'=>'sqlite::memory:', 'db_user'=>null, 'db_pass'=>null, 'admin_hash'=>'integration-test'][$key] ?? $default; }
function starts_with($s, $prefix) { return strncmp($s, $prefix, strlen($prefix)) === 0; }
function is_admin() { return $GLOBALS['test_admin']; }
function require_admin() { if (!is_admin()) fail('admin required'); }
function json_body() { return $GLOBALS['test_input']; }
function instance($type) { return ['id' => $GLOBALS['album_board'], 'slug' => 'album', 'title' => '앨범']; }
function ok($data = null, $meta = null) { throw new TestResponse($data); }
function fail($message, $code = 400) { throw new TestFailure($message, $code); }
function api_key($name) { return ''; }      // Drive 키가 없으면 gdrive_unshare는 아무것도 호출하지 않아요
require __DIR__ . '/../api/db.php';
require __DIR__ . '/../api/trpg.php';
require __DIR__ . '/../api/activity.php';
require __DIR__ . '/../api/comments.php';
require __DIR__ . '/../api/fuse.php';
require __DIR__ . '/../api/album.php';
function call_route($name, $input = []) {
    $GLOBALS['test_input'] = $input;
    try { $name(); } catch (TestResponse $response) { return $response->data; }
    throw new Exception('Missing response');
}
function check($condition, $message) { if (!$condition) throw new Exception($message); echo "ok  $message\n"; }
function fails(callable $fn, $message) { try { $fn(); } catch (TestFailure $e) { echo "ok  $message\n"; return; } throw new Exception($message); }
$_SESSION = []; $_FILES = []; $_GET = []; $_POST = [];
$_SERVER['REMOTE_ADDR'] = '127.0.0.1';

$pdo = db(); migrate($pdo, true); migrate($pdo, true);      // 두 번 돌려도 안전해야 해요
check((int) $pdo->query('SELECT MAX(version) FROM schema_version')->fetchColumn() === 33, 'schema version 33');
$cols = array_column($pdo->query('PRAGMA table_info(album_photos)')->fetchAll(), 'name');
check(!array_diff(['mime', 'folder_id', 'n'], $cols), 'album_photos has mime/folder_id/n');
check(in_array('album_photo_id', array_column($pdo->query('PRAGMA table_info(comments)')->fetchAll(), 'name'), true), 'comments.album_photo_id');

$pdo->exec("INSERT INTO boards (slug,title,type,write_policy,skin,enabled) VALUES ('album','앨범','album','admin','default',1)");
$GLOBALS['album_board'] = (int) $pdo->lastInsertId();
$bid = $GLOBALS['album_board'];
$pdo->prepare("INSERT INTO album_categories (board_id,name,folder_id,position) VALUES (?, '일러스트', 'FOLDERCAT1', 1)")->execute([$bid]);
$cat = (int) $pdo->lastInsertId();
$add = $pdo->prepare('INSERT INTO album_photos (board_id,category_id,title,file_id,width,height,spoiler,created_at,mime,folder_id,n) VALUES (?,?,?,?,?,?,0,?,?,?,?)');
$add->execute([$bid, $cat, '옛날 사진', 'FILE_OLD', 800, 600, '2026-01-01 00:00:00', '', '', 1]);      // 예전 글: mime 비어 있음
$oldId = (int) $pdo->lastInsertId();
$add->execute([$bid, $cat, '설정집', 'FILE_PDF', 0, 0, '2026-01-02 00:00:00', 'application/pdf', '', 1]);
$pdfId = (int) $pdo->lastInsertId();
$add->execute([$bid, $cat, '묶음', 'FILE_S1', 100, 100, '2026-01-03 00:00:00', 'image/png', 'SUBFOLDER1', 3]);
$setId = (int) $pdo->lastInsertId();
$file = $pdo->prepare('INSERT INTO album_files (photo_id,position,file_id,mime,width,height) VALUES (?,?,?,?,?,?)');
$file->execute([$setId, 0, 'FILE_S1', 'image/png', 100, 100]);
$file->execute([$setId, 1, 'FILE_S2', 'application/pdf', 0, 0]);
$file->execute([$setId, 2, 'FILE_S3', 'image/jpeg', 200, 100]);

check(album_kind('') === 'image' && album_kind('image/png') === 'image' && album_kind(ALBUM_PDF) === 'pdf', 'album_kind');
check(album_file_name('제목', 'image/png') === '제목.png' && album_file_name('a/b', ALBUM_PDF, 2) === 'ab (2).pdf', 'drive file names');

$list = call_route('route_album');
check(count($list) === 3 && $list[0]['id'] === $setId, 'list newest first');
$set = $list[0]; $pdf = $list[1]; $old = $list[2];
check($set['n'] === 3 && count($set['files']) === 3 && $set['files'][1]['kind'] === 'pdf' && $set['files'][2]['fid'] === 'FILE_S3', 'set lists all files in order');
check($set['kind'] === 'image' && $set['fid'] === 'FILE_S1', 'set cover is first file');
check($pdf['kind'] === 'pdf' && $pdf['n'] === 1 && $pdf['files'][0]['kind'] === 'pdf', 'single pdf');
check($old['kind'] === 'image' && $old['n'] === 1 && $old['files'][0]['fid'] === 'FILE_OLD', 'legacy photo is a one-file image');
check($old['w'] === 800, 'legacy size kept');

// 댓글
$_GET = ['target' => 'album_photo', 'target_id' => (string) $setId];
check(comment_target($_GET) === ['album_photo_id', $setId], 'comment_target album_photo');
fails(function () { comment_target(['target' => 'album_photo', 'target_id' => '9999']); }, 'comment on missing photo is rejected');
$saved = call_route('route_comment_save', ['target' => 'album_photo', 'target_id' => $setId, 'nick' => '방문자', 'msg' => '좋아요', 'password' => 'abcd', 'website' => '']);
check(is_int($saved['id']), 'comment saved on album photo');
$comments = call_route('route_comments');
check(count($comments) === 1 && $comments[0]['nick'] === '방문자', 'comment listed');
$pdo->exec("UPDATE boards SET enabled = 0 WHERE id = $bid");
fails(function () use ($setId) { comment_target(['target' => 'album_photo', 'target_id' => $setId]); }, 'disabled album hides comments from visitors');
$GLOBALS['test_admin'] = true;
check(comment_target(['target' => 'album_photo', 'target_id' => $setId]) === ['album_photo_id', $setId], 'admin can still reach it');
$GLOBALS['test_admin'] = false;
$pdo->exec("UPDATE boards SET enabled = 1 WHERE id = $bid");

// 삭제: 파일 목록과 댓글이 함께 사라져야 해요(Drive 호출은 키가 없어 건너뛰어요)
$GLOBALS['test_admin'] = true;
call_route('route_album_delete', ['id' => $setId]);
check((int) $pdo->query("SELECT COUNT(*) FROM album_files WHERE photo_id = $setId")->fetchColumn() === 0, 'delete removes album_files');
check((int) $pdo->query("SELECT COUNT(*) FROM comments WHERE album_photo_id = $setId")->fetchColumn() === 0, 'delete removes comments');
check((int) $pdo->query("SELECT COUNT(*) FROM album_photos WHERE id = $setId")->fetchColumn() === 0, 'delete removes the photo');
echo "ALL OK\n";
