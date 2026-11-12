<?php
// Apache rewrite/access rules for the local PHP development server.
$path = rawurldecode(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?: '/');
if (preg_match('~(?:^|/)\.|^/(?:data|tools)(?:/|$)|^/api/(?!$|index\.php$)|^/uploads/.*\.(?:php\d*|phtml|phar)$|^/(?:INSTALL\.md|LOCAL-README\.txt|start\.cmd|php-releases\.json)$~i', $path)) {
    http_response_code(403); exit('Forbidden');
}
if (preg_match('~^/(?:board|guestbook|calendar|album|themes/mono|themes/custom)/(?:[\w-]+\.html)?$~D', $path)) {
    $_GET['f'] = ltrim($path, '/');
    require dirname(__DIR__) . '/page.php';
    return true;
}
return false;
