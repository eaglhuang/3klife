// @spec-source → 學府支援卡與教官池規格書 (doc_spec_1264) §5.1 等級上限、§5.2 升級與材料、§22.3 support-rules.json；PROG-2-9241
/**
 * SupportRules — 支援卡的成長規則設定（等級上限、升級經驗曲線、階、經驗材料）與「材料 → 物品定義」推導（零依賴純函式庫，不 import cc）。
 *
 * 數值全部在 assets/resources/data/support-rules.json；這裡的 DEFAULT_SUPPORT_RULES 是缺檔時的後備，兩者內容必須一致（測試鎖定）。
 * 升級邏輯本身是通用的實例成長（shared/item/ItemRules 的 applyInstanceExp），這裡只負責把支援卡的規則轉成每張卡物品定義上的 growth，
 * 以及把四種材料（小抄／講義／錄播回放／學分）註冊成帶 useEffect 的物品。
 *
 * Unity 對照：像一份 LevelCurve（ScriptableObject）加幾個「經驗藥水」ItemSO 的設定表。
 */
import type { ItemDefV1, ItemGrowthRule } from '../item/ItemConfig';
import { supportCardItemDefs, type SupportCardsConfigV1, type SupportRarity } from './SupportCardConfig';

export const SUPPORT_RULES_JSON = 'data/support-rules';
export const SUPPORT_RULES_SCHEMA = 'support-rules.v1';

/** 學分（傳承滿後的溢出材料，也能當經驗材料，每個 creditExp 經驗） */
export const ITEM_SUP_CREDIT = 'ITEM_SUP_CREDIT';

export interface SupportTierDef {
    /** 從幾級起算這一階 */
    minLevel: number;
    /** 階名（初窺／入門／登堂／入室／出師），顯示與效果欄解鎖用 */
    key: string;
}

export interface SupportMaterialDef {
    itemId: string;
    /** 預設繁中名稱（語系檔未補時的後備） */
    name: string;
    nameKey: string;
    kind: 'consumable' | 'material';
    /** 每個提供的經驗 */
    exp: number;
}

/** 修業效果欄的數值效果（§6.1）；百分比以百分點計（15＝15%），initStat／hintFreq 為整數 */
export type SupportEffectId = 'trainBoost' | 'favoredWeight' | 'initStat' | 'bondGain' | 'hintFreq' | 'vigorSave' | 'restRecover';
/** 專欄效果（§6.2）：傳承 2 起固定值，不隨等級 */
export type SupportSpecialId = 'allStat' | 'bondStart' | 'togetherBoost' | 'stressSave';
export type SupportRole = 'A' | 'B' | 'C' | 'D';

export interface SupportRoleSlotsDef {
    main: SupportEffectId;
    sub: SupportEffectId;
    tert: SupportEffectId;
    special: SupportSpecialId;
}

/** §6.3 數值曲線參數（support-rules.json 的 value 區塊） */
export interface SupportValueRulesV1 {
    /** 各效果在各稀有度的滿值（Lv maxLv 時的值；百分比為百分點） */
    maxByEffect: Record<SupportEffectId, Record<SupportRarity, number>>;
    /** 需取整的效果（取整後 initStat 至少 1） */
    integerEffects: SupportEffectId[];
    /** 專欄固定值 */
    specialFixed: Record<SupportSpecialId, Record<SupportRarity, number>>;
    /** §6.2 依 role 的四欄效果 */
    roleEffects: Record<SupportRole, SupportRoleSlotsDef>;
}

export interface SupportRulesV1 {
    schema: typeof SUPPORT_RULES_SCHEMA;
    /** 各稀有度的初始等級上限 */
    cap0: Record<SupportRarity, number>;
    /** 每次傳承增加的上限 */
    capPerBreak: number;
    /** 傳承次數上限 */
    maxBreak: number;
    /** 升到下一級的經驗：base＋perLevel×(L−1) */
    expToNext: { base: number; perLevel: number };
    /** 學分當經驗材料時每個提供的經驗 */
    creditExp: number;
    /** 材料堆疊上限 */
    materialStackMax: number;
    /** 傳承滿後再抽到同一張卡，轉成的學分數量（依稀有度） */
    creditOverflow: Record<SupportRarity, number>;
    tiers: SupportTierDef[];
    /** 經驗材料（小抄、講義、錄播回放）；學分由 creditExp 推導，不在這裡列 */
    materials: SupportMaterialDef[];
    /** §6.3 數值曲線與 §6.2 角色效果對照 */
    value: SupportValueRulesV1;
}

export const DEFAULT_SUPPORT_RULES: SupportRulesV1 = Object.freeze({
    schema: SUPPORT_RULES_SCHEMA,
    cap0: { R: 20, SR: 25, SSR: 30 },
    capPerBreak: 5,
    maxBreak: 4,
    expToNext: { base: 100, perLevel: 40 },
    creditExp: 20,
    materialStackMax: 9999,
    creditOverflow: { R: 5, SR: 20, SSR: 60 },
    tiers: [
        { minLevel: 1, key: '初窺' }, { minLevel: 10, key: '入門' }, { minLevel: 20, key: '登堂' },
        { minLevel: 30, key: '入室' }, { minLevel: 40, key: '出師' },
    ],
    materials: [
        { itemId: 'ITEM_SUP_EXP_S', name: '小抄', nameKey: 'item.ITEM_SUP_EXP_S.name', kind: 'consumable', exp: 100 },
        { itemId: 'ITEM_SUP_EXP_M', name: '講義', nameKey: 'item.ITEM_SUP_EXP_M.name', kind: 'consumable', exp: 500 },
        { itemId: 'ITEM_SUP_EXP_L', name: '錄播回放', nameKey: 'item.ITEM_SUP_EXP_L.name', kind: 'consumable', exp: 2000 },
    ],
    value: {
        maxByEffect: {
            trainBoost: { R: 15, SR: 20, SSR: 25 }, favoredWeight: { R: 20, SR: 30, SSR: 40 }, initStat: { R: 4, SR: 6, SSR: 8 },
            bondGain: { R: 20, SR: 30, SSR: 40 }, hintFreq: { R: 10, SR: 15, SSR: 20 }, vigorSave: { R: 8, SR: 12, SSR: 16 },
            restRecover: { R: 10, SR: 15, SSR: 25 },
        },
        integerEffects: ['initStat', 'hintFreq'],
        specialFixed: {
            allStat: { R: 1, SR: 2, SSR: 3 }, bondStart: { R: 15, SR: 20, SSR: 30 }, togetherBoost: { R: 5, SR: 10, SSR: 15 },
            stressSave: { R: 2, SR: 3, SSR: 4 },
        },
        roleEffects: {
            A: { main: 'trainBoost', sub: 'favoredWeight', tert: 'initStat', special: 'bondStart' },
            B: { main: 'bondGain', sub: 'trainBoost', tert: 'initStat', special: 'togetherBoost' },
            C: { main: 'vigorSave', sub: 'restRecover', tert: 'bondGain', special: 'stressSave' },
            D: { main: 'hintFreq', sub: 'trainBoost', tert: 'bondGain', special: 'allStat' },
        },
    },
}) as SupportRulesV1;

function isPosInt(v: unknown): v is number {
    return typeof v === 'number' && Number.isInteger(v) && v > 0;
}

function isNonNegInt(v: unknown): v is number {
    return typeof v === 'number' && Number.isInteger(v) && v >= 0;
}

/**
 * 讀進來的 JSON 逐欄檢查；缺欄位或壞值的欄位用預設補，壞條目丟掉；整份不是物件時回預設。不丟例外。
 */
export function normalizeSupportRules(raw: unknown): SupportRulesV1 {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return DEFAULT_SUPPORT_RULES;
    const src = raw as Record<string, unknown>;
    const d = DEFAULT_SUPPORT_RULES;
    const cap = (src.cap0 ?? {}) as Record<string, unknown>;
    const exp = (src.expToNext ?? {}) as Record<string, unknown>;
    const overflow = (src.creditOverflow ?? {}) as Record<string, unknown>;
    const tiers: SupportTierDef[] = [];
    for (const t of Array.isArray(src.tiers) ? src.tiers : []) {
        const e = t as Record<string, unknown> | null;
        if (e && isPosInt(e.minLevel) && typeof e.key === 'string' && e.key.length > 0) tiers.push({ minLevel: e.minLevel, key: e.key });
    }
    tiers.sort((a, b) => a.minLevel - b.minLevel);
    const materials: SupportMaterialDef[] = [];
    const seen = new Set<string>();
    for (const m of Array.isArray(src.materials) ? src.materials : []) {
        const e = m as Record<string, unknown> | null;
        if (!e || typeof e.itemId !== 'string' || e.itemId.length === 0 || seen.has(e.itemId) || e.itemId === ITEM_SUP_CREDIT) continue;
        if (!isPosInt(e.exp) || typeof e.name !== 'string' || e.name.length === 0) continue;
        seen.add(e.itemId);
        materials.push({
            itemId: e.itemId, name: e.name, nameKey: typeof e.nameKey === 'string' && e.nameKey.length > 0 ? e.nameKey : `item.${e.itemId}.name`,
            kind: e.kind === 'material' ? 'material' : 'consumable', exp: e.exp,
        });
    }
    return {
        schema: SUPPORT_RULES_SCHEMA,
        cap0: { R: isPosInt(cap.R) ? cap.R : d.cap0.R, SR: isPosInt(cap.SR) ? cap.SR : d.cap0.SR, SSR: isPosInt(cap.SSR) ? cap.SSR : d.cap0.SSR },
        capPerBreak: isPosInt(src.capPerBreak) ? src.capPerBreak : d.capPerBreak,
        maxBreak: isNonNegInt(src.maxBreak) ? src.maxBreak : d.maxBreak,
        expToNext: { base: isPosInt(exp.base) ? exp.base : d.expToNext.base, perLevel: isNonNegInt(exp.perLevel) ? exp.perLevel : d.expToNext.perLevel },
        creditExp: isPosInt(src.creditExp) ? src.creditExp : d.creditExp,
        materialStackMax: isPosInt(src.materialStackMax) ? src.materialStackMax : d.materialStackMax,
        creditOverflow: {
            R: isPosInt(overflow.R) ? overflow.R : d.creditOverflow.R, SR: isPosInt(overflow.SR) ? overflow.SR : d.creditOverflow.SR,
            SSR: isPosInt(overflow.SSR) ? overflow.SSR : d.creditOverflow.SSR,
        },
        tiers: tiers.length > 0 ? tiers : d.tiers.map((t) => ({ ...t })),
        materials: materials.length > 0 ? materials : d.materials.map((m) => ({ ...m })),
        value: normalizeValueRules(src.value),
    };
}

/** value 區塊缺欄或不是物件時整段用預設（不逐格檢查數值；JSON 由測試鎖定與附錄一致） */
function normalizeValueRules(raw: unknown): SupportValueRulesV1 {
    const d = DEFAULT_SUPPORT_RULES.value;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return d;
    const v = raw as Record<string, unknown>;
    const isObj = (x: unknown): boolean => !!x && typeof x === 'object' && !Array.isArray(x);
    if (!isObj(v.maxByEffect) || !isObj(v.specialFixed) || !isObj(v.roleEffects)) return d;
    return {
        maxByEffect: v.maxByEffect as SupportValueRulesV1['maxByEffect'],
        integerEffects: Array.isArray(v.integerEffects) ? v.integerEffects as SupportEffectId[] : d.integerEffects,
        specialFixed: v.specialFixed as SupportValueRulesV1['specialFixed'],
        roleEffects: v.roleEffects as SupportValueRulesV1['roleEffects'],
    };
}

/** 支援卡的最高等級（§6.3 的 maxLv）：初始上限＋傳承上限加成，R40／SR45／SSR50 */
export function supportMaxLevel(rules: SupportRulesV1, rarity: SupportRarity): number {
    return rules.cap0[rarity] + rules.capPerBreak * rules.maxBreak;
}

/**
 * 修業效果欄在某等級的數值（§6.3，純函式）：value(L)＝max×mult×(0.4＋0.6×(L−1)÷(maxLv−1))。
 * 等級夾在 1～maxLv。integerEffects 取整（initStat 至少 1）；取整的平手一律取較低值（附錄 孫臏 點撥 Lv45＝16，公式 16.5）。
 */
export function supportEffectValue(rules: SupportRulesV1, effect: SupportEffectId, card: { rarity: SupportRarity; mult: number }, level: number): number {
    const maxLv = supportMaxLevel(rules, card.rarity);
    const lv = Math.min(maxLv, Math.max(1, Math.floor(level)));
    const raw = rules.value.maxByEffect[effect][card.rarity] * card.mult * (0.4 + 0.6 * (lv - 1) / (maxLv - 1));
    if (!rules.value.integerEffects.includes(effect)) return raw;
    const rounded = Math.ceil(raw - 0.5);
    return effect === 'initStat' ? Math.max(1, rounded) : rounded;
}

/** 修業加成（主效果為 trainBoost 的卡，B2 站課基值用）：百分點，未取整 */
export function supportTrainPct(card: { rarity: SupportRarity; mult: number }, level: number, rules: SupportRulesV1 = DEFAULT_SUPPORT_RULES): number {
    return supportEffectValue(rules, 'trainBoost', card, level);
}

/** 依 role 的四欄效果（§6.2）；未知 role 回 undefined */
export function supportSlotsOf(rules: SupportRulesV1, role: string): SupportRoleSlotsDef | undefined {
    return (rules.value.roleEffects as Record<string, SupportRoleSlotsDef | undefined>)[role];
}

/** 抽到（或領到）一張支援卡時的處置：入學／傳承＋1／傳承已滿轉學分 */
export type SupportDuplicatePlan =
    | { action: 'enroll' }
    | { action: 'limitBreak'; limitBreak: number }
    | { action: 'credit'; qty: number };

/**
 * 重複卡的處置（doc_spec_1264 §5.3、§5.4；純函式）：沒持有→入學；持有且傳承未滿→傳承 +1；傳承已滿→依稀有度轉成學分。
 * held＝是否已持有；limitBreak＝現有傳承次數（未持有時忽略）。
 */
export function planSupportDuplicate(rules: SupportRulesV1, rarity: SupportRarity, held: boolean, limitBreak: number): SupportDuplicatePlan {
    if (!held) return { action: 'enroll' };
    if (limitBreak < rules.maxBreak) return { action: 'limitBreak', limitBreak: limitBreak + 1 };
    return { action: 'credit', qty: rules.creditOverflow[rarity] };
}

/** 一張該稀有度的卡適用的成長規則 */
export function supportGrowthRule(rules: SupportRulesV1, rarity: SupportRarity): ItemGrowthRule {
    return {
        cap0: rules.cap0[rarity], capPerBreak: rules.capPerBreak, maxBreak: rules.maxBreak,
        expBase: rules.expToNext.base, expPerLevel: rules.expToNext.perLevel,
    };
}

/** 等級所在的階（初窺…出師）；等級低於第一階時取第一階 */
export function supportTierOf(rules: SupportRulesV1, level: number): string {
    let key = rules.tiers[0]?.key ?? '';
    for (const t of rules.tiers) if (level >= t.minLevel) key = t.key;
    return key;
}

/** 材料物品定義：可疊加、不綁定、不折金、帶 useEffect（item.use 把經驗加到支援卡）；含學分 */
export function supportMaterialItemDefs(rules: SupportRulesV1): ItemDefV1[] {
    const base = { stack: { mode: 'stackable' as const, max: rules.materialStackMax }, bind: 'none' as const, overflow: null, rarity: 1 };
    const defs: ItemDefV1[] = rules.materials.map((m) => ({
        id: m.itemId, kind: m.kind, ...base, useEffect: { effectType: 'supportExp' as const, exp: m.exp },
    }));
    defs.push({ id: ITEM_SUP_CREDIT, kind: 'material', ...base, useEffect: { effectType: 'supportExp' as const, exp: rules.creditExp } });
    return defs;
}

/**
 * 把支援卡與經驗材料的物品定義併入物品設定：卡帶 growth（依稀有度的等級上限與經驗曲線），材料帶 useEffect。
 * 同 id 以這裡推導的為準、其餘保留；載入時（任何一份設定重載後）呼叫。卡與材料都不在 item-config.json 重複列。
 */
export function withSupportItems<T extends { items: ItemDefV1[] }>(itemConfig: T, cards: SupportCardsConfigV1, rules: SupportRulesV1): T {
    const rarityOf = new Map(cards.cards.map((c) => [c.itemId, c.rarity] as const));
    const defs: ItemDefV1[] = supportCardItemDefs(cards).map((d) => {
        const rarity = rarityOf.get(d.id);
        return rarity ? { ...d, growth: supportGrowthRule(rules, rarity) } : d;
    });
    defs.push(...supportMaterialItemDefs(rules));
    const ids = new Set(defs.map((d) => d.id));
    return { ...itemConfig, items: [...itemConfig.items.filter((d) => !ids.has(d.id)), ...defs] };
}
