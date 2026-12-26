/**
 * ZhCnTraditionalDrift.test.ts — zh-CN 不得與 zh-TW 的簡繁轉換結果明顯脫節（headless）
 *
 * 背景：97fddd7472（#4555）併入的 1011 鍵，zh-CN 字元被錯位替換（「去年」變「笑年」、「持有」變「持书」），
 * 而既有 SimplifiedRatio／LocaleParity 測試只看「照抄」與「缺鍵」，抓不到這類亂碼。
 *
 * 做法：把每條 zh-TW 字串用下方的逐字簡繁對照表轉成簡體，再與 zh-CN 字元多重集合比對。
 * 重合度 = 兩字串共同字元數 ÷ 較長字串長度。合理的用詞差異（後／后、預設／默认）重合度仍高；
 * 亂碼會把大量字換成別的字，重合度掉到 0.6 以下。
 * 超過 0.6 以下的條目占全部中文條目的比例必須低於門檻（現為 0.22%，97fddd7472 版本為 3.2%）。
 * 只檢查主檔 assets/resources/i18n/zh-CN.json（分片已投影進主檔）；分檔 parts 含大量短詞，比例不具參考性。
 */
import { assert, TestSuite } from './TestRunner';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

/** 門檻：重合度低於 0.6 的條目占比。合理的人工用詞改寫約 0.2%，亂碼版本約 3%。 */
const THRESHOLD = 0.01;
const OVERLAP_FLOOR = 0.6;
const CJK = /[一-鿿]/;

/**
 * 逐字繁→簡對照（繁、簡交錯排列，每對各為一個 BMP 字元）。
 * 由 Windows 系統簡繁轉換（LCMAP_SIMPLIFIED_CHINESE）逐字產生，另加專案慣用的標點與字形（「」→“”、後→后、麼→么、乾→干 等）。
 */
const PAIR_TABLE = '「“」”丟丢並并亂乱亞亚伕夫佈布佔占併并來来係系俠侠倆俩倉仓個个們们倖幸倫伦側侧偵侦偽伪傑杰傘伞備备傢家傭佣傳传債债傷伤傾倾僅仅僕仆僥侥價价儀仪儘尽償偿優优儲储兇凶兌兑兒儿兗兖內内兩两冊册冑胄凍冻凜凛別别刪删則则剋克剛刚剝剥創创劃划劇剧劉刘劍剑劑剂勁劲動动務务勝胜勞劳勢势勵励勸劝勻匀匯汇區区協协卻却厭厌厲厉參参叢丛吳吴呂吕員员唸念問问啞哑啟启喚唤喪丧喬乔單单喲哟嗆呛嗇啬嗎吗嘆叹嘍喽嘖啧嘗尝嘩哗嘯啸嘰叽噓嘘噴喷噹当嚇吓嚨咙嚮向嚴严囂嚣囉罗國国圍围園园圓圆圖图團团執执堅坚報报場场塊块塗涂塵尘墊垫墳坟墾垦壇坛壓压壘垒壞坏壩坝壯壮壺壶壽寿夠够夢梦夥伙夾夹奧奥奪夺奮奋妝妆妳你婦妇媽妈嬌娇嬰婴嬸婶孫孙學学宮宫寢寝實实寧宁審审寫写寬宽寵宠寶宝將将專专尋寻對对導导尷尴屆届屜屉屢屡層层屬属峽峡崗岗崙仑嵐岚嶺岭巔巅帥帅師师帳账帶带幗帼幟帜幣币幫帮幹干幾几庫库廂厢廄厩廚厨廟庙廢废廣广廩廪廬庐廳厅張张強强彆别彈弹彌弥彎弯彙汇彥彦彿佛後后徑径從从復复徵征徹彻恥耻悅悦悶闷惡恶惱恼愛爱態态慘惨慣惯慮虑慶庆憂忧憐怜憑凭憤愤憶忆懇恳應应懟怼懲惩懶懒懷怀懸悬懼惧懾慑戀恋戰战戲戏戶户拋抛拚拼挾挟捨舍捲卷掃扫掄抡掙挣掛挂採采揀拣揚扬換换揮挥搆构損损搖摇搗捣搶抢摯挚摻掺撈捞撐撑撥拨撫抚撲扑撿捡擁拥擄掳擇择擊击擋挡擔担據据擠挤擬拟擱搁擲掷擴扩擺摆擾扰攆撵攏拢攔拦攜携攢攒攤摊攪搅攬揽敗败敘叙敵敌數数斂敛斕斓斬斩斷断於于時时晉晋暈晕暉晖暢畅暫暂曆历曉晓曬晒書书會会東东柵栅桿杆條条棄弃棗枣棟栋棧栈棲栖楊杨楓枫業业極极榮荣構构槍枪槓杠樁桩樂乐樑梁樓楼標标樞枢樣样樸朴樹树橋桥機机橫横檔档檢检檯台檻槛櫃柜櫪枥櫺棂櫻樱欄栏權权欽钦歐欧歡欢歲岁歷历歸归歿殁殘残殞殒殺杀毀毁氣气決决沒没沖冲況况洩泄洶汹浹浃涼凉淚泪淨净淵渊淺浅減减渦涡測测渾浑湊凑湧涌湯汤準准溝沟溫温溼湿滅灭滯滞滲渗滾滚滿满漁渔漢汉漬渍漲涨漸渐漿浆潁颍潑泼潔洁潛潜潤润潰溃澀涩澆浇澗涧澤泽濁浊濃浓濕湿濘泞濟济濺溅濾滤瀏浏瀟潇瀾澜灑洒灣湾災灾為为烏乌無无煉炼煙烟煩烦熒荧熱热燈灯燉炖燒烧燙烫營营燭烛燼烬爍烁爐炉爛烂爭争爺爷爾尔牆墙牠它牽牵犢犊犧牺狀状狽狈猶犹獄狱獅狮獎奖獨独獲获獵猎獸兽獻献現现瑣琐環环璽玺瓏珑瓚瓒甕瓮產产甦苏畝亩畢毕畫画異异當当疊叠痠酸療疗癟瘪癡痴癢痒癥症癮瘾癱瘫發发皺皱盜盗盞盏盡尽監监盤盘盧卢盪荡眾众睏困睜睁瞇眯瞞瞒瞭了矇蒙矯矫砲炮硃朱硯砚確确碼码磚砖礎础礙碍祕秘祿禄禍祸禦御禪禅禮礼禱祷禿秃稅税稟禀種种稱称穀谷積积穢秽穩稳穫获窩窝窪洼窮穷窯窑窺窥竄窜竅窍競竞筆笔筍笋箋笺箏筝節节範范築筑篤笃簍篓簡简簷檐簽签簾帘籃篮籌筹籠笼籤签籬篱糞粪糧粮糰团紀纪約约紅红紋纹納纳紐纽純纯紗纱紙纸級级紛纷紡纺紮扎細细紹绍終终組组絆绊結结絕绝絞绞絡络給给統统絲丝絹绢綁绑經经綜综綠绿綢绸維维網网綸纶綻绽綽绰綿绵緊紧緒绪線线緞缎締缔緣缘編编緩缓緯纬練练緻致縐绉縝缜縣县縫缝縮缩縱纵總总績绩繃绷織织繕缮繞绕繡绣繩绳繪绘繫系繭茧繳缴繼继續续纏缠纓缨纖纤缽钵罈坛罰罚罵骂罷罢羅罗羈羁義义習习聖圣聞闻聯联聰聪聲声職职聽听肅肃脅胁脈脉脩修脫脱腦脑腳脚腸肠膠胶膩腻膽胆臉脸臘腊臥卧臨临臺台與与興兴舉举舊旧艦舰艱艰茲兹荊荆莊庄華华萊莱萬万葉叶著着葷荤蒞莅蒼苍蓋盖蓮莲蔔卜蔣蒋蔥葱蔭荫蕩荡蕭萧薊蓟薑姜薦荐薩萨薺荠藍蓝藝艺藥药蘆芦蘇苏蘋苹蘭兰蘿萝處处虛虚虜虏號号虧亏蝦虾螢萤蟬蝉蟲虫蠅蝇蠟蜡蠻蛮術术衛卫衝冲裊袅補补裝装裡里製制複复襖袄襪袜襲袭見见規规覓觅視视覦觎親亲覬觊覺觉覽览觀观觸触訂订計计訊讯討讨訓训訕讪託托記记訛讹訣诀訪访設设許许訴诉診诊註注詐诈評评詛诅詞词詡诩詣诣試试詩诗話话該该詳详誅诛誇夸誌志認认誕诞誘诱語语誠诚誣诬誤误誦诵說说誰谁課课誼谊調调談谈請请諒谅論论諦谛諫谏諱讳諳谙諸诸諾诺謀谋謅诌謊谎謎谜謙谦講讲謝谢謠谣謬谬謹谨證证識识譙谯譜谱譯译議议護护譽誉讀读變变讓让讖谶讚赞豈岂豎竖豐丰豔艳豬猪貓猫貝贝負负財财貢贡貧贫貨货販贩貪贪貫贯責责貳贰貴贵買买貸贷費费貼贴貿贸賀贺資资賈贾賊贼賑赈賒赊賓宾賜赐賞赏賠赔賢贤賣卖賦赋質质賬账賭赌賴赖賺赚購购賽赛贅赘贈赠贊赞贏赢贓赃贖赎贗赝趕赶趙赵趨趋跡迹踐践蹟迹蹤踪蹺跷躍跃躡蹑車车軍军軒轩軟软軸轴較较載载輊轾輔辅輕轻輛辆輜辎輝辉輩辈輪轮輯辑輸输輿舆轉转轍辙轟轰轡辔辦办辭辞辯辩農农迴回這这連连週周進进遊游運运過过達达遙遥遜逊遞递遠远適适遲迟遷迁選选遺遗遼辽邁迈還还邊边邏逻郃合鄉乡鄧邓鄭郑鄰邻鄲郸鄴邺醃腌醜丑醞酝醫医醬酱釀酿釁衅釋释釘钉針针釣钓鈍钝鈕钮鈴铃鉤钩銀银銅铜銜衔銳锐銷销鋒锋鋤锄鋪铺鋸锯鋼钢錄录錘锤錠锭錢钱錦锦錨锚錯错鍊链鍋锅鍍镀鍛锻鍵键鍾锺鎖锁鎧铠鎮镇鏡镜鏢镖鏤镂鏽锈鐘钟鐵铁鐺铛鑄铸鑑监鑲镶鑼锣鑽钻鑿凿長长門门閃闪閉闭開开閒闲間间閣阁閥阀閨闺閱阅閻阎闆板闊阔闔阖闕阙闖闯關关陣阵陰阴陳陈陸陆陽阳隊队階阶隕陨際际隨随險险隱隐隴陇隸隶隻只雖虽雙双雛雏雜杂雞鸡離离難难雲云電电霧雾靂雳靈灵靜静韁缰韋韦韌韧韓韩韜韬韻韵響响頁页頂顶頃顷項项順顺須须頌颂預预頒颁頓顿頗颇領领頭头頰颊頷颔頸颈頻频顆颗題题額额顏颜願愿顛颠類类顧顾顫颤顯显風风颯飒颼飕飄飘飆飙飛飞飩饨飪饪飭饬飯饭飲饮飼饲飽饱飾饰餃饺餅饼餉饷養养餒馁餓饿餘余餛馄餞饯餡馅館馆餵喂餿馊饅馒饑饥饒饶饞馋馬马馭驭馱驮馳驰馴驯駁驳駐驻駒驹駕驾駝驼駿骏騁骋騅骓騎骑騙骗騮骝騰腾騷骚驃骠驄骢驅驱驊骅驍骁驕骄驗验驚惊驛驿驟骤驢驴驥骥驪骊髒脏體体髮发鬆松鬍胡鬚须鬥斗鬧闹鬨哄魚鱼魯鲁鮮鲜鯉鲤鯽鲫鰭鳍鱗鳞鱸鲈鳥鸟鳧凫鳳凤鳴鸣鳶鸢鴣鸪鴨鸭鴻鸿鴿鸽鵝鹅鵡鹉鶴鹤鷂鹞鷓鹧鷲鹫鷹鹰鸚鹦鹵卤鹹咸鹽盐麗丽麥麦麵面麼么黃黄點点黨党齊齐齋斋齒齿齡龄齣出龍龙龐庞龜龟';

function buildTable(): Map<string, string> {
    const table = new Map<string, string>();
    const chars = [...PAIR_TABLE];
    for (let i = 0; i + 1 < chars.length; i += 2) table.set(chars[i], chars[i + 1]);
    return table;
}

function toSimplified(text: string, table: Map<string, string>): string {
    return [...text].map((ch) => table.get(ch) ?? ch).join('');
}

/** 多重集合交集大小 ÷ 較長字串長度（以字元計）。 */
function overlap(a: string, b: string): number {
    const count = new Map<string, number>();
    for (const ch of a) count.set(ch, (count.get(ch) ?? 0) + 1);
    let shared = 0;
    for (const ch of b) {
        const left = count.get(ch) ?? 0;
        if (left > 0) {
            shared++;
            count.set(ch, left - 1);
        }
    }
    const longer = Math.max([...a].length, [...b].length, 1);
    return shared / longer;
}

/** 回傳與繁體對不上的 zh-CN 條目與總中文條目數。 */
export function scanZhCnAgainstTraditional(
    tw: Record<string, unknown>,
    cn: Record<string, unknown>,
    table: Map<string, string> = buildTable(),
): { cjk: number; drifted: string[] } {
    let cjk = 0;
    const drifted: string[] = [];
    for (const key of Object.keys(tw)) {
        if (key.startsWith('_comment')) continue;
        const base = tw[key];
        const value = cn[key];
        if (typeof base !== 'string' || typeof value !== 'string' || !CJK.test(base)) continue;
        cjk++;
        if (overlap(toSimplified(base, table), value) < OVERLAP_FLOOR) drifted.push(key);
    }
    return { cjk, drifted };
}

function readJson(file: string): Record<string, unknown> {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
}

export function createZhCnTraditionalDriftSuite(): TestSuite {
    const suite = new TestSuite('ZhCnTraditionalDrift (zh-CN 與繁體簡轉結果不脫節)');
    const i18n = path.join(process.cwd(), 'assets/resources/i18n');

    suite.test('對照表與演算法：已知亂碼會被抓到、正常簡體不會', () => {
        const table = buildTable();
        assert.isTrue(table.size > 1000, '對照表應有千餘組字');
        assert.isTrue(overlap(toSimplified('去年', table), '笑年') < OVERLAP_FLOOR, '「去年」→「笑年」應判為脫節');
        assert.isTrue(overlap(toSimplified('持有', table), '持书') < OVERLAP_FLOOR, '「持有」→「持书」應判為脫節');
        assert.isTrue(overlap(toSimplified('後來', table), '后来') >= OVERLAP_FLOOR, '「後來」→「后来」應通過');
        assert.isTrue(overlap(toSimplified('預設', table), '预设') >= OVERLAP_FLOOR, '「預設」→「预设」應通過');
    });

    suite.test('zh-CN 主檔：與繁體簡轉結果脫節的條目比例低於門檻', () => {
        const { cjk, drifted } = scanZhCnAgainstTraditional(
            readJson(path.join(i18n, 'zh-TW.json')),
            readJson(path.join(i18n, 'zh-CN.json')),
        );
        assert.isTrue(cjk > 0, '應有中文條目');
        const ratio = drifted.length / cjk;
        assert.isTrue(
            ratio < THRESHOLD,
            `脫節比例 ${(ratio * 100).toFixed(2)}% 超過門檻 ${(THRESHOLD * 100).toFixed(0)}%：${drifted.slice(0, 8).join(', ')}`,
        );
    });

    return suite;
}
