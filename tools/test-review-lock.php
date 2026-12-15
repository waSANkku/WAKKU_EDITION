<?php
// php tools/test-review-lock.php  — 리뷰 API로 다른 게시판 글·비밀번호 글이 새지 않는지 확인 (pdo_sqlite 필요)
declare(strict_types=1);
class TestStop extends Exception {}
function fail(string $m, int $c = 400): void { throw new TestStop('fail', $c); }
function ok($d = null): void { throw new TestStop('ok', 200); }
function is_admin(): bool { return false; }
function db(): PDO { static $p; return $p ?? ($p = new PDO('sqlite::memory:', null, null, [PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC])); }
function instance(string $type): array { return ['id' => 1, 'skin' => $GLOBALS['skin']]; }
require __DIR__ . '/../api/trpg.php';
require __DIR__ . '/../api/review.php';

db()->exec('CREATE TABLE posts (id INTEGER, board_id INTEGER, kind TEXT, title TEXT, category TEXT, rating INTEGER, thumb TEXT, spoiler INTEGER, plot TEXT, body TEXT, file TEXT, views INTEGER, created_at TEXT, updated_at TEXT, pw_hash TEXT)');
db()->exec("INSERT INTO posts VALUES (1,1,'html','t','',0,'',0,'','secret',NULL,0,'','','hash'), (2,1,'rich','t','',0,'',0,'','open',NULL,0,'','','')");

function code(string $route): int { try { $route(); } catch (TestStop $e) { return $e->getCode(); } return 0; }
function check(int $want, int $got, string $name): void { if ($want !== $got) { fwrite(STDERR, "FAIL $name: $got\n"); exit(1); } echo "ok  $name\n"; }
$_SESSION = [];
$GLOBALS['skin'] = 'trpg';
check(404, code('route_review_posts'), '다른 스킨 게시판의 목록 차단');
$_GET['id'] = 1; check(404, code('route_review_post'), '다른 스킨 게시판의 글 차단');
$GLOBALS['skin'] = 'review';
check(403, code('route_review_post'), '비밀번호 글 차단');
$_GET['id'] = 2; check(200, code('route_review_post'), '일반 리뷰 글은 그대로 열림');
