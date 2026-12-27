// @spec-source → 武將年度願望規格（PROG-2-10380，doc_spec_1541）；裁決：補新手第一年沒有年度目標
/**
 * HeroWishes — 年度願望（純邏輯，不依賴 cc）
 *
 * 年初由引導官阿米給三選一的年度願望，年末典禮驗收，達成給大獎、沒達成只是沒有獎勵，不懲罰。
 * 職責：驗證 hero-wishes.json、年初抽三選一（可注入亂數）、依計數器與年末名次算進度、
 * 年末結算（產出 reward.claim 用的 grantKey 與套件 id）、取台詞（依性別）。
 * 不負責：銀兩入帳（走獎勵框架 reward.claim）與畫面（接年末典禮與季報另外處理）。
 */
import { hideUnmetAmi } from './AmiPresence';
import wishData from '../../../resources/data/master/hero-wishes.json';

export const HERO_WISH_SCHEMA_VERSION = 1;
export const HERO_WISH_GUIDE_NAME = '阿米';

export type HeroWishGender = 'male' | 'female';
export type HeroWishCopyKind = 'offer' | 'win' | 'miss';

/** 計數器名稱（存檔記錄的年度計數，由各系統在事件發生時 +1） */
export const HERO_WISH_COUNTERS = ['battleWins', 'defeats', 'recruits', 'domesticActs', 'childTalks', 'spouses'] as const;
export type HeroWishCounter = typeof HERO_WISH_COUNTERS[number];

export type HeroWishRequirement =
    | { kind: 'counter-min'; counter: HeroWishCounter; value: number; label: string }
    | { kind: 'counter-max'; counter: HeroWishCounter; value: number; label: string }
    | { kind: 'rank-max'; value: number; label: string };

export interface HeroWishCopy {
    readonly offer: Record<HeroWishGender, string>;
    readonly win: Record<HeroWishGender, string>;
    readonly miss: Record<HeroWishGender, string>;
}

export interface HeroWishDef {
    readonly id: string;
    readonly order: number;
    readonly title: string;
    readonly desc: string;
    readonly requirements: readonly HeroWishRequirement[];
    readonly rewardSilver: number;
    readonly bundleId: string;
    readonly copy: HeroWishCopy;
}

export interface HeroWishTable {
    readonly schemaVersion: number;
    readonly guide: { readonly name: string };
    readonly drawCount: number;
    readonly wishes: readonly HeroWishDef[];
}

/** 年度進度快照：計數器＋年末名次（典禮前為 null） */
export interface HeroWishSnapshot {
    readonly counters: Partial<Record<HeroWishCounter, number>>;
    readonly yearEndRank: number | null;
}

export interface HeroWishLineProgress {
    readonly label: string;
    /** 目前數值；名次未揭曉時為 null */
    readonly current: number | null;
    readonly target: number;
    readonly done: boolean;
}

export interface HeroWishProgress {
    readonly achieved: boolean;
    /** 0～1，多條件取平均 */
    readonly progress: number;
    readonly lines: readonly HeroWishLineProgress[];
}

export interface HeroWishSettlement {
    readonly achieved: boolean;
    /** 達成才有銀兩；沒達成一律 0，不扣任何東西 */
    readonly silver: number;
    /** 達成才有套件 id，交給 reward.claim 入帳 */
    readonly bundleId: string | null;
    /** 同一年同一願望只入帳一次 */
    readonly grantKey: string;
}

const FORBIDDEN_PLAYER_WORDS = ['AI', '系統', '血統', '遺傳'] as const;

/** 引導官名字（玩家可見文字一律經此取得，不寫死在畫面） */
export function guideText(): string {
    return hideUnmetAmi(HERO_WISH_GUIDE_NAME);
}

function isNonEmptyString(value: unknown): value is string {
    return typeof value === 'string' && value.trim().length > 0;
}

function isPositiveInt(value: unknown): value is number {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function validateRequirement(req: unknown, where: string): string[] {
    if (!req || typeof req !== 'object') return [`${where}: 條件必須是物件`];
    const r = req as Record<string, unknown>;
    const errors: string[] = [];
    if (!isNonEmptyString(r.label)) errors.push(`${where}: 缺 label`);
    if (!isPositiveInt(r.value)) errors.push(`${where}: value 必須是非負整數`);
    if (r.kind === 'counter-min' || r.kind === 'counter-max') {
        if (!(HERO_WISH_COUNTERS as readonly string[]).includes(r.counter as string)) errors.push(`${where}: 未知計數器 ${String(r.counter)}`);
    } else if (r.kind !== 'rank-max') {
        errors.push(`${where}: 未知條件種類 ${String(r.kind)}`);
    }
    return errors;
}

/** 驗證願望表；回傳錯誤清單，空陣列代表合格 */
export function validateHeroWishTable(raw: unknown): string[] {
    const errors: string[] = [];
    if (!raw || typeof raw !== 'object') return ['根節點必須是物件'];
    const t = raw as Record<string, unknown>;
    if (t.schemaVersion !== HERO_WISH_SCHEMA_VERSION) errors.push(`schemaVersion 必須是 ${HERO_WISH_SCHEMA_VERSION}`);
    const guide = t.guide as { name?: unknown } | undefined;
    if (!guide || guide.name !== HERO_WISH_GUIDE_NAME) errors.push(`guide.name 必須是 ${HERO_WISH_GUIDE_NAME}`);
    if (!isPositiveInt(t.drawCount) || (t.drawCount as number) < 1) errors.push('drawCount 必須是正整數');
    if (!Array.isArray(t.wishes)) return [...errors, 'wishes 必須是陣列'];
    if (t.wishes.length < 8 || t.wishes.length > 10) errors.push(`願望數量必須在 8～10 之間，目前 ${t.wishes.length}`);

    const seen = new Set<string>();
    t.wishes.forEach((raw, index) => {
        const where = `wishes[${index}]`;
        if (!raw || typeof raw !== 'object') {
            errors.push(`${where}: 必須是物件`);
            return;
        }
        const w = raw as Record<string, unknown>;
        const id = w.id;
        if (!isNonEmptyString(id)) errors.push(`${where}: 缺 id`);
        else if (seen.has(id)) errors.push(`${where}: id 重複 ${id}`);
        else seen.add(id);
        if (!isNonEmptyString(w.title)) errors.push(`${where}: 缺 title`);
        if (!isNonEmptyString(w.desc)) errors.push(`${where}: 缺 desc`);
        if (!isPositiveInt(w.rewardSilver)) errors.push(`${where}: rewardSilver 必須是非負整數`);
        if (!isNonEmptyString(w.bundleId) || !(w.bundleId as string).startsWith('BUNDLE_HERO_WISH_')) errors.push(`${where}: bundleId 必須以 BUNDLE_HERO_WISH_ 開頭`);
        if (!Array.isArray(w.requirements) || w.requirements.length === 0) {
            errors.push(`${where}: requirements 至少一條`);
        } else {
            w.requirements.forEach((req, i) => errors.push(...validateRequirement(req, `${where}.requirements[${i}]`)));
        }
        const copy = w.copy as Record<string, unknown> | undefined;
        for (const kind of ['offer', 'win', 'miss'] as const) {
            const line = copy?.[kind] as Record<string, unknown> | undefined;
            if (!line || !isNonEmptyString(line.male) || !isNonEmptyString(line.female)) errors.push(`${where}: copy.${kind} 需同時有 male 與 female`);
        }
        for (const text of collectStrings(w)) {
            for (const bad of FORBIDDEN_PLAYER_WORDS) {
                if (text.includes(bad)) errors.push(`${where}: 玩家可見文字含禁用詞「${bad}」`);
            }
        }
    });
    return errors;
}

function collectStrings(value: unknown): string[] {
    if (typeof value === 'string') return [value];
    if (Array.isArray(value)) return value.flatMap(collectStrings);
    if (value && typeof value === 'object') return Object.values(value as Record<string, unknown>).flatMap(collectStrings);
    return [];
}

/** 載入並排序後的願望表（已驗證；不合格直接丟錯，避免壞資料上線） */
export function loadHeroWishTable(raw: unknown = wishData): HeroWishTable {
    const errors = validateHeroWishTable(raw);
    if (errors.length > 0) throw new Error(`hero-wishes.json 不合格：${errors.join('；')}`);
    const table = raw as HeroWishTable;
    return { ...table, wishes: [...table.wishes].sort((a, b) => a.order - b.order) };
}

/**
 * 年初抽願望：洗牌後取前 count 個（可注入亂數 rng，回傳 [0,1)）。
 * exclude 為去年或本輪已排除的 id；若排除後不夠，才回頭補入被排除的（不會少於 count）。
 */
export function drawHeroWishChoices(
    table: HeroWishTable,
    rng: () => number,
    opts: { exclude?: readonly string[]; count?: number } = {},
): HeroWishDef[] {
    const count = Math.max(1, Math.min(opts.count ?? table.drawCount, table.wishes.length));
    const excluded = new Set(opts.exclude ?? []);
    const shuffle = (list: HeroWishDef[]): HeroWishDef[] => {
        const out = [...list];
        for (let i = out.length - 1; i > 0; i--) {
            const j = Math.min(i, Math.floor(rng() * (i + 1)));
            [out[i], out[j]] = [out[j], out[i]];
        }
        return out;
    };
    const fresh = shuffle(table.wishes.filter(w => !excluded.has(w.id)));
    const stale = shuffle(table.wishes.filter(w => excluded.has(w.id)));
    return [...fresh, ...stale].slice(0, count);
}

function lineOf(req: HeroWishRequirement, snapshot: HeroWishSnapshot): HeroWishLineProgress {
    if (req.kind === 'rank-max') {
        const rank = snapshot.yearEndRank;
        return { label: req.label, current: rank, target: req.value, done: rank !== null && rank >= 1 && rank <= req.value };
    }
    const current = snapshot.counters[req.counter] ?? 0;
    const done = req.kind === 'counter-min' ? current >= req.value : current <= req.value;
    return { label: req.label, current, target: req.value, done };
}

/** 依快照算進度；名次未揭曉時排名條件為 0，不會提前達成 */
export function evaluateHeroWish(wish: HeroWishDef, snapshot: HeroWishSnapshot): HeroWishProgress {
    const lines = wish.requirements.map(req => lineOf(req, snapshot));
    const parts = wish.requirements.map((req, i) => {
        const line = lines[i];
        if (req.kind === 'counter-min') return Math.min(1, (line.current ?? 0) / Math.max(1, req.value));
        return line.done ? 1 : 0;
    });
    const progress = parts.length === 0 ? 0 : parts.reduce((sum, p) => sum + p, 0) / parts.length;
    return { achieved: lines.every(l => l.done), progress, lines };
}

/** 年末結算：達成才給銀兩與套件；沒達成回傳 0，不扣任何東西 */
export function settleHeroWish(wish: HeroWishDef, snapshot: HeroWishSnapshot, year: number): HeroWishSettlement {
    const achieved = evaluateHeroWish(wish, snapshot).achieved;
    return {
        achieved,
        silver: achieved ? Math.max(0, wish.rewardSilver) : 0,
        bundleId: achieved ? wish.bundleId : null,
        grantKey: `heroWish:${year}:${wish.id}`,
    };
}

/** 取台詞（依性別參數；male／female 兩版都在資料內，缺一驗證即失敗） */
export function heroWishCopy(wish: HeroWishDef, kind: HeroWishCopyKind, gender: HeroWishGender): string {
    return hideUnmetAmi(wish.copy[kind][gender]);
}
