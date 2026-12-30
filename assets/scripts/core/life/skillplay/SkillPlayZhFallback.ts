/**
 * SkillPlayZhFallback — 4 項移植玩法（carving/jade/painting/staff）的中文備援。
 * 這些鍵還在 i18n-requests/PROG-2-12013-skillplay3.json，翻譯管理員併入語系檔前，
 * 讀取端 t() 回傳鍵本身時改顯示這裡的中文（併入後語系檔優先，本表不再被用到）。
 */
const ZH: Record<string, string> = {
    "life.play.herbal2.hint": "照藥籤抓藥：把秤砣拖到錢數，再把藥拖上秤盤，秤桿持平就按「包起來」。劃叉的藥碰不得。",
    "life.play.herbal2.status": "已包 {0}/{1}　失誤 {2}/{3}",
    "life.play.herbal2.wrap": "包起來",
    "life.play.carpentry2.hint": "把凳腳和橫檔拖進榫眼（點一下零件可轉向），游標走到綠區時按「敲槌」敲緊。",
    "life.play.carpentry2.status": "敲緊 {0}/3　失誤 {1}/{2}",
    "life.play.carpentry2.knock": "敲槌",
    "life.play.jade3.hint": "按住拖砂輪磨掉雜質，白色玉心別碰；這面磨完就轉面。",
    "life.play.jade3.status": "剩 {0} 處　裂痕 {1}/{2}",
    "life.play.jade3.face": "第 {0}/{1} 面",
    "life.play.jade3.turn": "轉面",
    "life.play.paper3.hint": "按住往薄的那邊拖，把漿晃勻；過了標線就按「起簾」。",
    "life.play.paper3.status": "均勻度 {0}%　標線 {1}%",
    "life.play.paper3.lift": "起簾",
    "life.play.ferry3.hint": "往後斜拖再放開撐一篙；避開漩渦礁石，靠上渡口。",
    "life.play.ferry3.status": "航程 {0}%　船身 {1}/{2}",
    "life.play.ferry3.left_calm": "水流往左，平緩",
    "life.play.ferry3.left_strong": "水流往左，湍急",
    "life.play.ferry3.right_calm": "水流往右，平緩",
    "life.play.ferry3.right_strong": "水流往右，湍急",
    "life.play.tofu.hint2": "壓住不放，水流到線就放手。出水量往上走，落在綠區時點「成型」。壓過頭豆腐會碎。",
    "life.play.street_stall.hint2": "跟著節拍喊。客人走到窗口時點對應那側的吆喝；太早太晚都會嚇跑熱度。",
    "life.play.cooking.hint2": "照單子順序點食材下鍋；火太旺時快點「搧風」，鍋會焦。",
    "life.play.farming.hint2": "插滿一整排。播種頭沿田格走，經過田格中央時點「插秧」。點歪了會算失誤。",
    "life.play.flute.hint2": "跟著音點按孔。按住吹氣出聲，孔一、孔二組合出四個音。氣用完要放開換氣。",
    "life.play.stargazing.hint2": "照亮點順序連線，把整個星座連起來。點錯了算失誤，雲飄過會遮住星點。",
    "life.endcard.fishing.good": "魚自己跳進簍子，你是釣神本人。",
    "life.endcard.fishing.ok": "釣到了，不算大魚，但晚飯有著落。",
    "life.endcard.fishing.fail": "魚比你還有耐心，等到天黑都沒上鉤。",
    "life.endcard.cooking_brew.good": "鍋邊香味飄三條街，隔壁都來敲門。",
    "life.endcard.cooking_brew.ok": "能吃，吃完不會寫遺書。",
    "life.endcard.cooking_brew.fail": "火候沒抓準，廚房煙比菜還濃。",
    "life.endcard.smithing.good": "火星四濺，刀光一閃，連鐵都服了。",
    "life.endcard.smithing.ok": "能用，就是刀背有點不好意思。",
    "life.endcard.smithing.fail": "鐵胚烤成了鐵片，師傅搖頭嘆氣。",
    "life.endcard.calligraphy.good": "一筆一劃都像在跟字說話，墨都要叫好。",
    "life.endcard.calligraphy.ok": "字寫得端正，就是墨有點不聽話。",
    "life.endcard.calligraphy.fail": "字像蚯蚓跳舞，墨汁先逃走了。",
    "life.endcard.drumming.good": "鼓點踩得滿場拍手，連馬都跟著點頭。",
    "life.endcard.drumming.ok": "鼓打得不錯，偶爾慢半拍也算有風格。",
    "life.endcard.drumming.fail": "鼓聲亂成一團，路人以為打雷了。",
    "life.endcard.default.good": "這一局打得乾淨俐落，師傅點頭。",
    "life.endcard.default.ok": "還行，下次再把節奏抓穩。",
    "life.endcard.default.fail": "今天手感不在，收拾收拾，明天再來。",
    "life.play.poetry.line.draw": "韻腳有押上，句子還不太通順。",
    "life.play.poetry.hint2": "把字塊排成通順的四字句，句尾字要跟右上韻腳牌同色（同一韻部）。順序全對才算佳句。",
    "life.play.puppetry.cue": "照這個擺",
    "life.play.painting2.zone": "墨到綠區放手",
    "life.play.decoction.fire": "火勢",
    "life.play.decoction.zone": "藥方區間",
    "life.play.dyeing.sample": "染成這個色",
    "life.play.carving2.name": "刀走輪廓",
    "life.play.carving2.hint": "按住「刻」沿淡色輪廓慢慢走。木紋會把刀帶偏，按住「左移」「右移」把刀拉回中線。",
    "life.play.carving2.carve": "刻（按住）",
    "life.play.carving2.left": "左移（按住）",
    "life.play.carving2.right": "右移（按住）",
    "life.play.carving2.status": "完整度 {0}%",
    "life.play.carving2.twist.soft": "木料軟，木紋帶得慢",
    "life.play.carving2.twist.hard": "木料有硬紋，刀會被猛帶偏",
    "life.play.jade2.name": "琢玉去料",
    "life.play.jade2.hint": "點綠色雜質逐一磨掉，白色玉心紋路不能碰，碰到會裂。",
    "life.play.jade2.status": "剩餘雜質 {0}　裂痕 {1}/2",
    "life.play.jade2.twist.few": "玉心紋路少，比較好磨",
    "life.play.jade2.twist.many": "玉心紋路多，要小心避開",
    "life.play.painting2.name": "潑墨作畫",
    "life.play.painting2.hint": "依序畫山、水、樹。按住畫筆蓄墨，放開落墨。濃淡要落在帶內；墨太濃糊成一團，留白不足也不過。三筆都過才算成功。",
    "life.play.painting2.next.mountain": "下一筆：山（墨偏濃）",
    "life.play.painting2.next.water": "下一筆：水（墨偏淡）",
    "life.play.painting2.next.tree": "下一筆：樹（墨最濃）",
    "life.play.painting2.next.done": "畫完了",
    "life.play.painting2.twist": "每局濃淡帶微調；墨太濃留白不足也算不過",
    "life.play.painting2.brush": "畫筆（按住蓄墨）",
    "life.play.staff2.name": "棍影格擋",
    "life.play.staff2.hint": "敵棍打來前先看方位，在時限內點對應位置格擋。連擊時限會變短。",
    "life.play.staff2.block0": "格左",
    "life.play.staff2.block1": "格中",
    "life.play.staff2.block2": "格右",
    "life.play.staff2.status": "第 {0}/{1} 擊　失手 {2}",
    "life.play.staff2.twist.combo": "連擊！時限縮短",
    "life.play.staff2.twist.normal": "注意方位提示",
    "life.play.tap_to_start": "點一下開始",
};

export type PlayTranslate = (key: string, ...args: string[]) => string;

export function withPlayFallback(t: PlayTranslate): PlayTranslate {
    return (key: string, ...args: string[]): string => {
        const text = t(key, ...args);
        if (text !== key) return text;
        const zh = ZH[key];
        if (zh === undefined) return text;
        return args.reduce((s, a, i) => s.split(`{${i}}`).join(a), zh);
    };
}
