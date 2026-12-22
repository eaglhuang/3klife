// @spec-source → 學府修業畫面與接線設計 (doc_spec_1179) §4.3 打斷彈窗；學府畫面設計稿第 3 頁；PROG-2-11342
/**
 * AcademyEventView — 季事件與校內事件共用的大彈窗（純邏輯，不依賴 cc）
 *
 * 兩種事件資料先轉成同一個 AcademyEventData，再輸出 FlowView（texts / actives / enabled），
 * key 對應 academy-event-main.json 的節點 id。版面有兩列按鈕：三選項用 eventTrio0..2，
 * 兩選項用置中的 eventDuo0..1。點選項即結算（設計稿沒有確認鈕，也沒有關閉鈕）。
 * 預估效果只寫方向（+／-），不寫數值。
 *
 * Unity 對照：像一個通用 EventPopup 的 ViewModel → View.Bind，資料來源由 adapter 轉接。
 */
import { ACADEMY_GROWTH_RULES } from '../../core/systems/nurture/AcademyGrowthRules';
import { academyTextOf, type AcademyFlowTextLookup, type AcademyFlowViewState } from './AcademyFlowView';
import { academyHelpModel } from './AcademyHelpButton';

export const ACADEMY_EVENT_MAX_OPTIONS = 3;
import { findSummerGradEvent } from '../../core/systems/nurture/AcademySummerGradEvents';
import { chainSegmentAsSeasonDef } from '../../core/systems/nurture/AcademyEventChain';
const K = 'ui.academy.event.';

/** 語系檔尚未收錄前的繁中後備字 */
export const ACADEMY_EVENT_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    'ui.academy.event.season_name.0': '春季',
    'ui.academy.event.season_name.1': '夏季',
    'ui.academy.event.season_name.2': '秋季',
    'ui.academy.event.season_name.3': '冬季',
    'ui.academy.event.age': '{0} 歲',
    'ui.academy.event.seal.season': '書',
    'ui.academy.event.seal.school': '學',
    'ui.academy.event.foot.season': '本季僅此一次',
    'ui.academy.event.foot.school': '本次修業僅此一次',
    'ui.academy.event.effect': '預估效果：{0}',
    'ui.academy.event.effect_none': '沒有明顯變化',
    'ui.academy.event.effect_join': '、',
    'ui.academy.event.stat.str': '武',
    'ui.academy.event.stat.lea': '統',
    'ui.academy.event.stat.int': '智',
    'ui.academy.event.stat.pol': '政',
    'ui.academy.event.stat.cha': '魅',
    'ui.academy.event.stat.mood': '心情',
    'ui.academy.event.stat.energy': '精力',
    'ui.academy.event.stat.bond': '教官好感',
    'ui.academy.event.desc_default': '學府裡發生了一件小事，你打算怎麼做？',
    'ui.academy.event.desc.SE_STUDY_CIRCLE': '幾位同窗約好課後一起讀書，桌上已經攤開了竹簡，還替你留了位子。',
    'ui.academy.event.desc.SE_CHESS_MATCH': '有人在廊下擺好棋盤，招手問你要不要來一局。',
    'ui.academy.event.desc.SE_DRILL_FIELD': '校場上正在操練，鼓聲震天，不少學子圍在邊上看。',
    'ui.academy.event.desc.SE_LAMP_NIGHT': '夜深了還是睡不著，案上的燈油還剩一些。',
    'ui.academy.event.desc.SE_MARKET_TRIP': '今天輪到你出門採買，市集比平常熱鬧得多。',
    'ui.academy.event.desc.SE_ELDER_TALK': '一位前輩坐在樹下乘涼，看起來很想找人說說話。',
    'ui.academy.event.desc.SE_RAINY_BOOKHOUSE': '突然下起大雨，你被困在書樓裡，一時半刻走不了。',
    'ui.academy.event.desc.SE_HORSE_TRIAL': '馬場新到了幾匹馬，馬倌問有沒有人想試騎。',
    'ui.academy.event.desc.SE_LOST_PURSE': '回舍的路上撿到一只錢袋，四下一時看不到失主。',
    'ui.academy.event.desc.SE_DEBATE_HALL': '學堂今天開辯論，講席旁邊還空著一個位子。',
    'ui.academy.event.desc.SE_LANTERN_FESTIVAL': '元宵到了，學府門外掛滿花燈，到處都在招呼人手。',
    'ui.academy.event.desc.SE_HERB_SHOP': '替舍友跑一趟藥鋪，老大夫正忙著分揀藥材。',
    'ui.academy.event.desc.SE_NEW_STUDENT': '一位新來的學子抱著行李在院裡打轉，看來是找不到講堂。',
    'ui.academy.event.desc.SE_BROKEN_BRUSH': '功課寫到一半，手上的筆啪的一聲斷了。',
    'ui.academy.event.desc.SE_OVERSLEPT': '睜開眼已經日上三竿，晨課的鐘聲早就響過了。',
    'ui.academy.event.desc.SE_BLAMED_SEAL': '幫忙整理文書時把印章蓋錯了位置，管事正往這邊走來。',
    'ui.academy.event.desc.SE_KITCHEN_HELP': '廚房今天缺人手，大娘在門口喊人幫忙。',
    'ui.academy.event.desc.SE_GHOST_STORY': '熄燈前有人壓低聲音，說起了後院的怪事。',
    'ui.academy.event.desc.SE_AUTUMN_KITE': '風一陣陣吹，你的風箏越飛越高，線卻在你手裡輕飄飄地斷了。',
    'ui.academy.event.desc.SE_AUTUMN_OSMANTHUS': '桂花香飄了半個書院，幾個同窗抱著酒罈，說要趁今年釀出一罈好酒。',
    'ui.academy.event.desc.SE_AUTUMN_HARVEST_DUTY': '秋收季節人手吃緊，先生抬頭一看，正好看見你在發呆，於是當場分派了差事。',
    'ui.academy.event.desc.SE_AUTUMN_MOON_POEM': '中秋月圓，學長酒喝到一半，突然指著月亮要你即興作詩，眾人都盯著你看。',
    'ui.academy.event.desc.SE_AUTUMN_LEAF_RAKE': '落葉鋪滿了整條石板路，掃地的老僕坐在牆角打起盹來，掃帚就擱在一旁。',
    'ui.academy.event.desc.SE_AUTUMN_CRAB_FEAST': '書院辦螃蟹宴，大盤子上最肥的那隻，眼看就要被隔壁同學一把抓走。',
    'ui.academy.event.desc.SE_WINTER_SNOW_SHOVEL': '半夜下了一場大雪，早上推開房門，發現門外已經堆成一座雪牆。',
    'ui.academy.event.desc.SE_WINTER_BRAZIER': '寒夜裡大家圍著火盆取暖，柴火眼看就要燒完，屋裡最後一根柴就在你手邊。',
    'ui.academy.event.desc.SE_WINTER_FROZEN_INK': '清晨研墨，硯台裡的水結成了冰，墨塊硬得像石頭，連毛筆都插不進去。',
    'ui.academy.event.desc.SE_WINTER_NEW_YEAR_DEBT': '年關將近，同窗笑咪咪地走來，說手頭有點緊，想先跟你借一點壓歲錢。',
    'ui.academy.event.desc.SE_WINTER_HOT_POT': '冬至夜大家圍著火鍋吃，你剛夾起一片肉，一轉頭，碗裡就空得只剩湯汁。',
    'ui.academy.event.desc.SE_WINTER_ICE_SLIDE': '書院後的池塘結了厚冰，幾個人踩在上頭溜來溜去，笑聲一路傳到屋頂。',
    'ui.academy.event.desc.SE_GAMBLE_DICE_SUPPER': '同學從懷裡掏出三顆骰子，笑嘻嘻地說：輸的人請全寢室吃宵夜。',
    'ui.academy.event.desc.SE_GAMBLE_WELL_WISH': '後院古井旁圍了一圈人，說丟枚銅板進去許願特別靈，連教官路過都多看了兩眼。',
    'ui.academy.event.desc.SE_GAMBLE_CLIFF_HERB': '後山懸崖邊長著一株發亮的藥草，旁邊的岩壁看起來比你的腿還滑。',
    'ui.academy.event.desc.SE_GAMBLE_POP_QUIZ': '隨堂小考只剩最後一題，你盯著題目，題目也盯著你，誰都不肯先眨眼。',
    'ui.academy.event.desc.SE_GAMBLE_NIGHT_WALL': '半夜起來喝水，發現後牆有個剛好容得下一個人的破洞，外面隱約傳來夜市的吆喝聲。',
    'ui.academy.event.desc.SE_GAMBLE_CRICKET_BET': '同學捧著一只小竹籠，說他的蟋蟀昨晚贏了三場，今天要拉你一起押注。',
    'ui.academy.event.desc.SE_GAMBLE_SPEECH': '教官突然翻開名冊，抬頭掃了一圈，手指停在你的名字上：就你，上台講兩句。',
    'ui.academy.event.desc.SE_GAMBLE_STRAY_PONY': '馬廄的小馬沒人看管，正低頭嚼草，鞍具就掛在牆上，一副「來呀」的樣子。',
    'ui.academy.event.desc.SE_GAMBLE_SECRET_DISH': '食堂大叔一邊顛鍋一邊壓低聲音，說他有道傳了三代的獨門菜，問你想不想學。',
    'ui.academy.event.desc.SE_GAMBLE_BOOK_STALL': '書攤老闆把兩本封皮一模一樣的書背在身後，說猜中哪本是孤本，整套都送你。',
    'ui.academy.event.desc.SE_GAMBLE_PLANK_BRIDGE': '一場大雨讓河水漲了半尺，唯一的獨木橋在水面上晃啊晃，對岸就是回書院的近路。',
    'ui.academy.event.desc.SE_GAMBLE_FORTUNE_STICK': '路邊算命攤的老先生朝你招手：抽一支籤不要錢，準不準都不收錢。',
};

export type AcademyEventSource = 'season' | 'school';

export interface AcademyEventOptionData {
    id: string;
    label: string;
    /** 屬性變化；key 接受學府五維（str…cha）或校內事件表（martial…charm） */
    statDelta?: Readonly<Record<string, number>>;
    moodDelta?: number;
    energyDelta?: number;
    mentorBondDelta?: Readonly<Record<string, number>>;
}

export interface AcademyEventData {
    source: AcademyEventSource;
    id: string;
    title: string;
    description: string;
    options: readonly AcademyEventOptionData[];
}

export interface AcademyEventViewModel {
    event: AcademyEventData;
    /** snapshot.currentTurn，用來算季節膠囊 */
    turn: number;
    /** 學子年齡；沒有資料時不顯示年齡膠囊 */
    age?: number | null;
    childName?: string;
    /** 「？」說明面板是否展開（PROG-2-12595，說明內容走 AcademyHelpButton 的 event 項） */
    helpOpen?: boolean;
}

/** 查語系 → 本檔後備字 → 回傳 key；並代入 {0} */
export function academyEventTextOf(lookup: AcademyFlowTextLookup, key: string, ...args: (string | number)[]): string {
    const localized = lookup(key);
    const template = localized === key ? (ACADEMY_EVENT_FALLBACK_ZH_TW[key] ?? key) : localized;
    return template.replace(/\{(\d+)\}/g, (match, index: string) => {
        const value = args[Number(index)];
        return value === undefined ? match : String(value);
    });
}

/** 季事件資料（academy-growth-rules.json 的 seasonEvent.pool 元素） */
export interface SeasonEventDefLike {
    id: string;
    title: string;
    options: readonly { id: string; label: string; statDelta?: object; moodDelta?: number }[];
}

export function seasonEventData(def: Readonly<SeasonEventDefLike>, lookup: AcademyFlowTextLookup): AcademyEventData {
    /** 沿用修業畫面的語系鍵；語系與後備都沒有時用資料裡的繁中字 */
    const flowText = (field: string, dataText: string): string => {
        const key = `ui.academy.flow.season.${def.id}.${field}`;
        const text = academyTextOf(lookup, key);
        return text === key ? dataText : text;
    };
    const descKey = `${K}desc.${def.id}`;
    const desc = academyEventTextOf(lookup, descKey);
    return {
        source: 'season',
        id: def.id,
        title: flowText('title', def.title),
        description: desc === descKey ? academyEventTextOf(lookup, `${K}desc_default`) : desc,
        options: def.options.map((o) => ({
            id: o.id,
            label: flowText(o.id.toLowerCase(), o.label),
            statDelta: o.statDelta as Record<string, number> | undefined,
            moodDelta: o.moodDelta,
        })),
    };
}

/** 依 snapshot.seasonEventPending 取季事件；查無回 null */
export function seasonEventDataById(eventId: string | null | undefined, lookup: AcademyFlowTextLookup): AcademyEventData | null {
    const sg = findSummerGradEvent(eventId);
    if (sg) {
        return {
            source: 'season', id: sg.id, title: academyEventTextOf(lookup, sg.titleKey), description: academyEventTextOf(lookup, sg.lineKey),
            options: sg.options.map((o) => ({ id: o.id, label: academyEventTextOf(lookup, o.labelKey), statDelta: o.statDelta as Record<string, number>, moodDelta: o.moodDelta })),
        };
    }
    const def = ACADEMY_GROWTH_RULES.seasonEvent.pool.find((e) => e.id === eventId) ?? chainSegmentAsSeasonDef(eventId);
    return def ? seasonEventData(def, lookup) : null;
}

type LocaleText = Readonly<Record<string, string>>;

/** 校內事件資料（SchoolRandomEvent 的顯示欄位） */
export interface SchoolEventDefLike {
    id: string;
    title: LocaleText;
    description: LocaleText;
    options: readonly {
        id: string;
        label: LocaleText;
        statDelta?: Readonly<Record<string, number>>;
        moodDelta?: number;
        mentorBondDelta?: Readonly<Record<string, number>>;
    }[];
}

/** 取指定語系；缺字或仍是「[待校]」占位時退回繁中 */
function localeText(map: LocaleText, locale: string): string {
    const text = map[locale];
    if (text && text.indexOf('[待校]') !== 0) return text;
    return map['zh-TW'] ?? '';
}

export function schoolEventData(def: Readonly<SchoolEventDefLike>, locale = 'zh-TW'): AcademyEventData {
    return {
        source: 'school',
        id: def.id,
        title: localeText(def.title, locale),
        description: localeText(def.description, locale),
        options: def.options.map((o) => ({
            id: o.id,
            label: localeText(o.label, locale),
            statDelta: o.statDelta,
            moodDelta: o.moodDelta,
            mentorBondDelta: o.mentorBondDelta,
        })),
    };
}

const STAT_ALIASES: readonly (readonly [string, string])[] = [
    ['str', 'martial'], ['lea', 'command'], ['int', 'intellect'], ['pol', 'politics'], ['cha', 'charm'],
];

/** 選項的預估效果：只列有變化的項目與方向 */
export function academyEventEffectText(option: Readonly<AcademyEventOptionData>, lookup: AcademyFlowTextLookup): string {
    const parts: string[] = [];
    const push = (stat: string, delta: number): void => {
        if (delta !== 0) parts.push(`${academyEventTextOf(lookup, `${K}stat.${stat}`)} ${delta > 0 ? '+' : '-'}`);
    };
    const stats = option.statDelta ?? {};
    for (const [short, long] of STAT_ALIASES) push(short, (stats[short] ?? 0) + (stats[long] ?? 0));
    push('mood', option.moodDelta ?? 0);
    push('energy', option.energyDelta ?? 0);
    const bonds = option.mentorBondDelta ?? {};
    push('bond', Object.keys(bonds).reduce((sum, id) => sum + bonds[id], 0));
    const body = parts.length > 0
        ? parts.join(academyEventTextOf(lookup, `${K}effect_join`))
        : academyEventTextOf(lookup, `${K}effect_none`);
    return academyEventTextOf(lookup, `${K}effect`, body);
}

/** 回合 → 季序 0～3（春夏秋冬） */
export function academyEventSeasonIndex(turn: number): number {
    const index = Math.floor((turn - 1) / ACADEMY_GROWTH_RULES.seasonEvent.turnsPerSeason);
    return Math.max(0, Math.min(3, index));
}

export interface AcademyEventButton {
    buttonId: string;
    /** 對應事件選項與 snapshot.interruptOptions 的索引 */
    index: number;
}

/** 「？」說明鈕的節點 id（見 academy-event-main.json） */
export const ACADEMY_EVENT_HELP_BUTTON_ID = 'eventHelpBtn';

/** 版面上全部的選項鈕；接線時每顆綁 onPick(index) */
export const ACADEMY_EVENT_BUTTONS: readonly AcademyEventButton[] = [
    { buttonId: 'eventTrio0', index: 0 },
    { buttonId: 'eventTrio1', index: 1 },
    { buttonId: 'eventTrio2', index: 2 },
    { buttonId: 'eventDuo0', index: 0 },
    { buttonId: 'eventDuo1', index: 1 },
];

/** 彈窗的 FlowView：節點 id 見 academy-event-main.json */
export function academyEventView(vm: Readonly<AcademyEventViewModel>, lookup: AcademyFlowTextLookup): AcademyFlowViewState {
    const t = (key: string, ...args: (string | number)[]): string => academyEventTextOf(lookup, K + key, ...args);
    const { event } = vm;
    const hasAge = typeof vm.age === 'number' && vm.age > 0;
    const texts: Record<string, string> = {
        eventTitle: event.title,
        eventSeason: t(`season_name.${academyEventSeasonIndex(vm.turn)}`),
        eventAge: hasAge ? t('age', Math.floor(vm.age as number)) : '',
        eventSeal: t(`seal.${event.source}`),
        eventDesc: event.description,
        eventPortraitName: vm.childName ?? '',
        eventFoot: t(`foot.${event.source}`),
    };
    const actives: Record<string, boolean> = {
        eventAgeChip: hasAge,
        eventIllustSeason: event.source === 'season',
        eventIllustSchool: event.source === 'school',
    };
    const enabled: Record<string, boolean> = {};

    // 「？」說明鈕與面板（PROG-2-12595）：鈕文字是符號，面板標題／內文走 i18n 鍵
    const help = academyHelpModel('event', lookup, vm.helpOpen === true);
    texts[`${ACADEMY_EVENT_HELP_BUTTON_ID}Label`] = help.buttonLabel;
    texts.eventHelpTitle = help.title;
    texts.eventHelpBody = help.body;
    actives[ACADEMY_EVENT_HELP_BUTTON_ID] = true;
    enabled[ACADEMY_EVENT_HELP_BUTTON_ID] = true;
    actives.eventHelpPanel = help.open;

    const count = Math.min(event.options.length, ACADEMY_EVENT_MAX_OPTIONS);
    const row = count === 2 ? 'eventDuo' : 'eventTrio';
    for (const { buttonId, index } of ACADEMY_EVENT_BUTTONS) {
        const visible = buttonId.indexOf(row) === 0 && index < count;
        const option = visible ? event.options[index] : undefined;
        actives[buttonId] = visible;
        enabled[buttonId] = visible;
        texts[`${buttonId}Label`] = option ? option.label : '';
        texts[`${buttonId}Effect`] = option ? academyEventEffectText(option, lookup) : '';
    }

    return { texts, actives, enabled, fills: {} };
}
