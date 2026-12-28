/**
 * RedLetterComposer — 紅顏書信「拼信」純邏輯（B 段網頁試玩與遊戲共用，不 import cc、不讀寫存檔）
 *
 * 範圍：
 * 1. 第 1～6 封走主線（sample 原文；無往事時走 alternateOpening 替代開頭）。
 * 2. 第 7 封起走六段拼湊：開頭、近況、提往事、回應上封回法、提問、結尾。
 * 3. 每段有 tone；相鄰段 tone 不相容就不接。近兩封用過的段落不重複（放寬時計數）。
 * 4. 往事只來自 situation.events（有勾才會出現）；沒勾的往事字句絕不出現。
 * 5. 信任由「基礎信任＋過去回法的加減」算出；tender 段需信任達門檻；mood low 不用 lively 段。
 * 6. 同樣的 situation、history、recent、rng 序列 → 輸出逐字相同（網頁與遊戲共用，parity 測試會比對）。
 *
 * 內容（sample、段落池、數值）全由呼叫端以 RedLetterContent 注入，本檔不內嵌任何台詞。
 */
import {
    allowedRedLetterKinds,
    RED_LETTER_MIN_BOND,
    RED_LETTER_WINDOW_DAYS,
    type RedLetterEntry,
    type RedLetterKind,
} from './RedLetterLogic';
import {
    standardTonesOf,
    topicPlanFor,
    type RedLetterAttitudeLevel,
    type RedLetterAttitudeResult,
    type RedLetterMajorKind,
    type RedLetterPendingMajor,
    type RedLetterTopicPlan,
} from './RedLetterAttitude';
import type { RedLetterInteraction, RedLetterInteractionKind } from './RedLetterLogic';

// ───────── 型別 ─────────

export type RedLetterSeason = 'spring' | 'summer' | 'autumn' | 'winter';
export type RedLetterMood = 'high' | 'normal' | 'low';
export type RedLetterEventKind = 'work' | 'gift' | 'battle' | 'festival' | 'neglect' | 'quarrel';
export type RedLetterTone = 'calm' | 'warm' | 'lively' | 'dry' | 'tender';
export type RedLetterSlot = 'open' | 'status' | 'memory' | 'reply' | 'question' | 'close';
export type RedLetterChoiceId = 'a' | 'b' | 'c';

/** 情況設定：網頁「情況設定」與遊戲接線共用的同一組欄位 */
export interface RedLetterSituation {
    personId: string;
    /** 第幾封（從 1 起） */
    seq: number;
    season: RedLetterSeason;
    /** 交情 0～100（與 FriendshipService 同一本帳） */
    friendship: number;
    /** 基礎信任 0～100；回法會加減 */
    trust: number;
    mood: RedLetterMood;
    /** 發生過的事（可複選；沒勾的往事不得出現在信裡） */
    events: RedLetterEventKind[];
    /** 年齡（null 為不明） */
    playerAge: number | null;
    personAge: number | null;
}

export interface RedLetterSegmentEntry {
    id: string;
    tone: RedLetterTone;
    text: string;
    /** memory 槽：none／event；reply 槽：prev／none；其餘槽不用 */
    needs?: 'none' | 'event' | 'prev';
    /** 以下為網頁日常段落才有的欄位（舊資料沒有就不限） */
    season?: RedLetterSeason | 'any';
    trustRange?: [number, number];
    /** 當季有待提的重大事件（input.major）時不選此段（例：冷淡句「沒什麼特別的事」） */
    noWhenMajor?: boolean;
    /** 可接在哪些語氣之後（取代 toneCompat 的逐段判斷） */
    canFollowTones?: string[];
    /** memory 槽：此段對應的往事（沒有則任一往事皆可） */
    event?: RedLetterEventKind;
    /** question 槽：此段自帶的回法（沒有則用人物通用回法） */
    choices?: RedLetterChoiceText[];
    /** 態度第二版：此段只用於該態度（沒有則任一態度皆可；冷淡只用 attitude==='cold' 的段） */
    attitude?: RedLetterAttitudeLevel | 'any';
    /** 重大事件段（extras.major）：對應的事件種類 */
    major?: RedLetterMajorKind;
    /** 玩家常做的事段（extras.habit）：對應的互動種類 */
    habit?: RedLetterInteractionKind;
}

/** 態度第二版的額外段落池（句子由 Antigravity 補；目前為佔位） */
export interface RedLetterExtrasPool {
    major: RedLetterSegmentEntry[];
    habit: RedLetterSegmentEntry[];
}

/** 態度第二版：主線的開頭／結尾（依態度；冷淡主線順延，不用此項） */
export interface RedLetterMainAttitudeLines {
    open: string;
    close: string;
}

export interface RedLetterChoiceText {
    id: RedLetterChoiceId;
    choiceZh: string;
    reactZh: string;
    /** 交情加減（沒有就不動）；目前只有「無提問」的回法有 */
    friendDelta?: number;
}

/** 佔位句（待 Antigravity 補）：不進信，也不算可用段 */
function isLive(s: { text: string }): boolean {
    return s.text.indexOf('待 Antigravity 補') < 0;
}

export interface RedLetterContent {
    sample: {
        characters: Array<{
            characterId: string;
            letters: Array<{
                letterNo: number;
                bodyZh: string;
                alternateOpening?: { altWhen: 'no-work' | 'no-gift'; bodyZh: string };
                choices: Array<{ id: RedLetterChoiceId; choiceZh: string; reactZh: string }>;
            }>;
        }>;
    };
    segments: {
        toneCompat: Record<RedLetterTone, RedLetterTone[]>;
        seasonWords: Record<RedLetterSeason, string>;
        trust: { base: number; min: number; max: number; tenderMin: number; choiceDelta: Record<RedLetterChoiceId, number> };
        events: Record<RedLetterEventKind, { label: string; fill: string; tone: RedLetterTone }>;
        noPrevLine: Record<string, string>;
        genericChoices: Record<string, RedLetterChoiceText[]>;
        /** 無提問的信：回法對應她的近況（關心／打趣／簡短），可影響交情 */
        statusChoices?: Record<string, RedLetterChoiceText[]>;
        /** 冷淡信的回法：道歉／解釋／裝沒事（冷淡時取代 statusChoices） */
        coldChoices?: Record<string, RedLetterChoiceText[]>;
        people: Record<string, Record<RedLetterSlot, RedLetterSegmentEntry[]>>;
        /** 最近互動句池（依人物×態度×互動種類；可缺，缺則走固定句 RECENT_INTERACTION_LINES） */
        recentLines?: Record<string, Partial<Record<RedLetterAttitudeLevel, Partial<Record<RedLetterInteractionKind, string[]>>>>>;
        /** 態度第二版（可缺；缺則走舊行為） */
        extras?: Record<string, RedLetterExtrasPool>;
        mainAttitude?: Record<string, Partial<Record<RedLetterAttitudeLevel, RedLetterMainAttitudeLines>>>;
    };
}

/** 輸入紀錄：該人的歷來信（需含 choice）；recent 為近幾封用過的段落 id（舊→新，每封一組） */
export interface RedLetterComposeInput {
    content: RedLetterContent;
    situation: RedLetterSituation;
    history: readonly RedLetterEntry[];
    recent: readonly (readonly string[])[];
    rng: () => number;
    /** 網頁試玩用：強制走主線或拼信（遊戲不傳，維持依第幾封決定） */
    mode?: 'main' | 'composed';
    /** 態度第二版：由 RedLetterAttitude.computeAttitude 算出；不傳則走舊行為 */
    attitude?: RedLetterAttitudeResult;
    /** 最近一次互動的種類與距今天數（lastInteractionOf 取日期最近的一筆；沒有為 null）。
     *  態度非冷淡且在四季內時，信裡接一句「最近互動」固定句（依種類；30 天內說「前些日子」，更久說「之前」） */
    lastInteraction?: RedLetterLastInteraction | null;
    /** 待提的重大事件（pendingMajorEvent 算出；沒有為 null） */
    major?: RedLetterPendingMajor | null;
    /** 近四季有互動（hasRecentInteraction）：有就至少提到一段 */
    hasRecentInteraction?: boolean;
}

/** 最近互動的輸入：種類與距今天數；id／day 為綁定用（沒有 id 或 day 就不輸出「最近互動」句） */
export interface RedLetterLastInteraction {
    kind: RedLetterInteractionKind;
    ago: number;
    id?: string;
    day?: number;
}

/** 「最近互動」句的綁定：指向情境互動紀錄的 id，附種類與日期（稽核 checkRecentBinding 對這三項） */
export interface RedLetterInteractionRef {
    id: string;
    kind: RedLetterInteractionKind;
    day: number;
}

export interface RedLetterComposedLine {
    slot: RedLetterSlot | 'body' | 'major' | 'recent' | 'attitude-open' | 'attitude-close';
    segId: string;
    text: string;
    /** 「為什麼選這段」的白話說明（給「看這封怎麼拼的」用） */
    reason: string;
    /** 「最近互動」句才有：綁定的互動紀錄（沒有就不會輸出該句） */
    interactionRef?: RedLetterInteractionRef;
}

export interface RedLetterComposeResult {
    personId: string;
    seq: number;
    /** main 主線；composed 六段拼信；note 短箋（固定兩句，不走六段） */
    mode: 'main' | 'composed' | 'note';
    lines: RedLetterComposedLine[];
    /** 信文：段落以換行相接，已替換所有佔位符 */
    text: string;
    /** 本封實際提到的往事（只會是 situation.events 的子集） */
    usedEvents: RedLetterEventKind[];
    segIds: string[];
    choices: RedLetterChoiceText[];
    trust: number;
    /** 寫信種類（年齡門檻）；浪漫類目前無段落池，只標示 */
    kinds: RedLetterKind[];
    /** 統計：放寬近期不重複、tone 放寬（不應發生，發生即要審） */
    recentRelaxed: number;
    toneFallback: number;
    /** 態度第二版：本封的態度與話題計畫（舊行為為 null） */
    attitude: RedLetterAttitudeLevel | null;
    attitudeReasons: string[];
    plan: RedLetterTopicPlan | null;
    /** 主線順延（冷淡時不寄主線；text 為空，呼叫端不推進序號） */
    postponed: boolean;
    /** 重大事件：本封提到的 key（kind@day）；沒提為 null */
    majorKey: string | null;
    /** 玩家常做的事：已停用（佔位句整組不輸出），恆為 null */
    habitKind: RedLetterInteractionKind | null;
    /** 本封是否提到任一件往事／重大事件／習慣（近四季有互動時必須為 true） */
    mentioned: boolean;
}

// ───────── 常數 ─────────

export const RED_LETTER_COMPOSE_MAIN_LINE_MAX = 6;
const RECENT_WINDOW = 8;
/** 同一件往事在整條往來裡最多提幾封（1 = 不重提） */
const MEMORY_MAX_LETTERS = 1;
/** 日常信可省略的段（開頭、近況、結尾必有） */
const OPTIONAL_SLOTS: readonly RedLetterSlot[] = ['memory', 'reply', 'question'];
/** 普通／友好／親近日常信段數上限（不含冷淡）；大事、最近互動不計入擠掉往事的名額，超過時依下方順序拿掉 */
const DAILY_MAX_LINES = 5;
const EVENT_PICK_CHANCE = 0.6;
const CHOICE_IDS: readonly RedLetterChoiceId[] = ['a', 'b', 'c'];
const SLOT_ORDER: readonly RedLetterSlot[] = ['open', 'status', 'memory', 'reply', 'question', 'close'];
/** 表情：第 1、2 封不附；第 3 封起每封最多 2 個（依出現順序保留） */
const EMOJI_FROM_SEQ = 3;
const EMOJI_MAX_PER_LETTER = 2;
const EMO_TOKEN_RE = /\{(smile|wink|sweat|think|sparkle|tea)\}/g;
/** 「當季有大事」：發生後 90 天內才算當季（「沒什麼特別的事」等句不選）；90～360 天只用「前陣子」「今年」說法 */
export const MAJOR_THIS_SEASON_DAYS = 90;
/** 愛慕句開關（總PM裁定）：沒有可靠的性別與年齡前一律關閉，愛慕句都不被選 */
export const ROMANCE_LINES_ENABLED = false;
const ROMANCE_LINE_RE = /眼光真不錯|多看兩遍|更帥給你看/;
/** 心情對不上：心情好不寫懶懶的、不愛說話；心情低落不寫歡樂 */
const MOOD_HIGH_BAD_RE = /懶懶|不太愛說話|不愛說話/;
const MOOD_LOW_BAD_RE = /大好|歡樂|哈哈|開心|高興/;

function isRomanceLine(text: string): boolean {
    return ROMANCE_LINE_RE.test(text);
}

function moodConflict(text: string, mood: RedLetterMood): boolean {
    if (mood === 'high') return MOOD_HIGH_BAD_RE.test(text);
    if (mood === 'low') return MOOD_LOW_BAD_RE.test(text);
    return false;
}

/** 心情沒有值（未傳、非 high／normal／low）：不選有心情色彩的句子（語氣 lively，或句中有心情字眼） */
function moodNeutralOk(s: { text: string; tone: RedLetterTone }, mood: RedLetterMood | null | undefined): boolean {
    if (mood === 'high' || mood === 'normal' || mood === 'low') return true;
    return s.tone !== 'lively' && !MOOD_HIGH_BAD_RE.test(s.text) && !MOOD_LOW_BAD_RE.test(s.text);
}

/** 第 8 點：通用事實句（不分人物；有 Antigravity 專屬句就優先用專屬句） */
export const GENERIC_MAJOR_LINES: Record<RedLetterMajorKind, string> = {
    'school-enter': '聽說你那邊有人進學府了。',
    'school-grad': '聽說有人從學府結業了。',
    'battle-win': '城裡都在傳，你打了勝仗。',
    'battle-loss': '前線的事我聽說了，人平安就好。',
    'wedding': '聽說府上辦了喜事。',
    'birth': '聽說府上添了孩子。',
    'promotion': '聽說你又升了一階。',
    'funeral': '那件事我聽說了，你要保重。',
    'city-lost': '城的事，我聽到消息了。',
    'other': '這陣子你那邊出了不少事吧。',
};

/** 過世、敗仗那封：不可出現玩笑、貼圖或邀約 */
const MAJOR_NO_JOKE: ReadonlySet<RedLetterMajorKind> = new Set<RedLetterMajorKind>(['funeral', 'battle-loss', 'city-lost']);
/** 大事與往事同一類時，只留大事（總PM 第 4 點）：勝仗、敗仗、失城的大事已講了，同類的戰事往事不再提 */
export const MAJOR_SAME_EVENT: Partial<Record<RedLetterMajorKind, readonly RedLetterEventKind[]>> = {
    'battle-win': ['battle'],
    'battle-loss': ['battle'],
    'city-lost': ['battle'],
};
/** 大事是否與某往事同一類（同一類的往事不與大事同信提到） */
export function isSameClassAsMajor(kind: RedLetterMajorKind, ev: RedLetterEventKind): boolean {
    return (MAJOR_SAME_EVENT[kind] ?? []).indexOf(ev) >= 0;
}
/** 不可有玩笑、熱絡、邀約、貼圖、輕快語氣的字（喪事、敗仗的信用；不含在句內會被扣的「想起」等語） */
const NO_JOKE_BAD_RE = /哈|呵|超|帶勁|痛快|糕|點心|吃|玩|熱鬧|過癮|逗|斗笠|炫耀|雜耍|！|!|想起|忽然|好幾天|沒收到|\{(smile|wink|sweat|think|sparkle|tea)\}/;
export function isQuietMajorKind(kind: RedLetterMajorKind): boolean {
    return MAJOR_NO_JOKE.has(kind);
}
export function quietOkForNoJoke(s: { text: string; tone: RedLetterTone }): boolean {
    // 只收calm／tender／gentle（warm 與熱絡語氣一律不進喪事、敗仗的信）
    const quietTone = s.tone === 'calm' || s.tone === 'tender' || (s.tone as string) === 'gentle';
    return quietTone && !NO_JOKE_BAD_RE.test(s.text) && !INVITE_RE.test(s.text);
}
const INVITE_RE = /邀|來玩|一起|改天|下次|來坐|吃飯|喝茶|去看/;
/** 7 天內互動過：不可用久未聯絡句（好幾天沒收到、你不來找我 等） */
const STALE_CONTACT_RE = /好幾天沒收到|好久沒(聽你|找你|見你|收到)|你不來找我|你沒來|沒見你來|沒來找我/;

/**
 * 重大事件候選：本人專屬（已live）；沒有就用通用事實句。
 * 態度分流（四池各取自己的句池）：冷淡只用 attitude==="cold"；友好只用 "friendly"；普通只用 "normal"；
 * 缺則通用句。無標籤句（warm 池）只給親近（close）；冷淡、友好、普通一律不退到 warm 句。
 * level 為 null（舊行為）沿用無標籤句。
 */
export function majorCandidates(pool: readonly RedLetterSegmentEntry[], kind: RedLetterMajorKind, level: RedLetterAttitudeLevel | null = null): RedLetterSegmentEntry[] {
    const generic: RedLetterSegmentEntry[] = [{ id: `major.generic.${kind}`, tone: 'calm', text: GENERIC_MAJOR_LINES[kind], major: kind }];
    if (level === 'close') {
        // 親近：自己的池 → 原本的無標籤（warm）句 → friendly → 通用句；佔位句已由 isLive 擋掉
        const live = pool.filter((s) => s.major === kind && isLive(s));
        const tiered = closeTierFirst(live);
        return tiered.length > 0 ? tiered : generic;
    }
    const attOk = (s: RedLetterSegmentEntry): boolean => {
        if (level === 'cold' || level === 'friendly' || level === 'normal') return s.attitude === level;
        return !s.attitude || s.attitude === 'any';
    };
    const own = pool.filter((s) => s.major === kind && isLive(s) && attOk(s));
    if (own.length > 0) return own;
    return generic;
}

/**
 * 親近取句順序：自己的池（attitude==="close"）→ 原本的 warm 句（無標籤或 any）→ friendly → 不在此回傳（呼叫端退通用句或報空）。
 * 只回傳第一個非空的那一層；全部為空回傳空陣列。
 */
export function closeTierFirst<T extends RedLetterSegmentEntry>(cands: readonly T[]): T[] {
    const own = cands.filter((s) => s.attitude === 'close');
    if (own.length > 0) return own;
    const warm = cands.filter((s) => !s.attitude || s.attitude === 'any');
    if (warm.length > 0) return warm;
    return cands.filter((s) => s.attitude === 'friendly');
}

/** 親近話（等你回信、想起你、惦記、記掛）：普通與冷淡不寫，只給友好與親近 */
const INTIMATE_RE = /等你回信|想起你|惦記|記掛/;
function isIntimateLine(text: string, level: RedLetterAttitudeLevel | null): boolean {
    return INTIMATE_RE.test(text) && level !== 'friendly' && level !== 'close';
}

/** 過世、敗仗：拿掉表情代號（不附貼圖），並去掉邀約句 */
function scrubNoJoke<T extends { slot: string; text: string }>(lines: readonly T[]): T[] {
    return lines
        .map((l) => ({ ...l, text: l.text.replace(EMO_TOKEN_RE, '') }))
        .filter((l) => l.slot === 'major' || !INVITE_RE.test(l.text));
}

/** 取第一句（含句末標點）；沒有標點就整段 */
function firstSentence(text: string): string {
    const m = /^[^。！？]*[。！？]/.exec(text.trim());
    return m ? m[0] : text.trim();
}

/** 題目段編號 main.<pid>.<seq> 解析；格式不符回 null */
export function parseMainQuestionSegId(id: string): { personId: string; seq: number } | null {
    const m = /^main\.(.+)\.(\d+)$/.exec(id);
    if (!m) return null;
    const seq = Number(m[2]);
    return Number.isInteger(seq) ? { personId: m[1], seq } : null;
}

/**
 * 上一封實選的回法原文；查不到則 null（整句不放）。
 * 只讀取端：不寫入 questionSegId、不改存檔結構。
 * 1. 網頁示範版若紀錄帶 choiceZh（history.choiceZh）就以它為準。
 * 2. 題目段編號：紀錄若有 questionSegId 就用它；沒有（undefined）就由 main.<pid>.<seq> 直接推出
 *    （總PM 裁定②：不等寫入端，也不需存檔欄位）。題目須為該人、該封（seq＝上一封），
 *    依「回法 id」對選項（不依選項順序），取該選項的 choiceZh。查得到才放回應句。
 * 3. 查不到（含 questionSegId 給了但格式錯、空字串）：回 null。不退回 genericChoices／CHOICE_IDS 舊表。
 */
export function choiceTextFor(content: RedLetterContent, personId: string, prev: RedLetterEntry | null): string | null {
    if (!prev || prev.choice === undefined) return null;
    const savedChoice = (prev as RedLetterEntry & { choiceZh?: string }).choiceZh;
    if (typeof savedChoice === 'string' && savedChoice) return savedChoice;
    const rawQid = (prev as RedLetterEntry & { questionSegId?: string }).questionSegId;
    const qid = rawQid === undefined ? `main.${personId}.${prev.seq}` : rawQid;
    if (typeof qid !== 'string' || qid === '') return null;
    const parsed = parseMainQuestionSegId(qid);
    if (!parsed || parsed.personId !== personId || parsed.seq !== prev.seq) return null;
    const id = CHOICE_IDS[prev.choice];
    if (!id) return null;
    const letter = findCharacter(content, personId)?.letters.find((l) => l.letterNo === parsed.seq);
    const choice = letter?.choices.find((x) => x.id === id);
    return choice ? choice.choiceZh : null;
}

/**
 * 回應句（reply 槽）：只用一句，點出玩家上次選的話題（引用實選的回法原文），再接她的反應。
 * 沒有真實的上次回信（prevLine 為空）就不出現。
 */
function replyOneLine(prevLine: string, topic: string | null): string {
    // 沒有真實的上次回法原文，或沒有這個回法對應的反應句：整句不放（不用「你挑的那一條」這類通用句）
    if (!prevLine || !topic) return '';
    const reaction = firstSentence(prevLine);
    const t = topic.replace(/[。！？]+$/, '');
    // 一定引用玩家實選的那句原文，再接該回法自己的反應句
    return `你之前回我「${t}」，${reaction}`;
}

/** reply 槽放在 open 之後（信首第一句之後），沒有 open 則放最前 */
function placeReplyAfterOpen<T extends string>(steps: readonly T[]): T[] {
    const rest = steps.filter((x) => x !== ('reply' as T));
    const at = rest.indexOf('open' as T);
    rest.splice(at + 1, 0, 'reply' as T);
    return rest;
}
/** 季節詞（與 tools_node/red-letter-web/season-check.js 同表）：日常拼信不得出現非本季的季節詞，含「再拼一封」 */
const SEASON_PHRASE_TABLE: Record<RedLetterSeason, readonly string[]> = {
    spring: ['春寒', '春天', '春日', '春風', '春雨', '春暖', '開春', '春意', '春光', '初春', '暮春', '踏青', '桃花', '新芽'],
    summer: ['暑氣', '暑熱', '酷暑', '盛夏', '夏天', '夏日', '夏夜', '初夏', '炎熱', '炎炎', '熱浪', '消暑', '蟬鳴'],
    autumn: ['秋風', '秋天', '秋日', '秋涼', '秋夜', '初秋', '深秋', '轉涼', '天涼', '涼意', '落葉', '紅葉', '桂花', '中秋', '菊花'],
    winter: ['冬寒', '冬天', '冬日', '寒冬', '冬夜', '隆冬', '下雪', '飄雪', '雪地', '雪花', '結霜', '結冰', '爐火', '火爐', '寒風', '臘月', '年關'],
};
const SEASON_KEYS: readonly RedLetterSeason[] = ['spring', 'summer', 'autumn', 'winter'];

/** 第六輪：同一件事（事件代號／器物話題）在這封數內不重講；開場、近況、往事共用 */
const TOPIC_WINDOW = 4;
const TOPIC_RULES: ReadonlyArray<{ id: string; re: RegExp }> = [
    { id: 'wood-dust', re: /木屑|掃乾淨/ },
    { id: 'horse', re: /小紅馬|刷毛|馬廄|刷馬/ },
    { id: 'gift', re: /那份小禮|小禮/ },
    { id: 'chestnut', re: /栗子/ },
    { id: 'bow', re: /射箭|射靶|箭數|三十箭|射完|拉弓/ },
    { id: 'waterwheel', re: /水車/ },
    { id: 'lamp', re: /竹骨|提燈/ },
    { id: 'job', re: /那趟差事|差事/ },
    { id: 'snack', re: /糖酥|芝麻糕|肉燒餅|點心攤/ },
    { id: 'kite', re: /風箏/ },
    { id: 'sketch', re: /草圖|曲尺|木料/ },
];
/** 熱絡句：只給「友好」「親近」；普通與冷淡不用 */
const HOT_RE = /默契|可喜歡|超喜歡|聊得來|心坎裡|離不開|想你|好想/;
export function isHotText(text: string): boolean {
    return HOT_RE.test(text);
}
export function topicsOfText(text: string): string[] {
    return TOPIC_RULES.filter((r) => r.re.test(text)).map((r) => r.id);
}
const segTextCache = new WeakMap<object, Map<string, string>>();
/** 段落 id → 原文（含主線原文），供話題比對 */
function segTextIndex(content: RedLetterContent): Map<string, string> {
    const cached = segTextCache.get(content.segments);
    if (cached) return cached;
    const m = new Map<string, string>();
    for (const pid of Object.keys(content.segments.people)) {
        const pool = content.segments.people[pid];
        for (const slot of Object.keys(pool) as RedLetterSlot[]) for (const s of pool[slot] ?? []) m.set(s.id, s.text);
    }
    for (const pid of Object.keys(content.segments.extras ?? {})) {
        const ex = content.segments.extras![pid];
        for (const s of [...ex.major, ...ex.habit]) m.set(s.id, s.text);
    }
    for (const c of content.sample.characters) for (const l of c.letters) m.set(`main.${c.characterId}.${l.letterNo}`, l.bodyZh);
    segTextCache.set(content.segments, m);
    return m;
}
/** 往事封的話題集合：事件代號（ev:…）＋該事件的填詞所含話題 */
function topicsOfEvent(content: RedLetterContent, k: RedLetterEventKind): string[] {
    return [`ev:${k}`, ...topicsOfText(content.segments.events[k].fill)];
}
/** 近 TOPIC_WINDOW 封已用過的話題（依 recent 的段落 id 與 history 的往事） */
function forbiddenTopics(input: RedLetterComposeInput): Set<string> {
    const f = new Set<string>();
    const idx = segTextIndex(input.content);
    for (const group of input.recent.slice(-TOPIC_WINDOW)) {
        for (const id of group) {
            const t = idx.get(id);
            if (t) for (const x of topicsOfText(t)) f.add(x);
        }
    }
    for (const e of input.history) {
        if (e.seq >= input.situation.seq - TOPIC_WINDOW && e.seq < input.situation.seq) {
            const used = (e as RedLetterEntry & { usedEvents?: RedLetterEventKind[] }).usedEvents ?? [];
            for (const k of used) for (const x of topicsOfEvent(input.content, k)) f.add(x);
        }
    }
    return f;
}
/** 句子後多餘空格清掉（「。 」→「。」） */
function tidy(text: string): string {
    return text.replace(/([。！？])[ \t\u3000]+/g, '$1');
}

/** 文字（代入本季季節詞後）含有其他季的季節詞即為 true */
/** 天氣字（冷、熱、雪、雨季、盛夏、風大）：只能在列出的季節說；同表見 season-check.js SEASON_SENSITIVE */
const SEASON_SENSITIVE: ReadonlyArray<{ re: RegExp; allowed: readonly RedLetterSeason[] }> = [
    { re: /天冷|好冷|冷風|天寒|寒意|添衣|添件衣|加件外衣|多加件|保暖/, allowed: ['spring', 'autumn', 'winter'] },
    { re: /天熱|好熱|太熱|熱死|悶熱|乘涼|夏天天熱/, allowed: ['summer'] },
    { re: /下雪|飄雪|積雪|雪地|雪花/, allowed: ['winter'] },
    { re: /雨季|梅雨|雨水多/, allowed: ['spring', 'summer'] },
    { re: /風大|風很大|風太大/, allowed: ['spring', 'autumn', 'winter'] },
];
export function seasonSensitiveWrong(text: string, season: RedLetterSeason): boolean {
    return SEASON_SENSITIVE.some((r) => r.re.test(text) && r.allowed.indexOf(season) < 0);
}

function hasWrongSeasonWord(text: string, season: RedLetterSeason, seasonWords: Record<RedLetterSeason, string>): boolean {
    const rendered = text.split('{seasonWord}').join(seasonWords[season] ?? '');
    if (seasonSensitiveWrong(rendered, season)) return true;
    for (const s of SEASON_KEYS) {
        if (s === season) continue;
        for (const p of SEASON_PHRASE_TABLE[s]) if (rendered.indexOf(p) >= 0) return true;
    }
    return false;
}

/** 表情上限：依 seq 決定可附的個數，超出的代號直接拿掉 */
function capEmojiLines(lines: RedLetterComposedLine[], seq: number): RedLetterComposedLine[] {
    const max = seq < EMOJI_FROM_SEQ ? 0 : EMOJI_MAX_PER_LETTER;
    let kept = 0;
    return lines.map((l) => ({
        ...l,
        text: l.text.replace(EMO_TOKEN_RE, (tok: string) => {
            kept += 1;
            return kept <= max ? tok : '';
        }),
    }));
}

// ───────── 亂數 ─────────

/** 可重現的亂數（mulberry32）；回傳 [0,1) */
export function makeRedLetterRng(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// ───────── 小工具 ─────────

function pick<T>(items: readonly T[], rng: () => number): T {
    return items[Math.min(items.length - 1, Math.floor(rng() * items.length))];
}

function clamp(n: number, lo: number, hi: number): number {
    return Math.max(lo, Math.min(hi, n));
}

/** 語氣能否相接：細語氣先換成標準語氣（對照表 FINE_TONE_MAP），任一組合在 toneCompat 內即可 */
function toneOk(content: RedLetterContent, a: string, b: string): boolean {
    const as = standardTonesOf(a);
    const bs = standardTonesOf(b);
    return as.some((x) => bs.some((y) => content.segments.toneCompat[x]?.includes(y) === true));
}

/** 段落能否接在 prevTone 之後：有 canFollowTones 時比對（細語氣換標準語氣），否則看 toneCompat */
function canFollowTone(content: RedLetterContent, prevTone: string, s: { tone: string; canFollowTones?: string[] }): boolean {
    if (!s.canFollowTones) return toneOk(content, prevTone, s.tone);
    const ps = standardTonesOf(prevTone);
    return s.canFollowTones.some((t) => standardTonesOf(t).some((x) => ps.indexOf(x) >= 0));
}

function findCharacter(content: RedLetterContent, personId: string) {
    return content.sample.characters.find((c) => c.characterId === personId) ?? null;
}

/** 信任 = 基礎信任 + 過去每封回法的加減（只計有 choice 的信），夾在 min～max */
export function computeRedLetterTrust(
    base: number,
    history: readonly RedLetterEntry[],
    content: RedLetterContent,
): number {
    const t = content.segments.trust;
    let v = Number.isFinite(base) ? base : t.base;
    for (const e of history) {
        if (e.choice === undefined) continue;
        const id = CHOICE_IDS[e.choice];
        if (id) v += t.choiceDelta[id] ?? 0;
    }
    return clamp(Math.round(v), t.min, t.max);
}

/** 上一封（seq-1）已回答的 choice；沒回或沒有上一封則 null（回應只接上一封，不往前追，避免同一句重複） */
function previousAnswer(history: readonly RedLetterEntry[], seq: number): RedLetterEntry | null {
    for (const e of history) {
        if (e.seq === seq - 1 && e.choice !== undefined) return e;
    }
    return null;
}

/** 歷來信中提過某往事的封數（網頁紀錄以 usedEvents 記） */
function memoryCountOf(history: readonly RedLetterEntry[], k: RedLetterEventKind): number {
    let n = 0;
    for (const e of history) {
        const used = (e as RedLetterEntry & { usedEvents?: RedLetterEventKind[] }).usedEvents;
        if (used && used.indexOf(k) >= 0) n++;
    }
    return n;
}

/** 上一封的回法對應的反應句；只讀主線原文的 choices（拼信不查舊表，沒有即回 ''） */
function reactLineFor(content: RedLetterContent, personId: string, prev: RedLetterEntry | null): string | null {
    if (!prev || prev.choice === undefined) return null;
    const id = CHOICE_IDS[prev.choice];
    if (!id) return null;
    const prevExt = prev as RedLetterEntry & { mode?: 'main' | 'composed'; react?: string | null };
    // 網頁試玩會把上一封實際選的回法反應存進 history.react，優先用它
    // react 為 null：該回法的反應句已用完（同一人不重複），回傳 ''＝本封省略回應句
    if (prevExt.react === null) return '';
    if (typeof prevExt.react === 'string') return prevExt.react;
    const prevMode = prevExt.mode;
    const fromMain = prevMode !== undefined ? prevMode === 'main' : prev.seq <= RED_LETTER_COMPOSE_MAIN_LINE_MAX;
    if (fromMain) {
        const ch = findCharacter(content, personId);
        const letter = ch?.letters.find((l) => l.letterNo === prev.seq);
        const choice = letter?.choices.find((c) => c.id === id);
        if (choice) return choice.reactZh;
    }
    // 拼信不退回 genericChoices 舊表：遊戲端沒有反應句紀錄即整句不放（回 ''）
    return '';
}

/** 綁不到實際事件（未勾或已提滿）時，整句含該佔位的句子一併刪掉，不留「上回「」」這種殘句 */
function dropSentencesWith(text: string, placeholder: string): string {
    const out = text.replace(/[^。！？\n]*[。！？]?/g, (sentence) => (sentence.indexOf(placeholder) >= 0 ? '' : sentence));
    return out;
}

function fillPrev(text: string, prevLine: string): string {
    return text.split('{prevReplyLine}').join(prevLine);
}

// ───────── 主線（第 1～6 封） ─────────

/** 冷淡主線順延（總PM 裁定）：不產生信文、序號不推進；呼叫端不寄出本封，等態度回暖再寄 */
function postponedMainLine(input: RedLetterComposeInput): RedLetterComposeResult {
    const { situation } = input;
    return {
        personId: situation.personId,
        seq: situation.seq,
        mode: 'main',
        lines: [],
        text: '',
        usedEvents: [],
        segIds: [],
        choices: [],
        trust: computeRedLetterTrust(situation.trust, input.history, input.content),
        kinds: allowedRedLetterKinds(situation.playerAge, situation.personAge),
        recentRelaxed: 0,
        toneFallback: 0,
        attitude: 'cold',
        attitudeReasons: input.attitude?.reasons ?? [],
        plan: topicPlanFor('cold'),
        postponed: true,
        majorKey: null,
        habitKind: null,
        mentioned: false,
    };
}

function composeMainLine(input: RedLetterComposeInput): RedLetterComposeResult {
    const { content, situation, history } = input;
    // 冷淡主線順延：不寫信文（postponed），序號不推進
    if (String(input.attitude?.level) === 'cold') return postponedMainLine(input);
    const ch = findCharacter(content, situation.personId);
    const letter = ch?.letters.find((l) => l.letterNo === situation.seq);
    if (!ch || !letter) throw new Error(`red-letter: no main line for ${situation.personId} #${situation.seq}`);

    const prev = previousAnswer(history, situation.seq);
    const noPrev = content.segments.noPrevLine[situation.personId] ?? '';
    const rawReact = reactLineFor(content, situation.personId, prev);
    const prevLine = rawReact || noPrev;
    const forbidMain = forbiddenTopics(input);

    const usedEvents: RedLetterEventKind[] = [];
    let body = letter.bodyZh;
    let reason = '主線原文';
    // 往事最多提 MEMORY_MAX_LETTERS 封：提滿的事件視同未勾，句子整句刪掉
    const evOk = (k: RedLetterEventKind): boolean =>
        situation.events.includes(k) && memoryCountOf(history, k) < MEMORY_MAX_LETTERS && !forbidMain.has(`ev:${k}`);
    if (letter.alternateOpening) {
        const need = letter.alternateOpening.altWhen === 'no-work' ? 'work' : 'gift';
        if (!evOk(need)) {
            body = letter.alternateOpening.bodyZh;
            reason = `替代開頭（未勾「${content.segments.events[need].label}」）`;
        }
    }
    if (body.includes('{lastWork}')) {
        if (evOk('work')) {
            body = body.split('{lastWork}').join(content.segments.events.work.fill);
            usedEvents.push('work');
        } else {
            body = dropSentencesWith(body, '{lastWork}');
        }
    }
    if (body.includes('{lastGift}')) {
        if (evOk('gift')) {
            body = body.split('{lastGift}').join(content.segments.events.gift.fill);
            usedEvents.push('gift');
        } else {
            body = dropSentencesWith(body, '{lastGift}');
        }
    }
    const hadPrevPh = body.includes("{prevReplyLine}");
    body = fillPrev(body, prevLine);

    const trust = computeRedLetterTrust(situation.trust, history, content);
    const level = input.attitude?.level ?? null;
    const plan = input.attitude ? topicPlanFor(input.attitude.level) : null;
    const people = content.segments.people[situation.personId];
    const extrasPool = content.segments.extras?.[situation.personId];
    const mainLines: RedLetterComposedLine[] = [];
    const segIds: string[] = [];
    // 態度第二版：主線依態度加開頭（佔位句，待 Antigravity 補）
    const attLinesRaw = level && level !== 'cold' ? content.segments.mainAttitude?.[situation.personId]?.[level] : undefined;
    const attLines = attLinesRaw && isLive({ text: attLinesRaw.open }) && isLive({ text: attLinesRaw.close }) ? attLinesRaw : undefined;
    if (attLines) {
        mainLines.push({ slot: 'attitude-open', segId: `att.main.${situation.personId}.${level}.open`, text: attLines.open, reason: `態度 ${level} 的主線開頭` });
        segIds.push(`att.main.${situation.personId}.${level}.open`);
    }
    // 重大事件（未提過才有）：主線也要提到，放在開頭之後
    let majorKey: string | null = null;
    if (plan && level !== 'cold' && input.major) {
        // 專屬句（佔位不進信）沒有就用通用事實句（第 8 點）
        const seg = pick(majorCandidates(extrasPool?.major ?? [], input.major.kind, level), input.rng);
        mainLines.push({ slot: 'major', segId: seg.id, text: seg.text, reason: `重大事件=${input.major.kind}（未提過）` });
        segIds.push(seg.id);
        majorKey = input.major.key;
    }
    mainLines.push({ slot: 'body', segId: `main.${situation.personId}.${situation.seq}`, text: body, reason });
    segIds.push(`main.${situation.personId}.${situation.seq}`);
    // 近四季有互動但主線原文沒提到：從已勾的事件補一段往事（同一人的往事段池）
    // 喪事、敗仗那封補的往事段也只收安靜句（與拼信同一條 quietOkForNoJoke 規則）
    const quietMain = majorKey !== null && !!input.major && MAJOR_NO_JOKE.has(input.major.kind);
    const supSeg = (s: RedLetterSegmentEntry, k: RedLetterEventKind): boolean =>
        s.needs === 'event' && s.event === k && isLive(s) && (!quietMain || quietOkForNoJoke(s));
    // 大事與同類往事不同信（同拼信 isSameClassAsMajor，總PM 第 4 點）
    const supEvents = situation.events.filter((k) => memoryCountOf(history, k) < MEMORY_MAX_LETTERS && !forbidMain.has(`ev:${k}`)
        && !(majorKey !== null && input.major && isSameClassAsMajor(input.major.kind, k))
        && people?.memory.some((s) => supSeg(s, k)));
    if (plan && level !== 'cold' && supEvents.length > 0 && usedEvents.length === 0 && people) {
        // 還沒提過的往事優先（總PM：未提過的往事必須提到）；都提過才從其餘挑
        const freshSup = supEvents.filter((k) => memoryCountOf(history, k) === 0);
        const ev = pick(freshSup.length > 0 ? freshSup : supEvents, input.rng);
        const cands = people.memory.filter((s) => supSeg(s, ev));
        if (cands.length > 0) {
            const seg = pick(cands, input.rng);
            let mtext = seg.text;
            mtext = mtext.split('{lastWork}').join(content.segments.events[ev].fill);
            mtext = mtext.split('{lastGift}').join(content.segments.events[ev].fill);
            mtext = mtext.split('{lastBattle}').join(content.segments.events[ev].fill);
            mtext = mtext.split('{lastFestival}').join(content.segments.events[ev].fill);
            mtext = mtext.split('{memoryLabel}').join(content.segments.events[ev].label);
            mainLines.push({ slot: 'memory', segId: seg.id, text: mtext, reason: `往事=${ev}（已勾；主線原文未提，補一段）` });
            segIds.push(seg.id);
            usedEvents.push(ev);
        }
    }
    // 態度第二版：主線結尾
    if (attLines) {
        mainLines.push({ slot: 'attitude-close', segId: `att.main.${situation.personId}.${level}.close`, text: attLines.close, reason: `態度 ${level} 的主線結尾` });
        segIds.push(`att.main.${situation.personId}.${level}.close`);
    }
    // 第六輪：接上一封的回法一定放在信首（主線原文沒有回應位時補一行）
    // 回法放在開頭（open）之後：有態度開頭就接在它後面；否則把原文第一句當開頭，回法接在第一句後
    const mainReplyText = rawReact && !hadPrevPh ? replyOneLine(rawReact, choiceTextFor(content, situation.personId, prev)) : '';
    const mainReply: RedLetterComposedLine | null = mainReplyText
        ? { slot: "reply", segId: `reply.main.${situation.personId}.${situation.seq}`, text: mainReplyText, reason: "接上一封的回法（放在開頭之後，只留一句）" }
        : null;
    let orderedMain: RedLetterComposedLine[] = [...mainLines];
    if (mainReply) {
        const aoIdx = orderedMain.findIndex((l) => l.slot === 'attitude-open');
        const bIdx = orderedMain.findIndex((l) => l.slot === 'body');
        if (aoIdx >= 0) {
            orderedMain.splice(aoIdx + 1, 0, mainReply);
        } else if (bIdx >= 0) {
            const bodyLine = orderedMain[bIdx];
            const first = firstSentence(bodyLine.text);
            const rest = bodyLine.text.trim().slice(first.length).trim();
            const pieces: RedLetterComposedLine[] = [{ ...bodyLine, text: first }, mainReply];
            if (rest) pieces.push({ ...bodyLine, text: rest, reason: bodyLine.reason });
            orderedMain.splice(bIdx, 1, ...pieces);
        } else {
            orderedMain = [mainReply, ...orderedMain];
        }
    }
    const mainNoJoke = majorKey !== null && !!input.major && MAJOR_NO_JOKE.has(input.major.kind);
    const scrubbedMain = mainNoJoke ? scrubNoJoke(orderedMain) : orderedMain;
    const cappedMain = capEmojiLines(scrubbedMain.map((l) => ({ ...l, text: tidy(l.text) })), situation.seq);
    const text = cappedMain.map((l) => l.text).join('\n');
    return {
        personId: situation.personId,
        seq: situation.seq,
        mode: 'main',
        lines: cappedMain,
        text,
        usedEvents,
        segIds,
        choices: letter.choices.map((c) => ({ id: c.id, choiceZh: c.choiceZh, reactZh: c.reactZh })),
        trust,
        kinds: allowedRedLetterKinds(situation.playerAge, situation.personAge),
        recentRelaxed: 0,
        toneFallback: 0,
        attitude: level,
        attitudeReasons: input.attitude?.reasons ?? [],
        plan: level ? topicPlanFor(level) : null,
        postponed: false,
        majorKey,
        habitKind: null,
        mentioned: usedEvents.length > 0,
    };
}

// ───────── 六段拼信（第 7 封起） ─────────

interface Pick {
    slot: RedLetterComposedLine['slot'];
    seg: RedLetterSegmentEntry;
    reason: string;
    /** 「最近互動」句的綁定（只有 recent 段有） */
    ref?: RedLetterInteractionRef;
}

/** 最近互動固定句（總PM 裁定，不改字）；30 天內用「前些日子」，更久把「前些日子」換成「之前」 */
const RECENT_INTERACTION_LINES: Record<RedLetterInteractionKind, string> = {
    gift: '前些日子收到你的東西，我收著呢。',
    battle: '上回跟你一起出戰，路上的事我還記得。',
    work: '上回那件差事，多虧有你一起。',
    festival: '上回過節有你在，熱鬧多了。',
    practice: '前些日子你陪我練，我記著呢。',
    chat: '這一季常跟你聊。',
};
/** 聊天只到季：上一季（距今 90 天）的說法；更久不寫（沒有季以外的精準日期） */
const CHAT_LAST_SEASON_LINE = '上一季常跟你聊。';
/** 一季的天數（ATTITUDE_DAYS_PER_SEASON 同值；聊天句用它判斷這一季／上一季） */
const CHAT_SEASON_DAYS = 90;
/** 最近互動固定句的語氣（標準語氣 warm） */
const RECENT_LINE_TONE: RedLetterTone = 'warm';
/** 「前些日子」的界線（天） */
const RECENT_NEAR_DAYS = 30;

/** 最近互動句池：人物×態度×種類；沒有資料回空陣列。句子不含時間詞，「前些日子」「之前」不影響句意 */
export function recentVariantsOf(
    content: RedLetterContent,
    personId: string,
    level: RedLetterAttitudeLevel,
    kind: RedLetterInteractionKind,
): Array<{ id: string; text: string }> {
    const list = content.segments.recentLines?.[personId]?.[level]?.[kind] ?? [];
    // id 前綴用人物簡碼（hyy／ssx，與 seg.* 同規則，稽核 personaMismatch 會查）
    const short = personId === 'huang_yueying' ? 'hyy' : personId === 'sun_shangxiang' ? 'ssx' : personId;
    return list.map((text, i) => ({ id: `recent.${short}.${level}.${kind}.${i + 1}`, text }));
}

/** 最近互動固定句：冷淡不用；超過四季不用；沒有紀錄不用；沒有綁定（id／day）不用 */
export function recentInteractionLine(
    last: RedLetterLastInteraction | null | undefined,
): { text: string; near: boolean; ref: RedLetterInteractionRef } | null {
    if (!last || last.ago < 0 || last.ago > RED_LETTER_WINDOW_DAYS) return null;
    if (typeof last.id !== 'string' || last.id === '' || typeof last.day !== 'number') return null;
    const near = last.ago <= RECENT_NEAR_DAYS;
    const base = RECENT_INTERACTION_LINES[last.kind];
    if (!base) return null;
    let text = near ? base : base.split('前些日子').join('之前');
    if (last.kind === 'chat') {
        // 聊天只說「這一季」「上一季」：超過上一季不寫（回 null，不接句）
        if (last.ago === 0) text = base;
        else if (last.ago === CHAT_SEASON_DAYS) text = CHAT_LAST_SEASON_LINE;
        else return null;
    }
    return {
        text,
        near,
        ref: { id: last.id, kind: last.kind, day: last.day },
    };
}

/**
 * 稽核用：「最近互動」句的綁定檢查（claimUnbound 規則）。通過回 null，不通過回原因。
 * 規則：必須有 interactionRef；紀錄要存在（依 id）；種類要與句子種類相符；
 * 日期要與句子相符（ago = today − day，須在四季內；30 天內才可說「前些日子」，更久只能說「之前」）。
 * 非 recent 段不在此檢查範圍，回 null。
 */
export function checkRecentBinding(
    line: { slot: string; text: string; interactionRef?: RedLetterInteractionRef | null },
    interactions: readonly RedLetterInteraction[],
    today: number,
    variantTexts?: readonly string[],
): string | null {
    if (line.slot !== 'recent') return null;
    const ref = line.interactionRef;
    if (!ref) return '缺 interactionRef（沒有綁定就不得輸出）';
    const rec = interactions.find((it) => it.id === ref.id);
    if (!rec) return `紀錄不存在（id=${ref.id}）`;
    if (rec.kind !== ref.kind) return `種類不符（紀錄 ${rec.kind}，句子 ${ref.kind}）`;
    if (rec.day !== ref.day) return `日期不符（紀錄第 ${rec.day} 日，綁定第 ${ref.day} 日）`;
    const ago = today - ref.day;
    const expected = recentInteractionLine({ kind: ref.kind, ago, id: ref.id, day: ref.day });
    if (!expected) return `超過四季或日期無效（距今 ${ago} 天）`;
    if (!expected.near && line.text.indexOf('前些日子') >= 0) return `超過 30 天（${ago} 天）卻說「前些日子」`;
    if (variantTexts !== undefined) {
        if (variantTexts.indexOf(line.text) < 0) return `句子不在該人物×態度×種類的句池內（種類 ${ref.kind}）`;
        return null;
    }
    if (line.text.indexOf(expected.text) < 0) return `句子與日期不符（應為「${expected.text}」）`;
    return null;
}

type ComposeStep = RedLetterSlot | 'major' | 'recent';

function composeSixSegments(input: RedLetterComposeInput): RedLetterComposeResult {
    const { content, situation, history, recent, rng } = input;
    const people = content.segments.people[situation.personId];
    if (!people) throw new Error(`red-letter: no segment pool for ${situation.personId}`);

    const attLevel = input.attitude?.level ?? null;
    const plan = input.attitude ? topicPlanFor(input.attitude.level) : null;
    const extras = content.segments.extras?.[situation.personId] ?? { major: [], habit: [] };
    const trust = computeRedLetterTrust(situation.trust, history, content);
    const prev = previousAnswer(history, situation.seq);
    const prevLine = reactLineFor(content, situation.personId, prev);
    const noPrev = content.segments.noPrevLine[situation.personId] ?? '';
    const recentIds = new Set<string>();
    for (const group of recent.slice(-RECENT_WINDOW)) for (const id of group) recentIds.add(id);
    const eventTone = (k: RedLetterEventKind): RedLetterTone => content.segments.events[k].tone;
    const tenderMin = content.segments.trust.tenderMin;
    const forbid = forbiddenTopics(input);
    const topicBlocked = (text: string): boolean => topicsOfText(text).some((t) => forbid.has(t));
    // 喪事、敗仗、失城那封：只留大事→（不同類的）往事→安靜收尾；不接回應（不寫日常回法）
    const major0 = plan ? (input.major ?? null) : null;
    const quietLetter = plan !== null && major0 !== null && MAJOR_NO_JOKE.has(major0.kind);
    const mustReply = !!prevLine && attLevel !== 'cold' && !quietLetter;
    // 7 天內有互動：不用久未聯絡句
    const withinSevenDays = input.lastInteraction != null && input.lastInteraction.ago <= 7;

    // 往事：舊行為有勾才以 60% 機率提；態度第二版有勾就必提（近四季有互動要提到）
    // 往事：同一件最多提 MEMORY_MAX_LETTERS 封；冷淡只挑有冷淡往事段的
    const coldMemoryOk = (k: RedLetterEventKind): boolean =>
        people.memory.some((s) => s.attitude === 'cold' && s.event === k && isLive(s));
    let memEvents = situation.events.filter((k) =>
        memoryCountOf(history, k) < MEMORY_MAX_LETTERS && !forbid.has(`ev:${k}`) && !topicsOfEvent(content, k).some((t) => forbid.has(t))
        && !(major0 && isSameClassAsMajor(major0.kind, k))
        && (!(plan && attLevel === 'cold') || coldMemoryOk(k)));
    // 冷淡：造成冷淡的那件事（冷落／吵架）優先提
    if (plan && attLevel === 'cold' && memEvents.some((k) => k === 'neglect' || k === 'quarrel')) {
        memEvents = memEvents.filter((k) => k === 'neglect' || k === 'quarrel');
    }
    let memoryEvent: RedLetterEventKind | null = null;
    if (memEvents.length > 0) {
        const roll = plan ? true : rng() < EVENT_PICK_CHANCE;
        if (roll) memoryEvent = pick(memEvents, rng);
    }
    // 重大事件（態度第二版；沒有 pendingMajor 就不提）與習慣（僅非冷淡）
    const major = major0;
    // 「當季有大事」只看 90 天內（noWhenMajor 段據此判斷）
    const seasonalMajor = major && (major.ageDays ?? 0) <= MAJOR_THIS_SEASON_DAYS ? major : null;
    const recentLine = plan && attLevel !== 'cold' ? recentInteractionLine(input.lastInteraction) : null;

    let steps: ComposeStep[];
    if (plan && attLevel === 'cold') {
        // 冷淡：只講自己的事、不提問、不回法；至少兩句（一句疏遠的開頭、一句自己有興趣的事）
        // 有往事（吵架、冷落）時，第二句就是往事段，讓冷淡信提到造成冷淡的那件事；沒有才講自己的近況
        // 總PM 12/29 ②：冷落或吵架的往事那句不可省；有大事時大事當開頭（不另寫開場），先省的是日常與問句
        if (major && (memoryEvent === 'neglect' || memoryEvent === 'quarrel')) steps = ['major', 'memory'];
        else steps = ['open', major ? 'major' : (memoryEvent ? 'memory' : 'status')];
    } else if (plan) {
        // 往事段排在最近互動句之前：段數上限只擋可選段，先排往事才不會被最近互動句擠掉（送禮、打仗、過節要進信）
        // 大事有就當開頭（major 排最前，open 略過）；沒有大事才用一般開場
        steps = [...(major ? (['major'] as const) : []), 'open', 'status',
            'memory', ...(recentLine ? (['recent'] as const) : []), 'reply', 'question', 'close'];
    } else {
        steps = [...SLOT_ORDER];
    }
    // 回法放信首（輸出順序），語氣鏈也照輸出順序算：先挑回法，之後各段才接得上（audit toneConflict）
    if (mustReply && steps.indexOf('reply') >= 0) steps = placeReplyAfterOpen(steps);

    // 喪事、敗仗：大事段放最前面；之後的句子只能是安靜、陪伴的句子；不接最近互動句（多半是玩樂的往事）
    // 喪事、敗仗、失城：只留大事→相關往事（不同類，見 memEvents）→安靜收尾；日常段（開場、近況、回應、提問）一律不放
    if (quietLetter) steps = ['major', 'memory', 'close'];
    // 近況段可省：有最近互動句就不必另有近況（總PM 12/29 裁定②：近況或最近互動至少一個）
    const statusOptional = recentLine !== null && !quietLetter;
    if (quietLetter && steps.indexOf('major') > 0) steps = ['major', ...steps.filter((x) => x !== 'major')];

    const picks: Pick[] = [];
    let memoryDropped = false;
    let majorPicked: RedLetterPendingMajor | null = null;
    let recentPicked = false;
    let toneFallback = 0;
    let prevTone: RedLetterTone | null = null;
    const cap = plan ? plan.maxParagraphs : 4;
    const hasClose = steps.indexOf('close') >= 0;

    for (const step of steps) {
        if (quietLetter && step === 'memory' && memoryEvent === null) continue;
        if (step === 'major') {
            // 佔位句不進信；近 RECENT_WINDOW 封內用過的不重挑（無新句就略過，不回頭重複）
            // 親近：近期用過的句先剔除再依 closeTierFirst 取層，避免自己的池全被擋時跳過 warm／friendly 而直接退通用句
            const majorPool = attLevel === 'close' ? extras.major.filter((s) => !recentIds.has(s.id)) : extras.major;
            const cands = majorCandidates(majorPool, major!.kind, attLevel);
            const fresh = cands.filter((s) => s.id.startsWith('major.generic.') || !recentIds.has(s.id));
            // 專屬句近期都用過：改用通用事實句（第 8 點），大事不漏提
            if (fresh.length === 0) {
                const generic = majorCandidates([], major!.kind, attLevel);
                fresh.push(...generic.filter((s) => !recentIds.has(s.id)));
            }
            if (fresh.length > 0) {
                const seg = pick(fresh, rng);
                picks.push({ slot: 'major', seg, reason: `重大事件=${major!.kind}（發生於第 ${major!.day} 日，未提過；四季內優先）` });
                majorPicked = major;
            }
            continue;
        }
        if (step === 'recent') {
            // 最近互動句不進語氣鏈（audit 也不計）；近 RECENT_WINDOW 封內用過就不重放；喪事、敗仗那封不寫
            if (quietLetter) continue;
            const kind = input.lastInteraction!.kind;
            // 往事段已講過同一種互動（同一件事）就不再用最近互動句，避免一封信講兩次同一件事
            if (memoryEvent === kind && picks.some((p) => p.slot === 'memory')) continue;
            const variants = recentVariantsOf(content, situation.personId, attLevel!, kind);
            const reasonText = `最近互動=${kind}（${recentLine!.near ? '30 天內' : '30 天以上、四季內'}）`;
            if (variants.length > 0) {
                const fresh = variants.filter((v) => !recentIds.has(v.id));
                if (fresh.length > 0) {
                    const v = pick(fresh, rng);
                    const seg: RedLetterSegmentEntry = { id: v.id, tone: RECENT_LINE_TONE, text: v.text };
                    picks.push({ slot: 'recent', seg, ref: recentLine!.ref, reason: reasonText });
                    recentPicked = true;
                }
            } else {
                const id = `recent.${kind}.${recentLine!.near ? 'near' : 'far'}`;
                if (!recentIds.has(id)) {
                    const seg: RedLetterSegmentEntry = { id, tone: RECENT_LINE_TONE, text: recentLine!.text };
                    picks.push({ slot: 'recent', seg, ref: recentLine!.ref, reason: reasonText });
                    recentPicked = true;
                }
            }
            continue;
        }

        const slot = step;
        // 大事已當開頭：略過開場段（總PM 12/29 裁定①）
        if (slot === 'open' && majorPicked !== null) continue;
        const pool = (people[slot] ?? []).filter(isLive);
        const optional = OPTIONAL_SLOTS.indexOf(slot) >= 0 || (slot === 'status' && statusOptional);
        // 舊行為：提問段在前四段已有時省略（網頁舊版）
        if (!plan && slot === 'question' && picks.length >= 4) continue;
        // 態度第二版：提問依態度機率；段數上限（保留一格給結尾）
        // 喪事、敗仗那封不提問（只講陪伴，不追問近況）
        if (plan && slot === 'question' && (quietLetter || !plan.allowQuestion || rng() >= plan.questionChance)) continue;
        const plainCount = picks.filter((p) => p.slot !== 'major' && p.slot !== 'recent').length;
        if (plan && optional && !(slot === 'reply' && mustReply) && plainCount >= cap - (hasClose ? 1 : 0)) continue;
        // 段數上限（非冷淡、非喪事日常信）：可選段要留得下後面必有的段（開頭已在、近況、結尾、大事、最近互動），否則不放，避免事後拿掉段讓語氣鏈對不上
        // 總PM 12/29 裁定「最多 5 段」：回法一定要有（裁定③），回法池沒挑到時稍後會補中性回法，這裡先替它留一格
        if (attLevel !== 'cold' && !quietLetter && optional && !(slot === 'reply' && mustReply)) {
            const idx = steps.indexOf(step);
            const laterFixed = steps.slice(idx + 1).filter((x) => (x === 'status' && !statusOptional) || x === 'close' || x === 'major' || x === 'recent').length;
            const replyAt0 = steps.indexOf('reply');
            const bareReply = mustReply && replyAt0 >= 0 && replyAt0 < idx && !picks.some((p) => p.slot === 'reply') ? 1 : 0;
            if (picks.length + 1 + laterFixed + bareReply > DAILY_MAX_LINES) continue;
        }

        const needsOk = (s: RedLetterSegmentEntry): boolean => {
            if (slot === 'memory') {
                return memoryEvent ? s.needs === 'event' && (!s.event || s.event === memoryEvent) : s.needs === 'none';
            }
            // 回法反應句用完（prevLine 為空字串）時回應句不會輸出，也不可佔語氣鏈（否則下一段接的是看不見的語氣）
            if (slot === 'reply') return prevLine ? s.needs === 'prev' : false;
            return true;
        };
        // 態度段：冷淡只用 cold 段；其餘態度可用無標籤段與同態度段；舊行為不用任何態度段
        const attOk = (s: RedLetterSegmentEntry): boolean => {
            if (!plan) return !s.attitude;
            if (attLevel === 'cold') return s.attitude === 'cold';
            // 熱絡句只給友好與親近；普通不用
            if (isHotText(s.text) && attLevel !== 'friendly' && attLevel !== 'close') return false;
            return !s.attitude || s.attitude === attLevel || s.attitude === 'any' || (s.attitude === 'friendly' && attLevel === 'close');
        };
        // 季節與信任區間（網頁日常段落才有；舊資料沒有這兩欄就不限）
        const seasonOk = (s: RedLetterSegmentEntry): boolean => !s.season || s.season === 'any' || s.season === situation.season;
        const trustOk = (s: RedLetterSegmentEntry): boolean => !s.trustRange || (trust >= s.trustRange[0] && trust <= s.trustRange[1]);
        const toneOkHere = (s: RedLetterSegmentEntry): boolean => {
            if (prevTone === null) return true;
            return canFollowTone(content, prevTone, s);
        };
        // 同一人最近 RECENT_WINDOW 封內不重複用同一段（硬規則，不放寬）
        const baseOk = (s: RedLetterSegmentEntry): boolean => {
            if (!attOk(s)) return false;
            if (!needsOk(s) || !seasonOk(s) || !trustOk(s)) return false;
            if (s.noWhenMajor && seasonalMajor) return false;
            if (isRomanceLine(s.text) && !ROMANCE_LINES_ENABLED) return false;
            if (isIntimateLine(s.text, attLevel)) return false;
            if (quietLetter && !quietOkForNoJoke(s)) return false;
            if (withinSevenDays && STALE_CONTACT_RE.test(s.text)) return false;
            if (moodConflict(s.text, situation.mood)) return false;
            if (!moodNeutralOk(s, situation.mood)) return false;
            if (recentIds.has(s.id)) return false;
            if (topicBlocked(s.text)) return false;
            if (s.tone === 'tender' && trust < tenderMin) return false;
            if (hasWrongSeasonWord(s.text, situation.season, content.segments.seasonWords)) return false;
            if (situation.mood === 'low' && s.tone === 'lively') return false;
            if (slot === 'memory' && memoryEvent && !s.canFollowTones && !toneOk(content, s.tone, eventTone(memoryEvent))) return false;
            if (!toneOkHere(s)) return false;
            return true;
        };

        // 回法在信首：信首之後的開頭段要接得上回法的語氣，否則這句回法不放（避免整封拼不出開頭）
        // 與開頭段的 baseOk 同條件（態度、季節、信任、近用、話題、語氣），只差語氣鏈接的是回法語氣
        const openAfter = (tone: RedLetterTone): boolean => people.open.some((o) => isLive(o) && attOk(o) && seasonOk(o) && trustOk(o)
            && !(o.noWhenMajor && seasonalMajor) && !(isRomanceLine(o.text) && !ROMANCE_LINES_ENABLED) && !isIntimateLine(o.text, attLevel) && !(quietLetter && !quietOkForNoJoke(o)) && !(withinSevenDays && STALE_CONTACT_RE.test(o.text)) && !moodConflict(o.text, situation.mood) && !recentIds.has(o.id) && !topicBlocked(o.text) && !(o.tone === 'tender' && trust < tenderMin)
            && !hasWrongSeasonWord(o.text, situation.season, content.segments.seasonWords)
            && !(situation.mood === 'low' && o.tone === 'lively')
            && moodNeutralOk(o, situation.mood)
            && canFollowTone(content, tone, o));
        let cands = pool.filter(baseOk);
        if (slot === 'reply' && picks.length === 0) cands = cands.filter((s) => openAfter(s.tone));
        if (slot === 'memory' && memoryEvent !== null && cands.length === 0) {
            // 這件往事沒段可用：先試同封其他還沒提滿的往事，都不行才不提
            for (const k of memEvents) {
                if (k === memoryEvent) continue;
                const keep: RedLetterEventKind | null = memoryEvent;
                memoryEvent = k;
                cands = pool.filter(baseOk);
                if (cands.length > 0) break;
                memoryEvent = keep;
            }
        }
        if (slot === 'memory' && memoryEvent !== null && cands.length === 0) {
            // 這段已無可用段：本封改不提往事
            memoryDropped = true;
            memoryEvent = null;
            cands = pool.filter(baseOk);
        }
        if (cands.length === 0) {
            // 條件不成立或池子不夠：這段省略，不留空段；回法池不合（含語氣不接）時省略，由下方「接上一封的回法」補中性回法，不丟回應（總PM 12/29 裁定③）
            if (optional) continue;
            // 必有段（開頭、近況、結尾）池子不夠：不硬拼
            throw new Error(`red-letter: empty slot ${situation.personId}/${slot}`);
        }

        // 親近：先取自己的池，沒有才退 warm（無標籤）、再退 friendly（順序見 closeTierFirst）
        if (plan && attLevel === 'close') {
            const tiered = closeTierFirst(cands);
            if (tiered.length > 0) cands = tiered;
        }
        const seg = pick(cands, rng);
        let reason: string;
        if (slot === 'memory') {
            reason = memoryEvent ? `往事=${memoryEvent}（已勾；語氣 ${seg.tone} 與往事語氣相合）` : '沒提往事（未勾或沒擲中）';
        } else if (slot === 'reply') {
            reason = '接上一封的回法';
        } else {
            reason = `語氣 ${seg.tone}${prevTone ? `，與前段 ${prevTone} 相合` : ''}`;
        }
        if (memoryDropped && slot === 'memory') reason = '往事段已用完或語氣不合，本封改不提往事';
        picks.push({ slot, seg, reason });
        prevTone = seg.tone;
    }

    if (plan && attLevel !== 'cold' && !quietLetter && !picks.some((p) => p.slot === 'status' || p.slot === 'recent')) throw new Error(`red-letter: empty slot ${situation.personId}/status`);
    // 問題段若自帶回法（網頁日常段落），回法以它為準；否則用人物的通用回法
    // 沒提問：回法對應她的近況（statusChoices），不用通用的提問回法
    const questionPick = picks.find((p) => p.slot === 'question');
    const statusChoices = content.segments.statusChoices?.[situation.personId] ?? [];
    const coldChoices = plan && attLevel === 'cold' ? content.segments.coldChoices?.[situation.personId] ?? [] : [];
    const choices = coldChoices.length > 0 ? coldChoices
        : questionPick
        ? questionPick.seg.choices
            ?? content.segments.genericChoices[situation.personId]
            ?? people.question.find((s) => s.choices)?.choices
            ?? []
        : statusChoices.length > 0 ? statusChoices : (content.segments.genericChoices[situation.personId] ?? []);

    // 接上一封的回法：一定放在信首；池子用完就只放回法句本身
    if (mustReply && !picks.some((p) => p.slot === 'reply')) {
        const oAt0 = picks.findIndex((p) => p.slot === 'open' || p.slot === 'major');
        picks.splice(oAt0 + 1, 0, { slot: 'reply', seg: { id: `reply.bare.${situation.personId === 'huang_yueying' ? 'hyy' : 'ssx'}.${situation.seq}`, tone: 'calm', text: '{prevReplyLine}' }, reason: '接上一封的回法（回應句池用完，只放回法）' });
    }
    const oAt = picks.findIndex((p) => p.slot === 'open' || p.slot === 'major');
    const replyAt = picks.findIndex((p) => p.slot === 'reply');
    if (mustReply && replyAt > oAt + 1) picks.splice(oAt + 1, 0, ...picks.splice(replyAt, 1));
    const topicText = choiceTextFor(content, situation.personId, prev);
    const usedEvents: RedLetterEventKind[] = memoryEvent ? [memoryEvent] : [];
    const noJoke = majorPicked !== null && MAJOR_NO_JOKE.has(majorPicked.kind);
    const keptPicks = noJoke ? picks.filter((p) => p.slot === 'major' || (p.seg.tone !== 'lively' && p.seg.tone !== 'dry')) : picks;
    const lines: RedLetterComposedLine[] = keptPicks.map((p) => {
        let text = p.seg.text;
        if (text.includes('{seasonWord}')) text = text.split('{seasonWord}').join(content.segments.seasonWords[situation.season]);
        if (memoryEvent) {
            const fill = content.segments.events[memoryEvent].fill;
            for (const ph of ['{lastWork}', '{lastGift}', '{lastBattle}', '{lastFestival}']) text = text.split(ph).join(fill);
            if (text.includes('{memoryLabel}')) text = text.split('{memoryLabel}').join(content.segments.events[memoryEvent].label);
        }
        // 回應句：只留一句，點出上次選的話題（總PM：reply 每封一句）
        if (p.slot === 'reply') {
            return { slot: p.slot, segId: p.seg.id, text: replyOneLine(prevLine ?? '', topicText), reason: p.reason };
        }
        // 回應句用完（prevLine 為空字串）：含佔位的句子整句省略，整段變空就不放
        text = prevLine === '' ? dropSentencesWith(text, '{prevReplyLine}') : fillPrev(text, prevLine ?? noPrev);
        return { slot: p.slot, segId: p.seg.id, text, reason: p.reason, ...(p.ref ? { interactionRef: p.ref } : {}) };
    });

    const scrubbedLines = noJoke ? scrubNoJoke(lines) : lines;
    const cappedLines = capEmojiLines(scrubbedLines.filter((l) => l.text.trim() !== '').map((l) => ({ ...l, text: tidy(l.text) })), situation.seq);
    return {
        personId: situation.personId,
        seq: situation.seq,
        mode: 'composed',
        lines: cappedLines,
        text: cappedLines.map((l) => l.text).join('\n'),
        usedEvents,
        segIds: picks.map((p) => p.seg.id),
        choices,
        trust,
        kinds: allowedRedLetterKinds(situation.playerAge, situation.personAge),
        recentRelaxed: 0,
        toneFallback,
        attitude: attLevel,
        attitudeReasons: input.attitude?.reasons ?? [],
        plan,
        postponed: false,
        majorKey: majorPicked ? majorPicked.key : null,
        habitKind: null,
        mentioned: memoryEvent !== null || majorPicked !== null || recentPicked,
    };
}

// ───────── 短箋（獨立類型；不是拼信，不走六段） ─────────

/** 短箋句：恰好一個句末標點、句末為「。」或「！」、無問號、無任何 {代號}（含表情）、無佔位 */
export function isSingleNoteSentence(text: string): boolean {
    const marks = text.match(/[。！？]/g) ?? [];
    return marks.length === 1 && /[。！]$/.test(text.trim()) && text.indexOf('？') < 0 && !/\{[^}]*\}/.test(text) && text.indexOf('待 Antigravity 補') < 0;
}

/** 短箋態度：冷淡只用 cold；其餘態度用同態度句或無標籤句（與拼信 attOk 同規則，不退到別的態度） */
function noteAttOk(s: RedLetterSegmentEntry, level: RedLetterAttitudeLevel): boolean {
    if (level === 'cold') return s.attitude === 'cold';
    return !s.attitude || s.attitude === 'any' || s.attitude === level;
}

interface NotePick {
    slot: 'major' | 'recent' | 'status' | 'close';
    id: string;
    text: string;
    reason: string;
    ref?: RedLetterInteractionRef;
}

/**
 * 短箋：固定兩句（不開場、不問句、不回法）。
 * 第一句：大事句（有待提大事就必寫，沒有專屬句用通用事實句）；沒有大事則最近互動句；再沒有則近況句。
 * 第二句：同態度的收尾句（people.close 中 attitude 與本封態度相同者）。
 * 呼叫端須先有 attitude；沒有態度丟錯（短箋只跟態度第二版走）。
 */
export function composeShortNote(input: RedLetterComposeInput): RedLetterComposeResult {
    const { content, situation, recent, rng } = input;
    const att = input.attitude;
    if (!att) throw new Error('red-letter: 短箋需要態度');
    const level = att.level;
    const pid = situation.personId;
    const people = content.segments.people[pid];
    if (!people) throw new Error(`red-letter: no segment pool for ${pid}`);
    const extras = content.segments.extras?.[pid] ?? { major: [], habit: [] };
    const trust = computeRedLetterTrust(situation.trust, input.history, content);
    const major = input.major ?? null;
    const seasonalMajor = major && (major.ageDays ?? 0) <= MAJOR_THIS_SEASON_DAYS ? major : null;
    const quiet = major !== null && MAJOR_NO_JOKE.has(major.kind);
    const recentIds = new Set<string>();
    for (const group of recent.slice(-RECENT_WINDOW)) for (const id of group) recentIds.add(id);
    const forbid = forbiddenTopics(input);
    const renderSeason = (t: string): string => t.split('{seasonWord}').join(content.segments.seasonWords[situation.season] ?? '');
    // 短箋句：代入季節詞、拿掉表情代號、只取第一句（一句的句子原樣；多句的取首句）
    const clean = (t: string): string => firstSentence(renderSeason(t).replace(EMO_TOKEN_RE, ''));
    const fits = (s: RedLetterSegmentEntry): boolean => {
        if (!isLive(s) || !isSingleNoteSentence(clean(s.text))) return false;
        if (recentIds.has(s.id) || !noteAttOk(s, level)) return false;
        if (isHotText(s.text) && level !== 'friendly' && level !== 'close') return false;
        if (isRomanceLine(s.text) && !ROMANCE_LINES_ENABLED) return false;
        if (isIntimateLine(s.text, level)) return false;
        if (s.season && s.season !== 'any' && s.season !== situation.season) return false;
        if (s.trustRange && (trust < s.trustRange[0] || trust > s.trustRange[1])) return false;
        if (s.tone === 'tender' && trust < content.segments.trust.tenderMin) return false;
        if (s.noWhenMajor && seasonalMajor) return false;
        if (quiet && !quietOkForNoJoke(s)) return false;
        if (moodConflict(s.text, situation.mood) || !moodNeutralOk(s, situation.mood)) return false;
        if (situation.mood === 'low' && s.tone === 'lively') return false;
        if (hasWrongSeasonWord(s.text, situation.season, content.segments.seasonWords)) return false;
        if (topicsOfText(s.text).some((t) => forbid.has(t))) return false;
        return true;
    };

    // 第一句：大事 → 最近互動 → 近況
    let first: NotePick | null = null;
    const recentLine = level !== 'cold' ? recentInteractionLine(input.lastInteraction) : null;
    if (major) {
        const own = extras.major.filter((s) => s.major === major.kind && fits(s));
        const generic: RedLetterSegmentEntry = { id: `major.generic.${major.kind}`, tone: 'calm', text: GENERIC_MAJOR_LINES[major.kind], major: major.kind };
        const seg = own.length > 0 ? pick(own, rng) : generic;
        first = { slot: 'major', id: seg.id, text: clean(seg.text), reason: `重大事件=${major.kind}（發生於第 ${major.day} 日；短箋第一句必寫）` };
    } else if (recentLine) {
        const kind = input.lastInteraction!.kind;
        const reasonText = `最近互動=${kind}（${recentLine.near ? '30 天內' : '30 天以上、四季內'}；短箋第一句）`;
        const pool = recentVariantsOf(content, pid, level, kind);
        if (pool.length === 0) {
            // 沒有句池：用固定句（與拼信同一條退路）
            const id = `recent.${kind}.${recentLine.near ? 'near' : 'far'}`;
            if (!recentIds.has(id)) first = { slot: 'recent', id, text: recentLine.text, reason: reasonText, ref: recentLine.ref };
        } else {
            // 句池有句但近 8 封都用過：不重複，本封改近況句（不退固定句，免得稽核綁定對不上）
            const fresh = pool.filter((v) => !recentIds.has(v.id) && isSingleNoteSentence(v.text));
            if (fresh.length > 0) {
                const v = pick(fresh, rng);
                first = { slot: 'recent', id: v.id, text: v.text, reason: reasonText, ref: recentLine.ref };
            }
        }
    }
    if (!first) {
        const cands = people.status.filter(fits);
        if (cands.length === 0) throw new Error(`red-letter: empty note slot ${pid}/status`);
        const seg = pick(cands, rng);
        first = { slot: 'status', id: seg.id, text: clean(seg.text), reason: '近況（沒有大事、沒有最近互動；短箋第一句）' };
    }

    // 第二句：同態度收尾（attitude 必須與本封態度完全相同）
    const closes = people.close.filter((s) => s.attitude === level && fits(s));
    if (closes.length === 0) throw new Error(`red-letter: empty note slot ${pid}/close`);
    const closeSeg = pick(closes, rng);
    const second: NotePick = { slot: 'close', id: closeSeg.id, text: clean(closeSeg.text), reason: `同態度收尾（${level}）` };

    const lines: RedLetterComposedLine[] = [first, second].map((p) => ({
        slot: p.slot,
        segId: p.id,
        text: p.text,
        reason: p.reason,
        ...(p.ref ? { interactionRef: p.ref } : {}),
    }));
    return {
        personId: pid,
        seq: situation.seq,
        mode: 'note',
        lines,
        text: lines.map((l) => l.text).join('\n'),
        usedEvents: [],
        segIds: lines.map((l) => l.segId),
        choices: [],
        trust,
        kinds: allowedRedLetterKinds(situation.playerAge, situation.personAge),
        recentRelaxed: 0,
        toneFallback: 0,
        attitude: level,
        attitudeReasons: att.reasons,
        plan: topicPlanFor(level),
        postponed: false,
        majorKey: major ? major.key : null,
        habitKind: null,
        mentioned: first.slot === 'major' || first.slot === 'recent',
    };
}

/**
 * 正常信拼不出來（必有段池不夠等）才改寫短箋；拼得出來一律寫正常信。
 * 短箋只需態度（沒有態度就照常丟錯）。超過 5% 代表缺句，要補句，不是拿來分配。
 */
export function composeLetterWithNoteFallback(input: RedLetterComposeInput): RedLetterComposeResult {
    const safe = guardMajor(input);
    try {
        return composeRedLetter(safe);
    } catch (e) {
        if (!safe.attitude) throw e;
        return composeShortNote(safe);
    }
}

/**
 * 防呆（總PM 第 7 點）：
 * - 成婚的對象就是寫信人自己：不提「聽說你成親啦」，這件大事不寄進信（視為沒有大事）。
 * - 過世的人不可寄信：寫信人＝喪事的當事人時，本封不寄（回 postponed，序號不推進）。
 */
export function guardMajor(input: RedLetterComposeInput): RedLetterComposeInput {
    const m = input.major;
    if (!m || m.subjectId === undefined || m.subjectId !== input.situation.personId) return input;
    if (m.kind === 'wedding') return { ...input, major: null };
    return input;
}
export function isSenderDeceased(input: RedLetterComposeInput): boolean {
    const m = input.major;
    return !!m && m.kind === 'funeral' && m.subjectId !== undefined && m.subjectId === input.situation.personId;
}

// ───────── 入口 ─────────

/** 拼一封信：第 1～6 封主線，7 起六段拼湊 */
export function composeRedLetter(input0: RedLetterComposeInput): RedLetterComposeResult {
    // 過世的人不可寄信：不產生信文（postponed，序號不推進）
    if (isSenderDeceased(input0)) return postponedMainLine(input0);
    const input = guardMajor(input0);
    const mode = input.mode ?? (input.situation.seq <= RED_LETTER_COMPOSE_MAIN_LINE_MAX ? 'main' : 'composed');
    if (mode === 'main') return composeMainLine(input);
    return composeSixSegments(input);
}

/** 交情是否達寄信門檻（沿用 A 段 RED_LETTER_MIN_BOND，供 UI 顯示用） */
export function bondAllowsLetter(friendship: number): boolean {
    return friendship >= RED_LETTER_MIN_BOND;
}
