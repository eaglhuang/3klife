/**
 * OutingRegionEvents — 出巡地區事件池（純資料與純函式，不 import 'cc'）。
 *
 * 來源：Antigravity 出巡地區事件 36 則（6 地區 × 6 則，origin/planning/antigravity 0aa26e1583 的 outing-region-events-36.json）。
 * 轉換（1225）：
 * - 結果只採方向（好／普通／壞）；成功與否仍由 OutingStageFlow.successRate 決定，方向由成功／失敗的那一邊取出。
 * - 屬性（統率、武力、智力、魅力、政治）對應既有流派：武力、統率 → H；智力、魅力、政治 → M。
 *   成功率算法仍依 run.family，選項屬性本身不進成功率（既有規則，未改）。
 * - 大／中／小獎勵級距：成功才入帳，換成路上民心（中 +1、大 +2；小 暫不入帳，見 OutingEventMorale）。
 * - 連續事件（3 組）：前段為伏筆卡（role foreshadow），後段為揭曉卡（role reveal + pairWith）；沿用 pickCard，不新增存檔欄位。
 * - 選項 bonusOption（10 則，需個性或關係）：既有機制沒有個性／關係，未實作。
 * - 原文沒有選項字，選項文字依各事件內文寫成具體動作，走翻譯鍵。
 * 文字走翻譯鍵（ui.outing.region.<地區>.<事件>.title／.desc／.opt_<選項>／.opt_<選項>_ok／_ng），中文為保底。
 * 目的地名就是事件所在地區（冀州、涼州），不另對應到別的地名（避免事件內容與地名錯配）。
 */
import { OutingCard, OutingCardPool, OutingFamily, OutingRole } from './OutingCardPool';

export type RegionStat = '武力' | '統率' | '智力' | '魅力' | '政治';
export type RegionReward = '小' | '中' | '大';
export type RegionDir = '好' | '普通' | '壞';

export interface RegionOutcome {
    dir: RegionDir;
    /** 結果原文（zh-TW 保底） */
    reason: string;
}

export interface RegionOptionSpec {
    key: string;
    stat: RegionStat;
    /** 選項文字保底（具體動作短句） */
    label: string;
    reward: RegionReward;
    /** 喝酒、邀舞：只給成年人 */
    adultOnly?: boolean;
    success: RegionOutcome;
    fail: RegionOutcome;
}

export interface RegionEventSpec {
    /** 事件代號（地區內唯一）；卡號 = RG-<地區代號>-<事件代號> */
    id: string;
    /** 原文 id（追溯用） */
    src: string;
    family: OutingFamily;
    role: OutingRole;
    /** 整張卡只給成年人 */
    adultOnly?: boolean;
    /** 揭曉卡配對的伏筆事件代號（同地區） */
    pairWith?: string;
    title: string;
    desc: string;
    options: RegionOptionSpec[];
}

export interface RegionSpec {
    /** 地區代號（翻譯鍵用，小寫拼音） */
    regionId: string;
    /** 地區原名（原文） */
    zoneName: string;
    /** 目的地名，與出巡面板的目的地一致 */
    placeName: string;
    events: RegionEventSpec[];
}

export const OUTING_REGIONS: readonly RegionSpec[] = [
    {
        regionId: 'jz', zoneName: '冀州', placeName: '冀州',
        events: [
            { id: 'e01', src: 'patrol_jz_01', family: 'H', role: 'single',
                title: '麥田裡的懶惰看守', desc: '巡視麥田時兩名看守倚著草垛打瞌睡，腦袋一點一點，旁邊麻雀滿地跳。',
                options: [
                    { key: 'A', stat: '統率', label: '喝令起身趕鳥', reward: '小',
                        success: { dir: '好', reason: '立規矩整頓農紀' },
                        fail: { dir: '普通', reason: '喊太用力嚇跑看守反而沒人趕鳥' } },
                    { key: 'B', stat: '魅力', label: '幫看守排輪班', reward: '小',
                        success: { dir: '好', reason: '體恤辛勞改輪班制，民心更穩' },
                        fail: { dir: '壞', reason: '管太鬆，隔日麥穗被麻雀啄禿一角' } },
                ] },
            { id: 'e02', src: 'patrol_jz_02', family: 'H', role: 'single',
                title: '河堤老樹擋住糧車', desc: '數輛運糧車卡在窄道前停住不動，眾人圍著路邊歪樹商量對策。',
                options: [
                    { key: 'A', stat: '武力', label: '徒手推開歪樹', reward: '中',
                        success: { dir: '好', reason: '帶頭推開樹幹疏通糧道' },
                        fail: { dir: '壞', reason: '推歪樹枝反彈掃翻自己帽子，耽誤半晌' } },
                    { key: 'B', stat: '智力', label: '改走乾涸河灘', reward: '中',
                        success: { dir: '好', reason: '改從乾涸河灘繞道，既快又省力' },
                        fail: { dir: '普通', reason: '繞道繞得遠些，平安但多花腳程' } },
                ] },
            { id: 'e03', src: 'patrol_jz_03', family: 'H', role: 'foreshadow',
                title: '村口比誰扛糧袋穩', desc: '豐收日農夫們在打穀場上吆喝起鬨，拉著隊伍下場比試。',
                options: [
                    { key: 'A', stat: '武力', label: '下場扛糧袋', reward: '大',
                        success: { dir: '好', reason: '穩穩扛到終點，全村喝采聲震天' },
                        fail: { dir: '壞', reason: '轉身耍帥腳底一滑摔個四腳朝天，逗笑全村' } },
                    { key: 'B', stat: '魅力', label: '讓老農先贏', reward: '中',
                        success: { dir: '好', reason: '笑著讓給老農並幫扶起，贏得人心' },
                        fail: { dir: '普通', reason: '謙讓過頭冷場片刻，大家繼續各玩各的' } },
                ] },
            { id: 'e04', src: 'patrol_jz_04', family: 'H', role: 'reveal', pairWith: 'e03', adultOnly: true,
                title: '豐收宴上誤喝烈酒', desc: '接續打穀場比試，村長熱心遞酒，幾人走路東倒西歪，頭暈目眩。',
                options: [
                    { key: 'A', stat: '政治', label: '趁席間談減稅', reward: '中',
                        success: { dir: '好', reason: '借機談妥來年賦稅減免試辦，皆大歡喜' },
                        fail: { dir: '壞', reason: '醉話講太大聲，許諾太多難以收尾' } },
                    { key: 'B', stat: '統率', label: '叫停整隊回營', reward: '小',
                        success: { dir: '好', reason: '及時叫停整隊回營，軍紀無虞' },
                        fail: { dir: '壞', reason: '自己也醉得踉蹌，差點走反營門方向' } },
                ] },
            { id: 'e05', src: 'patrol_jz_05', family: 'M', role: 'single',
                title: '穀倉裡跑進大野狗', desc: '糧倉門口一陣雞飛狗跳，護衛四處閃避追趕。',
                options: [
                    { key: 'A', stat: '智力', label: '拿肉乾引出狗', reward: '中',
                        success: { dir: '好', reason: '用肉乾引出倉外關門，一粒糧都沒灑' },
                        fail: { dir: '壞', reason: '野狗搶完肉乾又衝回倉裡繞三圈' } },
                    { key: 'B', stat: '武力', label: '堵在門口嚇狗', reward: '中',
                        success: { dir: '好', reason: '俐落擋在門框將野狗嚇跑' },
                        fail: { dir: '壞', reason: '撲空撞倒空糧筐，自己蓋在筐底下' } },
                ] },
            { id: 'e06', src: 'patrol_jz_06', family: 'M', role: 'single',
                title: '集市假銀風波', desc: '攤販與買客在街口吵得面紅耳赤、互不相讓，圍觀群眾越聚越多。',
                options: [
                    { key: 'A', stat: '政治', label: '當場查假立告示', reward: '大',
                        success: { dir: '好', reason: '當場釐清來源並立下辨偽告示，商市大安' },
                        fail: { dir: '壞', reason: '判太急誤罰無辜老攤販，街坊怨聲起' } },
                    { key: 'B', stat: '智力', label: '細看銀子成色', reward: '中',
                        success: { dir: '好', reason: '細看成色識破伎倆，安靜化解' },
                        fail: { dir: '普通', reason: '雙方各執一詞，只好暫停交易' } },
                ] },
        ],
    },
    {
        regionId: 'jnz', zoneName: '荊州', placeName: '襄陽',
        events: [
            { id: 'e01', src: 'patrol_jnz_01', family: 'M', role: 'single',
                title: '渡船爭搶先後', desc: '碼頭兩隊商旅爭著卡位誰都不肯讓，河邊渡船停靠著不動。',
                options: [
                    { key: 'A', stat: '政治', label: '按貨物排先後', reward: '中',
                        success: { dir: '好', reason: '排定貨物輕重先後，商路順暢' },
                        fail: { dir: '普通', reason: '商販各自咕噥，排隊更快但效率持平' } },
                    { key: 'B', stat: '武力', label: '站中間隔開兩隊', reward: '小',
                        success: { dir: '普通', reason: '氣勢震懾兩隊瞬間立正讓路' },
                        fail: { dir: '壞', reason: '太兇嚇到船夫，渡船延遲半日' } },
                ] },
            { id: 'e02', src: 'patrol_jnz_02', family: 'M', role: 'single',
                title: '蓮塘裡迷路的小鴨群', desc: '水鄉岸邊一群鴨子搖晃穿過官道，擋住巡視隊伍。',
                options: [
                    { key: 'A', stat: '魅力', label: '笑著引鴨讓路', reward: '小',
                        success: { dir: '好', reason: '耐心等鴨群走過，百姓拍手稱讚' },
                        fail: { dir: '壞', reason: '試著學鴨叫吸引，結果整群跟著隊伍跑' } },
                    { key: 'B', stat: '統率', label: '令隊伍停步讓鴨', reward: '小',
                        success: { dir: '好', reason: '整齊分隊引導鴨群回塘，場面有序' },
                        fail: { dir: '壞', reason: '吹哨太大聲，鴨子嚇得四處亂飛' } },
                ] },
            { id: 'e03', src: 'patrol_jnz_03', family: 'M', role: 'foreshadow',
                title: '霧鎖漢水找錯渡口', desc: '晨霧濃重看不清對岸，隊伍在江邊停步張望，拿不定主意。',
                options: [
                    { key: 'A', stat: '智力', label: '看水流辨渡口', reward: '大',
                        success: { dir: '好', reason: '聽水聲辨認主渡口，準時抵達對岸' },
                        fail: { dir: '壞', reason: '辨錯回音走到蘆葦灘，鞋底全沾泥' } },
                    { key: 'B', stat: '政治', label: '向漁家問路', reward: '中',
                        success: { dir: '好', reason: '請當地老漁翁帶路並記下潮汐規律' },
                        fail: { dir: '普通', reason: '安全等霧散才渡江，多耗半個時辰' } },
                ] },
            { id: 'e04', src: 'patrol_jnz_04', family: 'M', role: 'reveal', pairWith: 'e03',
                title: '對岸茶攤的濕衣尷尬', desc: '接續渡江，數人站在茶攤前縮著身子，忙著避開旁人目光。',
                options: [
                    { key: 'A', stat: '魅力', label: '打趣化解尷尬', reward: '中',
                        success: { dir: '好', reason: '大方自嘲烘衣，贏得對岸鄉親好感' },
                        fail: { dir: '壞', reason: '越解釋越像掉進河裡，被笑了一路' } },
                    { key: 'B', stat: '統率', label: '叫全隊列隊遮擋', reward: '小',
                        success: { dir: '好', reason: '快速換裝整隊出發，恢復儀態' },
                        fail: { dir: '普通', reason: '匆忙上路，袍角仍濕噠噠拍腿' } },
                ] },
            { id: 'e05', src: 'patrol_jnz_05', family: 'H', role: 'single',
                title: '竹排比賽誤當軍演', desc: '河面兩支漁家竹排競速，岸邊新兵看得熱血沸騰，忍不住跳起來叫好。',
                options: [
                    { key: 'A', stat: '統率', label: '出聲喝住新兵', reward: '中',
                        success: { dir: '好', reason: '順勢當水戰觀摩，士氣小漲' },
                        fail: { dir: '壞', reason: '新兵也跳下淺水亂划，濺得滿岸泥' } },
                    { key: 'B', stat: '政治', label: '給漁家頒賽事彩頭', reward: '中',
                        success: { dir: '好', reason: '嘉獎勝出漁戶並約定平時協助巡江' },
                        fail: { dir: '普通', reason: '賞完後大家仍各自回船捕魚' } },
                ] },
            { id: 'e06', src: 'patrol_jnz_06', family: 'M', role: 'single',
                title: '祠堂前的舊石碑爭論', desc: '鄉老圍著石碑爭論字跡年代，你來我往搖頭晃腦。',
                options: [
                    { key: 'A', stat: '智力', label: '比對碑文字跡', reward: '大',
                        success: { dir: '好', reason: '辨出古體年號化解爭端，聲望大增' },
                        fail: { dir: '壞', reason: '猜錯朝代被鄉老微笑著逐字糾正' } },
                    { key: 'B', stat: '政治', label: '請鄉老輪流陳述', reward: '中',
                        success: { dir: '好', reason: '提議兩派共同重拓留存，和氣收場' },
                        fail: { dir: '普通', reason: '眾人各退一步，石碑暫時擱置' } },
                ] },
        ],
    },
    {
        regionId: 'yz', zoneName: '益州', placeName: '成都',
        events: [
            { id: 'e01', src: 'patrol_yz_01', family: 'H', role: 'single',
                title: '棧道落石擋路', desc: '山道窄處突然震動，護衛紛紛往後退開，路中堆起碎石無法通行。',
                options: [
                    { key: 'A', stat: '武力', label: '帶頭搬開落石', reward: '中',
                        success: { dir: '好', reason: '帶頭推開大石，士氣大振' },
                        fail: { dir: '壞', reason: '硬推閃到腰，行程耽誤並略損士氣' } },
                    { key: 'B', stat: '智力', label: '勘地形另闢小路', reward: '中',
                        success: { dir: '好', reason: '勘察旁邊小徑繞行，省力又安全' },
                        fail: { dir: '普通', reason: '繞路走得較遠，平安但多花時間' } },
                ] },
            { id: 'e02', src: 'patrol_yz_02', family: 'H', role: 'single',
                title: '山猴偷搶乾糧袋', desc: '林間傳來騷動，幾人慌忙轉身追向空無一物的樹叢，乾糧差點飛走。',
                options: [
                    { key: 'A', stat: '武力', label: '揮棍趕走山猴', reward: '小',
                        success: { dir: '好', reason: '氣勢震退山猴保住乾糧' },
                        fail: { dir: '壞', reason: '追兩步踩滑草坡，自己摔進落葉堆' } },
                    { key: 'B', stat: '魅力', label: '拿果子換回乾糧', reward: '中',
                        success: { dir: '好', reason: '分出小半枚野果平息騷動，氣氛輕鬆' },
                        fail: { dir: '壞', reason: '野果分不夠，更多猴子跳下來圍觀' } },
                ] },
            { id: 'e03', src: 'patrol_yz_03', family: 'M', role: 'single',
                title: '蜀錦攤上的挑色難題', desc: '山城集市織品琳瑯滿目，隨行人員左右徘徊挑得頭暈。',
                options: [
                    { key: 'A', stat: '魅力', label: '哄攤主幫挑色', reward: '中',
                        success: { dir: '好', reason: '大方稱讚當地織工手藝，商戶樂開懷' },
                        fail: { dir: '普通', reason: '誇得太籠統，織工只是禮貌點頭' } },
                    { key: 'B', stat: '政治', label: '按用途定下花色', reward: '大',
                        success: { dir: '好', reason: '順勢洽談軍袍布料長期採辦，省力省心' },
                        fail: { dir: '壞', reason: '議價說太硬，商戶轉頭收起好料' } },
                ] },
            { id: 'e04', src: 'patrol_yz_04', family: 'H', role: 'single',
                title: '溫泉蒸汽讓人迷糊', desc: '山谷溫泉熱氣瀰漫，眾人靠在池邊開始打盹，腦袋直點。',
                options: [
                    { key: 'A', stat: '統率', label: '喊醒全隊集合', reward: '中',
                        success: { dir: '好', reason: '限時輪休後準時整隊，體力恢復佳' },
                        fail: { dir: '壞', reason: '喊起床喊太早，大家一臉頭暈上路' } },
                    { key: 'B', stat: '魅力', label: '說笑話提神', reward: '小',
                        success: { dir: '好', reason: '順便與當地藥農閒話得知山路捷徑' },
                        fail: { dir: '普通', reason: '單純舒坦歇息一場' } },
                ] },
            { id: 'e05', src: 'patrol_yz_05', family: 'M', role: 'single',
                title: '梯田水渠被枯葉堵住', desc: '山腰水渠水流停滯，農夫們急得來回踱步。',
                options: [
                    { key: 'A', stat: '政治', label: '召集農戶分段清', reward: '中',
                        success: { dir: '好', reason: '協調上下梯田輪灌，爭端平息' },
                        fail: { dir: '壞', reason: '排程搞反讓下田先乾半日，忙著賠罪' } },
                    { key: 'B', stat: '智力', label: '找出堵點挖開', reward: '中',
                        success: { dir: '好', reason: '設法加一道簡易竹柵，往後不怕堵' },
                        fail: { dir: '普通', reason: '只通了眼前這段，幾天後還得再清' } },
                ] },
            { id: 'e06', src: 'patrol_yz_06', family: 'H', role: 'single',
                title: '夜宿山寺聽錯鐘聲', desc: '半夜風大誤撞古鐘，全隊嚇得一骨碌坐起，以為緊急集合。',
                options: [
                    { key: 'A', stat: '統率', label: '下令警戒再查看', reward: '中',
                        success: { dir: '好', reason: '順勢誇獎眾人反應迅速，化驚為喜' },
                        fail: { dir: '壞', reason: '點名時才發現自己穿反外袍' } },
                    { key: 'B', stat: '智力', label: '上樓查看鐘繩', reward: '小',
                        success: { dir: '好', reason: '立刻查出是風吹鐘繩，眾人安心回睡' },
                        fail: { dir: '普通', reason: '折騰半晌才各自散回' } },
                ] },
        ],
    },
    {
        regionId: 'lz', zoneName: '涼州', placeName: '涼州',
        events: [
            { id: 'e01', src: 'patrol_lz_01', family: 'H', role: 'single',
                title: '烈馬受驚亂竄', desc: '市集邊一匹烈馬受驚，眾人四散躲避，場中一團亂。',
                options: [
                    { key: 'A', stat: '武力', label: '衝上去拉住韁繩', reward: '大',
                        success: { dir: '好', reason: '俐落攔下安撫，贏得邊塞喝采' },
                        fail: { dir: '壞', reason: '衝太猛驚嚇馬匹，撞翻攤位損及名聲' } },
                    { key: 'B', stat: '魅力', label: '輕聲慢慢靠近馬', reward: '中',
                        success: { dir: '好', reason: '放慢走速輕聲安撫，馬匹自行冷靜' },
                        fail: { dir: '普通', reason: '馬匹自行跑回馬廄，虛驚一場' } },
                ] },
            { id: 'e02', src: 'patrol_lz_02', family: 'H', role: 'single',
                title: '沙塵突來遮住旗幟', desc: '邊塞大風吹起黃沙，隊伍擠成一團，在風沙裡站都站不穩。',
                options: [
                    { key: 'A', stat: '統率', label: '結陣圍圈擋風', reward: '中',
                        success: { dir: '好', reason: '迅速結成半圓避風隊形，無人走散' },
                        fail: { dir: '壞', reason: '喊口令吃了一嘴沙，咳到隊伍笑開' } },
                    { key: 'B', stat: '智力', label: '找背風土坡躲避', reward: '中',
                        success: { dir: '好', reason: '提前尋到背風土坡躲過一陣' },
                        fail: { dir: '普通', reason: '硬著頭皮逆風走過，全員滿頭沙' } },
                ] },
            { id: 'e03', src: 'patrol_lz_03', family: 'M', role: 'single',
                title: '羌商馬市比誰眼力好', desc: '馬市交易熱絡，商旅比劃著請隊伍挑出最健壯的戰馬。',
                options: [
                    { key: 'A', stat: '智力', label: '細看牙口挑馬', reward: '大',
                        success: { dir: '好', reason: '一眼挑中隱藏良駒，商旅刮目相看' },
                        fail: { dir: '壞', reason: '挑中一匹倔得只會打轉的馬' } },
                    { key: 'B', stat: '魅力', label: '向本地馬夫請教', reward: '中',
                        success: { dir: '好', reason: '坦率請教本地馬夫，結下好交情' },
                        fail: { dir: '普通', reason: '照建議買到普通好馬，平平無奇' } },
                ] },
            { id: 'e04', src: 'patrol_lz_04', family: 'H', role: 'single',
                title: '烽火台誤點狼煙', desc: '新兵燒乾草取暖冒出黑煙，遠方隊伍緊張得直跺腳。',
                options: [
                    { key: 'A', stat: '統率', label: '派快馬去澄清', reward: '中',
                        success: { dir: '好', reason: '即時派信使澄清並嚴申煙規' },
                        fail: { dir: '壞', reason: '傳話傳太慢，鄰哨白跑一趟罵聲連連' } },
                    { key: 'B', stat: '政治', label: '帶乾糧向鄰哨賠禮', reward: '小',
                        success: { dir: '好', reason: '順道向鄰哨補給乾糧致意，化險為夷' },
                        fail: { dir: '普通', reason: '口頭解釋完畢，各自收隊' } },
                ] },
            { id: 'e05', src: 'patrol_lz_05', family: 'M', role: 'single',
                title: '綠洲水井排隊爭執', desc: '正午日頭毒辣，旅隊與當地牧民在井邊對峙卡位。',
                options: [
                    { key: 'A', stat: '政治', label: '訂下取水順序', reward: '大',
                        success: { dir: '好', reason: '訂立人畜分時取水法，雙贏獲讚' },
                        fail: { dir: '壞', reason: '時間排錯讓兩邊同時擠爆井口' } },
                    { key: 'B', stat: '魅力', label: '說笑請兩邊輪流', reward: '中',
                        success: { dir: '好', reason: '主動讓牧民先飲，換來邊塞美名' },
                        fail: { dir: '普通', reason: '隊伍多等了半晌才輪到' } },
                ] },
            { id: 'e06', src: 'patrol_lz_06', family: 'H', role: 'single',
                title: '烤全羊邊的比力氣', desc: '營火旁邊塞壯漢熱情邀戰，眾人圍成一圈拍手起鬨。',
                options: [
                    { key: 'A', stat: '武力', label: '下場與壯漢角力', reward: '大',
                        success: { dir: '好', reason: '穩穩贏下比試，全場敬服' },
                        fail: { dir: '壞', reason: '咬牙撐太久最後當場癱倒認輸' } },
                    { key: 'B', stat: '魅力', label: '敬酒笑著邀共舞', reward: '中', adultOnly: true,
                        success: { dir: '好', reason: '輸得乾脆又大方敬酒，反而最受歡迎' },
                        fail: { dir: '普通', reason: '握手言和各自回去吃肉' } },
                ] },
        ],
    },
    {
        regionId: 'yuz', zoneName: '豫州', placeName: '許昌',
        events: [
            { id: 'e01', src: 'patrol_yuz_01', family: 'M', role: 'single',
                title: '說書人散播誇張傳聞', desc: '驛站茶寮旁聚滿人圍聽，說書人手舞足蹈講得離譜到好笑。',
                options: [
                    { key: 'A', stat: '魅力', label: '上台接著說下去', reward: '中',
                        success: { dir: '好', reason: '順勢一笑置之，百姓覺得主公大度' },
                        fail: { dir: '普通', reason: '聽眾當作奇談，話題迅速轉向別處' } },
                    { key: 'B', stat: '智力', label: '當場點破破綻', reward: '中',
                        success: { dir: '好', reason: '悄悄託人補上真實事蹟，傳聞轉成美談' },
                        fail: { dir: '壞', reason: '越澄清越被當作掩飾，流言反而更旺' } },
                ] },
            { id: 'e02', src: 'patrol_yuz_02', family: 'H', role: 'single',
                title: '古道驛站信使撞車', desc: '兩名快信差官同時衝進院子差點撞翻，雙雙急煞住腳步。',
                options: [
                    { key: 'A', stat: '統率', label: '指揮信使分道走', reward: '中',
                        success: { dir: '好', reason: '重排進出動線，驛務更利落' },
                        fail: { dir: '壞', reason: '差點把兩封公文袋給對調送錯' } },
                    { key: 'B', stat: '政治', label: '依公文急緩放行', reward: '中',
                        success: { dir: '好', reason: '優化交接簿記，長遠節省時辰' },
                        fail: { dir: '普通', reason: '登記表改完仍舊靠吼叫提醒' } },
                ] },
            { id: 'e03', src: 'patrol_yuz_03', family: 'M', role: 'foreshadow',
                title: '學宮外偶遇辯論大戰', desc: '幾名士子站在門口輪流拉長挺胸辯論，吸引路人停步。',
                options: [
                    { key: 'A', stat: '智力', label: '上前加入辯論', reward: '大',
                        success: { dir: '好', reason: '一句切中要害，士子紛紛點頭拜服' },
                        fail: { dir: '壞', reason: '講太快咬到舌頭，全場尷尬微笑' } },
                    { key: 'B', stat: '魅力', label: '替雙方打圓場', reward: '中',
                        success: { dir: '好', reason: '溫和稱讚兩派見解，雙方和解散場' },
                        fail: { dir: '普通', reason: '士子禮貌致意後轉頭繼續吵' } },
                ] },
            { id: 'e04', src: 'patrol_yuz_04', family: 'M', role: 'reveal', pairWith: 'e03',
                title: '酒肆裡的無名詩稿', desc: '接續辯論後，酒肆掌櫃遞來一張剛才士子遺落的草稿。',
                options: [
                    { key: 'A', stat: '智力', label: '對照筆跡找主人', reward: '中',
                        success: { dir: '好', reason: '看出背後治世之才，記下姓名留待舉薦' },
                        fail: { dir: '普通', reason: '字跡潦草猜了半天仍看不懂末句' } },
                    { key: 'B', stat: '政治', label: '抄下詩稿收進府', reward: '中',
                        success: { dir: '好', reason: '託驛站完整送還失主，傳為美談' },
                        fail: { dir: '壞', reason: '差役不小心把草稿摺歪沾了茶水' } },
                ] },
            { id: 'e05', src: 'patrol_yuz_05', family: 'M', role: 'single',
                title: '官道修橋缺了木楔', desc: '橋頭工匠急得連比帶劃，差最後一步卻少幾枚木楔。',
                options: [
                    { key: 'A', stat: '政治', label: '調撥官料補木楔', reward: '大',
                        success: { dir: '好', reason: '立刻調動鄰村餘料補齊，提前通橋' },
                        fail: { dir: '壞', reason: '調料誤送去另一座橋，白等一天' } },
                    { key: 'B', stat: '武力', label: '親手削木楔補上', reward: '小',
                        success: { dir: '好', reason: '親自幫扛備木穩定橋面，工匠佩服' },
                        fail: { dir: '普通', reason: '幫了忙但還是得等木楔到' } },
                ] },
            { id: 'e06', src: 'patrol_yuz_06', family: 'H', role: 'single',
                title: '官倉查鼠鬧出烏龍', desc: '聽見牆角細響全員緊張圍攏，結果衝出來一隻胖野貓。',
                options: [
                    { key: 'A', stat: '統率', label: '圍住牆角再查看', reward: '小',
                        success: { dir: '好', reason: '笑稱貓兒替我們守糧，化解尷尬' },
                        fail: { dir: '壞', reason: '自己嚇得一蹦老高，被眾人看見' } },
                    { key: 'B', stat: '政治', label: '借機清點官倉', reward: '中',
                        success: { dir: '好', reason: '順勢改善倉門防鼠細縫，未雨綢繆' },
                        fail: { dir: '普通', reason: '巡查一圈確認糧袋完好' } },
                ] },
        ],
    },
    {
        regionId: 'jd', zoneName: '江東', placeName: '江東',
        events: [
            { id: 'e01', src: 'patrol_jd_01', family: 'M', role: 'single',
                title: '船塢新船試水偏航', desc: '新船剛離岸就打起轉來，岸上工匠急得團團轉。',
                options: [
                    { key: 'A', stat: '智力', label: '看舵位指點調整', reward: '大',
                        success: { dir: '好', reason: '一眼指出舵角偏斜，修正後破浪飛馳' },
                        fail: { dir: '壞', reason: '建議調整相反，新船多轉了兩圈' } },
                    { key: 'B', stat: '統率', label: '喊號子指揮划槳', reward: '中',
                        success: { dir: '好', reason: '迅速號令拉回纜繩，保住新船完好' },
                        fail: { dir: '壞', reason: '纜繩一繃眾人同時往後仰倒成一排' } },
                ] },
            { id: 'e02', src: 'patrol_jd_02', family: 'M', role: 'single',
                title: '水網小橋窄到難會車', desc: '兩側菜農與巡隊同時停在石橋中央，僵持不下。',
                options: [
                    { key: 'A', stat: '魅力', label: '笑著先退一步讓', reward: '中',
                        success: { dir: '好', reason: '主動退下橋頭讓菜農先過，贏得稱讚' },
                        fail: { dir: '普通', reason: '兩邊一起慢吞吞擠過去' } },
                    { key: 'B', stat: '政治', label: '立下過橋先後規矩', reward: '中',
                        success: { dir: '好', reason: '當場豎立單向通行規矩，後人便利' },
                        fail: { dir: '壞', reason: '規矩講太複雜，菜農聽完頭都暈了' } },
                ] },
            { id: 'e03', src: 'patrol_jd_03', family: 'M', role: 'single',
                title: '採菱小舟飄進軍港', desc: '少女採菱小舟誤入停泊區，護衛們愣在岸邊不敢亂動。',
                options: [
                    { key: 'A', stat: '魅力', label: '好言引她划出去', reward: '中',
                        success: { dir: '好', reason: '溫和指引安全航道，百姓安心離去' },
                        fail: { dir: '普通', reason: '指揮手勢太大把小舟嚇得轉半圈' } },
                    { key: 'B', stat: '統率', label: '派小船護送出港', reward: '小',
                        success: { dir: '好', reason: '加設醒目水標防止誤入，紀律嚴明' },
                        fail: { dir: '壞', reason: '大喊停船嚇得菱角撒了一池' } },
                ] },
            { id: 'e04', src: 'patrol_jd_04', family: 'M', role: 'single',
                title: '梅雨季節甲板發滑', desc: '連日細雨讓碼頭木板滑不留腳，隊員一步一滑，個個站不穩。',
                options: [
                    { key: 'A', stat: '智力', label: '鋪草蓆防滑', reward: '中',
                        success: { dir: '好', reason: '想到鋪撒粗沙防滑，眾人通行穩當' },
                        fail: { dir: '壞', reason: '沙子撒不勻，自己先表演一段滑步' } },
                    { key: 'B', stat: '武力', label: '穩住下盤扛貨走', reward: '小',
                        success: { dir: '好', reason: '憑紮實下盤穩穩走完並扶起同伴' },
                        fail: { dir: '壞', reason: '硬撐跨大步結果一屁股坐在地上' } },
                ] },
            { id: 'e05', src: 'patrol_jd_05', family: 'M', role: 'single',
                title: '漁市搶購首網肥蟹', desc: '早晨漁市人聲鼎沸，群眾擠上前爭搶剛上岸的蟹籠。',
                options: [
                    { key: 'A', stat: '政治', label: '叫大家排隊限購', reward: '大',
                        success: { dir: '好', reason: '臨時分流維持市序，漁市生意興隆' },
                        fail: { dir: '壞', reason: '分流隊伍反成兩倍長，怨聲四起' } },
                    { key: 'B', stat: '魅力', label: '幫漁家吆喝叫賣', reward: '小',
                        success: { dir: '好', reason: '笑著與攤販約定軍民各取所需' },
                        fail: { dir: '普通', reason: '沒搶到頭網，改買第二輪普通魚貨' } },
                ] },
            { id: 'e06', src: 'patrol_jd_06', family: 'H', role: 'single',
                title: '湖邊賞荷誤踩泥灘', desc: '水岸風光怡人，眾人一邊轉頭看景一邊不知不覺走進軟泥。',
                options: [
                    { key: 'A', stat: '統率', label: '喊隊伍退回硬地', reward: '中',
                        success: { dir: '好', reason: '冷靜下令眾人排成一列，陸續拔腳' },
                        fail: { dir: '壞', reason: '越用力越陷越深，半隊鞋都留在泥裡' } },
                    { key: 'B', stat: '武力', label: '踩穩把人拉出來', reward: '中',
                        success: { dir: '好', reason: '俐落發力跳上硬岸並順手拉起眾人' },
                        fail: { dir: '壞', reason: '落地力道太猛濺了後排一身泥點' } },
                ] },
        ],
    },
];

/** 事件文字的翻譯鍵：part 為 title、desc，或 opt_<選項代號>（_ok／_ng 為結果） */
export function regionTextKey(regionId: string, eventId: string, part: string): string {
    return `ui.outing.region.${regionId}.${eventId}.${part}`;
}

/** 目的地對應的地區代號（沒有地區事件的目的地回 undefined） */
export function regionIdOf(placeName: string): string | undefined {
    return OUTING_REGIONS.find(r => r.placeName === placeName)?.regionId;
}

/** 目的地的地區事件卡（沒有對應地區回空陣列）。 */
export function regionCardsFor(placeName: string, adultSocial = true): OutingCard[] {
    const region = OUTING_REGIONS.find(r => r.placeName === placeName);
    if (!region) return [];
    return region.events.filter(e => adultSocial || !e.adultOnly).map((e): OutingCard => ({
        id: `RG-${region.regionId}-${e.id}`,
        family: e.family,
        role: e.role,
        ...(e.pairWith ? { pairWith: `RG-${region.regionId}-${e.pairWith}` } : {}),
        region: region.regionId,
        title: e.title,
        desc: e.desc,
        titleKey: regionTextKey(region.regionId, e.id, 'title'),
        descKey: regionTextKey(region.regionId, e.id, 'desc'),
        options: e.options.filter(o => adultSocial || !o.adultOnly).map(o => ({
            key: o.key,
            label: o.label,
            labelKey: regionTextKey(region.regionId, e.id, `opt_${o.key}`),
            effectsText: '',
            grants: [],
            requires: [],
        })),
    }));
}

/** 地區事件某選項的獎勵級距（小／中／大）；不是地區事件回 undefined */
export function regionRewardOf(cardId: string, optionKey: string): RegionReward | undefined {
    for (const r of OUTING_REGIONS) {
        const prefix = `RG-${r.regionId}-`;
        if (cardId.indexOf(prefix) !== 0) continue;
        const ev = r.events.find(e => e.id === cardId.slice(prefix.length));
        return ev?.options.find(o => o.key === optionKey)?.reward;
    }
    return undefined;
}

/** 結果方向的翻譯鍵（好／普通／壞） */
export const REGION_DIR_KEY: Record<RegionDir, string> = {
    '好': 'ui.outing.region.dir.good',
    '普通': 'ui.outing.region.dir.normal',
    '壞': 'ui.outing.region.dir.bad',
};

export interface RegionOutcomeView {
    dir: RegionDir;
    dirKey: string;
    reason: string;
    reasonKey: string;
}

/** 地區事件某選項某結果（成功或失敗）的方向與原因；不是地區事件回 undefined */
export function regionOutcomeOf(cardId: string, optionKey: string, success: boolean): RegionOutcomeView | undefined {
    for (const r of OUTING_REGIONS) {
        const prefix = `RG-${r.regionId}-`;
        if (cardId.indexOf(prefix) !== 0) continue;
        const ev = r.events.find(e => e.id === cardId.slice(prefix.length));
        const opt = ev?.options.find(o => o.key === optionKey);
        if (!ev || !opt) return undefined;
        const outcome = success ? opt.success : opt.fail;
        return {
            dir: outcome.dir,
            dirKey: REGION_DIR_KEY[outcome.dir],
            reason: outcome.reason,
            reasonKey: regionTextKey(r.regionId, ev.id, `opt_${opt.key}_${success ? 'ok' : 'ng'}`),
        };
    }
    return undefined;
}

/** 未成年隊伍：整張 adultOnly 的卡（和它的揭曉配對）拿掉，單一 adultOnly 選項也拿掉 */
function withoutAdultOnly(cards: readonly OutingCard[]): OutingCard[] {
    const barred = new Set(cards.filter(c => c.adultOnly).map(c => c.id));
    return cards
        .filter(c => !c.adultOnly && !(c.pairWith && barred.has(c.pairWith)))
        .map(c => ({ ...c, options: c.options.filter(o => !o.adultOnly) }));
}

/** 出巡卡池併入目的地的地區事件；沒有地區事件時原樣回傳 */
export function withRegionCards(pool: OutingCardPool, placeName: string, adultSocial = true): OutingCardPool {
    const extra = regionCardsFor(placeName, adultSocial);
    if (extra.length === 0 && adultSocial) return pool;
    return new OutingCardPool([...(adultSocial ? pool.cards : withoutAdultOnly(pool.cards)), ...extra]);
}
