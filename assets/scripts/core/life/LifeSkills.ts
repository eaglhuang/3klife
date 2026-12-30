// @spec-source → Q版生活技能與生活白因子同好相性規格書 QLIFE-03（doc_spec_1499）；PROG-2-10319
/**
 * LifeSkills.ts — 生活技能經驗與等級、生活白因子儀式抽樣、同好相性（純邏輯，不依賴 cc）
 *
 * 職責：技能經驗帳本（依場景、愛好、精力、節慶、主角指導），起始等級推導，
 *       傳承儀式的生活白因子抽樣接口，兩位傳承師的同好相性與疊加夾值。
 * 不負責：存檔落地（呼叫端存 snapshot()）、1495 儀式的因子併入、戰場效果實際套用（戰場專家）。
 * Unity 對照：一個帶 ScriptableObject 設定的 SkillBook 元件加上純函式的相性計算。
 */
import configData from '../../../resources/data/life-skills-config.json';
import profileData from '../../../resources/data/life-skills-profile.json';
import compatData from '../../../resources/data/lineage-compat.json';
import type { EnergyLevel } from './LifeEnergy';
import { DEFAULT_LIFE_CATALOG, type LifeCatalogSkill } from './LifeSkillCatalog';

export interface LifeSkillFestival { id: string; scene: string }

export interface LifeSkillDef {
    id: string;
    nameKey: string;
    factorKey: string;
    factorNameKey: string;
    scenes: string[];
    festivals: LifeSkillFestival[];
    statWeights: Record<string, number>;
    /** life＝生活效果；combat＝輕量戰場效果（暫定，需戰場專家確認）。數值皆為每星增量。 */
    factorEffect: { life: Record<string, number>; combat: Record<string, number> };
    /** 以下四項只有 catalog 的非 legacy 技能自帶；缺省時沿用 LifeSkillsConfig 的全域值。 */
    levelExp?: number[];
    baseExp?: number;
    hobbyMul?: number;
    energyMul?: Record<EnergyLevel, number>;
}

export interface LifeSkillsConfig {
    schema: string;
    maxLevel: number;
    hobbyCompatMinLv: number;
    whiteFactorMinLv: number;
    lv5FactorRateMul: number;
    levelExp: number[];
    baseExp: number;
    hobbyMul: number;
    coachExp: number;
    festivalMul: number;
    energyMul: Record<EnergyLevel, number>;
    passRate: Record<string, number>;
    starTable: Record<string, Array<[number, number]>>;
    derive: { topCount: number; lv2Score: number; lv1Score: number; hobbyScore: number; maxStartLevel: number };
    plannedScenes: string[];
    /** 尚無獨立店面但由現有場景承載的場景（場景 id → 承載場景 id）；練習時以承載場景計算。 */
    hostedScenes?: Record<string, string>;
    skills: LifeSkillDef[];
}

export interface LifeSkillsProfileFile {
    schema: string;
    generals: Record<string, { skills: Record<string, number>; hobby: string[] }>;
}

export interface LineageCompatLifeHobby { minLevel: number; bonus: number; stackable: boolean }
export interface LineageCompatConfig { schema: string; compatCap: number; lifeHobby: LineageCompatLifeHobby }

/** 白因子抽樣結果（併入孩子因子列表由 1495 儀式流程做）。 */
export interface LifeFactorGrant { factorKey: string; skillId: string; stars: number }

/** 載入並驗證設定；缺欄位直接丟錯（fail-fast）。 */
export function validateLifeSkillsConfig(c: LifeSkillsConfig): LifeSkillsConfig {
    const need = (ok: boolean, msg: string): void => { if (!ok) throw new Error(`life-skills-config: ${msg}`); };
    need(c.maxLevel >= 1, 'maxLevel');
    need(Array.isArray(c.levelExp) && c.levelExp.length === c.maxLevel, 'levelExp 長度需等於 maxLevel');
    need(c.hobbyCompatMinLv >= 1 && c.hobbyCompatMinLv <= c.maxLevel, 'hobbyCompatMinLv');
    need(c.whiteFactorMinLv >= c.hobbyCompatMinLv && c.whiteFactorMinLv <= c.maxLevel, 'whiteFactorMinLv');
    need(c.lv5FactorRateMul > 0, 'lv5FactorRateMul');
    need(c.baseExp > 0 && c.hobbyMul > 0 && c.coachExp >= 0 && c.festivalMul > 0, '經驗參數');
    need(!!c.energyMul && ['fresh', 'ok', 'tired', 'exhausted'].every(k => typeof (c.energyMul as Record<string, number>)[k] === 'number'), 'energyMul');
    need(Array.isArray(c.skills) && c.skills.length > 0, 'skills');
    for (const host of Object.values(c.hostedScenes ?? {})) need(!c.plannedScenes.includes(host), `承載場景 ${host} 不可仍在 plannedScenes`);
    const ids = new Set<string>();
    for (const s of c.skills) {
        need(!!s.id && !!s.nameKey && !!s.factorKey && !!s.factorNameKey, `技能欄位缺漏 ${s.id}`);
        need(!ids.has(s.id), `技能 id 重複 ${s.id}`);
        ids.add(s.id);
        need(Array.isArray(s.scenes) && s.scenes.length > 0, `${s.id}.scenes`);
        need(!!s.factorEffect && !!s.factorEffect.life && !!s.factorEffect.combat, `${s.id}.factorEffect`);
    }
    for (let lv = c.whiteFactorMinLv; lv <= c.maxLevel; lv++) {
        need(c.passRate[String(lv)] > 0, `passRate[${lv}]`);
        const t = c.starTable[String(lv)];
        need(Array.isArray(t) && t.length > 0 && Math.abs(t.reduce((a, e) => a + e[1], 0) - 1) < 1e-6, `starTable[${lv}] 機率和需為 1`);
    }
    return c;
}

export function validateLineageCompat(c: LineageCompatConfig): LineageCompatConfig {
    const h = c?.lifeHobby;
    if (!h || typeof h.minLevel !== 'number' || typeof h.bonus !== 'number' || typeof h.stackable !== 'boolean' || typeof c.compatCap !== 'number') {
        throw new Error('lineage-compat: lifeHobby／compatCap 欄位缺漏');
    }
    return c;
}

/** 名冊還沒有武將時，景點練習由主角自己練：經驗記在此 id 下（人人可練，含主角；存檔格式不變，只是多一個 id 鍵）。 */
export const PROTAGONIST_PRACTICE_ID = 'protagonist';

export const DEFAULT_LIFE_SKILLS: LifeSkillsConfig = validateLifeSkillsConfig(configData as unknown as LifeSkillsConfig);
export const DEFAULT_LIFE_SKILLS_PROFILE: LifeSkillsProfileFile = profileData as unknown as LifeSkillsProfileFile;
export const DEFAULT_LINEAGE_COMPAT: LineageCompatConfig = validateLineageCompat(compatData as unknown as LineageCompatConfig);

// ───────────────────────── 等級 ─────────────────────────

/** 經驗換等級（0～maxLevel；Lv0＝尚未學）。 */
export function levelOfExp(cfg: LifeSkillsConfig, exp: number, curve?: number[]): number {
    const c = curve ?? cfg.levelExp;
    let lv = 0;
    for (let i = 0; i < c.length; i++) if (exp >= c[i]) lv = i + 1;
    return lv;
}

/** 等級的最低經驗（Lv0＝0，Lv1 起讀 levelExp）。 */
export function expOfLevel(cfg: LifeSkillsConfig, lv: number, curve?: number[]): number {
    return lv <= 0 ? 0 : (curve ?? cfg.levelExp)[Math.min(lv, cfg.maxLevel) - 1];
}

function catalogSkillDef(s: LifeCatalogSkill): LifeSkillDef {
    return {
        id: s.id,
        nameKey: s.nameKey ?? '',
        factorKey: s.factorKey ?? '',
        factorNameKey: s.factorNameKey ?? '',
        scenes: s.scenes ?? [],
        festivals: s.festivals ?? [],
        statWeights: s.statWeights ?? {},
        factorEffect: s.factorEffect ?? { life: {}, combat: {} },
        levelExp: s.levelExp,
        baseExp: s.baseExp,
        hobbyMul: s.hobbyMul,
        energyMul: s.energyMul as Record<EnergyLevel, number> | undefined,
    };
}

/** 全部技能定義：config 的 legacy 項在前，其餘非 legacy 項從 life-skill-catalog 取（同 id 以 config 為準）。 */
export function lifeSkillDefs(cfg: LifeSkillsConfig = DEFAULT_LIFE_SKILLS): LifeSkillDef[] {
    const out: LifeSkillDef[] = [...cfg.skills];
    const have = new Set(out.map(s => s.id));
    for (const s of DEFAULT_LIFE_CATALOG.skills) {
        if (s.legacy || have.has(s.id)) continue;
        out.push(catalogSkillDef(s));
    }
    return out;
}

/** 查單一技能定義：config 找不到時改從 catalog 取。 */
export function findLifeSkillDef(cfg: LifeSkillsConfig, skillId: string): LifeSkillDef | undefined {
    const c = cfg.skills.find(s => s.id === skillId);
    if (c) return c;
    const cat = DEFAULT_LIFE_CATALOG.skills.find(s => s.id === skillId && !s.legacy);
    return cat ? catalogSkillDef(cat) : undefined;
}

export interface PracticeOpts {
    energyLevel?: EnergyLevel;
    /** 目前開啟的節慶疊層 id（如 fest_moon）。 */
    festivals?: string[];
}

export interface PracticeResult { skillId: string; gained: number; levelBefore: number; levelAfter: number }

export class LifeSkillBook {
    private readonly _exp = new Map<string, Record<string, number>>();
    private readonly _hobby = new Map<string, Set<string>>();
    /** 全部技能定義（config 優先，其餘取自 catalog）。 */
    private readonly _defs: LifeSkillDef[];

    public constructor(
        private readonly _cfg: LifeSkillsConfig = DEFAULT_LIFE_SKILLS,
        private readonly _profile: LifeSkillsProfileFile = DEFAULT_LIFE_SKILLS_PROFILE,
        saved?: Record<string, Record<string, number>>,
    ) {
        this._defs = lifeSkillDefs(_cfg);
        if (saved) for (const id of Object.keys(saved)) this._exp.set(id, { ...saved[id] });
    }

    private curveOf(skillId: string): number[] | undefined {
        return this._defs.find(s => s.id === skillId)?.levelExp;
    }

    private ensure(id: string, stats?: Record<string, number>): Record<string, number> {
        let e = this._exp.get(id);
        if (!e) {
            e = {};
            const d = startSkills(this._cfg, this._profile, id, stats);
            for (const sk of Object.keys(d.levels)) e[sk] = expOfLevel(this._cfg, d.levels[sk], this.curveOf(sk));
            this._exp.set(id, e);
            this._hobby.set(id, new Set(d.hobby));
        }
        if (!this._hobby.has(id)) this._hobby.set(id, new Set(startSkills(this._cfg, this._profile, id, stats).hobby));
        return e;
    }

    public exp(id: string, skillId: string, stats?: Record<string, number>): number { return this.ensure(id, stats)[skillId] ?? 0; }
    public level(id: string, skillId: string, stats?: Record<string, number>): number {
        return levelOfExp(this._cfg, this.exp(id, skillId, stats), this.curveOf(skillId));
    }
    public isHobby(id: string, skillId: string, stats?: Record<string, number>): boolean { this.ensure(id, stats); return this._hobby.get(id)!.has(skillId); }

    /** 目前各技能等級（只含 Lv ≥ 1），給相性與抽樣用。 */
    public levels(id: string, stats?: Record<string, number>): Record<string, number> {
        const e = this.ensure(id, stats);
        const o: Record<string, number> = {};
        for (const s of this._defs) { const lv = levelOfExp(this._cfg, e[s.id] ?? 0, s.levelExp); if (lv > 0) o[s.id] = lv; }
        return o;
    }

    private expGain(id: string, skill: LifeSkillDef, sceneId: string, opts: PracticeOpts): number {
        const fest = (opts.festivals ?? []).some(f => skill.festivals.some(sf => sf.id === f && sf.scene === sceneId));
        let g = skill.baseExp ?? this._cfg.baseExp;
        if (this._hobby.get(id)!.has(skill.id)) g *= skill.hobbyMul ?? this._cfg.hobbyMul;
        if (fest) g *= this._cfg.festivalMul;
        return g * ((skill.energyMul ?? this._cfg.energyMul)[opts.energyLevel ?? 'ok'] ?? 1);
    }

    private skillsAt(rawSceneId: string, opts: PracticeOpts): LifeSkillDef[] {
        const sceneId = this._cfg.hostedScenes?.[rawSceneId] ?? rawSceneId;
        const fests = opts.festivals ?? [];
        return this._defs.filter(s => s.scenes.indexOf(sceneId) >= 0
            || s.festivals.some(f => f.scene === sceneId && fests.indexOf(f.id) >= 0));
    }

    private add(id: string, skillId: string, amount: number): PracticeResult {
        const e = this.ensure(id);
        const curve = this.curveOf(skillId);
        const before = levelOfExp(this._cfg, e[skillId] ?? 0, curve);
        const cap = (curve ?? this._cfg.levelExp)[this._cfg.maxLevel - 1];
        e[skillId] = Math.min(cap, (e[skillId] ?? 0) + amount);
        return { skillId, gained: amount, levelBefore: before, levelAfter: levelOfExp(this._cfg, e[skillId], curve) };
    }

    /** 待在某場景一個時段（呼叫端每時段、對每位武將呼叫一次）。 */
    public practiceSlot(id: string, sceneId: string, opts: PracticeOpts = {}): PracticeResult[] {
        this.ensure(id);
        const out: PracticeResult[] = [];
        for (const sk of this.skillsAt(sceneId, opts)) {
            const g = this.expGain(id, sk, sceneId, opts);
            if (g > 0) out.push(this.add(id, sk.id, g));
        }
        return out;
    }

    /** 主角抓起放下到對應場景的指導（額度由 InteractionQuota 管）；累癱無效。 */
    public coach(id: string, sceneId: string, opts: PracticeOpts = {}): PracticeResult[] {
        this.ensure(id);
        if ((opts.energyLevel ?? 'ok') === 'exhausted') return [];
        return this.skillsAt(sceneId, opts).map(sk => this.add(id, sk.id, this._cfg.coachExp));
    }

    public snapshot(): Record<string, Record<string, number>> {
        const o: Record<string, Record<string, number>> = {};
        this._exp.forEach((v, k) => { o[k] = { ...v }; });
        return o;
    }
}

/** 起始等級與愛好：名人表優先，沒列名者以屬性推導。 */
export function startSkills(
    cfg: LifeSkillsConfig, profile: LifeSkillsProfileFile, generalId: string, stats?: Record<string, number>,
): { levels: Record<string, number>; hobby: string[] } {
    const p = profile.generals[generalId];
    if (p) return { levels: { ...p.skills }, hobby: [...p.hobby] };
    return deriveStartSkills(cfg, stats ?? {});
}

/** 屬性推導（QLIFE-03 §3）：取分數最高的 topCount 項。 */
export function deriveStartSkills(cfg: LifeSkillsConfig, stats: Record<string, number>): { levels: Record<string, number>; hobby: string[] } {
    const d = cfg.derive;
    const scored = cfg.skills.map(s => {
        let sc = 0;
        for (const k of Object.keys(s.statWeights)) sc += (stats[k] ?? 0) * s.statWeights[k];
        return { id: s.id, sc };
    }).sort((a, b) => b.sc - a.sc).slice(0, d.topCount);
    const levels: Record<string, number> = {};
    const hobby: string[] = [];
    scored.forEach((e, i) => {
        const lv = e.sc >= d.lv2Score ? 2 : e.sc >= d.lv1Score ? 1 : 0;
        if (lv > 0) levels[e.id] = Math.min(lv, d.maxStartLevel);
        if (i === 0 && e.sc >= d.hobbyScore) hobby.push(e.id);
    });
    return { levels, hobby };
}

// ───────────────────────── 生活白因子抽樣 ─────────────────────────

/**
 * 儀式生活白因子判定（每位傳承師一次，最多 1 個）。
 * 候選＝Lv ≥ whiteFactorMinLv 的技能；依等級加權選一項（Lv5 權重 lv5FactorRateMul），
 * 再以 passRate 判定（Lv5 出手率 ×lv5FactorRateMul），成功抽星數。rng 為 [0,1) 亂數注入（測試用固定序列）。
 */
export function sampleLifeFactor(
    cfg: LifeSkillsConfig, levels: Record<string, number>, rng: () => number,
): LifeFactorGrant | null {
    const cand = lifeSkillDefs(cfg).filter(s => (levels[s.id] ?? 0) >= cfg.whiteFactorMinLv);
    if (cand.length === 0) return null;
    const w = (s: LifeSkillDef): number => (levels[s.id] >= cfg.maxLevel ? cfg.lv5FactorRateMul : 1);
    const total = cand.reduce((a, s) => a + w(s), 0);
    let r = rng() * total;
    let pick = cand[cand.length - 1];
    for (const s of cand) { r -= w(s); if (r < 0) { pick = s; break; } }
    const lv = Math.min(levels[pick.id], cfg.maxLevel);
    if (rng() >= passRateOf(cfg, lv)) return null;
    const table = cfg.starTable[String(lv)];
    let t = rng();
    let stars = table[table.length - 1][0];
    for (const [st, pr] of table) { t -= pr; if (t < 0) { stars = st; break; } }
    return { factorKey: pick.factorKey, skillId: pick.id, stars };
}

/** 單次出手率（Lv5 乘 lv5FactorRateMul）。 */
export function passRateOf(cfg: LifeSkillsConfig, lv: number): number {
    const base = cfg.passRate[String(lv)] ?? 0;
    return lv >= cfg.maxLevel ? base * cfg.lv5FactorRateMul : base;
}

// ───────────────────────── 同好相性 ─────────────────────────

export interface HobbyCompat { skillId: string; bonus: number }

/**
 * 兩位傳承師的同好相性：同一技能雙方 ≥ minLevel。不疊加（stackable=false）時只回等級和最高的一項
 * （並列取設定檔順序在前者）。沒有同好回 null。
 */
export function lifeHobbyCompat(
    cfg: LifeSkillsConfig, compat: LineageCompatConfig, a: Record<string, number>, b: Record<string, number>,
): HobbyCompat | null {
    const h = compat.lifeHobby;
    let best: { id: string; sum: number } | null = null;
    for (const s of lifeSkillDefs(cfg)) {
        const la = a[s.id] ?? 0, lb = b[s.id] ?? 0;
        if (la >= h.minLevel && lb >= h.minLevel) {
            if (!best || la + lb > best.sum) best = { id: s.id, sum: la + lb };
        }
    }
    return best ? { skillId: best.id, bonus: h.bonus } : null;
}

/** 相性加總後夾 ±compatCap（1495）。baseItems 為類型互補、關係修正等既有項目。 */
export function clampCompat(compat: LineageCompatConfig, baseItems: number[], hobby: HobbyCompat | null): number {
    const sum = baseItems.reduce((x, y) => x + y, 0) + (hobby ? hobby.bonus : 0);
    const cap = compat.compatCap;
    return Math.max(-cap, Math.min(cap, Math.round(sum * 1e6) / 1e6));
}

// ───────────────────────── 白因子戰場／生活效果換算 ─────────────────────────

/** 依星數把 factorEffect 的每星增量換算成實際值（5★＝上限；戰場區暫定，需戰場專家確認）。 */
export function factorEffectAt(cfg: LifeSkillsConfig, factorKey: string, stars: number): { life: Record<string, number>; combat: Record<string, number> } | null {
    const s = lifeSkillDefs(cfg).find(x => x.factorKey === factorKey);
    if (!s) return null;
    const st = Math.max(1, Math.min(5, stars));
    const mul = (o: Record<string, number>): Record<string, number> => {
        const r: Record<string, number> = {};
        for (const k of Object.keys(o)) {
            if (/(MinStars|Turns|Cap)$/.test(k)) { r[k] = o[k]; continue; }
            r[k] = Math.round(o[k] * st * 1e6) / 1e6;
        }
        return r;
    };
    return { life: mul(s.factorEffect.life), combat: mul(s.factorEffect.combat) };
}

/**
 * life_feast 觸發靈獸幻影時的效果（暫定，需戰場專家確認）：
 * 1～3★ 只回血；4★ 起二選一（pickExtend＝true 選爆發延長，否則回血）。延長單位為回合（沿用戰場 selfBurst.remainingTurns）。
 */
export function feastPhantomEffect(cfg: LifeSkillsConfig, stars: number, pickExtend: boolean): { healRatio: number; extendTurns: number } {
    const e = factorEffectAt(cfg, 'life_feast', stars);
    if (!e) return { healRatio: 0, extendTurns: 0 };
    const c = e.combat;
    const minStars = cfg.skills.find(s => s.factorKey === 'life_feast')!.factorEffect.combat.extendMinStars;
    if (stars >= minStars && pickExtend) return { healRatio: 0, extendTurns: c.burstExtendTurns };
    return { healRatio: c.spiritHealPerStar, extendTurns: 0 };
}

/**
 * 澄心抗性與既有抗性（如虎符堅韌）相乘合併：1 − (1−已有)(1−澄心)，夾上限 cap（預設 0.75）。不含恐懼。
 */
export function combineControlResist(existing: number, serenity: number, cap: number): number {
    const r = 1 - (1 - existing) * (1 - serenity);
    return Math.min(cap, Math.max(0, r));
}

// ───────────────────────── 接作息：每時段結算 ─────────────────────────

/**
 * 把一個作息快照（LifeSceneChooser 的 choices）結算成技能經驗：每位武將待的場景有對應技能就練。
 * energyLevelOf 由呼叫端給（通常是 LifeEnergyBook.level）；沒給視為精力正常。
 */
export function practiceFromChoices(
    book: LifeSkillBook,
    choices: Record<string, { sceneId: string }>,
    energyLevelOf?: (generalId: string) => EnergyLevel,
    festivals?: string[],
): Record<string, PracticeResult[]> {
    const out: Record<string, PracticeResult[]> = {};
    for (const id of Object.keys(choices)) {
        const r = book.practiceSlot(id, choices[id].sceneId, { energyLevel: energyLevelOf?.(id), festivals });
        if (r.length > 0) out[id] = r;
    }
    return out;
}

/** 兩位武將同場景且同一技能雙方 ≥ minLevel：回該技能（Q 頭靠攏＋「同道中人」泡泡用）；否則 null。 */
export function peerBubbleSkill(
    cfg: LifeSkillsConfig, compat: LineageCompatConfig,
    a: { scene: string; levels: Record<string, number> }, b: { scene: string; levels: Record<string, number> },
): string | null {
    if (a.scene !== b.scene) return null;
    const h = lifeHobbyCompat(cfg, compat, a.levels, b.levels);
    return h ? h.skillId : null;
}
