/**
 * BeautyContestPrizes — 美女大會獎品與賽程資料的轉接讀取層（純邏輯，不依賴 cc，不做畫面）
 *
 * 資料來源：assets/resources/data/beauty-contest-prizes.json（PROG-2-12115，暫定數值）
 * 規格：docs/遊戲規格文件/系統規格書/美女大會比賽規則規格書.md（doc_spec_1598）
 *
 * 本檔只負責「讀取、驗證、查詢」，不改 BeautyContest.ts 的計分與獎勵流程。
 * loader 接受 unknown，形狀不對就丟錯，讓壞資料在開發期就被發現。
 */
import prizesJson from '../../../resources/data/beauty-contest-prizes.json';

export type PrizeLang = 'zh-TW' | 'zh-CN' | 'en' | 'ja';
export const PRIZE_LANGS: readonly PrizeLang[] = Object.freeze(['zh-TW', 'zh-CN', 'en', 'ja']);

export type LocalizedText = Readonly<Record<PrizeLang, string>>;

export interface StageSpec {
    readonly id: string;
    readonly name: LocalizedText;
    readonly entrants?: number;
    readonly advance?: number;
    readonly maxSlots?: number;
    readonly minPopularity?: number;
    readonly topRanks?: number;
    readonly rule: string;
}

export interface ScoringComponent {
    readonly id: string;
    readonly weight: number;
    readonly label: LocalizedText;
    readonly basedOn?: readonly string[];
    readonly basedOnWeights?: readonly number[];
}

export interface PrizeRow {
    readonly label: LocalizedText;
    readonly silver: number;
    readonly affinity: number;
    readonly titleKey: string;
    readonly title: LocalizedText;
    readonly itemId: string | null;
    readonly itemIdProvisional: boolean;
}

export interface RankPrize extends PrizeRow {
    readonly rank: number;
}

export interface TopEightPrize extends PrizeRow {
    readonly rankRange: readonly [number, number];
}

export interface BeautyContestPrizes {
    readonly version: number;
    readonly stages: readonly StageSpec[];
    readonly sixteenGuarantee: { readonly minCommoners: number; readonly rule: string };
    readonly scoring: {
        readonly components: readonly ScoringComponent[];
        readonly tieBreak: readonly string[];
    };
    readonly prizes: {
        readonly ranks: readonly RankPrize[];
        readonly rankFourToEight: TopEightPrize;
        readonly outsideTop8: null;
    };
    readonly crowdCheers: Readonly<Record<PrizeLang, readonly string[]>>;
}

// ────────────────────────────────────────────────────────────
//  驗證工具（只檢查結構與關鍵數值，不替資料補值）
// ────────────────────────────────────────────────────────────

type Obj = Record<string, unknown>;

function fail(path: string, why: string): never {
    throw new Error(`[BeautyContestPrizes] ${path}: ${why}`);
}

function asObj(v: unknown, path: string): Obj {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) fail(path, '應為物件');
    return v as Obj;
}

function asArr(v: unknown, path: string): unknown[] {
    if (!Array.isArray(v)) fail(path, '應為陣列');
    return v as unknown[];
}

function asStr(v: unknown, path: string): string {
    if (typeof v !== 'string') fail(path, '應為字串');
    return v as string;
}

function asNum(v: unknown, path: string): number {
    if (typeof v !== 'number' || !Number.isFinite(v)) fail(path, '應為有限數字');
    return v as number;
}

function asLocalized(v: unknown, path: string): LocalizedText {
    const o = asObj(v, path);
    const out: Partial<Record<PrizeLang, string>> = {};
    for (const lang of PRIZE_LANGS) {
        out[lang] = asStr(o[lang], `${path}.${lang}`);
    }
    return out as LocalizedText;
}

function asOptionalNum(v: unknown, path: string): number | undefined {
    return v === undefined ? undefined : asNum(v, path);
}

function parseStage(v: unknown, path: string): StageSpec {
    const o = asObj(v, path);
    return {
        id: asStr(o.id, `${path}.id`),
        name: asLocalized(o.name, `${path}.name`),
        entrants: asOptionalNum(o.entrants, `${path}.entrants`),
        advance: asOptionalNum(o.advance, `${path}.advance`),
        maxSlots: asOptionalNum(o.maxSlots, `${path}.maxSlots`),
        minPopularity: asOptionalNum(o.minPopularity, `${path}.minPopularity`),
        topRanks: asOptionalNum(o.topRanks, `${path}.topRanks`),
        rule: asStr(o.rule, `${path}.rule`),
    };
}

function parseComponent(v: unknown, path: string): ScoringComponent {
    const o = asObj(v, path);
    const basedOn = o.basedOn === undefined ? undefined : asArr(o.basedOn, `${path}.basedOn`).map((x, i) => asStr(x, `${path}.basedOn[${i}]`));
    const basedOnWeights = o.basedOnWeights === undefined
        ? undefined
        : asArr(o.basedOnWeights, `${path}.basedOnWeights`).map((x, i) => asNum(x, `${path}.basedOnWeights[${i}]`));
    return {
        id: asStr(o.id, `${path}.id`),
        weight: asNum(o.weight, `${path}.weight`),
        label: asLocalized(o.label, `${path}.label`),
        basedOn,
        basedOnWeights,
    };
}

function parsePrizeRow(o: Obj, path: string): PrizeRow {
    const itemId = o.itemId === null ? null : asStr(o.itemId, `${path}.itemId`);
    if (typeof o.itemIdProvisional !== 'boolean') fail(`${path}.itemIdProvisional`, '應為布林值');
    return {
        label: asLocalized(o.label, `${path}.label`),
        silver: asNum(o.silver, `${path}.silver`),
        affinity: asNum(o.affinity, `${path}.affinity`),
        titleKey: asStr(o.titleKey, `${path}.titleKey`),
        title: asLocalized(o.title, `${path}.title`),
        itemId,
        itemIdProvisional: o.itemIdProvisional as boolean,
    };
}

function parseCheers(v: unknown, path: string): Record<PrizeLang, readonly string[]> {
    const o = asObj(v, path);
    const out: Partial<Record<PrizeLang, readonly string[]>> = {};
    for (const lang of PRIZE_LANGS) {
        const list = asArr(o[lang], `${path}.${lang}`).map((x, i) => asStr(x, `${path}.${lang}[${i}]`));
        if (list.length === 0) fail(`${path}.${lang}`, '歡呼語不可為空');
        out[lang] = list;
    }
    return out as Record<PrizeLang, readonly string[]>;
}

/**
 * 解析並驗證獎品資料。形狀不對或關鍵數值缺漏時丟錯。
 * 驗證項目：版本號、賽程非空、評分權重合計為 1、名次 1～3 必須各有一筆、四語系齊全。
 */
export function loadBeautyContestPrizes(raw: unknown): BeautyContestPrizes {
    const root = asObj(raw, 'root');
    const version = asNum(root.version, 'version');

    const stages = asArr(root.stages, 'stages').map((s, i) => parseStage(s, `stages[${i}]`));
    if (stages.length === 0) fail('stages', '賽程不可為空');

    const sg = asObj(root.sixteenGuarantee, 'sixteenGuarantee');
    const sixteenGuarantee = {
        minCommoners: asNum(sg.minCommoners, 'sixteenGuarantee.minCommoners'),
        rule: asStr(sg.rule, 'sixteenGuarantee.rule'),
    };

    const sc = asObj(root.scoring, 'scoring');
    const components = asArr(sc.components, 'scoring.components').map((c, i) => parseComponent(c, `scoring.components[${i}]`));
    const weightSum = components.reduce((acc, c) => acc + c.weight, 0);
    if (Math.abs(weightSum - 1) > 1e-9) fail('scoring.components', `權重合計應為 1，實得 ${weightSum}`);
    const tieBreak = asArr(sc.tieBreak, 'scoring.tieBreak').map((x, i) => asStr(x, `scoring.tieBreak[${i}]`));

    const pz = asObj(root.prizes, 'prizes');
    const ranks: RankPrize[] = asArr(pz.ranks, 'prizes.ranks').map((r, i) => {
        const o = asObj(r, `prizes.ranks[${i}]`);
        return { rank: asNum(o.rank, `prizes.ranks[${i}].rank`), ...parsePrizeRow(o, `prizes.ranks[${i}]`) };
    });
    for (const need of [1, 2, 3]) {
        if (!ranks.some((r) => r.rank === need)) fail('prizes.ranks', `缺少第 ${need} 名獎品`);
    }

    const top = asObj(pz.rankFourToEight, 'prizes.rankFourToEight');
    const range = asArr(top.rankRange, 'prizes.rankFourToEight.rankRange');
    if (range.length !== 2) fail('prizes.rankFourToEight.rankRange', '應為兩個數字');
    const rankFourToEight: TopEightPrize = {
        rankRange: [asNum(range[0], 'prizes.rankFourToEight.rankRange[0]'), asNum(range[1], 'prizes.rankFourToEight.rankRange[1]')],
        ...parsePrizeRow(top, 'prizes.rankFourToEight'),
    };

    if (pz.outsideTop8 !== null) fail('prizes.outsideTop8', '應為 null');

    return {
        version,
        stages,
        sixteenGuarantee,
        scoring: { components, tieBreak },
        prizes: { ranks, rankFourToEight, outsideTop8: null },
        crowdCheers: parseCheers(root.crowdCheers, 'crowdCheers'),
    };
}

// ────────────────────────────────────────────────────────────
//  單例與查詢函式
// ────────────────────────────────────────────────────────────

let cached: BeautyContestPrizes | null = null;

/** 取得已驗證的獎品資料（第一次呼叫時解析，之後共用同一份）。 */
export function getBeautyContestPrizes(): BeautyContestPrizes {
    if (!cached) cached = loadBeautyContestPrizes(prizesJson);
    return cached;
}

/**
 * 依名次取得獎品。1～3 名取個別列；4～8 名取四強列；8 名以外回傳 null。
 * data 可省略，預設用正式資料；測試可傳入自製資料。
 */
export function getRankPrize(rank: number, data: BeautyContestPrizes = getBeautyContestPrizes()): RankPrize | TopEightPrize | null {
    if (!Number.isInteger(rank) || rank < 1) return null;
    const exact = data.prizes.ranks.find((r) => r.rank === rank);
    if (exact) return exact;
    const [lo, hi] = data.prizes.rankFourToEight.rankRange;
    if (rank >= lo && rank <= hi) return data.prizes.rankFourToEight;
    return null;
}

/** 依 id 取得賽程規格；找不到回傳 null。 */
export function getStageSpec(id: string, data: BeautyContestPrizes = getBeautyContestPrizes()): StageSpec | null {
    return data.stages.find((s) => s.id === id) ?? null;
}

/** 回傳評分各項權重表，例如 { talent: 0.35, judgePreference: 0.5, popularity: 0.15 }。 */
export function getScoringWeights(data: BeautyContestPrizes = getBeautyContestPrizes()): Readonly<Record<string, number>> {
    const out: Record<string, number> = {};
    for (const c of data.scoring.components) out[c.id] = c.weight;
    return out;
}

/**
 * 取得某語系的觀眾歡呼語。該語系缺資料時退回 zh-TW（資料驗證已保證四語齊全，這裡只是防禦）。
 */
export function getCrowdCheers(lang: PrizeLang, data: BeautyContestPrizes = getBeautyContestPrizes()): readonly string[] {
    return data.crowdCheers[lang] ?? data.crowdCheers['zh-TW'];
}

/**
 * 從歡呼語池挑一句。pick 由呼叫端提供（例如 makeRng(seed)），回傳 [0,1) 的數值，
 * 本函式不自行取亂數，以保證種子可重現。
 */
export function pickCrowdCheer(lang: PrizeLang, pick: () => number, data: BeautyContestPrizes = getBeautyContestPrizes()): string {
    const list = getCrowdCheers(lang, data);
    const idx = Math.min(list.length - 1, Math.floor(pick() * list.length));
    return list[idx];
}
