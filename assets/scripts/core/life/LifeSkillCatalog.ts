// @spec-source → Q版生活技能深化與配方作品風雲榜規格書 QLIFE-05（doc_spec_1519，分片 1520）§1；PROG-2-10361
/**
 * LifeSkillCatalog.ts — 生活技能目錄：分類、屬性標籤、口語名、個性增長、怪癖（純邏輯，不依賴 cc）
 *
 * 職責：載入並驗證 life-skill-catalog.json；提供依分類／標籤查技能。新增技能只改 JSON，程式不寫死技能 id。
 * 不負責：經驗結算（LifeSkills.ts）、配方與作品（LifeRecipes.ts／LifeWorks.ts）。
 * Unity 對照：一份 ScriptableObject 技能目錄加上載入時的驗證。
 */
import catalogData from '../../../resources/data/life-skill-catalog.json';
import configData from '../../../resources/data/life-skills-config.json';
import scenesData from '../../../resources/data/life-scenes.json';

export interface LifeCatalogQuirk { id: string; textKey: string; text: string }

export interface LifeCatalogSkill {
    id: string;
    legacy: boolean;
    batch: number;
    category: string;
    tags: string[];
    shortName: string;
    gain: Record<string, number>;
    quirks: LifeCatalogQuirk[];
    /** 以下只有非 legacy 項自帶（legacy 項的經驗與白因子留在 life-skills-config.json） */
    nameKey?: string;
    name?: string;
    scenes?: string[];
    festivals?: Array<{ id: string; scene: string }>;
    statWeights?: Record<string, number>;
    factorKey?: string | null;
    factorNameKey?: string;
    factorEffect?: { life: Record<string, number>; combat: Record<string, number> };
    /** 暫定數值旗標（規格標 provisional 者）；validate 只檢查型別，不改寫。 */
    provisional?: boolean;
    /** 經驗曲線與練習參數（非 legacy 項必填；legacy 項留在 life-skills-config.json）。 */
    levelExp?: number[];
    baseExp?: number;
    hobbyMul?: number;
    energyMul?: Record<string, number>;
}

export interface LifeCatalogEntry { id: string; nameKey: string; name: string }

export interface LifeSkillCatalogFile {
    schema: string;
    tagCountMin: number;
    tagCountMax: number;
    plannedScenes: string[];
    categories: LifeCatalogEntry[];
    tags: LifeCatalogEntry[];
    skills: LifeCatalogSkill[];
}

/** 驗證所需的外部資料（便於測試注入）。 */
export interface LifeCatalogContext {
    /** life-skills-config.json 的技能 id 與其 plannedScenes */
    configSkillIds: string[];
    configPlannedScenes: string[];
    sceneIds: string[];
    /** life-skills-config.json 既有 legacy 白因子 key；非 legacy 技能不得與之衝突。 */
    configFactorKeys?: string[];
    /** 技能最高等級（與 life-skills-config.json 的 maxLevel 相同）；非 legacy 項的 levelExp 長度需吻合。 */
    maxLevel?: number;
}

/** legacy 項不得重複填的經驗／場景／白因子欄位（以 life-skills-config.json 為準）。 */
/** 白因子 key 格式：life_ 前綴＋小寫英數與底線。 */
const FACTOR_KEY_RE = /^life_[a-z][a-z0-9_]*$/;

const LEGACY_FORBIDDEN = ['baseExp', 'hobbyMul', 'levelExp', 'energyMul', 'scenes', 'festivals', 'statWeights', 'factorKey', 'factorNameKey', 'factorEffect'];

export function validateLifeSkillCatalog(c: LifeSkillCatalogFile, ctx: LifeCatalogContext): LifeSkillCatalogFile {
    const need = (ok: boolean, msg: string): void => { if (!ok) throw new Error(`life-skill-catalog: ${msg}`); };
    need(Array.isArray(c.categories) && c.categories.length > 0, 'categories');
    need(Array.isArray(c.tags) && c.tags.length > 0, 'tags');
    need(Array.isArray(c.skills) && c.skills.length > 0, 'skills');
    need(c.tagCountMin >= 1 && c.tagCountMax >= c.tagCountMin, 'tagCountMin／tagCountMax');
    const cats = new Set(c.categories.map(x => x.id));
    const tags = new Set(c.tags.map(x => x.id));
    need(cats.size === c.categories.length, '分類 id 重複');
    need(tags.size === c.tags.length, '標籤 id 重複');
    const planned = new Set([...c.plannedScenes, ...ctx.configPlannedScenes]);
    const scenes = new Set(ctx.sceneIds);
    const ids = new Set<string>();
    const shorts = new Set<string>();
    const factorKeys = new Set<string>();
    const cfgFactorKeys = new Set(ctx.configFactorKeys ?? []);
    for (const s of c.skills) {
        need(!!s.id && !!s.shortName, `技能欄位缺漏 ${s.id}`);
        need(!ids.has(s.id), `技能 id 重複 ${s.id}`);
        ids.add(s.id);
        need(!shorts.has(s.shortName), `口語名重複 ${s.shortName}`);
        shorts.add(s.shortName);
        need(cats.has(s.category), `${s.id}.category 不存在 ${s.category}`);
        need(Array.isArray(s.tags) && s.tags.length >= c.tagCountMin && s.tags.length <= c.tagCountMax, `${s.id}.tags 數量需 ${c.tagCountMin}～${c.tagCountMax}`);
        need(new Set(s.tags).size === s.tags.length, `${s.id}.tags 重複`);
        for (const t of s.tags) need(tags.has(t), `${s.id}.tags 不在標籤表 ${t}`);
        need(!!s.gain && Object.keys(s.gain).length > 0, `${s.id}.gain`);
        need(s.provisional === undefined || typeof s.provisional === 'boolean', `${s.id}.provisional 需為布林`);
        need(Array.isArray(s.quirks) && s.quirks.length > 0, `${s.id}.quirks`);
        if (s.legacy) {
            need(ctx.configSkillIds.includes(s.id), `legacy 技能不在 life-skills-config：${s.id}`);
            const rec = s as unknown as Record<string, unknown>;
            for (const f of LEGACY_FORBIDDEN) need(rec[f] === undefined, `legacy 技能 ${s.id} 不得重複填 ${f}`);
        } else {
            need(!ctx.configSkillIds.includes(s.id), `非 legacy 技能不可已在 life-skills-config：${s.id}`);
            need(!!s.nameKey && !!s.name, `${s.id}.nameKey／name`);
            need(Array.isArray(s.scenes) && s.scenes.length > 0, `${s.id}.scenes`);
            for (const sc of s.scenes!) need(scenes.has(sc) || planned.has(sc), `${s.id} 場景不存在也不在 plannedScenes：${sc}`);
            need(!!s.statWeights, `${s.id}.statWeights`);
            // PM 裁決 2026-11-29：第二批之後的技能要產生活白因子
            need(typeof s.factorKey === 'string' && s.factorKey.length > 0 && !!s.factorNameKey, `${s.id} 需有 factorKey／factorNameKey（第二批技能要產白因子）`);
            need(FACTOR_KEY_RE.test(s.factorKey!), `${s.id}.factorKey 格式不合法 ${s.factorKey}`);
            need(!factorKeys.has(s.factorKey!), `factorKey 重複 ${s.factorKey}`);
            need(!cfgFactorKeys.has(s.factorKey!), `${s.id}.factorKey 與既有白因子衝突 ${s.factorKey}`);
            factorKeys.add(s.factorKey!);
            need(!!s.factorEffect && !!s.factorEffect.life && !!s.factorEffect.combat, `${s.id}.factorEffect`);
            need(Array.isArray(s.levelExp) && s.levelExp.length > 0 && s.levelExp.every((v, i, a) => v > 0 && (i === 0 || v > a[i - 1])), `${s.id}.levelExp 需為遞增正數`);
            if (ctx.maxLevel !== undefined) need(s.levelExp!.length === ctx.maxLevel, `${s.id}.levelExp 長度需等於 maxLevel`);
            need(typeof s.baseExp === 'number' && s.baseExp > 0 && typeof s.hobbyMul === 'number' && s.hobbyMul > 0, `${s.id}.baseExp／hobbyMul`);
            need(!!s.energyMul && ['fresh', 'ok', 'tired', 'exhausted'].every(k => typeof s.energyMul![k] === 'number'), `${s.id}.energyMul`);
        }
    }
    return c;
}

export function buildDefaultCatalogContext(): LifeCatalogContext {
    const cfg = configData as unknown as { skills: Array<{ id: string; factorKey?: string }>; plannedScenes: string[]; maxLevel: number };
    return {
        maxLevel: cfg.maxLevel,
        configSkillIds: cfg.skills.map(s => s.id),
        configPlannedScenes: cfg.plannedScenes,
        configFactorKeys: cfg.skills.map(s => s.factorKey).filter((k): k is string => typeof k === 'string'),
        sceneIds: (scenesData as unknown as { scenes: Array<{ id: string }> }).scenes.map(s => s.id),
    };
}

export const DEFAULT_LIFE_CATALOG: LifeSkillCatalogFile =
    validateLifeSkillCatalog(catalogData as unknown as LifeSkillCatalogFile, buildDefaultCatalogContext());

export class LifeSkillCatalog {
    private readonly _byId = new Map<string, LifeCatalogSkill>();

    public constructor(private readonly _c: LifeSkillCatalogFile = DEFAULT_LIFE_CATALOG) {
        for (const s of _c.skills) this._byId.set(s.id, s);
    }

    public get categories(): readonly LifeCatalogEntry[] { return this._c.categories; }
    public get tags(): readonly LifeCatalogEntry[] { return this._c.tags; }
    public get skills(): readonly LifeCatalogSkill[] { return this._c.skills; }

    public skill(id: string): LifeCatalogSkill | undefined { return this._byId.get(id); }
    public has(id: string): boolean { return this._byId.has(id); }
    public shortName(id: string): string { return this._byId.get(id)?.shortName ?? id; }
    public byCategory(categoryId: string): LifeCatalogSkill[] { return this._c.skills.filter(s => s.category === categoryId); }
    public byTag(tagId: string): LifeCatalogSkill[] { return this._c.skills.filter(s => s.tags.indexOf(tagId) >= 0); }
    public byBatch(batch: number): LifeCatalogSkill[] { return this._c.skills.filter(s => s.batch === batch); }
}
