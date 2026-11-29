// @spec-source → Q版生活技能深化與配方作品風雲榜規格書 QLIFE-05（doc_spec_1519，分片 1520）§2；PROG-2-10361
/**
 * LifeRecipes.ts — 配方發現：只比技能集合、試錯、剪影＋提示、首位發現記名、全服首發介面（純邏輯，不依賴 cc）
 *
 * 職責：載入並驗證 life-skill-works.json 的配方（PM 裁決：作品表與配方表合併為同一張）；
 *       tryCraft 判定成功／差一點／缺材料／怪東西；配方本（recipeBook）的存檔與圖鑑檢視。
 * 不負責：作品實體與詞條（LifeWorks.ts）、材料與精力的實際扣除（回傳 plan，由物品庫存／精力命令層執行）、
 *         獎勵發放（回傳意圖，走獎勵框架 reward.claim）。
 * Unity 對照：一個配方 ScriptableObject 清單加上純函式的比對器與一份可序列化的圖鑑進度。
 */
import worksData from '../../../resources/data/life-skill-works.json';
import { DEFAULT_LIFE_CATALOG, LifeSkillCatalog } from './LifeSkillCatalog';
import { makeRng } from './LifeSeedRng';

export type LifeGender = 'male' | 'female';

export interface RecipeSlot { skillId: string; minLv: number }
export type RecipeKind = 'display' | 'gift' | 'tool';

export interface RecipeDef {
    id: string;
    nameKey: string;
    name: string;
    hintKey: string;
    hint: string;
    hint2Key: string;
    hint2: string;
    silhouette: string;
    participants: RecipeSlot[];
    materials: string[];
    steps: number;
    kind: RecipeKind;
    baseScore: number;
    needBatch: number;
    affixBias: Record<string, number>;
}

export interface JunkDef { id: string; name: string; quip: string }

export interface LifeRecipesConfig {
    activeBatch: number;
    trialCost: { itemId: string; count: number };
    workEnergyCost: number;
    hintTierFailCount: number;
    firstFind: { bundleId: string; worldFirstBundleId: string; titleId: string; source: string };
    worldFirst: { enabled: boolean; titleId: string; source: string };
    pronoun: Record<LifeGender, string>;
    junk: JunkDef[];
    lines: { found: string; almost: string; junk: string; needMaterial: string };
    recipes: RecipeDef[];
    categories: Record<string, unknown>;
}

export function validateLifeRecipes(c: LifeRecipesConfig, catalog: LifeSkillCatalog): LifeRecipesConfig {
    const need = (ok: boolean, msg: string): void => { if (!ok) throw new Error(`life-skill-works(recipes): ${msg}`); };
    need(c.activeBatch >= 1, 'activeBatch');
    need(!!c.trialCost && !!c.trialCost.itemId && c.trialCost.count >= 0, 'trialCost');
    need(c.workEnergyCost >= 0 && c.hintTierFailCount >= 1, 'workEnergyCost／hintTierFailCount');
    need(!!c.firstFind && !!c.firstFind.bundleId && !!c.firstFind.worldFirstBundleId, 'firstFind');
    need(!!c.pronoun && !!c.pronoun.male && !!c.pronoun.female, 'pronoun（台詞性別參數）');
    need(Array.isArray(c.junk) && c.junk.length > 0, 'junk');
    for (const j of c.junk) need(!!j.id && !!j.name && j.quip.indexOf('{name}') >= 0, `junk ${j.id}`);
    for (const k of ['found', 'almost', 'junk', 'needMaterial'] as const) need(!!c.lines?.[k], `lines.${k}`);
    need(Array.isArray(c.recipes) && c.recipes.length > 0, 'recipes');
    const ids = new Set<string>();
    for (const r of c.recipes) {
        need(!!r.id && !!r.name && !!r.nameKey && !!r.hint && !!r.hintKey && !!r.hint2 && !!r.hint2Key && !!r.silhouette, `配方欄位缺漏 ${r.id}`);
        need(!ids.has(r.id), `配方 id 重複 ${r.id}`);
        ids.add(r.id);
        need(Array.isArray(r.participants) && r.participants.length >= 2 && r.participants.length <= 3, `${r.id} 需 2～3 項技能`);
        need(new Set(r.participants.map(p => p.skillId)).size === r.participants.length, `${r.id} 技能重複`);
        need(r.steps >= 1 && r.steps <= 3 && r.baseScore >= 0 && r.needBatch >= 1, `${r.id} steps／baseScore／needBatch`);
        need(['display', 'gift', 'tool'].includes(r.kind), `${r.id}.kind`);
        need(Array.isArray(r.materials), `${r.id}.materials`);
        for (const p of r.participants) {
            need(catalog.has(p.skillId), `${r.id} 技能不在目錄：${p.skillId}`);
            need(p.minLv >= 1, `${r.id}.minLv`);
            // 提示句規則：必須點名所有參與技能的口語名
            need(r.hint.indexOf(catalog.shortName(p.skillId)) >= 0, `${r.id} 提示句需含口語名「${catalog.shortName(p.skillId)}」`);
        }
        // 保底提示（hint2）直接說出其中一項技能名
        need(r.participants.some(p => r.hint2.indexOf(catalog.shortName(p.skillId)) >= 0), `${r.id} 保底提示需點出一項技能`);
    }
    return c;
}

export const DEFAULT_LIFE_RECIPES: LifeRecipesConfig =
    validateLifeRecipes(worksData as unknown as LifeRecipesConfig, new LifeSkillCatalog(DEFAULT_LIFE_CATALOG));

// ───────────────────────── 輸入與結果 ─────────────────────────

export interface CraftParticipant {
    generalId: string;
    name?: string;
    gender?: LifeGender;
    /** 各技能等級（Lv0 或缺項＝沒學過） */
    levels: Record<string, number>;
}

export interface CraftInput {
    participants: CraftParticipant[];
    /** 放進去的材料（0～1 份，亦可多份由配方決定） */
    materials?: string[];
    /** 目前持有量查詢；省略＝視為都有 */
    inventory?: (itemId: string) => number;
    /** 可重現的亂數種子（怪東西抽選用） */
    seed: string;
    familyName: string;
    year: number;
    season: number;
}

export interface SlotAssignment { skillId: string; generalId: string; lv: number }
export interface CostLine { itemId: string; count: number }
export interface RewardIntent { bundleId: string; grantKey: string; source: { kind: string; ref: string } }

export interface FirstFinder { generalIds: string[]; familyName: string; year: number; season: number }

export interface CraftPlan {
    /** 要扣的材料（交物品庫存命令層） */
    cost: CostLine[];
    /** 每位參與者扣的精力檔數（交精力命令層） */
    energyCostEach: number;
}

export type CraftOutcome =
    | { kind: 'invalid'; reason: string }
    | { kind: 'success'; recipe: RecipeDef; assignment: SlotAssignment[]; firstFind: boolean; rewards: RewardIntent[]; plan: CraftPlan; lines: string[] }
    | { kind: 'almost'; recipeId: string; generalId: string; skillId: string; plan: CraftPlan; lines: string[] }
    | { kind: 'needMaterial'; recipe: RecipeDef; missing: string[]; plan: CraftPlan; lines: string[] }
    | { kind: 'junk'; junk: JunkDef; plan: CraftPlan; lines: string[] };

// ───────────────────────── 全服首發（介面＋單機 adapter） ─────────────────────────

export interface WorldFirstClaim { granted: boolean; holder: FirstFinder }

/**
 * 全服首發 port：首位做出某獨特作品者全服留名＋小稱號。
 * 伺服器版同一個 API 形狀；單機 adapter 只記本機（authoritative=false，不發全服獎勵）。
 */
export interface WorldFirstPort {
    /** 是否為權威端（伺服器）；非權威時只記錄、不發全服首發獎勵 */
    readonly authoritative: boolean;
    claim(recipeId: string, finder: FirstFinder): WorldFirstClaim;
    holderOf(recipeId: string): FirstFinder | null;
}

export class LocalWorldFirstAdapter implements WorldFirstPort {
    public readonly authoritative = false;
    private readonly _held = new Map<string, FirstFinder>();

    public constructor(saved?: Record<string, FirstFinder>) {
        if (saved) for (const k of Object.keys(saved)) this._held.set(k, { ...saved[k], generalIds: [...saved[k].generalIds] });
    }

    public claim(recipeId: string, finder: FirstFinder): WorldFirstClaim {
        const cur = this._held.get(recipeId);
        if (cur) return { granted: false, holder: cur };
        const f = { ...finder, generalIds: [...finder.generalIds] };
        this._held.set(recipeId, f);
        return { granted: true, holder: f };
    }

    public holderOf(recipeId: string): FirstFinder | null { return this._held.get(recipeId) ?? null; }

    public snapshot(): Record<string, FirstFinder> {
        const o: Record<string, FirstFinder> = {};
        this._held.forEach((v, k) => { o[k] = { ...v, generalIds: [...v.generalIds] }; });
        return o;
    }
}

// ───────────────────────── 配方本 ─────────────────────────

export interface RecipeEntrySave {
    found: boolean;
    firstFinder?: FirstFinder;
    tries: number;
    /** 「選對 1 項技能」連續失敗次數（保底提示用） */
    hintFails: number;
}

export type RecipeBookSave = Record<string, RecipeEntrySave>;

export interface RecipeBookViewEntry {
    id: string;
    found: boolean;
    silhouette: string;
    /** 已發現才有 */
    name?: string;
    nameKey?: string;
    /** 提示句（未發現顯示；已發現也保留） */
    hint: string;
    hintKey: string;
    needPeople: number;
    /** 每格一個分類圖示（看得出缺哪種人，不揭露答案） */
    slotCategories: string[];
    firstFinder?: FirstFinder;
    worldFirst?: FirstFinder;
}

export function renderLine(tpl: string, vars: Record<string, string>): string {
    return tpl.replace(/\{(\w+)\}/g, (_m, k: string) => vars[k] ?? '');
}

/** 找出能把每格技能分給不同武將的指派；strict＝要求達到 minLv，否則只要求學過（Lv ≥ 1）。 */
export function matchSlots(slots: RecipeSlot[], people: CraftParticipant[], strict: boolean): SlotAssignment[] | null {
    if (slots.length !== people.length) return null;
    const used = new Array<boolean>(people.length).fill(false);
    const out: SlotAssignment[] = [];
    const go = (i: number): boolean => {
        if (i === slots.length) return true;
        for (let p = 0; p < people.length; p++) {
            if (used[p]) continue;
            const lv = people[p].levels[slots[i].skillId] ?? 0;
            if (lv < (strict ? slots[i].minLv : 1)) continue;
            used[p] = true;
            out.push({ skillId: slots[i].skillId, generalId: people[p].generalId, lv });
            if (go(i + 1)) return true;
            out.pop();
            used[p] = false;
        }
        return false;
    };
    return go(0) ? out : null;
}

export class LifeRecipeBook {
    private readonly _e = new Map<string, RecipeEntrySave>();

    public constructor(
        private readonly _cfg: LifeRecipesConfig = DEFAULT_LIFE_RECIPES,
        private readonly _catalog: LifeSkillCatalog = new LifeSkillCatalog(),
        private readonly _worldFirst: WorldFirstPort = new LocalWorldFirstAdapter(),
        saved?: RecipeBookSave,
    ) {
        if (saved) for (const k of Object.keys(saved)) this._e.set(k, { ...saved[k] });
    }

    private entry(id: string): RecipeEntrySave {
        let e = this._e.get(id);
        if (!e) { e = { found: false, tries: 0, hintFails: 0 }; this._e.set(id, e); }
        return e;
    }

    /** 目前開放的配方（needBatch 不超過 activeBatch）。 */
    public activeRecipes(): RecipeDef[] { return this._cfg.recipes.filter(r => r.needBatch <= this._cfg.activeBatch); }

    public isFound(id: string): boolean { return this._e.get(id)?.found === true; }
    public firstFinderOf(id: string): FirstFinder | null { return this._e.get(id)?.firstFinder ?? null; }
    /** 1＝一般提示，2＝保底直白提示 */
    public hintTier(id: string): 1 | 2 { return (this._e.get(id)?.hintFails ?? 0) >= this._cfg.hintTierFailCount ? 2 : 1; }

    private plan(cost: CostLine[]): CraftPlan { return { cost, energyCostEach: this._cfg.workEnergyCost }; }

    private pron(p: CraftParticipant): string { return this._cfg.pronoun[p.gender ?? 'male']; }

    /** 試做。純判定：不動庫存與精力，只回 plan；配方本狀態（試做次數、保底、首發）會更新。 */
    public tryCraft(input: CraftInput): CraftOutcome {
        const people = input.participants;
        if (people.length < 2 || people.length > 3) return { kind: 'invalid', reason: '需 2～3 位武將' };
        if (new Set(people.map(p => p.generalId)).size !== people.length) return { kind: 'invalid', reason: '同一位武將只能佔一格' };
        const mats = input.materials ?? [];
        const have = (id: string): number => (input.inventory ? input.inventory(id) : Number.MAX_SAFE_INTEGER);

        const active = this.activeRecipes();
        let almost: { r: RecipeDef; a: SlotAssignment[] } | null = null;
        for (const r of active) {
            const strict = matchSlots(r.participants, people, true);
            if (strict) {
                const missing = r.materials.filter(m => mats.indexOf(m) < 0 || have(m) < 1);
                if (missing.length > 0) {
                    return { kind: 'needMaterial', recipe: r, missing, plan: this.plan([]), lines: [renderLine(this._cfg.lines.needMaterial, { items: missing.join('、') })] };
                }
                return this.succeed(r, strict, people, input);
            }
            if (!almost) {
                const loose = matchSlots(r.participants, people, false);
                if (loose) almost = { r, a: loose };
            }
        }
        if (almost) {
            // 選對組合但某人不夠熟：點出等級最不足的一格，不扣料
            const idx = almost.r.participants.findIndex((s, i) => almost!.a[i].lv < s.minLv);
            const slot = almost.r.participants[idx];
            const who = people.find(p => p.generalId === almost!.a[idx].generalId)!;
            return {
                kind: 'almost', recipeId: almost.r.id, generalId: who.generalId, skillId: slot.skillId, plan: this.plan([]),
                lines: [renderLine(this._cfg.lines.almost, { name: who.name ?? who.generalId, skill: this._catalog.shortName(slot.skillId), pron: this.pron(who) })],
            };
        }
        return this.fail(people, active, input, have);
    }

    private succeed(r: RecipeDef, assignment: SlotAssignment[], people: CraftParticipant[], input: CraftInput): CraftOutcome {
        const e = this.entry(r.id);
        e.tries++;
        e.hintFails = 0;
        const rewards: RewardIntent[] = [];
        let firstFind = false;
        if (!e.found) {
            e.found = true;
            firstFind = true;
            e.firstFinder = { generalIds: people.map(p => p.generalId), familyName: input.familyName, year: input.year, season: input.season };
            rewards.push({ bundleId: this._cfg.firstFind.bundleId, grantKey: `${this._cfg.firstFind.source}:${r.id}`, source: { kind: this._cfg.firstFind.source, ref: r.id } });
            if (this._cfg.worldFirst.enabled) {
                const claim = this._worldFirst.claim(r.id, e.firstFinder);
                if (claim.granted && this._worldFirst.authoritative) {
                    rewards.push({ bundleId: this._cfg.firstFind.worldFirstBundleId, grantKey: `${this._cfg.worldFirst.source}:${r.id}`, source: { kind: this._cfg.worldFirst.source, ref: r.id } });
                }
            }
        }
        const lead = people[0];
        return {
            kind: 'success', recipe: r, assignment, firstFind, rewards,
            plan: this.plan(r.materials.map(m => ({ itemId: m, count: 1 }))),
            lines: [renderLine(this._cfg.lines.found, { name: lead.name ?? lead.generalId, pron: this.pron(lead), work: r.name })],
        };
    }

    private fail(people: CraftParticipant[], active: RecipeDef[], input: CraftInput, have: (id: string) => number): CraftOutcome {
        const owned = new Set<string>();
        for (const p of people) for (const k of Object.keys(p.levels)) if ((p.levels[k] ?? 0) >= 1) owned.add(k);
        for (const r of active) {
            const e = this.entry(r.id);
            if (e.found) continue;
            // 選對 1 項技能卻沒做成 → 保底計數
            if (r.participants.some(s => owned.has(s.skillId))) { e.tries++; e.hintFails++; }
        }
        const rng = makeRng(`junk:${input.seed}`);
        const junk = this._cfg.junk[Math.floor(rng() * this._cfg.junk.length)];
        const tc = this._cfg.trialCost;
        const cost = tc.count > 0 && have(tc.itemId) >= tc.count ? [{ itemId: tc.itemId, count: tc.count }] : [];
        const lead = people[0];
        return {
            kind: 'junk', junk, plan: this.plan(cost),
            lines: [renderLine(this._cfg.lines.junk, { quip: renderLine(junk.quip, { name: lead.name ?? lead.generalId, pron: this.pron(lead) }) })],
        };
    }

    /** 圖鑑檢視：未發現只給剪影＋提示句＋人數＋每格分類圖示，不揭露名字。 */
    public getRecipeBookView(): RecipeBookViewEntry[] {
        return this.activeRecipes().map(r => {
            const e = this._e.get(r.id);
            const found = e?.found === true;
            const tier2 = this.hintTier(r.id) === 2;
            return {
                id: r.id,
                found,
                silhouette: r.silhouette,
                ...(found ? { name: r.name, nameKey: r.nameKey } : {}),
                hint: tier2 ? r.hint2 : r.hint,
                hintKey: tier2 ? r.hint2Key : r.hintKey,
                needPeople: r.participants.length,
                slotCategories: r.participants.map(s => this._catalog.skill(s.skillId)!.category),
                ...(e?.firstFinder ? { firstFinder: e.firstFinder } : {}),
                ...(this._worldFirst.holderOf(r.id) ? { worldFirst: this._worldFirst.holderOf(r.id)! } : {}),
            };
        });
    }

    public snapshot(): RecipeBookSave {
        const o: RecipeBookSave = {};
        this._e.forEach((v, k) => { o[k] = { ...v, ...(v.firstFinder ? { firstFinder: { ...v.firstFinder, generalIds: [...v.firstFinder.generalIds] } } : {}) }; });
        return o;
    }
}
