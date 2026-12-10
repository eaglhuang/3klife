// @spec-source → 學府培育機制拆解_賽馬娘對照.md §3.1、§8、§9（學識點買戰法、升學堂等級）；學府缺口稽核 A3；PROG-2-11598
/**
 * AcademyKnowledgeShopView — 學識點商店（兩個頁籤：買戰法、升學堂）。
 *
 * 純邏輯（不依賴 cc）：輸出 FlowView，節點 id 見 academy-knowledge-shop-main.json，由 applyFlowView 套用。
 * 這個元件不改引擎、不改存檔，也不另寫價格規則：
 * - 戰法的身分判定走 tacticBlockReason（奧義、已學會），計價與可買判斷走 purchaseTacticWithKnowledge（只試算、不採用回傳帳本）。
 * - 季折扣由學堂等級帶入（seasonDiscountPctOf）；升學堂價格與上限走 upgradeFacilityWithKnowledge。
 * - 點選只回呼 onBuy／onUpgrade（頁籤、翻頁、關閉另有 onTab／onPage／onClose），由呼叫端決定要不要真的扣點。
 * 接線屬後續卡（AcademyFlowController／季末畫面）；本檔只提供可獨立開啟的畫面元件。
 */
import {
    FACILITY_MAX_LEVEL,
} from '../../core/systems/nurture/AcademyFacilityLevel';
import { seasonDiscountPctOf } from '../../core/systems/nurture/AcademyFacilityBonus';
import {
    purchaseTacticWithKnowledge,
    upgradeFacilityWithKnowledge,
    type AcademyKnowledgeLedger,
} from '../../core/systems/nurture/AcademyKnowledgeLedger';
import { ACADEMY_SKILL_POINT_CONFIG, tacticBlockReason, type AcademySkillTier } from '../../core/systems/nurture/AcademySkillPointLedger';
import {
    academyTacticNameText,
    academyTextOf,
    type AcademyFlowTextLookup,
    type AcademyFlowViewState,
    type AcademyTacticNameLookup,
} from './AcademyFlowView';

/** 商店每頁固定格數（版面有同數量的列節點）。 */
export const KNOWLEDGE_SHOP_ROW_SLOTS = 5;

/** 升學堂頁那一列對應的學堂 id（目前學堂等級是整所學府共用的單一等級）。 */
export const KNOWLEDGE_SHOP_FACILITY_ID = 'academy-hall';

export type KnowledgeShopTab = 'tactic' | 'facility';

/** 買不了的原因；'none' 表示可點。 */
export type KnowledgeShopReason = 'none' | 'secret' | 'learned' | 'insufficient' | 'season-cap' | 'max-level' | 'invalid';

export interface KnowledgeShopTacticItem {
    readonly id: string;
    readonly tier: AcademySkillTier;
    /** 師承提示等級（選填，0 或沒給＝沒提示折扣）。 */
    readonly hintLevel?: number;
}

export interface KnowledgeShopViewModel {
    readonly tab: KnowledgeShopTab;
    /** 買戰法頁的頁碼（0 起算，超出範圍會夾回）。 */
    readonly page: number;
    readonly ledger: AcademyKnowledgeLedger;
    /** 目前學堂等級；季折扣由此帶入。 */
    readonly facilityLevel: number;
    readonly tactics: readonly KnowledgeShopTacticItem[];
    readonly learnedIds?: ReadonlySet<string> | readonly string[];
    readonly secretIds?: readonly string[];
    readonly purchasesThisSeason: number;
    readonly spentThisSeason: number;
    readonly turn?: number;
}

export interface KnowledgeShopRow {
    readonly kind: 'tactic' | 'facility';
    /** 戰法 id 或學堂 id。 */
    readonly id: string;
    readonly tier?: AcademySkillTier;
    readonly hintLevel: number;
    /** 折扣後實際要花的點數；買不了的奧義、已學會、學堂滿級為 0。 */
    readonly price: number;
    /** 沒有季折扣時的點數（升學堂沒有折扣，與 price 相同）。 */
    readonly originalPrice: number;
    /** 這一列套用的季折扣百分比（升學堂為 0）。 */
    readonly discountPct: number;
    readonly reason: KnowledgeShopReason;
    /** 點數不足時還差多少，其餘為 0。 */
    readonly shortBy: number;
    readonly canAct: boolean;
    /** 學堂列：目前等級與升級後等級、升級後的季折扣。 */
    readonly level?: number;
    readonly nextLevel?: number;
    readonly nextDiscountPct?: number;
}

export interface KnowledgeShopModel {
    readonly tab: KnowledgeShopTab;
    readonly page: number;
    readonly pageCount: number;
    readonly totalRows: number;
    /** 目前頁的列（最多 KNOWLEDGE_SHOP_ROW_SLOTS 列）。 */
    readonly rows: readonly KnowledgeShopRow[];
    readonly balance: number;
    readonly facilityLevel: number;
    readonly seasonDiscountPct: number;
    readonly spentThisSeason: number;
}

export interface KnowledgeShopBuyPayload {
    readonly tacticId: string;
    readonly tier: AcademySkillTier;
    readonly hintLevel: number;
    readonly price: number;
    readonly originalPrice: number;
    readonly seasonDiscountPct: number;
}

export interface KnowledgeShopUpgradePayload {
    readonly facilityId: string;
    readonly fromLevel: number;
    readonly toLevel: number;
    readonly price: number;
}

export interface KnowledgeShopHandlers {
    readonly onBuy: (payload: KnowledgeShopBuyPayload) => void;
    readonly onUpgrade: (payload: KnowledgeShopUpgradePayload) => void;
    readonly onTab?: (tab: KnowledgeShopTab) => void;
    readonly onPage?: (page: number) => void;
    readonly onClose?: () => void;
}

const K = 'ui.academy.shop.';

/** 語系檔還沒載入時的繁中後備字；與 i18n/parts/ACADSHOP.zh-TW.json 一致（測試會對照）。 */
export const KNOWLEDGE_SHOP_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    [`${K}title`]: '學識點商店',
    [`${K}balance`]: '學識點 {0}',
    [`${K}tab_tactic`]: '買戰法',
    [`${K}tab_facility`]: '升學堂',
    [`${K}season_discount`]: '本季折扣 {0}%（學堂 {1} 級）',
    [`${K}season_spent`]: '本季已花 {0}／{1}',
    [`${K}price`]: '{0} 點',
    [`${K}orig`]: '原價 {0} 點',
    [`${K}discount_tag`]: '折扣 {0}%',
    [`${K}buy_btn`]: '學習',
    [`${K}upgrade_btn`]: '升級',
    [`${K}facility_name`]: '學堂（目前 {0} 級）',
    [`${K}facility_next`]: '升到 {0} 級後，季折扣 {1}%',
    [`${K}reason.secret`]: '奧義只能靠事件取得',
    [`${K}reason.learned`]: '已經學會了',
    [`${K}reason.insufficient`]: '點數不足，還差 {0} 點',
    [`${K}reason.season_cap`]: '本季花費已達上限',
    [`${K}reason.max_level`]: '學堂已是最高等級',
    [`${K}reason.invalid`]: '現在還不能買',
    [`${K}empty`]: '目前沒有可學的戰法',
    [`${K}page`]: '第 {0}／{1} 頁',
    [`${K}prev`]: '上一頁',
    [`${K}next`]: '下一頁',
    [`${K}close`]: '關閉',
};

function textOf(lookup: AcademyFlowTextLookup, key: string, ...args: (string | number)[]): string {
    const fallback = KNOWLEDGE_SHOP_FALLBACK_ZH_TW[key];
    const withFallback: AcademyFlowTextLookup = (k) => {
        const localized = lookup(k);
        return localized === k ? (fallback ?? k) : localized;
    };
    return academyTextOf(withFallback, key, ...args);
}

function safeLevel(raw: number): number {
    return Number.isInteger(raw) ? Math.max(0, Math.min(FACILITY_MAX_LEVEL, raw)) : 0;
}

function tacticRow(item: KnowledgeShopTacticItem, vm: KnowledgeShopViewModel, discountPct: number): KnowledgeShopRow {
    const hintLevel = item.hintLevel ?? 0;
    const base = { kind: 'tactic' as const, id: item.id, tier: item.tier, hintLevel, discountPct, shortBy: 0, canAct: false };
    const blocked = tacticBlockReason(item.id, { learnedIds: vm.learnedIds, secretIds: vm.secretIds });
    if (blocked) {
        return { ...base, price: 0, originalPrice: 0, discountPct: 0, reason: blocked };
    }
    const options = {
        purchasesThisSeason: vm.purchasesThisSeason,
        spentThisSeason: vm.spentThisSeason,
        hintLevel,
        turn: vm.turn,
        learnedIds: vm.learnedIds,
        secretIds: vm.secretIds,
    };
    // 只試算不入帳：折後價與原價各跑一次，兩個價格與實際購買同一套規則。
    const discounted = purchaseTacticWithKnowledge(vm.ledger, item.id, item.tier, { ...options, seasonDiscountPct: discountPct });
    const original = purchaseTacticWithKnowledge(vm.ledger, item.id, item.tier, { ...options, seasonDiscountPct: 0 });
    if (discounted.ok) {
        return { ...base, price: discounted.price, originalPrice: original.price, reason: 'none', canAct: true };
    }
    const reason: KnowledgeShopReason = discounted.reason === 'invalid-amount' ? 'invalid' : discounted.reason;
    const shortBy = reason === 'insufficient' ? Math.max(0, discounted.price - vm.ledger.balance) : 0;
    return { ...base, price: discounted.price, originalPrice: original.price, reason, shortBy };
}

function facilityRow(vm: KnowledgeShopViewModel, level: number): KnowledgeShopRow {
    const result = upgradeFacilityWithKnowledge(vm.ledger, level, KNOWLEDGE_SHOP_FACILITY_ID, { turn: vm.turn });
    const nextLevel = level < FACILITY_MAX_LEVEL ? level + 1 : undefined;
    const base = {
        kind: 'facility' as const,
        id: KNOWLEDGE_SHOP_FACILITY_ID,
        hintLevel: 0,
        discountPct: 0,
        level,
        nextLevel,
        nextDiscountPct: nextLevel === undefined ? undefined : seasonDiscountPctOf(nextLevel),
    };
    if (result.ok) {
        return { ...base, price: result.price, originalPrice: result.price, reason: 'none', shortBy: 0, canAct: true };
    }
    const reason: KnowledgeShopReason = result.reason === 'invalid-level' ? 'invalid' : result.reason;
    const shortBy = reason === 'insufficient' ? Math.max(0, result.price - vm.ledger.balance) : 0;
    return { ...base, price: result.price, originalPrice: result.price, reason, shortBy, canAct: false };
}

/** 組出目前頁面要顯示的列（價格、折扣、原因都在這裡算好）。 */
export function buildKnowledgeShopModel(vm: Readonly<KnowledgeShopViewModel>): KnowledgeShopModel {
    const facilityLevel = safeLevel(vm.facilityLevel);
    const seasonDiscountPct = seasonDiscountPctOf(facilityLevel);
    const common = { tab: vm.tab, balance: vm.ledger.balance, facilityLevel, seasonDiscountPct, spentThisSeason: vm.spentThisSeason };
    if (vm.tab === 'facility') {
        return { ...common, page: 0, pageCount: 1, totalRows: 1, rows: [facilityRow(vm, facilityLevel)] };
    }
    const totalRows = vm.tactics.length;
    const pageCount = Math.max(1, Math.ceil(totalRows / KNOWLEDGE_SHOP_ROW_SLOTS));
    const page = Math.max(0, Math.min(pageCount - 1, Number.isInteger(vm.page) ? vm.page : 0));
    const slice = vm.tactics.slice(page * KNOWLEDGE_SHOP_ROW_SLOTS, (page + 1) * KNOWLEDGE_SHOP_ROW_SLOTS);
    return { ...common, page, pageCount, totalRows, rows: slice.map((item) => tacticRow(item, vm, seasonDiscountPct)) };
}

function reasonText(lookup: AcademyFlowTextLookup, row: KnowledgeShopRow): string {
    switch (row.reason) {
        case 'none': return '';
        case 'insufficient': return textOf(lookup, `${K}reason.insufficient`, row.shortBy);
        case 'season-cap': return textOf(lookup, `${K}reason.season_cap`);
        case 'max-level': return textOf(lookup, `${K}reason.max_level`);
        default: return textOf(lookup, `${K}reason.${row.reason}`);
    }
}

/** 把商店模型轉成畫面狀態（節點 id 見版面檔）。 */
export function academyKnowledgeShopView(
    vm: Readonly<KnowledgeShopViewModel>,
    lookup: AcademyFlowTextLookup,
    tacticName?: AcademyTacticNameLookup,
): AcademyFlowViewState {
    const model = buildKnowledgeShopModel(vm);
    const t = (key: string, ...args: (string | number)[]): string => textOf(lookup, K + key, ...args);
    const texts: Record<string, string> = {
        shopTitle: t('title'),
        shopBalance: t('balance', model.balance),
        shopTabTacticLabel: t('tab_tactic'),
        shopTabFacilityLabel: t('tab_facility'),
        shopSeasonDiscount: t('season_discount', model.seasonDiscountPct, model.facilityLevel),
        shopSeasonSpent: t('season_spent', model.spentThisSeason, ACADEMY_SKILL_POINT_CONFIG.perSeasonSpendCap),
        shopEmpty: t('empty'),
        shopPageInfo: t('page', model.page + 1, model.pageCount),
        shopPagePrevLabel: t('prev'),
        shopPageNextLabel: t('next'),
        shopCloseLabel: t('close'),
    };
    const actives: Record<string, boolean> = {
        shopTabTacticOn: model.tab === 'tactic',
        shopTabFacilityOn: model.tab === 'facility',
        shopEmpty: model.tab === 'tactic' && model.totalRows === 0,
    };
    const enabled: Record<string, boolean> = {
        shopTabTactic: true,
        shopTabFacility: true,
        shopPagePrev: model.page > 0,
        shopPageNext: model.page < model.pageCount - 1,
        shopClose: true,
    };

    for (let i = 0; i < KNOWLEDGE_SHOP_ROW_SLOTS; i++) {
        const row = model.rows[i];
        actives[`shopRow${i}`] = row !== undefined;
        enabled[`shopRowAct${i}`] = row?.canAct === true;
        if (!row) {
            for (const key of ['Name', 'Price', 'Orig', 'Reason', 'Note', 'ActLabel']) texts[`shopRow${key}${i}`] = '';
            actives[`shopRowOrig${i}`] = false;
            actives[`shopRowReason${i}`] = false;
            continue;
        }
        const priced = row.price > 0;
        const discounted = row.kind === 'tactic' && priced && row.originalPrice > row.price;
        const reason = reasonText(lookup, row);
        texts[`shopRowName${i}`] = row.kind === 'tactic'
            ? academyTacticNameText(lookup, row.id, tacticName)
            : t('facility_name', row.level ?? 0);
        texts[`shopRowPrice${i}`] = priced ? t('price', row.price) : '';
        texts[`shopRowOrig${i}`] = discounted ? t('orig', row.originalPrice) : '';
        texts[`shopRowReason${i}`] = reason;
        texts[`shopRowNote${i}`] = row.kind === 'facility'
            ? (row.nextLevel === undefined ? '' : t('facility_next', row.nextLevel, row.nextDiscountPct ?? 0))
            : (discounted ? t('discount_tag', row.discountPct) : '');
        texts[`shopRowActLabel${i}`] = row.kind === 'tactic' ? t('buy_btn') : t('upgrade_btn');
        actives[`shopRowOrig${i}`] = discounted;
        actives[`shopRowReason${i}`] = reason !== '';
    }
    return { texts, actives, enabled };
}

/**
 * 處理一次點選：只回呼 handlers，不改引擎與帳本。回傳 true 表示這次點選有效並已回呼。
 * 買不了的列、空格、翻不動的頁、已在的頁籤與不認得的節點一律回 false。
 */
export function dispatchKnowledgeShopTap(
    nodeId: string,
    vm: Readonly<KnowledgeShopViewModel>,
    handlers: KnowledgeShopHandlers,
): boolean {
    const model = buildKnowledgeShopModel(vm);
    const act = /^shopRowAct(\d+)$/.exec(nodeId);
    if (act) {
        const row = model.rows[Number(act[1])];
        if (!row || !row.canAct) return false;
        if (row.kind === 'tactic') {
            handlers.onBuy({
                tacticId: row.id,
                tier: row.tier as AcademySkillTier,
                hintLevel: row.hintLevel,
                price: row.price,
                originalPrice: row.originalPrice,
                seasonDiscountPct: row.discountPct,
            });
        } else {
            handlers.onUpgrade({
                facilityId: row.id,
                fromLevel: row.level ?? 0,
                toLevel: row.nextLevel ?? (row.level ?? 0) + 1,
                price: row.price,
            });
        }
        return true;
    }
    switch (nodeId) {
        case 'shopTabTactic':
        case 'shopTabFacility': {
            const tab: KnowledgeShopTab = nodeId === 'shopTabTactic' ? 'tactic' : 'facility';
            if (!handlers.onTab || tab === model.tab) return false;
            handlers.onTab(tab);
            return true;
        }
        case 'shopPagePrev':
            if (!handlers.onPage || model.page <= 0) return false;
            handlers.onPage(model.page - 1);
            return true;
        case 'shopPageNext':
            if (!handlers.onPage || model.page >= model.pageCount - 1) return false;
            handlers.onPage(model.page + 1);
            return true;
        case 'shopClose':
            if (!handlers.onClose) return false;
            handlers.onClose();
            return true;
        default:
            return false;
    }
}
