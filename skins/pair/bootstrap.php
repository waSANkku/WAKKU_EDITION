<?php
declare(strict_types=1);
$pairRoot = dirname(__DIR__, 2);
if (!is_file($pairRoot . '/api/config.php')) { http_response_code(503); exit('WAKKU HOME 설정 파일을 찾을 수 없습니다.'); }
// Use the home's cookie path even when the addon is installed in a subdirectory.
$pairWebRoot = rtrim(str_replace('\\', '/', dirname(dirname(dirname($_SERVER['SCRIPT_NAME'] ?? '/skins/pair/endpoint.php')))), '/');
$_SERVER['SCRIPT_NAME'] = $pairWebRoot . '/api/index.php';
require_once $pairRoot . '/api/lib.php';
require_once $pairRoot . '/api/db.php';
require_once $pairRoot . '/api/auth.php';
require_once $pairRoot . '/api/manage.php';
require_once __DIR__ . '/storage.php';
start_session();
