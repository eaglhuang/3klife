/**
 * AcademyChronicleText — 學府紀事的玩家可讀文字（純函式，不依賴 cc）
 *
 * 引擎寫進 state.chronicles 的 description 會夾帶內部鍵名，例如：
 * - 先祖遺風：`適性提升(terrain:water)`、`LEA +3`（屬性鍵大寫）
 * - 門風／領悟／方針：`承襲先祖門風 mark_xxx`、`選定方針 xxx`
 * - 生平印記：`mark_jiangdong_navy (3★)`
 *
 * 本模組在顯示時把這些鍵換成四語系文字，不改存檔內容；舊存檔的紀事同樣套用。
 * 未知的內部鍵一律換成 `ui.academy.chronicle.unknown`，不外露原字串。
 */
import { tacticDisplayName } from '../../core/systems/skill/TacticDisplayName';
import {
    ACADEMY_CHRONICLE_DESC_KEY_PREFIX,
    ACADEMY_CHRONICLE_DESC_ZH_TW,
    ACADEMY_CHRONICLE_PERSON_KEY_PREFIX,
    ACADEMY_CHRONICLE_TITLE_ZH_TW,
    academyChronicleTitleKey,
    chronicleKindOf,
    isAcademyChronicleDescKey,
    type AcademyChronicleDescName,
    type AcademyChronicleKind,
    type AcademyStatKey,
} from '../../core/systems/nurture/AcademyTypes';
import { ACADEMY_MOOD_EVENTS } from '../../core/systems/nurture/AcademyMoodEvents';
import { moodTurnEventZhTw } from '../../core/systems/nurture/AcademyMood';
import campusEventsJson from '../../../resources/data/academy-campus-events.json';
import examAnecdoteZhTw from '../../../resources/i18n/parts/ACADEXAM.zh-TW.json';
import {
    academyStatDisplayName,
    aptitudeTargetDisplayName,
    careerMarkDisplayName,
    type AcademyInheritTextLookup,
} from './AcademyInheritView';

export type AcademyChronicleTextLookup = AcademyInheritTextLookup;

/** 紀事條目最小形狀（對應 AcademyChronicle 的顯示欄位） */
export interface AcademyChronicleLike {
    kind?: AcademyChronicleKind;
    title: string;
    description?: string;
    descArgs?: readonly (string | number)[];
    turn: number;
}

const IDENTITY_LOOKUP: AcademyChronicleTextLookup = (key) => key;
const UNKNOWN_KEY = 'ui.academy.chronicle.unknown';
const UNKNOWN_FALLBACK = '一項新學問';

/** 屬性鍵（引擎用大寫 STR／LEA／INT／POL／CHA 寫進描述；訓練失敗紀事帶小寫目標屬性） */
const STAT_TOKEN = /\b(STR|LEA|INT|POL|CHA|str|lea|int|pol|cha)\b/g;
/** 期中方針 id（選定方針 BALANCE）；名稱沿用打斷彈窗的語系鍵 */
const MIDTERM_TOKEN = /\b(STRENGTH|BALANCE|NOURISH)\b/g;
const MIDTERM_FALLBACK_ZH_TW: Readonly<Record<string, string>> = { STRENGTH: '強項深耕', BALANCE: '補強均衡', NOURISH: '養精蓄銳' };
/** 大寫底線 id（戰法 TACA_01、物品 ITEM_xxx…）；交給 idName 換名，換不到就當未知 */
const UPPER_ID_TOKEN = /\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/g;

/** 小寫連字號戰法 id（tactic-insp-empty-fort、tactic-tpl-guo-jia-foresight）；交給 idName 換名，換不到顯示「無名戰法」 */
const TACTIC_KEBAB_TOKEN = /\btactic-[a-z0-9]+(?:-[a-z0-9]+)*\b/g;

/** 內部 id 的顯示名查詢（例如戰法庫）；查無回 undefined */
export type AcademyChronicleIdName = (id: string) => string | undefined;
/** 適性與地形鍵（cavalry、terrain:water 等） */
const APT_TOKEN = /\b(terrain:(?:water|mountain|forest)|cavalry|infantry|archer|pikeman|navy|siege)\b/g;
/** 生平印記 id */
const MARK_TOKEN = /\bmark_[a-z_]+\b/g;
/** 其餘仍像內部 id 的英文字（含 CRAFT:xxx、snake_case） */
const RAW_ID_TOKEN = /\b[A-Za-z][A-Za-z0-9]*(?::[A-Za-z0-9_]+)+\b|\b[a-z]+(?:_[a-z0-9]+)+\b/g;

/** 地形適性的退回文字（主線 AcademyInheritView 尚未含地形鍵時用） */
const TERRAIN_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    'ui.apt.terrain:water': '水域地形',
    'ui.apt.terrain:mountain': '山地地形',
    'ui.apt.terrain:forest': '林地地形',
};

function aptName(token: string, lookup: AcademyChronicleTextLookup): string {
    const key = `ui.apt.${token}`;
    const localized = lookup(key);
    if (localized !== key) return localized;
    return TERRAIN_FALLBACK_ZH_TW[key] ?? aptitudeTargetDisplayName(token, lookup);
}

/** 把描述或標題中的內部鍵名換成玩家可讀文字；無內部鍵時原樣回傳（去頭尾空白） */
export function humanizeChronicleKeys(text: string, lookup: AcademyChronicleTextLookup = IDENTITY_LOOKUP, idName?: AcademyChronicleIdName): string {
    const unknown = textOf(lookup, UNKNOWN_KEY, UNKNOWN_FALLBACK);
    return text
        .replace(STAT_TOKEN, (token) => academyStatDisplayName(token.toLowerCase() as AcademyStatKey, lookup))
        .replace(MIDTERM_TOKEN, (token) => textOf(lookup, `ui.academy.int.midterm.${token}.name`, MIDTERM_FALLBACK_ZH_TW[token]))
        .replace(TACTIC_KEBAB_TOKEN, (token) => tacticDisplayName(token, lookup, idName))
        .replace(UPPER_ID_TOKEN, (token) => /^TAC(A|TIC)?_/.test(token) ? tacticDisplayName(token, lookup, idName) : idName?.(token) ?? unknown)
        .replace(APT_TOKEN, (token) => aptName(token, lookup))
        .replace(MARK_TOKEN, (token) => careerMarkDisplayName(token, lookup))
        .replace(RAW_ID_TOKEN, unknown)
        .trim();
}

/** 紀事的標題：有 kind 時由語系表產生（舊存檔用對照表推回 kind）；沒有 kind 的紀錄只清掉殘留鍵名 */
export function chronicleTitleText(entry: Readonly<AcademyChronicleLike>, lookup: AcademyChronicleTextLookup = IDENTITY_LOOKUP, idName?: AcademyChronicleIdName): string {
    const kind = chronicleKindOf(entry);
    if (kind) return textOf(lookup, academyChronicleTitleKey(kind), ACADEMY_CHRONICLE_TITLE_ZH_TW[kind]);
    return humanizeChronicleKeys(entry.title, lookup, idName);
}

/**
 * 紀事的內文；沒有內文時回傳空字串。
 * - 新紀錄：description 為 i18n 鍵（PROG-2-11585），由語系表取模板，{0}、{1}… 代入 descArgs；
 *   參數若是字串，先經 humanizeChronicleKeys 換名（屬性鍵、印記、適性）。語系表缺鍵時退回 zh-TW。
 * - 舊存檔：description 為繁中文字，沿用既有的鍵名換字處理（純中文時原樣顯示）。
 */
export function chronicleDetailText(entry: Readonly<AcademyChronicleLike>, lookup: AcademyChronicleTextLookup = IDENTITY_LOOKUP, idName?: AcademyChronicleIdName): string {
    if (!entry.description) return '';
    if (!isAcademyChronicleDescKey(entry.description)) return humanizeChronicleKeys(entry.description, lookup, idName);
    const name = entry.description.slice(ACADEMY_CHRONICLE_DESC_KEY_PREFIX.length) as AcademyChronicleDescName;
    const template = textOf(lookup, entry.description, ACADEMY_CHRONICLE_DESC_ZH_TW[name] ?? entry.description);
    const args = (entry.descArgs ?? []).map((arg) => (typeof arg === 'number' ? String(arg) : personOrHumanize(arg, lookup, idName)));
    return template.replace(/\{(\d+)\}/g, (match, index: string) => {
        const value = args[Number(index)];
        return value === undefined ? match : value;
    }).trim();
}

/** 單行紀事：標題，有內文時接「：內文」 */
export function chronicleLineText(entry: Readonly<AcademyChronicleLike>, lookup: AcademyChronicleTextLookup = IDENTITY_LOOKUP, idName?: AcademyChronicleIdName): string {
    const title = chronicleTitleText(entry, lookup, idName);
    const detail = chronicleDetailText(entry, lookup, idName);
    return detail ? `${title}：${detail}` : title;
}

/** 人名參數（ui.academy.chronicle.person.*）走語系表，缺鍵退回繁中；其餘照舊換名 */
const PERSON_ZH_TW: Readonly<Record<string, string>> = {
    'ui.academy.chronicle.person.xun-yu': '荀彧',
    'ui.academy.chronicle.person.guo-jia': '郭嘉',
    'ui.academy.chronicle.person.chen-qun': '陳群',
    'ui.academy.chronicle.person.sima-hui': '司馬徽',
    'ui.academy.chronicle.person.pang-degong': '龐德公',
    'ui.academy.chronicle.person.xun-shuang': '荀爽',
};

/** 心情事件與考場趣聞紀事的參數是語系鍵：換成當前語系文字，缺譯退回繁中（紀事存鍵不存字，換語言會跟著換） */
const CHRONICLE_TAG_ZH_TW: Readonly<Record<string, string>> = {
    'ui.academy.chronicle.tag.outing': '外出見聞',
    'ui.academy.chronicle.tag.exam': '考場趣聞',
    'ui.academy.chronicle.tag.mood_turn': '心情起伏',
};
/** 校園事件標題與結果的語系鍵 → 資料檔內的繁中退回字 */
const CAMPUS_ZH_TW = new Map<string, string>();
for (const event of campusEventsJson.events) {
    CAMPUS_ZH_TW.set(event.titleKey, event.title['zh-TW']);
    for (const { check } of event.options) {
        CAMPUS_ZH_TW.set(check.success.textKey, check.success.text['zh-TW']);
        CAMPUS_ZH_TW.set(check.fail.textKey, check.fail.text['zh-TW']);
    }
}

function eventKeyFallback(arg: string): string | undefined {
    if (Object.prototype.hasOwnProperty.call(CHRONICLE_TAG_ZH_TW, arg)) return CHRONICLE_TAG_ZH_TW[arg];
    if (arg.startsWith('ui.academy.mood_event.')) return ACADEMY_MOOD_EVENTS.find((e) => e.lineKey === arg)?.zhTW;
    if (arg.startsWith('ui.academy.campus.')) return CAMPUS_ZH_TW.get(arg);
    if (arg.startsWith('ui.academy.mood_turn.')) return moodTurnEventZhTw(arg);
    if (arg.startsWith('exam.anecdote.')) return (examAnecdoteZhTw as unknown as Record<string, string>)[arg];
    return undefined;
}

/** 特質顯示名（學府門閥特質＋武將核心特質標籤）；語系鍵 ui.academy.trait.<id>.name（代號的 - 換成 _），缺譯退回繁中 */
const TRAIT_ZH_TW: Readonly<Record<string, string>> = {
    TRT_YINGSHUI_QINGLIU: '潁水清流',
    TRT_SAIWAI_BAIZHAN: '塞外百戰',
    TRT_JIANGDONG_NONGCHAO: '江東弄潮',
    TRT_GUANMIAN_SHIZU: '冠冕世族',
    TRT_QIAOJIANG_TIANGONG: '巧匠天工',
    valor: '勇烈',
    strategy: '謀略',
    righteousness: '忠義',
    governance: '治政',
    'military-commander': '統軍',
    'naval-commander': '水戰',
};

/** 查無此特質回 undefined */
export function academyTraitDisplayName(id: string, lookup: AcademyChronicleTextLookup = IDENTITY_LOOKUP): string | undefined {
    return Object.prototype.hasOwnProperty.call(TRAIT_ZH_TW, id) ? textOf(lookup, `ui.academy.trait.${id.replace(/-/g, '_')}.name`, TRAIT_ZH_TW[id]) : undefined;
}

function personOrHumanize(arg: string, lookup: AcademyChronicleTextLookup, idName?: AcademyChronicleIdName): string {
    const trait = academyTraitDisplayName(arg, lookup);
    if (trait !== undefined) return trait;
    // 連鎖事件紀事的標題與選項直接記語系鍵（ui.academy.chain.*），顯示時換成當前語系文字
    const eventFallback = eventKeyFallback(arg);
    if (eventFallback !== undefined) return textOf(lookup, arg, eventFallback);
    if (arg.startsWith('ui.academy.chain.')) {
        const localized = lookup(arg);
        return localized === arg ? humanizeChronicleKeys(arg, lookup, idName) : localized;
    }
    if (!arg.startsWith(ACADEMY_CHRONICLE_PERSON_KEY_PREFIX)) return humanizeChronicleKeys(arg, lookup, idName);
    return textOf(lookup, arg, PERSON_ZH_TW[arg] ?? arg);
}

function textOf(lookup: AcademyChronicleTextLookup, key: string, fallback: string): string {
    const localized = lookup(key);
    return localized === key ? fallback : localized;
}
