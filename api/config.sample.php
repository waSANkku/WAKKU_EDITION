<?php
// Copy to config.php on the server. Make the hash with:  php -r "echo password_hash('YOUR_PASSWORD', PASSWORD_DEFAULT);"
return [
    // MariaDB (charset utf8mb4 => emoji works). Keep config.php out of version control.
    'db_dsn'     => 'mysql:host=localhost;dbname=YOUR_DB;charset=utf8mb4',
    'db_user'    => 'YOUR_DB_USER',
    'db_pass'    => 'YOUR_DB_PASSWORD',
    'admin_hash' => 'PASTE_PASSWORD_HASH_HERE',
    'max_pdf'    => 20 * 1024 * 1024,
    'max_img'    => 5 * 1024 * 1024,
    'per_page'   => 10,
    // 외부 API 키(IMGUR·IMGBB·공공데이터포털)는 파일이 아니라 관리자 → 사이트 설정 → API 키에서 등록해요(암호화해 DB에 저장).
];
