// @spec-source → 新手開場規格書 §19（12/10 裁決：開場在茶館、首教泡茶）；i18n 前綴 TEABREW
/**
 * TeaBrewing — 泡茶小玩法的純邏輯（不依賴 cc，可直接在 tests 跑）
 *
 * 三步驟：
 *   1. 選茶葉：對上客人想要的口味（對上為好，其餘為普通）。
 *   2. 控制水溫：水溫來回升降，停在該茶葉的適溫（適溫內為好，差幾度為普通，其餘失手）。
 *   3. 出茶時機：泡到該茶葉剛好的時間才出茶（好區間為好，寬區間為普通，其餘失手）。
 * 每步 good／ok／bad 計 2／1／0 分，總分 0～6 判評等：好、普通、失手。
 *
 * 數值（茶葉、溫度區間、時間區間、門檻、獎勵）全由 data/life/tea-brewing.json 傳入，這裡不寫死。
 * 隨機一律走傳入的 rnd()（回傳 [0,1)），測試可換成固定序列。
 * 新手保底：第一次泡茶的評等至少為「普通」，確保新手一定能成功。
 */

export type TeaTier = 'good' | 'ok' | 'bad';
/** 評等：good＝好、ok＝普通、bad＝失手 */
export type TeaRating = TeaTier;
export type Rnd = () => number;
export type Range = readonly [number, number];

export interface TeaLeaf {
    id: string;
    /** 口味，對應客人想要的口味 */
    taste: string;
    nameKey: string;
    /** 水溫適溫區間（攝氏） */
    idealTemp: Range;
    /** 出茶時機：好區間與普通區間（毫秒，自注水起算） */
    steep: { good: Range; ok: Range };
}

export interface TeaWaterCfg {
    min: number;
    max: number;
    /** 水溫來回一趟的時間（毫秒） */
    cycleMs: number;
    /** 差幾度以內算普通 */
    nearDegrees: number;
}

export interface TeaReward {
    skillExp: number;
    shopAffinity: number;
    msgKey: string;
}

export interface TeaBrewConfig {
    skillId: string;
    shopId: string;
    leaves: TeaLeaf[];
    tastes: string[];
    water: TeaWaterCfg;
    rating: { good: number; ok: number };
    /** 第一次泡茶的評等下限（新手保底） */
    firstBrewFloor: TeaRating;
    rewards: Record<TeaRating, TeaReward>;
    /** 每季第一杯的好感（不分好壞喝法；在場武將各加一次，走每季好感上限） */
    seasonFriendship?: number;
}

export interface TeaBrewInput {
    leafId: string;
    /** 客人想要的口味 */
    wantTaste: string;
    /** 按下停止時的水溫（攝氏） */
    waterTemp: number;
    /** 注水到按下出茶的時間（毫秒） */
    steepMs: number;
    /** 是否為第一次泡茶 */
    isFirstBrew: boolean;
}

export interface TeaBrewOutcome {
    leaf: TeaLeaf | null;
    steps: { leaf: TeaTier; water: TeaTier; steep: TeaTier };
    score: number;
    /** 保底前的評等（僅供除錯與紀錄） */
    rawRating: TeaRating;
    rating: TeaRating;
    reward: TeaReward;
}

const RATING_ORDER: TeaRating[] = ['bad', 'ok', 'good'];

function inRange(v: number, r: Range): boolean {
    return v >= r[0] && v <= r[1];
}

/** 客人想要的口味：從口味清單抽一種（客人的線索，玩家要對上） */
export function dealCustomerWant(tastes: readonly string[], rnd: Rnd): string {
    if (tastes.length === 0) throw new Error('TeaBrewing: 口味清單不可為空');
    return tastes[Math.min(tastes.length - 1, Math.floor(rnd() * tastes.length))];
}

// ---------- 步驟一：選茶葉 ----------

/** 茶葉口味對上客人想要的口味為好，否則為普通（選錯不會失手，但會少分） */
export function leafTier(leafTaste: string, wantTaste: string): TeaTier {
    return leafTaste === wantTaste ? 'good' : 'ok';
}

// ---------- 步驟二：控制水溫 ----------

/** 水溫來回升降的三角波，elapsedMs 自開始起算，回傳攝氏溫度 */
export function waterTempAt(elapsedMs: number, cfg: TeaWaterCfg): number {
    const t = (((elapsedMs % cfg.cycleMs) + cfg.cycleMs) % cfg.cycleMs) / cfg.cycleMs;
    const tri = t < 0.5 ? t * 2 : (1 - t) * 2;
    return cfg.min + (cfg.max - cfg.min) * tri;
}

/** 適溫區間內為好；差 nearDegrees 度以內為普通；其餘失手 */
export function waterTier(temp: number, idealTemp: Range, nearDegrees: number): TeaTier {
    if (inRange(temp, idealTemp)) return 'good';
    if (temp >= idealTemp[0] - nearDegrees && temp <= idealTemp[1] + nearDegrees) return 'ok';
    return 'bad';
}

// ---------- 步驟三：出茶時機 ----------

export function steepTier(steepMs: number, steep: TeaLeaf['steep']): TeaTier {
    if (inRange(steepMs, steep.good)) return 'good';
    if (inRange(steepMs, steep.ok)) return 'ok';
    return 'bad';
}

// ---------- 總判定 ----------

export function scoreFromTiers(steps: readonly TeaTier[]): number {
    return steps.reduce((sum, t) => sum + (t === 'good' ? 2 : t === 'ok' ? 1 : 0), 0);
}

/** 總分判評等：達 good 門檻為好、達 ok 門檻為普通、其餘失手 */
export function ratingFromScore(score: number, cfg: TeaBrewConfig['rating']): TeaRating {
    if (score >= cfg.good) return 'good';
    if (score >= cfg.ok) return 'ok';
    return 'bad';
}

/** 第一次泡茶保底：評等不低於下限 */
export function applyFirstBrewFloor(rating: TeaRating, isFirstBrew: boolean, floor: TeaRating): TeaRating {
    if (!isFirstBrew) return rating;
    return RATING_ORDER.indexOf(rating) >= RATING_ORDER.indexOf(floor) ? rating : floor;
}

/** 結算一次泡茶：找不到茶葉時三步全判失手（避免回傳 undefined） */
export function settleTeaBrew(cfg: TeaBrewConfig, input: TeaBrewInput): TeaBrewOutcome {
    const leaf = cfg.leaves.find((l) => l.id === input.leafId) ?? null;
    const steps = leaf
        ? {
            leaf: leafTier(leaf.taste, input.wantTaste),
            water: waterTier(input.waterTemp, leaf.idealTemp, cfg.water.nearDegrees),
            steep: steepTier(input.steepMs, leaf.steep),
        }
        : { leaf: 'bad' as TeaTier, water: 'bad' as TeaTier, steep: 'bad' as TeaTier };
    const score = scoreFromTiers([steps.leaf, steps.water, steps.steep]);
    const rawRating = ratingFromScore(score, cfg.rating);
    const rating = applyFirstBrewFloor(rawRating, input.isFirstBrew, cfg.firstBrewFloor);
    return { leaf, steps, score, rawRating, rating, reward: cfg.rewards[rating] };
}
