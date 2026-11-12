<?php
declare(strict_types=1);
function cfg($key, $default = null) { return ['db_dsn'=>'sqlite::memory:', 'db_user'=>null, 'db_pass'=>null, 'admin_hash'=>'test-credential'][$key] ?? $default; }
function starts_with($s, $prefix) { return strncmp($s, $prefix, strlen($prefix)) === 0; }
require __DIR__ . '/../api/db.php';
require __DIR__ . '/../api/auth.php';
function check($condition, $message) { if (!$condition) throw new Exception($message); }
session_start();
$pdo = db(); migrate($pdo, true);
$token = bin2hex(random_bytes(32));
$insert = $pdo->prepare('INSERT INTO admin_remember VALUES (?, ?, ?)');
$insert->execute([hash('sha256', $token), time() + 3600, hash('sha256', cfg('admin_hash'))]);
$_COOKIE[session_name() . '_remember'] = $token;
restore_admin_login();
check(!empty($_SESSION['admin']) && !empty($_SESSION['csrf']), 'restore session');
forget_admin_login();
check((int) $pdo->query('SELECT COUNT(*) FROM admin_remember')->fetchColumn() === 0, 'logout revokes token');
$_SESSION = []; restore_admin_login();
check(empty($_SESSION['admin']), 'revoked token rejected');
$insert->execute([hash('sha256', $token), time() - 1, hash('sha256', cfg('admin_hash'))]);
restore_admin_login(); check(empty($_SESSION['admin']), 'expired token rejected');
$insert->execute([hash('sha256', $token), time() + 3600, hash('sha256', 'old-password')]);
restore_admin_login(); check(empty($_SESSION['admin']), 'password change rejects token');
echo "PASS: remember restore, revocation, expiration, password change\n";
