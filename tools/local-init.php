<?php
// Never overwrite an existing installation.
$root = dirname(__DIR__);
foreach (['pdo_sqlite', 'mbstring', 'openssl', 'gd', 'fileinfo', 'curl'] as $ext) {
    if (!extension_loaded($ext)) { fwrite(STDERR, "Missing PHP extension: $ext\n"); exit(1); }
}
if (is_file($root . '/api/config.php')) { exit; }
$password = 'wakku-' . bin2hex(random_bytes(6));
$config = [
    'db_dsn' => 'sqlite:' . $root . '/data/local.sqlite',
    'db_user' => null, 'db_pass' => null,
    'admin_hash' => password_hash($password, PASSWORD_DEFAULT),
    'max_pdf' => 20 * 1024 * 1024, 'max_img' => 5 * 1024 * 1024, 'per_page' => 10,
];
file_put_contents($root . '/data/local-admin.txt', "Local administrator password: " . $password . PHP_EOL);
file_put_contents($root . '/api/config.php', "<?php\n// Local SQLite configuration. Do not deploy.\nreturn " . var_export($config, true) . ";\n");
require $root . '/api/lib.php';
require $root . '/api/db.php';
db();
