// @spec-source → Q版生活技能深化與配方作品風雲榜規格書 QLIFE-05（doc_spec_1519，分片 1521）§3；PROG-2-10361
/**
 * LifeWorks.ts — 獨特作品：品質、隨機詞條、命名與刻字、傳家寶、作品帳本（純邏輯，不依賴 cc）
 *
 * 職責：配方做成後生成「有實例 id 的獨特作品」（詞條由參與者個性與等級決定，同 seed 同結果）；
 *       改名一次、刻短語一次、傳家寶標記與傳承移交（接點 onSuccession）；
 *       帳本的存檔（併在既有 lifeSkills 欄位的 lifeWorks 鍵下）與 worksMax 壓縮。
 * 不負責：個性累積（核心 4，這裡只讀傳入的傾向值）、風雲榜與半成品（核心 5）、
 *         物品庫存實體（作品對外是 uid，庫存框架自行掛）、獎勵發放（只回意圖）。
 * Unity 對照：一個可序列化的 WorkInstance 清單加上抽詞條的純函式。
 */
import affixData from '../../../resources/data/life-work-affixes.json';
import showcaseData from '../../../resources/data/life-showcase.json';
import {
    DEFAULT_LIFE_RECIPES, LifeRecipeBook, LocalWorldFirstAdapter,
    type CraftInput, type CraftOutcome, type LifeRecipesConfig, type RecipeBookSave, type RecipeDef,
    type SlotAssignment, type WorldFirstPort, type FirstFinder,
} from './LifeRecipes';
import { LifeSkillCatalog } from './LifeSkillCatalog';
import { DEFAULT_LIFE_SKILLS, LifeSkillBook } from './LifeSkills';

const LIFE_SKILL_IDS: string[] = DEFAULT_LIFE_SKILLS.skills.map(s => s.id);
import { makeRng, pickWeighted } from './LifeSeedRng';
import { emptyPracticeQuota, normalizePracticeQuota, PRACTICE_QUOTA_SAVE_KEY, type PracticeQuotaState } from './LifeSkillPracticeQuota';
import { normalizeWorkQuota, WORK_QUOTA_SAVE_KEY } from './work/LifeWorkQuota';

export type WorkQuality = 'rough' | 'good' | 'fine' | 'heirloom';
export type AffixRarity = 'common' | 'rare' | 'legend';

export interface AffixDef {
    id: string;
    nameKey: string;
    adj: string;
    rarity: AffixRarity;
    traitBias: Record<string, number>;
    effects: Record<string, number>;
}

export interface LifeAffixConfig {
    qualityBands: Array<{ id: WorkQuality; min: number; affixCount: number }>;
    levelPoint: number;
    levelBand: Array<{ maxLv: number; mul: number }>;
    rarityBase: Record<AffixRarity, number>;
    legendMinBand: WorkQuality;
    materialBonus: number;
    /** 配方 affixBias 換算成傾向點數的倍率 */
    recipeBiasPoints: number;
    /** 個性對詞條權重的加成上限（1＝最多 +100%），避免三人傾向疊太高 */
    personalityCap: number;
    affixes: AffixDef[];
    naming: { renameMax: number; nameMaxChars: number; engravingMaxChars: number; makerMax: number };
}

export interface LifeShowcaseLimits { heirloomMax: number; worksMax: number; heirloomChainShow: number }

export function validateLifeAffixConfig(c: LifeAffixConfig, traitIds: readonly string[]): LifeAffixConfig {
    const need = (ok: boolean, msg: string): void => { if (!ok) throw new Error(`life-work-affixes: ${msg}`); };
    need(Array.isArray(c.qualityBands) && c.qualityBands.length >= 2, 'qualityBands');
    for (let i = 0; i < c.qualityBands.length; i++) {
        const b = c.qualityBands[i];
        need(b.affixCount >= 1 && b.affixCount <= 2, `qualityBands[${i}].affixCount 需 1～2`);
        if (i > 0) need(b.min > c.qualityBands[i - 1].min, 'qualityBands 門檻需遞增');
    }
    need(c.qualityBands[0].min === 0, 'qualityBands 第一檔門檻需為 0');
    need(c.qualityBands.some(b => b.id === c.legendMinBand), 'legendMinBand');
    need(c.levelPoint > 0 && c.recipeBiasPoints >= 0 && c.personalityCap >= 0 && c.materialBonus >= 0, '數值參數');
    need(Array.isArray(c.levelBand) && c.levelBand.length > 0, 'levelBand');
    need(['common', 'rare', 'legend'].every(k => (c.rarityBase as Record<string, number>)[k] > 0), 'rarityBase');
    need(Array.isArray(c.affixes) && c.affixes.length >= 2, 'affixes');
    const ids = new Set<string>();
    for (const a of c.affixes) {
        need(!!a.id && !!a.adj && !!a.nameKey && !!a.effects, `詞條欄位缺漏 ${a.id}`);
        need(!ids.has(a.id), `詞條 id 重複 ${a.id}`);
        ids.add(a.id);
        need(['common', 'rare', 'legend'].includes(a.rarity), `${a.id}.rarity`);
        for (const t of Object.keys(a.traitBias)) need(traitIds.includes(t), `${a.id}.traitBias 不認得 ${t}`);
    }
    need(c.affixes.some(a => a.rarity === 'common'), '至少一個普通詞條');
    const n = c.naming;
    need(n.renameMax >= 1 && n.nameMaxChars >= 1 && n.engravingMaxChars >= 1 && n.makerMax >= 1, 'naming');
    return c;
}

/** 傾向與詞條偏好共用的標籤集合：catalog 的標籤表 ∪ 八個後天傾向。 */
const TRAIT_IDS = ['patience', 'focus', 'strength', 'craft', 'social', 'calm', 'bold', 'wit', 'caring', 'daring'];

export const DEFAULT_LIFE_AFFIX: LifeAffixConfig = validateLifeAffixConfig(affixData as unknown as LifeAffixConfig, TRAIT_IDS);
export const DEFAULT_LIFE_SHOWCASE_LIMITS: LifeShowcaseLimits = showcaseData as unknown as LifeShowcaseLimits;

// ───────────────────────── 作品 ─────────────────────────

export interface WorkMaker { generalId: string; skillId: string; lv: number }
export interface HeirloomHolder { holderId: string; year: number }

export interface LifeWork {
    uid: string;
    recipeId: string;
    seed: string;
    quality: WorkQuality;
    score: number;
    affixIds: string[];
    customName?: string;
    engraving: { familyName: string; phrase?: string };
    makers: WorkMaker[];
    ownerId: string;
    heirloom: boolean;
    heirloomChain: HeirloomHolder[];
    createdAt: { year: number; season: number };
}

/** 壓縮後的舊作品紀錄（不能再展示）。 */
export interface WorkArchiveEntry { uid: string; name: string; score: number }

export interface WorkRollContext {
    /** generalId → 傾向值（0～100）；核心 4 上線前可省略 */
    tendencies?: Record<string, Record<string, number>>;
    materialsUsed: number;
    familyName: string;
    year: number;
    season: number;
    ownerId: string;
    uid: string;
    seed: string;
    /** 已存在作品的詞條簽章，用來避免完全相同的組合 */
    existingSignatures?: ReadonlySet<string>;
}

export function qualityOfScore(cfg: LifeAffixConfig, score: number): WorkQuality {
    let q = cfg.qualityBands[0].id;
    for (const b of cfg.qualityBands) if (score >= b.min) q = b.id;
    return q;
}

function bandIndex(cfg: LifeAffixConfig, q: WorkQuality): number { return cfg.qualityBands.findIndex(b => b.id === q); }

export function levelMul(cfg: LifeAffixConfig, avgLv: number): number {
    for (const b of cfg.levelBand) if (avgLv <= b.maxLv) return b.mul;
    return cfg.levelBand[cfg.levelBand.length - 1].mul;
}

export function workScore(cfg: LifeAffixConfig, recipe: RecipeDef, assignment: SlotAssignment[], materialsUsed: number): number {
    return recipe.baseScore + assignment.reduce((s, a) => s + a.lv * cfg.levelPoint, 0) + materialsUsed * cfg.materialBonus;
}

/** 每個候選詞條的權重：base × (1 + 個性偏好) × 等級係數（可測試）。 */
export function affixWeights(
    cfg: LifeAffixConfig, recipe: RecipeDef, assignment: SlotAssignment[], quality: WorkQuality,
    tendencies: Record<string, Record<string, number>> | undefined,
): Array<{ affix: AffixDef; weight: number }> {
    const avgLv = assignment.reduce((s, a) => s + a.lv, 0) / Math.max(1, assignment.length);
    const lvMul = levelMul(cfg, avgLv);
    const legendOk = bandIndex(cfg, quality) >= bandIndex(cfg, cfg.legendMinBand);
    const out: Array<{ affix: AffixDef; weight: number }> = [];
    for (const a of cfg.affixes) {
        if (a.rarity === 'legend' && !legendOk) continue;
        let pref = 0;
        for (const m of assignment) {
            const tend = tendencies?.[m.generalId];
            if (!tend) continue;
            for (const t of Object.keys(a.traitBias)) pref += (tend[t] ?? 0) * a.traitBias[t];
        }
        for (const t of Object.keys(recipe.affixBias)) pref += (a.traitBias[t] ?? 0) * recipe.affixBias[t] * cfg.recipeBiasPoints;
        const personality = 1 + Math.min(cfg.personalityCap, pref / 100);
        out.push({ affix: a, weight: cfg.rarityBase[a.rarity] * personality * (a.rarity === 'common' ? 1 : lvMul) });
    }
    return out;
}

export function affixSignature(recipeId: string, affixIds: readonly string[]): string {
    return `${recipeId}|${[...affixIds].sort().join(',')}`;
}

function drawAffixes(cands: Array<{ affix: AffixDef; weight: number }>, count: number, rng: () => number): string[] {
    const pool = cands.slice();
    const out: string[] = [];
    for (let i = 0; i < count && pool.length > 0; i++) {
        const k = pickWeighted(pool.map(p => p.weight), rng);
        if (k < 0) break;
        out.push(pool[k].affix.id);
        pool.splice(k, 1);
    }
    return out;
}

/** 生成一件獨特作品（同 seed 同結果）。 */
export function rollWork(
    recipe: RecipeDef, assignment: SlotAssignment[], ctx: WorkRollContext, cfg: LifeAffixConfig = DEFAULT_LIFE_AFFIX,
): LifeWork {
    const score = workScore(cfg, recipe, assignment, ctx.materialsUsed);
    const quality = qualityOfScore(cfg, score);
    const count = cfg.qualityBands.find(b => b.id === quality)!.affixCount;
    const cands = affixWeights(cfg, recipe, assignment, quality, ctx.tendencies);
    const rng = makeRng(`work:${ctx.seed}:${ctx.uid}`);
    let ids = drawAffixes(cands, count, rng);
    // 獨一無二：組合與已有作品完全相同時重擲一次（仍相同則允許）
    if (ctx.existingSignatures?.has(affixSignature(recipe.id, ids))) ids = drawAffixes(cands, count, rng);
    return {
        uid: ctx.uid, recipeId: recipe.id, seed: `${ctx.seed}:${ctx.uid}`, quality, score, affixIds: ids,
        engraving: { familyName: ctx.familyName },
        makers: assignment.map(a => ({ generalId: a.generalId, skillId: a.skillId, lv: a.lv })),
        ownerId: ctx.ownerId, heirloom: false, heirloomChain: [], createdAt: { year: ctx.year, season: ctx.season },
    };
}

// ───────────────────────── 命名與刻字 ─────────────────────────

const charCount = (s: string): number => Array.from(s).length;

/** 自動名：{第一個詞條修飾字}{配方名}。 */
export function autoWorkName(work: LifeWork, recipes: LifeRecipesConfig = DEFAULT_LIFE_RECIPES, cfg: LifeAffixConfig = DEFAULT_LIFE_AFFIX): string {
    const r = recipes.recipes.find(x => x.id === work.recipeId);
    const adj = cfg.affixes.find(a => a.id === work.affixIds[0])?.adj ?? '';
    return `${adj}${r?.name ?? work.recipeId}`;
}

export function workDisplayName(work: LifeWork, recipes?: LifeRecipesConfig, cfg?: LifeAffixConfig): string {
    return work.customName ?? autoWorkName(work, recipes, cfg);
}

/** 刻字：作者名（最多 makerMax 位）＋家族名，再接玩家短語。 */
export function engravingText(work: LifeWork, nameOf: (generalId: string) => string, cfg: LifeAffixConfig = DEFAULT_LIFE_AFFIX): string {
    const names = work.makers.slice(0, cfg.naming.makerMax).map(m => nameOf(m.generalId)).join('、');
    return `${names}・${work.engraving.familyName}${work.engraving.phrase ? `：${work.engraving.phrase}` : ''}`;
}

export type NameResult = { ok: true } | { ok: false; reason: 'empty' | 'tooLong' | 'already' };

/** 玩家改名：一次、≤ nameMaxChars、不可空白（字串敏感詞檢查由共用字串檢查負責）。 */
export function renameWork(work: LifeWork, name: string, cfg: LifeAffixConfig = DEFAULT_LIFE_AFFIX): NameResult {
    if (work.customName !== undefined) return { ok: false, reason: 'already' };
    const n = name.trim();
    if (n.length === 0) return { ok: false, reason: 'empty' };
    if (charCount(n) > cfg.naming.nameMaxChars) return { ok: false, reason: 'tooLong' };
    work.customName = n;
    return { ok: true };
}

/** 玩家加一句刻字短語：一次、≤ engravingMaxChars。 */
export function engraveWork(work: LifeWork, phrase: string, cfg: LifeAffixConfig = DEFAULT_LIFE_AFFIX): NameResult {
    if (work.engraving.phrase !== undefined) return { ok: false, reason: 'already' };
    const p = phrase.trim();
    if (p.length === 0) return { ok: false, reason: 'empty' };
    if (charCount(p) > cfg.naming.engravingMaxChars) return { ok: false, reason: 'tooLong' };
    work.engraving.phrase = p;
    return { ok: true };
}

// ───────────────────────── 帳本 ─────────────────────────

export interface LifeWorksSnapshot {
    v: 1;
    nextUid: number;
    works: Record<string, LifeWork>;
    archive: WorkArchiveEntry[];
    recipeBook: RecipeBookSave;
    worldFirst: Record<string, FirstFinder>;
    fame: number;
}

export interface LifeCraftInput extends Omit<CraftInput, 'seed'> {
    /** 缺省＝第一位參與者 */
    ownerId?: string;
    tendencies?: Record<string, Record<string, number>>;
    /** 同一次動作的可重現種子；省略則用帳本計數 */
    seed?: string;
}

export interface LifeCraftResult { outcome: CraftOutcome; work?: LifeWork }

/** 傳承完成事件載荷（接 doc_spec_1495，事件名暫稱 lineage.succession.done）。 */
export interface SuccessionDone { fromGeneralId: string; toGeneralIds: string[]; year: number }

export class LifeWorksLedger {
    private readonly _works = new Map<string, LifeWork>();
    private _archive: WorkArchiveEntry[] = [];
    private _nextUid = 1;
    private _renown = 0;
    private readonly _book: LifeRecipeBook;
    private readonly _worldFirst: WorldFirstPort;

    public constructor(
        private readonly _recipes: LifeRecipesConfig = DEFAULT_LIFE_RECIPES,
        private readonly _affix: LifeAffixConfig = DEFAULT_LIFE_AFFIX,
        private readonly _limits: LifeShowcaseLimits = DEFAULT_LIFE_SHOWCASE_LIMITS,
        saved?: LifeWorksSnapshot,
        worldFirst?: WorldFirstPort,
        catalog: LifeSkillCatalog = new LifeSkillCatalog(),
    ) {
        this._worldFirst = worldFirst ?? new LocalWorldFirstAdapter(saved?.worldFirst);
        this._book = new LifeRecipeBook(_recipes, catalog, this._worldFirst, saved?.recipeBook);
        if (saved) {
            this._nextUid = saved.nextUid;
            this._renown = saved.fame;
            this._archive = saved.archive.map(a => ({ ...a }));
            for (const k of Object.keys(saved.works)) this._works.set(k, cloneWork(saved.works[k]));
        }
    }

    public get book(): LifeRecipeBook { return this._book; }
    public get fame(): number { return this._renown; }
    public get worksCount(): number { return this._works.size; }

    /** 完全沒動過（存檔可省略）。 */
    public isEmpty(): boolean { return this._nextUid === 1 && this._renown === 0 && Object.keys(this._book.snapshot()).length === 0; }
    public get archive(): readonly WorkArchiveEntry[] { return this._archive; }

    public work(uid: string): LifeWork | undefined { return this._works.get(uid); }
    public allWorks(): LifeWork[] { return Array.from(this._works.values()); }

    /** 獎勵框架的 fame handler 呼叫入口（名聲只換生活層好處）。 */
    public grantFame(amount: number): void { this._renown += Math.max(0, amount); }

    private signatures(): Set<string> {
        const s = new Set<string>();
        this._works.forEach(w => s.add(affixSignature(w.recipeId, w.affixIds)));
        return s;
    }

    /** 試做；成功時生成作品入帳。庫存／精力／獎勵由呼叫端依 outcome.plan／rewards 交共用框架。 */
    public craft(input: LifeCraftInput): LifeCraftResult {
        const seed = input.seed ?? `craft:${this._nextUid}:${input.year}:${input.season}`;
        const outcome = this._book.tryCraft({ ...input, seed });
        if (outcome.kind !== 'success') return { outcome };
        const uid = `w_${this._nextUid++}`;
        const work = rollWork(outcome.recipe, outcome.assignment, {
            tendencies: input.tendencies, materialsUsed: outcome.plan.cost.length, familyName: input.familyName,
            year: input.year, season: input.season, ownerId: input.ownerId ?? input.participants[0].generalId,
            uid, seed, existingSignatures: this.signatures(),
        }, this._affix);
        this._works.set(uid, work);
        this.compress();
        return { outcome, work };
    }

    /**
     * 專屬玩法成品直接入帳本（PROG-2-12179）：練習小遊戲做出的成品（如鑄劍）不走配方試做，
     * 以玩法算出的分數定品質，名稱由呼叫端依成品表與語系帶入。回傳新作品。
     */
    public addPracticeWork(input: { recipeId: string; name: string; score: number; generalId: string; skillId: string; lv: number; familyName: string; year: number; season: number; seed?: string }): LifeWork {
        const uid = `w_${this._nextUid++}`;
        const work: LifeWork = {
            uid, recipeId: input.recipeId, seed: input.seed ?? `practice:${uid}:${input.year}:${input.season}`,
            quality: qualityOfScore(this._affix, input.score), score: input.score, affixIds: [], customName: input.name,
            engraving: { familyName: input.familyName }, makers: [{ generalId: input.generalId, skillId: input.skillId, lv: input.lv }],
            ownerId: input.generalId, heirloom: false, heirloomChain: [], createdAt: { year: input.year, season: input.season },
        };
        this._works.set(uid, work);
        this.compress();
        return work;
    }

    public rename(uid: string, name: string): NameResult {
        const w = this._works.get(uid);
        return w ? renameWork(w, name, this._affix) : { ok: false, reason: 'empty' };
    }

    public engrave(uid: string, phrase: string): NameResult {
        const w = this._works.get(uid);
        return w ? engraveWork(w, phrase, this._affix) : { ok: false, reason: 'empty' };
    }

    public heirloomCount(): number { let n = 0; this._works.forEach(w => { if (w.heirloom) n++; }); return n; }

    /** 標為傳家寶（上限 heirloomMax；失敗作不在帳本，天然排除）。 */
    public markHeirloom(uid: string, year: number): boolean {
        const w = this._works.get(uid);
        if (!w || w.heirloom || this.heirloomCount() >= this._limits.heirloomMax) return false;
        w.heirloom = true;
        w.heirloomChain = [{ holderId: w.ownerId, year }];
        return true;
    }

    /** 傳家寶鎖定：不能分解或賣店。 */
    public canDissolve(uid: string): boolean { const w = this._works.get(uid); return !!w && !w.heirloom; }

    /** 從帳本移除作品（雜貨鋪賣出用）；傳家寶不可移除，回 false。存檔由呼叫端寫。 */
    public removeWork(uid: string): boolean {
        if (!this.canDissolve(uid)) return false;
        return this._works.delete(uid);
    }

    /** 作品送人後移出帳本；傳家寶不給送（同分解鎖定）。找不到或不可送回 undefined。 */
    public take(uid: string): LifeWork | undefined {
        const w = this._works.get(uid);
        if (!w || w.heirloom) return undefined;
        this._works.delete(uid);
        return w;
    }

    /** 傳了幾代（初始持有者不算一代）。 */
    public generations(uid: string): number { return Math.max(0, (this._works.get(uid)?.heirloomChain.length ?? 0) - 1); }

    /** 圖鑑展示最近 heirloomChainShow 位持有者（新→舊）。 */
    public recentHolders(uid: string): HeirloomHolder[] {
        const c = this._works.get(uid)?.heirloomChain ?? [];
        return c.slice(-this._limits.heirloomChainShow).reverse();
    }

    /**
     * 傳承完成：把 fromGeneralId 名下的傳家寶移交給新家主（toGeneralIds[0]），
     * 鏈上追加持有者；主角名下同樣處理。回傳移交的 uid。
     */
    public onSuccession(ev: SuccessionDone): string[] {
        const to = ev.toGeneralIds[0];
        const moved: string[] = [];
        if (!to) return moved;
        this._works.forEach(w => {
            if (!w.heirloom || w.ownerId !== ev.fromGeneralId) return;
            w.ownerId = to;
            w.heirloomChain.push({ holderId: to, year: ev.year });
            moved.push(w.uid);
        });
        return moved;
    }

    /** 超過 worksMax：最舊的「非傳家」作品壓成 {uid,name,score}。 */
    private compress(): void {
        const max = this._limits.worksMax;
        if (this._works.size <= max) return;
        const cands = Array.from(this._works.values()).filter(w => !w.heirloom);
        const over = this._works.size - max;
        for (const w of cands.slice(0, over)) {
            this._archive.push({ uid: w.uid, name: workDisplayName(w, this._recipes, this._affix), score: w.score });
            this._works.delete(w.uid);
        }
    }

    public snapshot(): LifeWorksSnapshot {
        const works: Record<string, LifeWork> = {};
        this._works.forEach((w, k) => { works[k] = cloneWork(w); });
        const wf = this._worldFirst as Partial<LocalWorldFirstAdapter>;
        return {
            v: 1, nextUid: this._nextUid, works, archive: this._archive.map(a => ({ ...a })),
            recipeBook: this._book.snapshot(), worldFirst: wf.snapshot ? wf.snapshot() : {}, fame: this._renown,
        };
    }
}

function cloneWork(w: LifeWork): LifeWork {
    return {
        ...w, affixIds: [...w.affixIds], engraving: { ...w.engraving },
        makers: w.makers.map(m => ({ ...m })), heirloomChain: w.heirloomChain.map(h => ({ ...h })), createdAt: { ...w.createdAt },
    };
}

// ───────────────────────── 存檔：併入既有 lifeSkills 欄位 ─────────────────────────

/** 作品帳本存在既有 lifeSkills 欄位的這個鍵下（不新增存檔欄位）；其餘鍵是武將 id → 技能經驗。 */
export const LIFE_WORKS_SAVE_KEY = 'lifeWorks';

export type LifeSkillsSave = Record<string, Record<string, number> | LifeWorksSnapshot>;

/** 生活層 id（zhang_fei）→ 正式名冊 id（zhang-fei）；舊版練習入口會寫生活層 id，載入時併回正式 id */
export function realGeneralKeyOf(key: string): string {
    // 正式 id 本身就含底線（生成配偶、開局小苗與其子嗣）：不改寫
    if (/spouse_gen_|child_/.test(key)) return key;
    // 之前被誤改成連字號存檔的鍵，還原回正式 id
    if (/^spouse-gen-|^child-starter-seedling$/.test(key)) return key.replace(/-/g, '_');
    return key.includes('_') ? key.replace(/_/g, '-') : key;
}

/** 兩筆同一武將的技能經驗相加（練習經驗是逐次累積，併檔不丟經驗） */
function addExpRecords(into: Record<string, number>, from: Record<string, unknown>): void {
    for (const [skill, v] of Object.entries(from)) {
        if (typeof v === 'number' && Number.isFinite(v)) into[skill] = (into[skill] ?? 0) + v;
    }
}

export function splitLifeSkillsSave(saved?: LifeSkillsSave): { exp: Record<string, Record<string, number>>; works?: LifeWorksSnapshot; quota: PracticeQuotaState; workQuota: PracticeQuotaState } {
    const exp: Record<string, Record<string, number>> = {};
    // 舊 ID（生活層 id）的經驗是「起始種子之上的額外練習」；正式 id 的存檔則是絕對值
    const legacyExp: Record<string, Record<string, number>> = {};
    let works: LifeWorksSnapshot | undefined;
    let quota: PracticeQuotaState = emptyPracticeQuota();
    const workQuota = normalizeWorkQuota(saved?.[WORK_QUOTA_SAVE_KEY]);
    if (saved) {
        for (const k of Object.keys(saved)) {
            if (k === WORK_QUOTA_SAVE_KEY) continue;
            const rowRaw = saved[k] as unknown;
            // 壞資料（null、字串、陣列）不當機也不當成武將經驗，直接略過；作品帳本與練習次數鍵照舊處理
            if (k !== LIFE_WORKS_SAVE_KEY && k !== PRACTICE_QUOTA_SAVE_KEY && (!rowRaw || typeof rowRaw !== 'object' || Array.isArray(rowRaw))) continue;
            if (k === LIFE_WORKS_SAVE_KEY) works = saved[k] as LifeWorksSnapshot;
            else if (k === PRACTICE_QUOTA_SAVE_KEY) quota = normalizePracticeQuota(saved[k]);
            else {
                const key = realGeneralKeyOf(k);
                // 只有生活層寫法（含底線且被改寫）是「種子之上的額外練習」；其餘含還原鍵都是絕對值
                if (key === k || !k.includes('_')) {
                    exp[key] ??= {};
                    addExpRecords(exp[key], saved[k] as Record<string, unknown>);
                } else {
                    legacyExp[key] ??= {};
                    addExpRecords(legacyExp[key], saved[k] as Record<string, unknown>);
                }
            }
        }
    }
    // 只要有舊 ID 經驗或正式 id 缺技能欄位，缺的技能先補起始種子，再加上舊 ID 的額外練習（否則 entry 存在會跳過種子）
    const seedBook = new LifeSkillBook();
    for (const key of new Set([...Object.keys(legacyExp), ...Object.keys(exp)])) {
        const legacy = legacyExp[key];
        const row = (exp[key] ??= {});
        // 只有舊 ID 經驗併入時才補起始種子（舊 ID 的經驗是種子之上的額外練習）；其餘 entry 維持原樣
        if (legacy) {
            for (const skill of LIFE_SKILL_IDS) {
                if (row[skill] === undefined) row[skill] = seedBook.exp(key, skill);
            }
        }
        if (legacy) addExpRecords(row, legacy);
    }
    // 練習次數同樣併回正式 id（共用一季 3 次上限，兩邊計數相加）
    const counts: Record<string, number> = {};
    for (const [k, v] of Object.entries(quota.counts)) {
        const key = realGeneralKeyOf(k);
        counts[key] = (counts[key] ?? 0) + v;
    }
    quota = { season: quota.season, counts };
    return { exp, works, quota, workQuota };
}

/** 回傳 undefined＝兩邊都空，存檔省略此欄位。quota 為本季練習次數（PROG-2-10555）、workQuota 為本季打工次數，空則不寫。 */
export function mergeLifeSkillsSave(exp: Record<string, Record<string, number>>, works: LifeWorksLedger, quota?: PracticeQuotaState, workQuota?: PracticeQuotaState): LifeSkillsSave | undefined {
    const out: LifeSkillsSave = { ...exp };
    if (!works.isEmpty()) out[LIFE_WORKS_SAVE_KEY] = works.snapshot();
    if (quota && Object.keys(quota.counts).length > 0) out[PRACTICE_QUOTA_SAVE_KEY] = quota as unknown as Record<string, number>;
    if (workQuota && Object.keys(workQuota.counts).length > 0) out[WORK_QUOTA_SAVE_KEY] = workQuota as unknown as Record<string, number>;
    return Object.keys(out).length > 0 ? out : undefined;
}
