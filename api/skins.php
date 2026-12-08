<?php
declare(strict_types=1);

function skin_catalog(): array
{
    static $skins;
    if ($skins !== null) { return $skins; }
    $skins = [
        'default' => ['label' => '기본', 'type' => ''],
        'compact' => ['label' => '간결하게', 'type' => ''],
        'fuse' => ['label' => '후세터', 'type' => 'guestbook'],
        'trpg' => ['label' => 'TRPG 세션 로그', 'type' => 'board', 'global' => 'NHTrpg', 'version' => '20261208-fullframe'],
        'pair' => ['label' => '캐릭터 페어', 'type' => 'board', 'global' => 'NHPair', 'version' => '20261119-card10', 'css_version' => '20261112-pair-score-neurimbo'],
        'review' => ['label' => '리뷰', 'type' => 'board', 'global' => 'NHReview', 'version' => '20261119-card10', 'css_version' => 'board-check-1'],
    ];
    foreach (glob(dirname(__DIR__) . '/skins/*/skin.json') ?: [] as $file) {
        $id = basename(dirname($file));
        if (isset($skins[$id]) || !preg_match('/^[a-z][a-z0-9-]{0,15}$/D', $id)) { continue; }
        $data = json_decode((string) file_get_contents($file), true);
        if (!is_array($data) || ($data['type'] ?? '') !== 'board' ||
            !is_string($data['label'] ?? null) || trim($data['label']) === '' ||
            !is_string($data['global'] ?? null) || !preg_match('/^NH[A-Za-z0-9_]+$/D', $data['global']) ||
            !is_file(dirname($file) . '/' . $id . '.js') || !is_file(dirname($file) . '/' . $id . '.css')) { continue; }
        $skins[$id] = [
            'label' => trim($data['label']),
            'type' => 'board',
            'global' => $data['global'],
            'version' => is_string($data['version'] ?? null) ? $data['version'] : '1',
            'write_label' => is_string($data['write_label'] ?? null) ? $data['write_label'] : '+ WRITE',
            'manage_on_board' => ($data['manage_on_board'] ?? false) === true,
            'addon' => true,
            'api_keys' => is_array($data['api_keys'] ?? null) ? $data['api_keys'] : [],
        ];
    }
    return $skins;
}

function skin_public_catalog(): array
{
    return array_map(static function (array $skin): array {
        unset($skin['api_keys']);
        return $skin;
    }, skin_catalog());
}

function skin_api_route(string $route): ?array
{
    if (!preg_match('/^([a-z][a-z0-9-]{0,15})_([a-z][a-z0-9_]*)$/D', $route, $parts)) { return null; }
    $id = $parts[1];
    if (empty(skin_catalog()[$id]['addon'])) { return null; }
    $file = dirname(__DIR__) . '/skins/' . $id . '/api.php';
    if (!is_file($file)) { return null; }
    static $modules = [];
    if (!defined('NH_SKIN_API')) { define('NH_SKIN_API', true); }
    $actions = $modules[$id] ?? ($modules[$id] = require $file);
    return $actions[$parts[2]] ?? null;
}
