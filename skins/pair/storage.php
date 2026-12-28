<?php
declare(strict_types=1);
function pair_schema(PDO $pdo): void
{
    $sqlite = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
    $pk = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY';
    $text = $sqlite ? 'TEXT' : 'MEDIUMTEXT';
    $tail = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
    $pdo->exec("CREATE TABLE IF NOT EXISTS pair_records (id $pk, board_id INT NOT NULL, document $text NOT NULL, updated_at VARCHAR(19) NOT NULL)$tail");
}
function pair_string($value, int $max = 200): string
{
    if (!is_string($value) || mb_strlen($value, 'UTF-8') > $max) { throw new InvalidArgumentException('입력 항목의 길이와 형식을 확인해 주세요.'); }
    return trim((string) preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/', '', $value));
}
function pair_image($value): string
{
    $value = pair_string($value, 8 * 1024 * 1024);
    if ($value === '' || $value === '../skins/pair/ticket-coast.png') { return $value; }
    if (preg_match('~^https://i\.imgur\.com/[a-zA-Z0-9]+\.(?:png|jpe?g|gif|webp)$~iD', $value) && strlen($value)<=2048) { return $value; }
    if (preg_match('~^\.\./uploads/pair_[a-f0-9]{32}\.(?:png|jpg|webp|gif)$~D', $value)) { return $value; }
    if (!preg_match('~^data:image/(png|jpeg|webp|gif);base64,([a-zA-Z0-9+/=]+)$~D', $value, $m)) { throw new InvalidArgumentException('이미지 파일 형식을 확인해 주세요.'); }
    $bytes = base64_decode($m[2], true);
    if ($bytes === false || strlen($bytes) > 5 * 1024 * 1024) { throw new InvalidArgumentException('이미지는 5MB 이하여야 해요.'); }
    $info = @getimagesizefromstring($bytes);
    if (!$info || ($info['mime'] ?? '') !== 'image/' . $m[1] || $info[0] * $info[1] > 25000000) { throw new InvalidArgumentException('유효한 이미지가 아니에요.'); }
    $ext = $m[1] === 'jpeg' ? 'jpg' : $m[1];
    $name = 'pair_' . bin2hex(random_bytes(16)) . '.' . $ext;
    $dir = dirname(__DIR__, 2) . '/uploads';
    if (!is_dir($dir) || !is_writable($dir)) { throw new RuntimeException('uploads 폴더 쓰기 권한을 확인해 주세요.'); }
    if (file_put_contents($dir . '/' . $name, $bytes, LOCK_EX) !== strlen($bytes)) { throw new RuntimeException('이미지 저장에 실패했어요.'); }
    return '../uploads/' . $name;
}
function pair_position($value,array $fallback=['x'=>50,'y'=>50]): array
{
    if($value===null)return $fallback;
    if(!is_array($value))throw new InvalidArgumentException('이미지 위치를 확인해 주세요.');
    $out=[];foreach(['x','y'] as $axis){$n=$value[$axis]??$fallback[$axis];if(!is_numeric($n)||!is_finite((float)$n)||(float)$n<0||(float)$n>100)throw new InvalidArgumentException('이미지 위치는 0~100 사이여야 합니다.');$out[$axis]=round((float)$n,3);}if(isset($value['s'])){$s=$value['s'];if(!is_numeric($s)||(float)$s<1||(float)$s>3)throw new InvalidArgumentException('이미지 배율은 1~3 사이여야 합니다.');$out['s']=round((float)$s,3);}return $out;
}
function pair_document(array $in): array
{
    $out = [];
    if (count($in)>30) { throw new InvalidArgumentException('AU는 최대 30개까지 등록할 수 있어요.'); }
    foreach (array_keys($in) as $key) {
        if (!is_string($key) || !preg_match('/^[a-z][a-z0-9_-]{0,39}$/D',$key)) { throw new InvalidArgumentException('AU 식별자를 확인해 주세요.'); }
        if (!isset($in[$key]) || !is_array($in[$key])) { continue; }
        $w = $in[$key]; $row = [];
        foreach (['title', 'en', 'relation', 'pairEnglish', 'pairName', 'pairCatch', 'dayLabel', 'relationshipA', 'relationshipB', 'notesA', 'notesB', 'tags'] as $field) {
            $row[$field] = pair_string($w[$field] ?? '', $field === 'pairCatch' ? 2000 : (in_array($field, ['notesA', 'notesB'], true) ? 3000 : 200));
        }
        $date = pair_string($w['dayDate'] ?? '', 10);
        if ($date !== '' && (!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/D', $date, $m) || !checkdate((int) $m[2], (int) $m[3], (int) $m[1]))) { throw new InvalidArgumentException('기준일을 확인해 주세요.'); }
        $point = $w['pointColor'] ?? '#bcd7cc';
        if (!is_string($point) || !preg_match('/^#[a-f0-9]{6}$/iD', $point)) { throw new InvalidArgumentException('포인트 컬러 형식을 확인해 주세요.'); }
        $row['pointColor'] = strtolower($point);
        $row['coverPosition']=pair_position($w['coverPosition']??null);
        $row['banner']=pair_image($w['banner']??'');$row['bannerPosition']=pair_position($w['bannerPosition']??null);   // AU별 상단 이미지(없으면 대표 이미지)
        $ac=$w['albumCategory']??0;if(!is_numeric($ac)||(int)$ac<0){throw new InvalidArgumentException('앨범 카테고리를 확인해 주세요.');}$row['albumCategory']=(int)$ac;
        if(isset($w['extraTabs'])){   // 기본 탭(앨범·TRPG 로그) 외에 추가한 탭: AU 옷장·타임라인 또는 글 로그(log_*)
            if(!is_array($w['extraTabs'])){throw new InvalidArgumentException('탭 설정을 확인해 주세요.');}
            $row['extraTabs']=[];
            foreach(array_slice($w['extraTabs'],0,30) as $kind){if(is_string($kind)&&(in_array($kind,['timeline','closet'],true)||preg_match('/^log_[a-z0-9]{1,12}$/D',$kind))&&!in_array($kind,$row['extraTabs'],true)){$row['extraTabs'][]=$kind;}}
        }
        if(isset($w['logTabs'])){   // 글 로그: 탭 이름 + 제목/내용 카드
            if(!is_array($w['logTabs'])){throw new InvalidArgumentException('글 로그를 확인해 주세요.');}
            $row['logTabs']=[];
            foreach($w['logTabs'] as $k=>$lg){
                if(!is_string($k)||!preg_match('/^log_[a-z0-9]{1,12}$/D',$k)||!is_array($lg)){continue;}
                if(count($row['logTabs'])>=30){break;}
                $name=pair_string($lg['name']??'',30);$entries=[];
                foreach(array_slice(is_array($lg['entries']??null)?$lg['entries']:[],0,100) as $e){
                    if(!is_array($e)){continue;}
                    $t=pair_string($e['title']??'',100);$x=pair_string($e['text']??'',3000);
                    if($t!==''||$x!==''){$entries[]=['title'=>$t,'text'=>$x,'spoiler'=>!empty($e['spoiler'])];}
                }
                $row['logTabs'][$k]=['name'=>$name===''?'글 로그':$name,'entries'=>$entries];
            }
        }
        $fieldIds=null;   // AU 단위 프로필 항목(없으면 기본 4개를 쓰는 예전 형식)
        if(isset($w['profileFields'])){
            if(!is_array($w['profileFields'])){throw new InvalidArgumentException('프로필 항목을 확인해 주세요.');}
            $fieldIds=[];$row['profileFields']=[];
            foreach(array_slice($w['profileFields'],0,20) as $pf){
                if(!is_array($pf))continue;$id=$pf['id']??'';
                if(!is_string($id)||!preg_match('/^[a-z][a-z0-9_]{0,39}$/D',$id)){throw new InvalidArgumentException('프로필 항목 식별자를 확인해 주세요.');}
                $label=pair_string($pf['label']??'',40);
                if($label===''||in_array($id,$fieldIds,true))continue;
                $fieldIds[]=$id;$row['profileFields'][]=['id'=>$id,'label'=>$label];
            }
        }
        $credits=pair_string($w['credits']??'',6000);if($credits!==''){$row['credits']=$credits;}   // 카피라이트(선택). 한 줄에 '무엇 | 작가 | 링크'
        if(($w['detailLayout']??'')==='below'){$row['detailLayout']='below';}   // 상세 배치 2안(탭·내용을 프로필 아래에). 없으면 1안
        $row['dayDate'] = $date; $row['cover'] = pair_image($w['cover'] ?? '');
        $chars = $w['chars'] ?? null;
        if (!is_array($chars) || count($chars) < 2 || count($chars) > 5) { throw new InvalidArgumentException('캐릭터는 2~5명까지 등록해 주세요.'); }
        $row['chars'] = [];
        foreach (array_values($chars) as $c) {
            if (!is_array($c)) { throw new InvalidArgumentException('캐릭터 정보를 확인해 주세요.'); }
            $char = [];
            foreach (['name', 'code', 'catch', 'quote', 'alias', 'age', 'gender', 'height', 'job'] as $field) { $char[$field] = pair_string($c[$field] ?? '', $field === 'alias' ? 1000 : 200); }
            if ($char['name'] === '') { throw new InvalidArgumentException('캐릭터 이름을 입력해 주세요.'); }
            foreach (['sd', 'portrait'] as $field) { $char[$field] = pair_image($c[$field] ?? ''); }
            $labels=$c['factLabels']??[];if(!is_array($labels)){throw new InvalidArgumentException('프로필 라벨을 확인해 주세요.');}
            $char['portraitPosition']=pair_position($c['portraitPosition']??null,['x'=>50,'y'=>0]);
            $ss=$c['sdScale']??1;if(!is_numeric($ss)||(float)$ss<0.5||(float)$ss>2){throw new InvalidArgumentException('SD 크기는 50~200% 사이여야 합니다.');}$char['sdScale']=round((float)$ss,2);   // SD 크기(발끝 기준 배율)
            $sp=$c['sdPos']??null;   // SD 자유배치: 기본 자리에서 옮긴 거리(%). 없으면 기본 배치
            if($sp!==null){if(!is_array($sp)){throw new InvalidArgumentException('SD 위치를 확인해 주세요.');}foreach(['x','y'] as $axis){$n=$sp[$axis]??0;if(!is_numeric($n)||!is_finite((float)$n)||abs((float)$n)>1000){throw new InvalidArgumentException('SD 위치를 확인해 주세요.');}$char['sdPos'][$axis]=round((float)$n,1);}}
            $char['factLabels']=[];foreach(['age'=>'나이','gender'=>'성별','height'=>'키','job'=>'직업'] as $field=>$default){$char['factLabels'][$field]=pair_string($labels[$field]??$default,40);}
            foreach(['themeColor','bubbleInk'] as $cf){$cv=$c[$cf]??'';if(!is_string($cv)||($cv!==''&&!preg_match('/^#[a-f0-9]{6}$/iD',$cv))){throw new InvalidArgumentException('캐릭터 색상 형식을 확인해 주세요.');}$char[$cf]=strtolower($cv);}
            $by=$c['bubbleY']??8;if(!is_numeric($by)||(float)$by<0||(float)$by>100){throw new InvalidArgumentException('말풍선 높이는 0~100 사이여야 합니다.');}$char['bubbleY']=round((float)$by,1);
            $char['spoilers']=[];   // 가릴 항목: catch, code, name, quote, fv:<항목id>
            if(is_array($c['spoilers']??null)){foreach($c['spoilers'] as $k=>$on){if(is_string($k)&&!empty($on)&&preg_match('/^(quote|catch|code|name|fv:[a-z][a-z0-9_]{0,39})$/D',$k)){$char['spoilers'][$k]=true;}}}
            $char['factValues']=[];$fv=$c['factValues']??[];
            if(is_array($fv)){foreach($fv as $k=>$v){if(!is_string($k)||!preg_match('/^[a-z][a-z0-9_]{0,39}$/D',$k))continue;if($fieldIds!==null&&!in_array($k,$fieldIds,true))continue;$char['factValues'][$k]=pair_string(is_string($v)?$v:'',200);}}
            $row['chars'][] = $char;
        }
        $row['listOnly'] = !empty($w['listOnly']);   // 목록 전용은 직접 체크한 경우만(3명 이상도 상세를 써요)
        $row['timeline'] = [];
        foreach (array_slice(is_array($w['timeline'] ?? null) ? $w['timeline'] : [], 0, 200) as $event) {
            if (!is_array($event)) { continue; }
            $row['timeline'][] = ['date'=>pair_string($event['date'] ?? '', 30), 'title'=>pair_string($event['title'] ?? '', 200), 'text'=>pair_string($event['text'] ?? '', 3000), 'spoiler'=>!empty($event['spoiler'])];
        }
        $out[$key] = $row;
    }
    if (empty($out['original']['pairName'])) { throw new InvalidArgumentException('페어명을 입력해 주세요.'); }
    return $out;
}

