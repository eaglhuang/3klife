// @spec-source → 戰場四大主題關卡機制與戰術物資結算規格書 (doc_spec_0353) §1 戰術通關目標；獎勵框架 doc_spec_1186；PROG-2-11204
/**
 * BattleFeats — 每場 2～3 個小戰功目標（純邏輯，不依賴 cc）。
 *
 * 只觀察既有戰場事件、結算時逐項判定，不改任何勝負條件。
 * 目標清單、門檻、賞銀套件與版面在 data/battle-feats.json。
 */

export type FeatRule =
    | 'winWithinTurns' | 'winLossesAtMost' | 'winHoldLane' | 'winGeneralHpPercent'
    | 'enemyKills' | 'troopTypes' | 'skillCasts' | 'deployCount'
    | 'winNoGeneralDown';

/** 第二目標軸的群組名（PROG-2 idea5 卡 A）：每場最多一項，只顯示達成與否，不影響勝負 */
export const FEAT_AIM_GROUP = 'feat-aim';

export function isAimFeat(def: FeatDef): boolean { return def.group === FEAT_AIM_GROUP; }

export interface FeatDef {
    id: string;
    group: string;
    rule: FeatRule;
    value: number;
    /** winHoldLane：敵軍到達這個深度（含）以內就算被逼近；我方後排是 0 */
    depth?: number;
    bundleId: string;
    /** 畫面顯示的賞銀；實際入帳以 reward-config.json 的套件為準，單元測試對齊 */
    silver: number;
    /** 這些關卡類型不出這一項（例如守城戰不要求速勝） */
    excludeKinds?: string[];
    /** 主將沒有可施放的戰法時不出這一項 */
    needsSkill?: boolean;
}

export interface RatioBox { x: number; y: number; width: number; height: number }

export interface FeatLayout {
    chip: RatioBox;
    panel: { x: number; y: number; width: number; rowHeight: number };
    openSeconds: number;
}

export interface FeatConfig { groups: string[]; feats: FeatDef[]; layout: FeatLayout }

export const FEAT_CONFIG_PATH = 'data/battle-feats';
export const FEAT_REWARD_SOURCE = 'battleFeat';

const DEFAULT_LAYOUT: FeatLayout = {
    chip: { x: 0.245, y: 0.296, width: 0.13, height: 0.05 },
    panel: { x: 0.305, y: 0.475, width: 0.28, rowHeight: 0.055 },
    openSeconds: 6,
};

/** 左側虎符卡欄（設計稿寬 16%）與「尚未部署部隊」提示框，皆為畫面比例（左上原點，依 1920×1080 設計稿換算） */
export const BATTLE_TALLY_COLUMN_RIGHT = 0.16;
export const NEED_DEPLOY_HINT_ZONE: Readonly<RatioRect> = { left: 0.151, right: 0.318, top: 0.185, bottom: 0.23 };

interface RatioRect { left: number; right: number; top: number; bottom: number }

/** 以中心點 + 寬高（比例）換成四邊 */
function rectOf(x: number, y: number, width: number, height: number): RatioRect {
    return { left: x - width / 2, right: x + width / 2, top: y - height / 2, bottom: y + height / 2 };
}

function overlaps(a: RatioRect, b: RatioRect): boolean {
    return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/** 檢查戰功標籤與清單是否超出畫面、蓋到虎符卡欄或需部署提示；回傳衝突說明（空陣列＝無衝突）。panel 高度 = 列數 × 列高 */
export function featLayoutZoneConflicts(layout: FeatLayout, rowCount: number): string[] {
    const chip = layout.chip;
    const chipRect = rectOf(chip.x, chip.y, chip.width, chip.height);
    const panelRect = rectOf(layout.panel.x, layout.panel.y, layout.panel.width, Math.max(1, rowCount) * layout.panel.rowHeight);
    const issues: string[] = [];
    const check = (name: string, r: RatioRect): void => {
        if (r.left < 0 || r.right > 1 || r.top < 0 || r.bottom > 1) issues.push(`${name} 超出畫面`);
        if (r.left < BATTLE_TALLY_COLUMN_RIGHT) issues.push(`${name} 蓋到虎符卡欄`);
        if (overlaps(r, NEED_DEPLOY_HINT_ZONE)) issues.push(`${name} 蓋到部署提示`);
    };
    check('戰功標籤', chipRect);
    check('戰功清單', panelRect);
    return issues;
}

const RULES: readonly FeatRule[] = [
    'winWithinTurns', 'winLossesAtMost', 'winHoldLane', 'winGeneralHpPercent',
    'enemyKills', 'troopTypes', 'skillCasts', 'deployCount', 'winNoGeneralDown',
];

/** 讀資料檔；壞掉的項目逐筆略過，整份壞掉回傳空清單（這場就沒有戰功目標） */
export function parseFeatConfig(raw: unknown): FeatConfig {
    const src = (raw ?? {}) as Partial<FeatConfig>;
    const feats = (Array.isArray(src.feats) ? src.feats : []).filter((f) =>
        !!f && typeof f.id === 'string' && typeof f.group === 'string' && RULES.indexOf(f.rule) >= 0
        && typeof f.value === 'number' && typeof f.bundleId === 'string' && typeof f.silver === 'number');
    const groups = (Array.isArray(src.groups) ? src.groups : []).filter((g): g is string => typeof g === 'string');
    const layout = (src.layout ?? {}) as Partial<FeatLayout>;
    return {
        groups,
        feats,
        layout: {
            chip: { ...DEFAULT_LAYOUT.chip, ...(layout.chip ?? {}) },
            panel: { ...DEFAULT_LAYOUT.panel, ...(layout.panel ?? {}) },
            openSeconds: typeof layout.openSeconds === 'number' ? layout.openSeconds : DEFAULT_LAYOUT.openSeconds,
        },
    };
}

function hashOf(text: string): number {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
    return h;
}

export interface FeatPickContext {
    /** 出題種子：同一關同一季固定，重打看到同一組 */
    seed: string;
    battleKind: string;
    hasSkill: boolean;
}

/** 每組挑一項 */
export function pickFeats(config: FeatConfig, ctx: FeatPickContext): FeatDef[] {
    const picked: FeatDef[] = [];
    for (const group of config.groups) {
        const pool = config.feats.filter((f) => f.group === group
            && !(f.excludeKinds ?? []).includes(ctx.battleKind)
            && (!f.needsSkill || ctx.hasSkill));
        if (pool.length > 0) picked.push(pool[hashOf(`${ctx.seed}:${group}`) % pool.length]);
    }
    return picked;
}

/** 戰中累計；每個事件 O(1) */
export class FeatTracker {
    private enemyKills = 0;
    private playerLosses = 0;
    private generalsDown = 0;
    private skillCasts = 0;
    private deploys = 0;
    private readonly troopTypes = new Set<string>();
    /** 各路敵軍到過最靠近我方的深度 */
    private readonly enemyNearest = new Map<number, number>();

    public reset(): void {
        this.enemyKills = this.playerLosses = this.generalsDown = this.skillCasts = this.deploys = 0;
        this.troopTypes.clear();
        this.enemyNearest.clear();
    }

    public observeDeploy(isPlayer: boolean, troopType: string): void {
        if (!isPlayer) return;
        this.deploys += 1;
        this.troopTypes.add(troopType);
    }

    public observeEnemyAt(lane: number, depth: number): void {
        const prev = this.enemyNearest.get(lane);
        if (prev === undefined || depth < prev) this.enemyNearest.set(lane, depth);
    }

    /** isGeneral：陣亡的是武將（主將）而不是小兵；小兵陣亡只算折損隊數 */
    public observeDeath(isPlayer: boolean, isGeneral = false): void {
        if (isPlayer) {
            this.playerLosses += 1;
            if (isGeneral) this.generalsDown += 1;
        }
        else this.enemyKills += 1;
    }

    public observePlayerSkill(): void { this.skillCasts += 1; }

    /** 累計型目標目前數值；取勝型目標回 null（結算才知道） */
    private countOf(rule: FeatRule): number | null {
        switch (rule) {
            case 'enemyKills': return this.enemyKills;
            case 'troopTypes': return this.troopTypes.size;
            case 'skillCasts': return this.skillCasts;
            case 'deployCount': return this.deploys;
            default: return null;
        }
    }

    /** 戰中是否已確定達成（只有累計型會提前打勾） */
    public achievedNow(def: FeatDef): boolean {
        const count = this.countOf(def.rule);
        return count !== null && count >= def.value;
    }

    /** 「不得」型目標戰中已確定破功（只用於顯示 ✘，不影響勝負） */
    public failedNow(def: FeatDef): boolean {
        return def.rule === 'winNoGeneralDown' && this.generalsDown > def.value;
    }

    /** 結算判定 */
    public achievedAtEnd(def: FeatDef, end: FeatEnd): boolean {
        const count = this.countOf(def.rule);
        if (count !== null) return count >= def.value;
        if (!end.wonByPlay) return false;
        switch (def.rule) {
            case 'winWithinTurns': return end.turn <= def.value;
            case 'winLossesAtMost': return this.playerLosses <= def.value;
            case 'winHoldLane': return (this.enemyNearest.get(def.value) ?? Number.POSITIVE_INFINITY) > (def.depth ?? 1);
            case 'winNoGeneralDown': return this.generalsDown <= def.value;
            case 'winGeneralHpPercent': return end.generalHpRatio * 100 >= def.value;
            default: return false;
        }
    }
}

export interface FeatEnd {
    /** 自己打贏（援兵改判、跳過演出直接算勝負都不算） */
    wonByPlay: boolean;
    turn: number;
    generalHpRatio: number;
}

/** 同一關同一項每季限領一次 */
export function featGrantKey(encounterKey: string, seasonKey: string, featId: string): string {
    return `${FEAT_REWARD_SOURCE}:${encounterKey}:${seasonKey}:${featId}`;
}

/** achieved：達成但沒有賞銀（silver 為 0，例如第二目標軸） */
export type FeatStatus = 'achieved' | 'rewarded' | 'claimed' | 'needWin' | 'missed';

export interface FeatResult { def: FeatDef; status: FeatStatus; grantKey: string }

export function settleFeats(
    feats: readonly FeatDef[], tracker: FeatTracker, end: FeatEnd,
    reward: { encounterKey: string; seasonKey: string; claimedKeys: ReadonlySet<string>; payable: boolean },
): FeatResult[] {
    return feats.map((def) => {
        const grantKey = featGrantKey(reward.encounterKey, reward.seasonKey, def.id);
        let status: FeatStatus = 'missed';
        if (tracker.achievedAtEnd(def, end)) {
            if (def.silver <= 0) status = 'achieved';
            else if (reward.claimedKeys.has(grantKey)) status = 'claimed';
            else status = end.wonByPlay && reward.payable ? 'rewarded' : 'needWin';
        }
        return { def, status, grantKey };
    });
}
