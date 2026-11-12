<?php
declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
// Isolated demo database: never inserts sample posts into the existing home.
$db = new PDO('sqlite:'.dirname(__DIR__,2).'/data/pair-demo.sqlite', null, null, [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
$db->exec('CREATE TABLE IF NOT EXISTS aliases (character_id INTEGER, au TEXT, name TEXT); CREATE TABLE IF NOT EXISTS logs (id INTEGER PRIMARY KEY, au TEXT, title TEXT, rule TEXT, played TEXT, summary TEXT, spoiler INTEGER); CREATE TABLE IF NOT EXISTS participants (log_id INTEGER, name TEXT)');
if (!(int)$db->query('SELECT COUNT(*) FROM aliases')->fetchColumn()) {
 $db->beginTransaction();
 $q=$db->prepare('INSERT INTO aliases VALUES (?,?,?)');
 foreach([[1,'original','에덴'],[1,'original','EDEN'],[2,'original','노아'],[2,'original','NOAH'],[1,'modern','서이든'],[1,'modern','이든'],[2,'modern','한노아'],[1,'fantasy','에델'],[2,'fantasy','노아르']] as $a) $q->execute($a);
 $q=$db->prepare('INSERT INTO logs VALUES (?,?,?,?,?,?,?)');
 foreach([[1,'original','우리가 잃어버린 여름','Call of Cthulhu','2026.08.16','돌아갈 수 없는 계절의 끝에서, 우리는 다시 만났다.',0],[2,'original','별이 잠든 바다','inSANe','2026.09.02','등대의 불이 꺼지면, 네 이름을 부르기로 했다.',0],[3,'original','마지막 문 너머에서','Call of Cthulhu','2026.10.11','두 사람이 선택한 마지막 밤의 기록.',1],[4,'modern','오후 네 시의 분실물','마기카로기아','2026.09.21','분실물 보관소에는 돌려주지 못한 마음이 있다.',0],[5,'fantasy','달을 훔친 순례자','던전월드','2026.10.03','기사와 마법사의 조금 이상한 동행.',0]] as $a) $q->execute($a);
 $q=$db->prepare('INSERT INTO participants VALUES (?,?)'); foreach([[1,'에덴'],[1,'노아'],[2,'EDEN'],[2,'NOAH'],[3,'에덴'],[3,'노아'],[4,'이든'],[4,'한노아'],[5,'에델'],[5,'노아르']] as $a) $q->execute($a);
 $db->commit();
}
$q=$db->prepare('SELECT l.* FROM logs l JOIN participants p ON p.log_id=l.id JOIN aliases a ON a.name=p.name AND a.au=l.au WHERE l.au=? GROUP BY l.id HAVING COUNT(DISTINCT a.character_id)=2 ORDER BY l.played DESC');
$q->execute([$_GET['au']??'original']);
echo json_encode(['logs'=>$q->fetchAll(),'demo'=>true],JSON_UNESCAPED_UNICODE);
