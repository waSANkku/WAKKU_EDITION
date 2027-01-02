<?php
// PDO connection (MariaDB in production, SQLite for local dev) + create-if-missing schema. utf8mb4 => emoji OK.
declare(strict_types=1);

function db(): PDO
{
    static $pdo = null;
    if ($pdo !== null) {
        return $pdo;
    }
    $dsn = (string) cfg('db_dsn');
    $pdo = new PDO($dsn, cfg('db_user'), cfg('db_pass'), [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
    $sqlite = starts_with($dsn, 'sqlite:');
    if ($sqlite) { $pdo->exec('PRAGMA foreign_keys = ON'); }
    if (!$sqlite) {
        $pdo->exec('SET NAMES utf8mb4');
    }
    migrate($pdo, $sqlite);
    return $pdo;
}

function migrate(PDO $pdo, bool $sqlite): void
{
    migrate_base($pdo, $sqlite);
    $version = (int) $pdo->query('SELECT MAX(version) FROM schema_version')->fetchColumn();
    if ($version < 30) {
        migrate_guestbook_delete_password($pdo, $sqlite);
        $pdo->exec('INSERT INTO schema_version (version) VALUES (30)');
    }
    if ($version < 31) {
        $tail = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
        $pdo->exec("CREATE TABLE IF NOT EXISTS admin_remember (token_hash VARCHAR(64) PRIMARY KEY, expires INT NOT NULL, credential_hash VARCHAR(64) NOT NULL)$tail");
        $pdo->exec('INSERT INTO schema_version (version) VALUES (31)');
    }
    if ($version < 32) {      // 방명록 공지 컬럼(is_notice)
        migrate_fuse($pdo, $sqlite);
        $pdo->exec('INSERT INTO schema_version (version) VALUES (32)');
    }
    if ($version < 33) {      // 앨범: 묶음(여러 장)·PDF, 앨범 댓글
        migrate_album_sets($pdo, $sqlite);
        $pdo->exec('INSERT INTO schema_version (version) VALUES (33)');
    }
    if ($version < 34) {      // 앨범: 목록에서 크게 보일지(-1 자동, 0 작게, 1 크게)
        $cols = $sqlite ? $pdo->query('PRAGMA table_info(album_photos)')->fetchAll() : $pdo->query('SHOW COLUMNS FROM album_photos')->fetchAll();
        if (!in_array('big', array_column($cols, $sqlite ? 'name' : 'Field'), true)) { $pdo->exec('ALTER TABLE album_photos ADD COLUMN big INT NOT NULL DEFAULT -1'); }
        $pdo->exec('INSERT INTO schema_version (version) VALUES (34)');
    }
    if ($version < 35) {      // 앨범: 지운 Drive 파일·폴더 ID(드라이브에서 불러올 때 건너뛰어요)
        $tail = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
        $pdo->exec("CREATE TABLE IF NOT EXISTS album_skipped (ref_id VARCHAR(100) NOT NULL PRIMARY KEY, label VARCHAR(200) NOT NULL DEFAULT '')$tail");
        $pdo->exec('INSERT INTO schema_version (version) VALUES (35)');
    }
    if ($version < 36) {      // 이웃·외부 블로그 구독 및 새글 캐시
        migrate_neighbors($pdo, $sqlite);
        $pdo->exec('INSERT INTO schema_version (version) VALUES (36)');
    }
    if ($version < 37) {      // 회원제: 회원 계정·자동로그인·게시판 열람권한·작성자 연결
        migrate_membership($pdo, $sqlite);
        $pdo->exec('INSERT INTO schema_version (version) VALUES (37)');
    }
    if ($version < 38) {      // IP 차단 목록 및 작성자 IP 기록
        migrate_ip_bans($pdo, $sqlite);
        $pdo->exec('INSERT INTO schema_version (version) VALUES (38)');
    }
    if ($version < 39) {      // 회원 프로필 이미지 및 회원 알림 읽음 상태
        migrate_member_extras($pdo, $sqlite);
        $pdo->exec('INSERT INTO schema_version (version) VALUES (39)');
    }
    if ($version < 40) {      // 공간별 작성자 표시 방식(신버전 아바타형 / 구버전 간결형)
        migrate_board_author_style($pdo, $sqlite);
        $pdo->exec('INSERT INTO schema_version (version) VALUES (40)');
    }
    if ($version < 41) {      // 후세터 추가 이미지(2~4번째), TRPG 세션타래
        migrate_fuse_images_threads($pdo, $sqlite);
        $pdo->exec('INSERT INTO schema_version (version) VALUES (41)');
    }
}

function migrate_base(PDO $pdo, bool $sqlite): void
{
    // Versions are recorded only after every step succeeds; failed DDL can be retried.
    $pdo->exec('CREATE TABLE IF NOT EXISTS schema_version (version INT NOT NULL)');
    $version = (int) $pdo->query('SELECT MAX(version) FROM schema_version')->fetchColumn();
    if ($version >= 29) { return; }
    if ($version >= 28) {
        migrate_trpg_review_comments($pdo, $sqlite);
        $pdo->exec('INSERT INTO schema_version (version) VALUES (29)');
        return;
    }
    if ($version >= 5) {
        if ($version === 5) { migrate_calendar_color($pdo, $sqlite); }
        if ($version < 7) { migrate_home($pdo, $sqlite); }
        migrate_calendar_end($pdo, $sqlite);
        migrate_calendar_skip($pdo, $sqlite);
        migrate_trpg($pdo, $sqlite);
        migrate_fuse($pdo, $sqlite);
        migrate_menu_groups($pdo, $sqlite);
        migrate_album($pdo, $sqlite);
        migrate_review($pdo, $sqlite);
        migrate_trpg_review_comments($pdo, $sqlite);
        $pdo->exec('INSERT INTO schema_version (version) VALUES (29)');
        return;
    }
    $pk = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY';
    $text = $sqlite ? 'TEXT' : 'MEDIUMTEXT';
    $tail = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
    $pdo->exec("CREATE TABLE IF NOT EXISTS posts (
        id $pk,
        kind VARCHAR(8) NOT NULL,
        title VARCHAR(200) NOT NULL,
        body $text NOT NULL,
        file VARCHAR(80) NULL,
        views INT NOT NULL DEFAULT 0,
        created_at VARCHAR(19) NOT NULL,
        updated_at VARCHAR(19) NOT NULL
    )$tail");
    $pdo->exec("CREATE TABLE IF NOT EXISTS login_fail (
        id $pk,
        ip VARCHAR(45) NOT NULL,
        at INT NOT NULL
    )$tail");
    $pdo->exec("CREATE TABLE IF NOT EXISTS guestbook (
        id $pk, nick VARCHAR(20) NOT NULL, msg VARCHAR(300) NOT NULL,
        ip_hash VARCHAR(64) NOT NULL, created_at VARCHAR(19) NOT NULL
    )$tail");
    $pdo->exec("CREATE TABLE IF NOT EXISTS guestbook_rate (
        ip_hash VARCHAR(64) NOT NULL PRIMARY KEY, hits INT NOT NULL, at INT NOT NULL
    )$tail");
    $pdo->exec("CREATE TABLE IF NOT EXISTS boards (
        id $pk, slug VARCHAR(40) NOT NULL UNIQUE, title VARCHAR(80) NOT NULL,
        type VARCHAR(16) NOT NULL, skin VARCHAR(16) NOT NULL DEFAULT 'default',
        enabled INT NOT NULL DEFAULT 1, write_policy VARCHAR(16) NOT NULL DEFAULT 'admin'
    )$tail");
    $pdo->exec("CREATE TABLE IF NOT EXISTS settings (name VARCHAR(40) PRIMARY KEY, value $text NOT NULL)$tail");
    $pdo->exec("CREATE TABLE IF NOT EXISTS menus (id $pk, label VARCHAR(40) NOT NULL,
        target VARCHAR(60) NOT NULL, position INT NOT NULL DEFAULT 0, visible INT NOT NULL DEFAULT 1)$tail");
    foreach ([['board','게시판','board','admin'],['guestbook','방명록','guestbook','public']] as $b) {
        $st = $pdo->prepare('SELECT id FROM boards WHERE slug=?'); $st->execute([$b[0]]);
        if (!$st->fetch()) { $pdo->prepare("INSERT INTO boards (slug,title,type,write_policy,skin,enabled) VALUES (?,?,?,?,'default',1)")->execute($b); }
    }
    foreach (['posts'=>'board','guestbook'=>'guestbook'] as $table=>$slug) {
        $columns = $sqlite ? $pdo->query("PRAGMA table_info($table)")->fetchAll() : $pdo->query("SHOW COLUMNS FROM $table")->fetchAll();
        if (!in_array('board_id', array_column($columns, $sqlite ? 'name' : 'Field'), true)) {
            $pdo->exec("ALTER TABLE $table ADD COLUMN board_id INT NOT NULL DEFAULT 0");
        }
        $st = $pdo->prepare('SELECT id FROM boards WHERE slug=?'); $st->execute([$slug]);
        $pdo->prepare("UPDATE $table SET board_id=? WHERE board_id=0")->execute([(int) $st->fetchColumn()]);
    }
    if (!$pdo->query("SELECT name FROM settings WHERE name='site'")->fetch()) {
        $pdo->prepare('INSERT INTO settings (name,value) VALUES (?,?)')->execute(['site','{"title":"WAKKU HOME","home":"c"}']);
        $pdo->exec("INSERT INTO menus (label,target,position,visible) VALUES ('HOME','home',0,1)");
        foreach ($pdo->query('SELECT id,title FROM boards')->fetchAll() as $b) {
            $pdo->prepare('INSERT INTO menus (label,target,position,visible) VALUES (?,?,?,1)')->execute([$b['title'],'board:'.$b['id'],$b['id']]);
        }
    }
    $ref = $sqlite ? 'INTEGER' : 'INT UNSIGNED';
    $pdo->exec("CREATE TABLE IF NOT EXISTS comments (
        id $pk, post_id $ref NULL, guestbook_id $ref NULL,
        nick VARCHAR(20) NOT NULL, msg VARCHAR(300) NOT NULL,
        password_hash VARCHAR(255) NOT NULL, ip_hash VARCHAR(64) NOT NULL,
        created_at VARCHAR(19) NOT NULL,
        FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
        FOREIGN KEY (guestbook_id) REFERENCES guestbook(id) ON DELETE CASCADE
    )$tail");
    $pdo->exec("CREATE TABLE IF NOT EXISTS comment_rate (
        ip_hash VARCHAR(64) NOT NULL PRIMARY KEY, hits INT NOT NULL, at INT NOT NULL
    )$tail");
    $pdo->exec("CREATE TABLE IF NOT EXISTS comment_delete_rate (
        ip_hash VARCHAR(64) NOT NULL PRIMARY KEY, hits INT NOT NULL, at INT NOT NULL
    )$tail");
    if ($sqlite) {
        $pdo->exec('CREATE INDEX IF NOT EXISTS comments_post ON comments(post_id, id)');
        $pdo->exec('CREATE INDEX IF NOT EXISTS comments_guest ON comments(guestbook_id, id)');
    }
    $blob = $sqlite ? 'BLOB' : 'MEDIUMBLOB';
    foreach (['comments', 'guestbook'] as $table) {
        $columns = $sqlite ? $pdo->query("PRAGMA table_info($table)")->fetchAll() : $pdo->query("SHOW COLUMNS FROM $table")->fetchAll();
        $names = array_column($columns, $sqlite ? 'name' : 'Field');
        foreach (['is_secret'=>'INT NOT NULL DEFAULT 0', 'image'=>"$blob NULL", 'image_mime'=>'VARCHAR(30) NULL'] as $name=>$definition) {
            if (!in_array($name, $names, true)) { $pdo->exec("ALTER TABLE $table ADD COLUMN $name $definition"); }
        }
    }
    $pdo->exec("CREATE TABLE IF NOT EXISTS emoticons (
        id $pk, code VARCHAR(32) NOT NULL UNIQUE, label VARCHAR(60) NOT NULL,
        image $blob NOT NULL, image_mime VARCHAR(30) NOT NULL, enabled INT NOT NULL DEFAULT 1
    )$tail");
    $pdo->exec("CREATE TABLE IF NOT EXISTS calendar_events (
        id $pk, board_id INT NOT NULL, title VARCHAR(120) NOT NULL,
        note TEXT NOT NULL, start_date VARCHAR(10) NOT NULL,
        all_day INT NOT NULL DEFAULT 1, start_time VARCHAR(5) NOT NULL,
        end_time VARCHAR(5) NOT NULL, frequency VARCHAR(8) NOT NULL,
        weekdays VARCHAR(20) NOT NULL, until_date VARCHAR(10) NULL,
        created_at VARCHAR(19) NOT NULL, updated_at VARCHAR(19) NOT NULL
    )$tail");
    $st = $pdo->query("SELECT id FROM boards WHERE slug='calendar'");
    if (!$st->fetch()) {
        $pdo->exec("INSERT INTO boards (slug,title,type,write_policy,skin,enabled) VALUES ('calendar','캘린더','calendar','admin','default',1)");
        $id = (int) $pdo->lastInsertId();
        $pdo->prepare('INSERT INTO menus (label,target,position,visible) VALUES (?,?,?,1)')->execute(['캘린더','board:'.$id,30]);
    }
    migrate_calendar_color($pdo, $sqlite);
    migrate_home($pdo, $sqlite);
    migrate_calendar_end($pdo, $sqlite);
    migrate_calendar_skip($pdo, $sqlite);
    migrate_trpg($pdo, $sqlite);
    migrate_fuse($pdo, $sqlite);
    migrate_menu_groups($pdo, $sqlite);
    migrate_album($pdo, $sqlite);
    migrate_review($pdo, $sqlite);
    migrate_trpg_review_comments($pdo, $sqlite);
        $pdo->exec('INSERT INTO schema_version (version) VALUES (29)');
}

function migrate_guestbook_delete_password(PDO $pdo, bool $sqlite): void
{
    $columns = $sqlite ? $pdo->query('PRAGMA table_info(guestbook)')->fetchAll() : $pdo->query('SHOW COLUMNS FROM guestbook')->fetchAll();
    $names = array_column($columns, $sqlite ? 'name' : 'Field');
    if ($columns && !in_array('delete_pw', $names, true)) {
        $pdo->exec("ALTER TABLE guestbook ADD COLUMN delete_pw VARCHAR(255) NOT NULL DEFAULT ''");
    }
}

// 리뷰 스킨: 글에 분류·별점(0.5점 단위를 2배한 0~10)·줄거리를 두고, 분류 목록은 게시판별 테이블에 둬요.
// 작품명은 title, 표지는 thumb, 스포일러는 spoiler 열을 그대로 써요.
function migrate_review(PDO $pdo, bool $sqlite): void
{
    $columns = $sqlite ? $pdo->query('PRAGMA table_info(posts)')->fetchAll() : $pdo->query('SHOW COLUMNS FROM posts')->fetchAll();
    $names = array_column($columns, $sqlite ? 'name' : 'Field');
    foreach (['category' => "VARCHAR(40) NOT NULL DEFAULT ''", 'rating' => 'INT NOT NULL DEFAULT 0', 'plot' => "VARCHAR(5000) NOT NULL DEFAULT ''"] as $name => $def) {
        if (!in_array($name, $names, true)) { $pdo->exec("ALTER TABLE posts ADD COLUMN $name $def"); }
    }
    $pk = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY';
    $tail = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
    $pdo->exec("CREATE TABLE IF NOT EXISTS review_cats (id $pk, board_id INT NOT NULL, name VARCHAR(40) NOT NULL, position INT NOT NULL DEFAULT 0, UNIQUE (board_id, name))$tail");
}

// 앨범 게시판(Google Drive): 카테고리 = Drive 폴더 하나, 사진 = Drive 파일 ID + 메타데이터. 이미지 자체는 DB에 두지 않아요.
function migrate_album(PDO $pdo, bool $sqlite): void
{
    $pk = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY';
    $tail = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
    $pdo->exec("CREATE TABLE IF NOT EXISTS album_categories (id $pk, board_id INT NOT NULL, name VARCHAR(40) NOT NULL,
        folder_id VARCHAR(100) NOT NULL, position INT NOT NULL DEFAULT 0, UNIQUE (board_id, name))$tail");
    $pdo->exec("CREATE TABLE IF NOT EXISTS album_photos (id $pk, board_id INT NOT NULL, category_id INT NOT NULL, title VARCHAR(100) NOT NULL,
        file_id VARCHAR(100) NOT NULL, width INT NOT NULL DEFAULT 0, height INT NOT NULL DEFAULT 0, spoiler INT NOT NULL DEFAULT 0,
        created_at VARCHAR(19) NOT NULL)$tail");
    db_index($pdo, $sqlite, 'album_photos_board', 'album_photos', 'board_id, id');
    db_index($pdo, $sqlite, 'album_photos_cat', 'album_photos', 'category_id, id');
    // 공유 카드(OG)용 썸네일: 일반 사진은 1200×630 맞춤 JPEG, 스포일러는 블러본. 비어 있으면 처음 요청될 때 Drive에서 받아 만들어요.
    $columns = $sqlite ? $pdo->query('PRAGMA table_info(album_photos)')->fetchAll() : $pdo->query('SHOW COLUMNS FROM album_photos')->fetchAll();
    if (!in_array('og_thumb', array_column($columns, $sqlite ? 'name' : 'Field'), true)) {
        $pdo->exec('ALTER TABLE album_photos ADD COLUMN og_thumb ' . ($sqlite ? 'BLOB' : 'MEDIUMBLOB') . ' NULL');
    }
}

// 드롭다운 메뉴: target이 'group'인 메뉴가 묶음이고, 하위 메뉴는 parent_id에 묶음의 id를 가져요(0이면 최상위).
function migrate_menu_groups(PDO $pdo, bool $sqlite): void
{
    $columns = $sqlite ? $pdo->query('PRAGMA table_info(menus)')->fetchAll() : $pdo->query('SHOW COLUMNS FROM menus')->fetchAll();
    $names = array_column($columns, $sqlite ? 'name' : 'Field');
    if (!in_array('parent_id', $names, true)) {
        $pdo->exec('ALTER TABLE menus ADD COLUMN parent_id INT NOT NULL DEFAULT 0');
    }
    if (!in_array('icon', $names, true)) {   // FontAwesome 클래스 (예: "fa-solid fa-house"). 비우면 아이콘 없음
        $pdo->exec("ALTER TABLE menus ADD COLUMN icon VARCHAR(60) NOT NULL DEFAULT ''");
    }
}

// 후세터 스킨: 방명록 글에 스포일러 표시, 외부 이미지 주소, 공유 카드용 블러 썸네일, 비밀글 열람 비밀번호(secret_pw, 해시)를 둬요.
function migrate_fuse(PDO $pdo, bool $sqlite): void
{
    $columns = $sqlite ? $pdo->query('PRAGMA table_info(guestbook)')->fetchAll() : $pdo->query('SHOW COLUMNS FROM guestbook')->fetchAll();
    $names = array_column($columns, $sqlite ? 'name' : 'Field');
    $blob = $sqlite ? 'BLOB' : 'MEDIUMBLOB';
    foreach (['is_spoiler' => 'INT NOT NULL DEFAULT 0', 'ext_image' => "VARCHAR(2048) NOT NULL DEFAULT ''", 'og_thumb' => "$blob NULL", 'extra' => "VARCHAR(5000) NOT NULL DEFAULT ''", 'secret_pw' => "VARCHAR(255) NOT NULL DEFAULT ''", 'is_notice' => 'INT NOT NULL DEFAULT 0'] as $name => $def) {
        if (!in_array($name, $names, true)) { $pdo->exec("ALTER TABLE guestbook ADD COLUMN $name $def"); }
    }
}

// 후세터 글의 첫 이미지는 지금처럼 guestbook에 두고, 2번째부터만 guestbook_images에 둬요. 글을 지우면 같이 지워져요.
function migrate_fuse_images_threads(PDO $pdo, bool $sqlite): void
{
    $tail = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
    $pk = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY';
    $ref = $sqlite ? 'INTEGER' : 'INT UNSIGNED';
    $blob = $sqlite ? 'BLOB' : 'MEDIUMBLOB';
    $text = $sqlite ? 'TEXT' : 'MEDIUMTEXT';
    $pdo->exec("CREATE TABLE IF NOT EXISTS guestbook_images (
        id $pk, guestbook_id $ref NOT NULL, position INT NOT NULL, image $blob NULL, image_mime VARCHAR(40) NULL,
        ext_image VARCHAR(2048) NOT NULL DEFAULT '', UNIQUE (guestbook_id, position),
        FOREIGN KEY (guestbook_id) REFERENCES guestbook(id) ON DELETE CASCADE
    )$tail");
    $pdo->exec("CREATE TABLE IF NOT EXISTS trpg_threads (
        id $pk, post_id $ref NOT NULL, root_id VARCHAR(20) NOT NULL, url VARCHAR(200) NOT NULL, save_images INT NOT NULL DEFAULT 0,
        data $text NOT NULL, fetched_at VARCHAR(19) NOT NULL, UNIQUE (post_id, root_id),
        FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
    )$tail");
}

// TRPG 스킨용 글 메타데이터. 일반 게시판 글은 기본값(빈 문자열)으로 남아요.
function migrate_trpg(PDO $pdo, bool $sqlite): void
{
    // 페이지 제목 위 작은 영문 표식. 비어 있으면 화면의 기본값(BOARD 등)을 써요.
    $bcols = $sqlite ? $pdo->query('PRAGMA table_info(boards)')->fetchAll() : $pdo->query('SHOW COLUMNS FROM boards')->fetchAll();
    if (!in_array('label', array_column($bcols, $sqlite ? 'name' : 'Field'), true)) { $pdo->exec("ALTER TABLE boards ADD COLUMN label VARCHAR(40) NOT NULL DEFAULT ''"); }
    if (!in_array('show_recent', array_column($bcols, $sqlite ? 'name' : 'Field'), true)) { $pdo->exec('ALTER TABLE boards ADD COLUMN show_recent INT NOT NULL DEFAULT 1'); }   // 메인 최근 글에 보일지
    $columns = $sqlite ? $pdo->query('PRAGMA table_info(posts)')->fetchAll() : $pdo->query('SHOW COLUMNS FROM posts')->fetchAll();
    $names = array_column($columns, $sqlite ? 'name' : 'Field');
    $defs = ['rule' => 'VARCHAR(40)', 'campaign' => 'VARCHAR(80)', 'writer' => 'VARCHAR(80)', 'gm' => 'VARCHAR(80)',
        'pcs' => 'VARCHAR(600)', 'date_start' => 'VARCHAR(10)', 'date_end' => 'VARCHAR(10)', 'thumb' => 'VARCHAR(2048)',
        'session_url' => 'VARCHAR(2048)', 'pw_hash' => 'VARCHAR(255)'];
    foreach ($defs as $name => $type) {
        if (!in_array($name, $names, true)) { $pdo->exec("ALTER TABLE posts ADD COLUMN $name $type NOT NULL DEFAULT ''"); }
    }
    $text = $sqlite ? 'TEXT' : 'MEDIUMTEXT';
    if (!in_array('synopsis', $names, true)) { $pdo->exec("ALTER TABLE posts ADD COLUMN synopsis VARCHAR(1500) NOT NULL DEFAULT ''"); }
    if (!in_array('pw_plain', $names, true)) { $pdo->exec("ALTER TABLE posts ADD COLUMN pw_plain VARCHAR(80) NOT NULL DEFAULT ''"); }
    if (!in_array('spoiler', $names, true)) { $pdo->exec('ALTER TABLE posts ADD COLUMN spoiler INT NOT NULL DEFAULT 0'); }
    // 스포일러를 제목(spoiler)·썸네일·개요로 나눠요. 기존에 스포일러였던 글은 셋 다 켠 채로 옮겨요.
    if (!in_array('spoiler_thumb', $names, true)) {
        $pdo->exec('ALTER TABLE posts ADD COLUMN spoiler_thumb INT NOT NULL DEFAULT 0');
        $pdo->exec('ALTER TABLE posts ADD COLUMN spoiler_syn INT NOT NULL DEFAULT 0');
        $pdo->exec('UPDATE posts SET spoiler_thumb = spoiler, spoiler_syn = spoiler');
    }
    if (!in_array('ep_no', $names, true)) { $pdo->exec('ALTER TABLE posts ADD COLUMN ep_no INT NOT NULL DEFAULT 0'); }   // 캠페인(연작) 안에서 몇 번째 회차인지 (0 = 미지정)
    $tail = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
    $pkr = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY';
    $pdo->exec("CREATE TABLE IF NOT EXISTS trpg_rules (id $pkr, board_id INT NOT NULL, name VARCHAR(40) NOT NULL, position INT NOT NULL DEFAULT 0, UNIQUE (board_id, name))$tail");
    // 캠페인(연작) 설정: 캠페인 이름 기준으로 대표 썸네일·소개를 따로 둬요.
    $pdo->exec("CREATE TABLE IF NOT EXISTS trpg_campaigns (board_id INT NOT NULL, name VARCHAR(80) NOT NULL, thumb VARCHAR(2048) NOT NULL DEFAULT '', synopsis VARCHAR(1500) NOT NULL DEFAULT '', PRIMARY KEY (board_id, name))$tail");
    $pdo->exec("CREATE TABLE IF NOT EXISTS holiday_cache (year INT NOT NULL, provider VARCHAR(10) NOT NULL, country VARCHAR(2) NOT NULL, data $text NOT NULL, fetched_at INT NOT NULL, PRIMARY KEY (year, provider, country))$tail");
    $pdo->exec("CREATE TABLE IF NOT EXISTS post_unlock_rate (
        ip_hash VARCHAR(64) NOT NULL PRIMARY KEY, hits INT NOT NULL, at INT NOT NULL
    )$tail");
    // 세션 로그 후기: 글 하나에 딸린 별개의 글. 닉네임 + 삭제 비밀번호로 방문자도 쓸 수 있어요 (글을 지우면 같이 지워져요).
    $ref = $sqlite ? 'INTEGER' : 'INT UNSIGNED';
    $mediumText = $sqlite ? 'TEXT' : 'MEDIUMTEXT';
    $pdo->exec("CREATE TABLE IF NOT EXISTS trpg_reviews (
        id $pkr, post_id $ref NOT NULL, nick VARCHAR(20) NOT NULL, title VARCHAR(200) NOT NULL, body $mediumText NOT NULL,
        password_hash VARCHAR(255) NOT NULL, ip_hash VARCHAR(64) NOT NULL, created_at VARCHAR(19) NOT NULL,
        FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
    )$tail");
    $pdo->exec("CREATE TABLE IF NOT EXISTS trpg_review_rate (
        ip_hash VARCHAR(64) NOT NULL PRIMARY KEY, hits INT NOT NULL, at INT NOT NULL
    )$tail");
}

function migrate_calendar_end(PDO $pdo, bool $sqlite): void
{
    $columns = $sqlite ? $pdo->query('PRAGMA table_info(calendar_events)')->fetchAll() : $pdo->query('SHOW COLUMNS FROM calendar_events')->fetchAll();
    if (!in_array('end_date', array_column($columns, $sqlite ? 'name' : 'Field'), true)) {
        $pdo->exec('ALTER TABLE calendar_events ADD COLUMN end_date VARCHAR(10) NULL');
    }
    $pdo->exec('UPDATE calendar_events SET end_date=start_date WHERE end_date IS NULL');
}

// 반복 일정에서 취소한 날짜(그 회차의 시작일) 목록. JSON 배열 문자열이에요.
function migrate_calendar_skip(PDO $pdo, bool $sqlite): void
{
    $columns = $sqlite ? $pdo->query('PRAGMA table_info(calendar_events)')->fetchAll() : $pdo->query('SHOW COLUMNS FROM calendar_events')->fetchAll();
    if (!in_array('skip_dates', array_column($columns, $sqlite ? 'name' : 'Field'), true)) {
        $pdo->exec('ALTER TABLE calendar_events ADD COLUMN skip_dates TEXT NULL');
    }
}

function migrate_home(PDO $pdo, bool $sqlite): void
{
    $pk = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY';
    $tail = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
    $pdo->exec("CREATE TABLE IF NOT EXISTS home_banners (id $pk, name VARCHAR(80) NOT NULL,
        image_url VARCHAR(2048) NOT NULL, site_url VARCHAR(2048) NOT NULL)$tail");
    $insert = $sqlite ? 'INSERT OR IGNORE' : 'INSERT IGNORE';
    $st = $pdo->prepare("$insert INTO settings (name,value) VALUES (?,?)");
    $st->execute(['home_intro', '{"title":"INTRO","body":""}']);
    $st->execute(['home_stickers', '{"revision":0,"items":[]}']);
}

function migrate_calendar_color(PDO $pdo, bool $sqlite): void
{
    $columns = $sqlite ? $pdo->query('PRAGMA table_info(calendar_events)')->fetchAll() : $pdo->query('SHOW COLUMNS FROM calendar_events')->fetchAll();
    if (!in_array('color', array_column($columns, $sqlite ? 'name' : 'Field'), true)) {
        $pdo->exec("ALTER TABLE calendar_events ADD COLUMN color VARCHAR(7) NOT NULL DEFAULT '#BFD7FF'");
    }
}

// 앨범 묶음·PDF·댓글. album_photos.file_id는 대표(표지) 파일이고, 여러 장짜리(folder_id가 있는 글)만 album_files에 전체 파일을 둬요.
// mime이 비어 있으면 예전에 올린 이미지예요. 사진 글을 지우면 파일 목록과 댓글도 함께 지워져요.
function migrate_album_sets(PDO $pdo, bool $sqlite): void
{
    $pk = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY';
    $ref = $sqlite ? 'INTEGER' : 'INT UNSIGNED';
    $tail = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
    migrate_album($pdo, $sqlite);      // 앨범 표가 없는 DB에서도 안전하게(이미 있으면 아무것도 안 해요)
    $columns = $sqlite ? $pdo->query('PRAGMA table_info(album_photos)')->fetchAll() : $pdo->query('SHOW COLUMNS FROM album_photos')->fetchAll();
    $names = array_column($columns, $sqlite ? 'name' : 'Field');
    foreach (['mime' => "VARCHAR(40) NOT NULL DEFAULT ''", 'folder_id' => "VARCHAR(100) NOT NULL DEFAULT ''", 'n' => 'INT NOT NULL DEFAULT 1'] as $name => $def) {
        if (!in_array($name, $names, true)) { $pdo->exec("ALTER TABLE album_photos ADD COLUMN $name $def"); }
    }
    $pdo->exec("CREATE TABLE IF NOT EXISTS album_files (id $pk, photo_id $ref NOT NULL, position INT NOT NULL DEFAULT 0, file_id VARCHAR(100) NOT NULL,
        mime VARCHAR(40) NOT NULL DEFAULT '', width INT NOT NULL DEFAULT 0, height INT NOT NULL DEFAULT 0,
        FOREIGN KEY (photo_id) REFERENCES album_photos(id) ON DELETE CASCADE)$tail");
    db_index($pdo, $sqlite, 'album_files_photo', 'album_files', 'photo_id, position');
    $columns = $sqlite ? $pdo->query('PRAGMA table_info(comments)')->fetchAll() : $pdo->query('SHOW COLUMNS FROM comments')->fetchAll();
    if ($columns && !in_array('album_photo_id', array_column($columns, $sqlite ? 'name' : 'Field'), true)) {
        $sql = "ALTER TABLE comments ADD COLUMN album_photo_id $ref NULL";
        $sql .= $sqlite ? ' REFERENCES album_photos(id) ON DELETE CASCADE'
            : ', ADD CONSTRAINT comments_album_photo_fk FOREIGN KEY (album_photo_id) REFERENCES album_photos(id) ON DELETE CASCADE';
        $pdo->exec($sql);
    }
}

// 후기 삭제 시 댓글·첨부도 함께 지워져요.
function migrate_trpg_review_comments(PDO $pdo, bool $sqlite): void
{
    $columns = $sqlite ? $pdo->query('PRAGMA table_info(comments)')->fetchAll() : $pdo->query('SHOW COLUMNS FROM comments')->fetchAll();
    if (!in_array('trpg_review_id', array_column($columns, $sqlite ? 'name' : 'Field'), true)) {
        $ref = $sqlite ? 'INTEGER' : 'INT UNSIGNED';
        $sql = "ALTER TABLE comments ADD COLUMN trpg_review_id $ref NULL";
        $sql .= $sqlite ? ' REFERENCES trpg_reviews(id) ON DELETE CASCADE'
            : ', ADD CONSTRAINT comments_trpg_review_fk FOREIGN KEY (trpg_review_id) REFERENCES trpg_reviews(id) ON DELETE CASCADE';
        $pdo->exec($sql);
    }
}

// 이웃·외부 블로그 구독 및 새글 캐시(이웃당 최신 10건 유지).
function migrate_neighbors(PDO $pdo, bool $sqlite): void
{
    $pk = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY';
    $ref = $sqlite ? 'INTEGER' : 'INT UNSIGNED';
    $tail = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
    $pdo->exec("CREATE TABLE IF NOT EXISTS neighbors (
        id $pk,
        name VARCHAR(80) NOT NULL,
        site_url TEXT NOT NULL,
        site_key VARCHAR(64) NOT NULL UNIQUE,
        feed_url TEXT NOT NULL,
        banner_url TEXT NOT NULL,
        kind VARCHAR(12) NOT NULL DEFAULT 'rss',
        status VARCHAR(16) NOT NULL DEFAULT 'active',
        message VARCHAR(300) NOT NULL DEFAULT '',
        remote_token VARCHAR(64) NOT NULL DEFAULT '',
        banner_id INT NULL,
        last_fetched_at INT NOT NULL DEFAULT 0,
        last_error VARCHAR(200) NOT NULL DEFAULT '',
        created_at VARCHAR(19) NOT NULL
    )$tail");
    $pdo->exec("CREATE TABLE IF NOT EXISTS neighbor_posts (
        id $pk,
        neighbor_id $ref NOT NULL,
        post_uid VARCHAR(64) NOT NULL,
        board_title VARCHAR(80) NOT NULL DEFAULT '',
        title VARCHAR(200) NOT NULL,
        url TEXT NOT NULL,
        published_at VARCHAR(19) NOT NULL,
        fetched_at INT NOT NULL,
        UNIQUE (neighbor_id, post_uid),
        FOREIGN KEY (neighbor_id) REFERENCES neighbors(id) ON DELETE CASCADE
    )$tail");
    db_index($pdo, $sqlite, 'neighbor_posts_pub', 'neighbor_posts', 'published_at, id');
    $pdo->exec("CREATE TABLE IF NOT EXISTS neighbor_rate (
        ip_hash VARCHAR(64) NOT NULL PRIMARY KEY, hits INT NOT NULL, at INT NOT NULL
    )$tail");
}

// 회원제: 회원 계정·자동 로그인·작성 제한·게시판 열람권한 및 글/댓글 작성자 연결.
function migrate_membership(PDO $pdo, bool $sqlite): void
{
    $pk = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY';
    $tail = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
    $pdo->exec("CREATE TABLE IF NOT EXISTS members (
        id $pk,
        username VARCHAR(32) NOT NULL UNIQUE,
        nick VARCHAR(20) NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        status VARCHAR(16) NOT NULL DEFAULT 'active',
        bio VARCHAR(300) NOT NULL DEFAULT '',
        memo VARCHAR(300) NOT NULL DEFAULT '',
        created_at VARCHAR(19) NOT NULL,
        last_login_at VARCHAR(19) NULL
    )$tail");
    $pdo->exec("CREATE TABLE IF NOT EXISTS member_remember (
        token_hash VARCHAR(64) PRIMARY KEY,
        member_id INT NOT NULL,
        expires INT NOT NULL,
        credential_hash VARCHAR(64) NOT NULL
    )$tail");
    $pdo->exec("CREATE TABLE IF NOT EXISTS member_rate (
        ip_hash VARCHAR(64) NOT NULL PRIMARY KEY,
        hits INT NOT NULL,
        at INT NOT NULL
    )$tail");
    db_index($pdo, $sqlite, 'members_status', 'members', 'status, id');
    db_index($pdo, $sqlite, 'member_remember_mid', 'member_remember', 'member_id');

    $addCol = static function (string $table, string $col, string $def) use ($pdo, $sqlite): void {
        $cols = $sqlite ? $pdo->query("PRAGMA table_info($table)")->fetchAll() : $pdo->query("SHOW COLUMNS FROM `$table`")->fetchAll();
        if (!$cols) { return; }
        $names = array_column($cols, $sqlite ? 'name' : 'Field');
        if (!in_array($col, $names, true)) {
            $pdo->exec("ALTER TABLE `$table` ADD COLUMN $col $def");
        }
    };
    $addCol('boards', 'read_policy', "VARCHAR(16) NOT NULL DEFAULT 'public'");
    $addCol('posts', 'member_id', 'INT NULL DEFAULT NULL');
    $addCol('posts', 'author_nick', "VARCHAR(20) NOT NULL DEFAULT ''");
    $addCol('guestbook', 'member_id', 'INT NULL DEFAULT NULL');
    $addCol('comments', 'member_id', 'INT NULL DEFAULT NULL');
}

// IP 차단 목록 및 댓글·방명록·게시글·회원 작성자 IP 기록.
function migrate_ip_bans(PDO $pdo, bool $sqlite): void
{
    $pk = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY';
    $tail = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
    $pdo->exec("CREATE TABLE IF NOT EXISTS ip_bans (
        id $pk,
        target_type VARCHAR(16) NOT NULL,
        target VARCHAR(80) NOT NULL,
        label VARCHAR(80) NOT NULL DEFAULT '',
        scope VARCHAR(16) NOT NULL DEFAULT 'write',
        reason VARCHAR(200) NOT NULL DEFAULT '',
        expires_at INT NULL DEFAULT NULL,
        created_at VARCHAR(19) NOT NULL,
        UNIQUE (target_type, target)
    )$tail");
    db_index($pdo, $sqlite, 'ip_bans_expires', 'ip_bans', 'expires_at');

    $addCol = static function (string $table, string $col, string $def) use ($pdo, $sqlite): void {
        $cols = $sqlite ? $pdo->query("PRAGMA table_info($table)")->fetchAll() : $pdo->query("SHOW COLUMNS FROM `$table`")->fetchAll();
        if (!$cols) { return; }
        $names = array_column($cols, $sqlite ? 'name' : 'Field');
        if (!in_array($col, $names, true)) {
            $pdo->exec("ALTER TABLE `$table` ADD COLUMN $col $def");
        }
    };
    $addCol('comments', 'ip', "VARCHAR(45) NOT NULL DEFAULT ''");
    $addCol('guestbook', 'ip', "VARCHAR(45) NOT NULL DEFAULT ''");
    $addCol('posts', 'ip', "VARCHAR(45) NOT NULL DEFAULT ''");
    $addCol('members', 'signup_ip', "VARCHAR(45) NOT NULL DEFAULT ''");
    $addCol('members', 'last_ip', "VARCHAR(45) NOT NULL DEFAULT ''");
}

// 회원 프로필 이미지(avatar) 및 내 활동/알림 읽음 상태.
function migrate_member_extras(PDO $pdo, bool $sqlite): void
{
    $addCol = static function (string $table, string $col, string $def) use ($pdo, $sqlite): void {
        $cols = $sqlite ? $pdo->query("PRAGMA table_info($table)")->fetchAll() : $pdo->query("SHOW COLUMNS FROM `$table`")->fetchAll();
        if (!$cols) { return; }
        $names = array_column($cols, $sqlite ? 'name' : 'Field');
        if (!in_array($col, $names, true)) {
            $pdo->exec("ALTER TABLE `$table` ADD COLUMN $col $def");
        }
    };
    $addCol('members', 'avatar', "VARCHAR(80) NOT NULL DEFAULT ''");
    $addCol('members', 'notif_seen_at', "VARCHAR(19) NOT NULL DEFAULT ''");
    $addCol('members', 'notif_read_ids', 'TEXT NULL');
}

// 공간별 작성자 표시 방식(blog: 신버전 아바타형, classic: 구버전 간결형).
function migrate_board_author_style(PDO $pdo, bool $sqlite): void
{
    $cols = $sqlite ? $pdo->query('PRAGMA table_info(boards)')->fetchAll() : $pdo->query('SHOW COLUMNS FROM `boards`')->fetchAll();
    if (!$cols) { return; }
    $names = array_column($cols, $sqlite ? 'name' : 'Field');
    if (!in_array('author_style', $names, true)) {
        $pdo->exec("ALTER TABLE `boards` ADD COLUMN author_style VARCHAR(16) NOT NULL DEFAULT 'blog'");
    }
}

// MySQL은 CREATE INDEX IF NOT EXISTS를 지원하지 않아(MariaDB만 지원) 1064 문법 오류가 나요. 있는지 먼저 확인하고 만듭니다.
function db_index(PDO $pdo, bool $sqlite, string $name, string $table, string $cols): void
{
    if ($sqlite) { $pdo->exec("CREATE INDEX IF NOT EXISTS $name ON $table ($cols)"); return; }
    // MySQL은 native prepared statement(ATTR_EMULATE_PREPARES=false)에서 SHOW INDEX를 지원하지 않아요(1295 오류).
    $st = $pdo->query("SHOW INDEX FROM `$table` WHERE Key_name = " . $pdo->quote($name));
    if (!$st->fetch()) { $pdo->exec("CREATE INDEX `$name` ON `$table` ($cols)"); }
}
