<?php
// Board JSON API.  GET ?r=me|posts|post   POST ?r=login|logout|save|delete|upload
declare(strict_types=1);

require __DIR__ . '/lib.php';
require __DIR__ . '/db.php';
require __DIR__ . '/activity.php';
require __DIR__ . '/guestbook.php';
require __DIR__ . '/comments.php';
require __DIR__ . '/manage.php';
require __DIR__ . '/calendar.php';
require __DIR__ . '/home.php';
require __DIR__ . '/theme.php';

const KINDS = ['rich', 'html', 'pdf'];
const UPLOAD_TYPES = [          // sniffed mime => extension (client-supplied name/type is never trusted)
    'application/pdf' => 'pdf', 'image/jpeg' => 'jpg', 'image/png' => 'png', 'image/gif' => 'gif', 'image/webp' => 'webp',
];

require __DIR__ . '/auth.php';
require __DIR__ . '/board.php';
require __DIR__ . '/secrets.php';
require __DIR__ . '/holidays.php';
require __DIR__ . '/trpg.php';
require __DIR__ . '/trpg_threads.php';
require __DIR__ . '/review.php';
require __DIR__ . '/fuse.php';
require __DIR__ . '/album.php';
require __DIR__ . '/import.php';
require __DIR__ . '/neighbor.php';
require __DIR__ . '/member.php';
require __DIR__ . '/notifications.php';
require __DIR__ . '/ipban.php';

// ------------------------------------------------------------------ dispatch
try {
    start_session();
    $r = (string) ($_GET['r'] ?? '');
    $post = $_SERVER['REQUEST_METHOD'] === 'POST';
    $routes = [
        'home'=>[false,'route_home'], 'intro_save'=>[true,'route_intro_save'],
        'pages'=>[false,'route_pages'], 'page_get'=>[false,'route_page_get'], 'page_save'=>[true,'route_page_save'], 'page_delete'=>[true,'route_page_delete'],
        'banner_notice_save'=>[true,'route_banner_notice_save'], 'own_banner_save'=>[true,'route_own_banner_save'], 'banner_save'=>[true,'route_banner_save'], 'recent_boards_save'=>[true,'route_recent_boards_save'], 'banner_delete'=>[true,'route_banner_delete'],
        'stickers_save'=>[true,'route_stickers_save'],
        'bg_save'=>[true,'route_bg_save'], 'themes'=>[false,'route_themes'], 'theme_load'=>[false,'route_theme_load'], 'theme_store'=>[true,'route_theme_store'], 'theme_remove'=>[true,'route_theme_remove'], 'theme_apply'=>[true,'route_theme_apply'], 'bg_presets'=>[false,'route_bg_presets'], 'bg_presets_save'=>[true,'route_bg_presets_save'],
        'dashboard_grid_save'=>[true,'route_dashboard_grid_save'],
        'calendar'=>[false,'route_calendar'], 'calendar_save'=>[true,'route_calendar_save'], 'calendar_delete'=>[true,'route_calendar_delete'], 'calendar_cancel'=>[true,'route_calendar_cancel'], 'calendar_merge'=>[true,'route_calendar_merge'], 'calendar_autorepeat'=>[true,'route_calendar_autorepeat'],
        'music'=>[false,'route_music'], 'music_save'=>[true,'route_music_save'], 'music_skin_save'=>[true,'route_music_skin_save'], 'site'=>[false,'route_site'], 'manage'=>[false,'route_manage'],
        'music_colors' => [false, 'route_music_colors'], 'music_colors_save' => [true, 'route_music_colors_save'],
        'settings_save'=>[true,'route_settings_save'], 'excerpt_save'=>[true,'route_excerpt_save'],'board_save'=>[true,'route_board_save'], 'board_delete'=>[true,'route_board_delete'],
        'menu_save'=>[true,'route_menu_save'], 'menu_delete'=>[true,'route_menu_delete'], 'guestbook_edit'=>[true,'route_guestbook_edit'],
        'activity_image' => [false, 'route_activity_image'],
        'emoticons' => [false, 'route_emoticons'],
        'emoticon_image' => [false, 'route_emoticon_image'],
        'emoticon_save' => [true, 'route_emoticon_save'], 'emoticon_delete' => [true, 'route_emoticon_delete'],
        'emoticon_settings_save' => [true, 'route_emoticon_settings_save'],
        'comments' => [false, 'route_comments'],
        'comment_save' => [true, 'route_comment_save'],
        'comment_edit' => [true, 'route_comment_edit'],
        'comment_delete' => [true, 'route_comment_delete'],
        'guestbook' => [false, 'route_guestbook'],
        'guestbook_save' => [true, 'route_guestbook_save'],
        'guestbook_edit_own' => [true, 'route_guestbook_edit_own'],
        'guestbook_delete' => [true, 'route_guestbook_delete'],        'fuse_share' => [false, 'route_fuse_share'], 'fuse_og_image' => [false, 'route_fuse_og_image'], 'fuse_unlock' => [true, 'route_fuse_unlock'],
        'me' => [false, 'route_me'], 'posts' => [false, 'route_posts'], 'post' => [false, 'route_post'],
        'login' => [true, 'route_login'], 'logout' => [true, 'route_logout'], 'save' => [true, 'route_save'],
        'content_delete' => [true, 'route_content_delete'], 'delete' => [true, 'route_delete'], 'upload' => [true, 'route_upload'],
        'album' => [false, 'route_album'], 'album_upload' => [true, 'route_album_upload'], 'album_file_add' => [true, 'route_album_file_add'], 'album_save' => [true, 'route_album_save'],
        'album_delete' => [true, 'route_album_delete'], 'album_cats' => [false, 'route_album_cats'], 'album_cat_save' => [true, 'route_album_cat_save'],
        'album_cat_delete' => [true, 'route_album_cat_delete'], 'gdrive_test' => [false, 'route_gdrive_test'],
        'album_merge' => [true, 'route_album_merge'], 'album_big' => [true, 'route_album_big'], 'album_cover' => [true, 'route_album_cover'], 'album_file_remove' => [true, 'route_album_file_remove'], 'album_drive_scan' => [true, 'route_album_drive_scan'], 'album_skip_add' => [true, 'route_album_skip_add'], 'album_drive_import' => [true, 'route_album_drive_import'], 'album_skipped' => [false, 'route_album_skipped'], 'album_skipped_remove' => [true, 'route_album_skipped_remove'],
        'album_share' => [false, 'route_album_share'], 'album_og_image' => [false, 'route_album_og_image'], 'album_photo' => [false, 'route_album_photo'],
        'trpg_posts' => [false, 'route_trpg_posts'], 'trpg_post' => [false, 'route_trpg_post'], 'trpg_save' => [true, 'route_trpg_save'], 'trpg_chunk' => [true, 'route_trpg_chunk'], 'upload_chunk' => [true, 'route_upload_chunk'],
        'trpg_unlock' => [true, 'route_trpg_unlock'], 'trpg_reviews' => [false, 'route_trpg_reviews'], 'trpg_review_save' => [true, 'route_trpg_review_save'], 'trpg_review_delete' => [true, 'route_trpg_review_delete'], 'trpg_campaigns' => [false, 'route_trpg_campaigns'], 'trpg_campaign_save' => [true, 'route_trpg_campaign_save'],
        'trpg_threads' => [false, 'route_trpg_threads'], 'trpg_thread_add' => [true, 'route_trpg_thread_add'], 'trpg_thread_refresh' => [true, 'route_trpg_thread_refresh'], 'trpg_thread_media' => [true, 'route_trpg_thread_media'], 'trpg_thread_delete' => [true, 'route_trpg_thread_delete'],
        'review_posts' => [false, 'route_review_posts'], 'review_post' => [false, 'route_review_post'],
        'review_cats' => [false, 'route_review_cats'], 'review_cat_save' => [true, 'route_review_cat_save'], 'review_cat_delete' => [true, 'route_review_cat_delete'],
        'keys' => [false, 'route_keys'], 'key_save' => [true, 'route_key_save'], 'key_delete' => [true, 'route_key_delete'], 'password_change' => [true, 'route_password_change'],'holiday_save' => [true, 'route_holiday_save'], 'spam_save' => [true, 'route_spam_save'], 'trpg_rules' => [false, 'route_trpg_rules'], 'trpg_rule_save' => [true, 'route_trpg_rule_save'], 'trpg_rule_delete' => [true, 'route_trpg_rule_delete'], 'thumb_upload' => [true, 'route_thumb_upload'],
        'import_batch' => [true, 'route_import_batch'], 'import_calendar' => [true, 'route_import_calendar'],
        'reset_all' => [true, 'route_reset_all'], 'import_append' => [true, 'route_import_append'], 'board_clear' => [true, 'route_board_clear'],
        'feed' => [false, 'route_feed'],
        'neighbor_verify' => [false, 'route_neighbor_verify'], 'neighbor_inbox' => [true, 'route_neighbor_inbox'], 'neighbor_confirm' => [true, 'route_neighbor_confirm'],
        'neighbors' => [false, 'route_neighbors'], 'neighbor_add' => [true, 'route_neighbor_add'],
        'neighbor_accept' => [true, 'route_neighbor_accept'], 'neighbor_reject' => [true, 'route_neighbor_reject'],
        'neighbor_delete' => [true, 'route_neighbor_delete'], 'neighbor_edit' => [true, 'route_neighbor_edit'], 'neighbor_link_banner' => [true, 'route_neighbor_link_banner'],
        'neighbor_refresh' => [true, 'route_neighbor_refresh'], 'neighbor_seen' => [true, 'route_neighbor_seen'],
        'member_register' => [true, 'route_member_register'], 'member_login' => [true, 'route_member_login'],
        'member_logout' => [true, 'route_member_logout'], 'member_profile_save' => [true, 'route_member_profile_save'],
        'member_withdraw' => [true, 'route_member_withdraw'], 'member_activity' => [false, 'route_member_activity'],
        'member_notifications' => [false, 'route_member_notifications'], 'member_notification_seen' => [true, 'route_member_notification_seen'],
        'members' => [false, 'route_members'], 'member_settings_save' => [true, 'route_member_settings_save'],
        'member_approve' => [true, 'route_member_approve'], 'member_update' => [true, 'route_member_update'], 'member_delete' => [true, 'route_member_delete'],
        'notifications' => [false, 'route_notifications'], 'notification_seen' => [true, 'route_notification_seen'],
        'ip_bans' => [false, 'route_ip_bans'], 'ip_ban_save' => [true, 'route_ip_ban_save'], 'ip_ban_delete' => [true, 'route_ip_ban_delete'],
    ];
    $route = $routes[$r] ?? skin_api_route($r);
    if ($route === null) {
        fail('없는 경로예요.', 404);
    }
    if ($route[0] !== $post) {
        fail('허용되지 않는 요청 방식이에요.', 405);
    }
    ipban_enforce_api($r, $post);
    $route[1]();
} catch (Throwable $e) {
    error_log('[board] ' . get_class($e) . ': ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
    $msg = (function_exists('is_admin') && is_admin())
        ? '서버 오류가 발생했어요. (' . get_class($e) . ': ' . $e->getMessage() . ')'
        : '서버 오류가 발생했어요.';
    fail($msg, 500);
}
