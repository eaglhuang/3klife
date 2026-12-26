// @spec-source → 學府培育機制拆解_賽馬娘對照.md §3.1、§8、§9（學識點買戰法、升學堂等級）；學府缺口稽核 A3；PROG-2-11598；接線 PROG-2-11685
/**
 * AcademyKnowledgeShopView — 學識點商店（三個頁籤：買戰法、升學堂、花用明細）。
 *
 * 純邏輯（不依賴 cc）：輸出 FlowView，節點 id 見 academy-knowledge-shop-main.json，由 applyFlowView 套用。
 * 這個元件不改引擎、不改存檔，也不另寫價格規則：
 * - 戰法的身分判定與購買判斷走 AcademyKnowledgeShop.buyTactic（純函式，只回傳新狀態、不入帳）；
 *   顯示用的折後價與原價走 purchaseTacticWithKnowledge 試算。
 * - 季折扣由學堂等級帶入（seasonDiscountPctOf）；升學堂價格與上限走 upgradeFacilityWithKnowledge。
 * - 花用明細走 spendingDetails（統一帳本的 spend 紀錄），只讀不寫。
 * - 點選只回呼 onBuy／onUpgrade／onPendingReplace（頁籤、翻頁、關閉另有 onTab／onPage／onClose），
 *   真正扣點與替換戰法由呼叫端決定。戰法格滿時改發 onPendingReplace（候選＋目前已學戰法），不發 onBuy。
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
import {
    buyTactic,
    createKnowledgeShopState,
    spendingDetails,
    type KnowledgeShopPendingReplace,
    type KnowledgeShopState,
    type KnowledgeSpendRow,
} from '../../core/systems/nurture/AcademyKnowledgeShop';
import { ACADEMY_SKILL_POINT_CONFIG, hintDiscountPct, tacticBlockReason, type AcademySkillTier } from '../../core/systems/nurture/AcademySkillPointLedger';
import { quickLearnDiscountPct, type AcademyQuickLearnTraitState } from '../../core/systems/nurture/AcademyQuickLearnTrait';
import { ACADEMY_TACTIC_SLOTS } from '../../core/systems/nurture/AcademyTypes';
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

export type KnowledgeShopTab = 'tactic' | 'facility' | 'spend';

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
    /** 目前頁碼（0 起算，超出範圍會夾回）。 */
    readonly page: number;
    readonly ledger: AcademyKnowledgeLedger;
    /** 目前學堂等級；季折扣由此帶入。 */
    readonly facilityLevel: number;
    readonly tactics: readonly KnowledgeShopTacticItem[];
    readonly learnedIds?: ReadonlySet<string> | readonly string[];
    readonly secretIds?: readonly string[];
    /** 武將名冊上已會的戰法：不佔學府戰法格，只用來擋重複購買 */
    readonly ownedIds?: readonly string[];
    readonly purchasesThisSeason: number;
    readonly spentThisSeason: number;
    readonly turn?: number;
    /** 速學／敏學特質（選填）：折學費，買完由 onBuy 的 quickLearnAfter 帶回新狀態 */
    readonly quickLearn?: AcademyQuickLearnTraitState;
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
    /** 戰法格已滿：點下去不會直接買，會發 onPendingReplace 讓玩家選要替換哪一招。 */
    readonly needsReplace: boolean;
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
    /** 買戰法／升學堂頁的列（最多 KNOWLEDGE_SHOP_ROW_SLOTS 列）。花用明細頁為空。 */
    readonly rows: readonly KnowledgeShopRow[];
    /** 花用明細頁的列（最多 KNOWLEDGE_SHOP_ROW_SLOTS 列）。其他頁為空。 */
    readonly spending: readonly KnowledgeSpendRow[];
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
    /** 買完後的速學／敏學狀態（呼叫端寫回快照 quickLearn） */
    readonly quickLearnAfter?: AcademyQuickLearnTraitState;
    /** 買完後的整份商店狀態（帳本、已學戰法、速學），呼叫端寫回快照 */
    readonly stateAfter?: KnowledgeShopState;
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
    /** 戰法格已滿時的事件：候選戰法＋目前已學戰法，由玩家決定替換或放棄。 */
    readonly onPendingReplace?: (pending: KnowledgeShopPendingReplace) => void;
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
    [`${K}tab_spend`]: '花用明細',
    [`${K}season_discount`]: '本季折扣 {0}%（學堂 {1} 級）',
    [`${K}season_spent`]: '本季已花 {0}／{1}',
    [`${K}price`]: '{0} 點',
    [`${K}orig`]: '原價 {0} 點',
    [`${K}discount_tag`]: '折扣 {0}%',
    [`${K}hint_tag`]: '提示 Lv{0}（-{1}%）',
    [`${K}buy_btn`]: '學習',
    [`${K}upgrade_btn`]: '升級',
    [`${K}facility_name`]: '學堂（目前 {0} 級）',
    [`${K}facility_next`]: '升到 {0} 級後，季折扣 {1}%',
    [`${K}spend_tactic`]: '買戰法：{0}',
    [`${K}spend_facility`]: '升學堂',
    [`${K}spend_amount`]: '-{0} 點',
    [`${K}spend_note`]: '花用後餘額 {0} 點',
    [`${K}spend_empty`]: '還沒有花用紀錄',
    [`${K}replace_hint`]: '戰法格已滿，點下去選要替換哪一招',
    [`${K}reason.secret`]: '奧義只能透過事件取得',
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

function learnedListOf(vm: Readonly<KnowledgeShopViewModel>): string[] {
    return Array.from(vm.learnedIds ?? []);
}

/** 把畫面狀態轉成購買邏輯用的商店狀態（只讀，不入帳）。 */
function shopStateOf(vm: Readonly<KnowledgeShopViewModel>): KnowledgeShopState {
    return {
        ...createKnowledgeShopState(vm.ledger, safeLevel(vm.facilityLevel)),
        learnedTactics: learnedListOf(vm),
        purchasesThisSeason: vm.purchasesThisSeason,
        spentThisSeason: vm.spentThisSeason,
        quickLearn: vm.quickLearn,
    };
}

/** 戰法列的備註：有提示時顯示「提示 Lv 與省幾 %」，有季折扣時接在後面；兩者都沒有時為空字串。 */
function tacticNoteText(t: (key: string, ...args: (string | number)[]) => string, row: KnowledgeShopRow, discounted: boolean): string {
    const parts: string[] = [];
    if (row.kind === 'tactic' && row.price > 0 && row.hintLevel > 0) parts.push(t('hint_tag', row.hintLevel, hintDiscountPct(row.hintLevel)));
    if (discounted && row.discountPct > 0) parts.push(t('discount_tag', row.discountPct));
    return parts.join(' ');
}

function tacticRow(item: KnowledgeShopTacticItem, vm: KnowledgeShopViewModel, discountPct: number): KnowledgeShopRow {
    const hintLevel = item.hintLevel ?? 0;
    const base = { kind: 'tactic' as const, id: item.id, tier: item.tier, hintLevel, discountPct, shortBy: 0, canAct: false, needsReplace: false };
    const blocked = tacticBlockReason(item.id, { learnedIds: [...learnedListOf(vm), ...(vm.ownedIds ?? [])], secretIds: vm.secretIds });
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
        quickLearnPct: quickLearnDiscountPct(vm.quickLearn?.tier),
    };
    // 只試算不入帳：折後價與原價各跑一次，兩個價格與實際購買同一套規則。
    const discounted = purchaseTacticWithKnowledge(vm.ledger, item.id, item.tier, { ...options, seasonDiscountPct: discountPct });
    // 原價不含提示折扣與季折扣，畫面才看得出提示省了多少。
    const original = purchaseTacticWithKnowledge(vm.ledger, item.id, item.tier, { ...options, hintLevel: 0, seasonDiscountPct: 0 });
    if (discounted.ok) {
        // 點數與單季上限都夠，但戰法格滿：仍可點，點下去走替換流程。
        const needsReplace = learnedListOf(vm).length >= ACADEMY_TACTIC_SLOTS;
        return { ...base, price: discounted.price, originalPrice: original.price, reason: 'none', canAct: true, needsReplace };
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
        needsReplace: false,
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

function pageOf(raw: number, pageCount: number): number {
    return Math.max(0, Math.min(pageCount - 1, Number.isInteger(raw) ? raw : 0));
}

/** 組出目前頁面要顯示的列（價格、折扣、原因都在這裡算好）。 */
export function buildKnowledgeShopModel(vm: Readonly<KnowledgeShopViewModel>): KnowledgeShopModel {
    const facilityLevel = safeLevel(vm.facilityLevel);
    const seasonDiscountPct = seasonDiscountPctOf(facilityLevel);
    const common = { tab: vm.tab, balance: vm.ledger.balance, facilityLevel, seasonDiscountPct, spentThisSeason: vm.spentThisSeason };
    if (vm.tab === 'facility') {
        return { ...common, page: 0, pageCount: 1, totalRows: 1, rows: [facilityRow(vm, facilityLevel)], spending: [] };
    }
    if (vm.tab === 'spend') {
        const all = spendingDetails(vm.ledger);
        const pageCount = Math.max(1, Math.ceil(all.length / KNOWLEDGE_SHOP_ROW_SLOTS));
        const page = pageOf(vm.page, pageCount);
        const slice = all.slice(page * KNOWLEDGE_SHOP_ROW_SLOTS, (page + 1) * KNOWLEDGE_SHOP_ROW_SLOTS);
        return { ...common, page, pageCount, totalRows: all.length, rows: [], spending: slice };
    }
    const totalRows = vm.tactics.length;
    const pageCount = Math.max(1, Math.ceil(totalRows / KNOWLEDGE_SHOP_ROW_SLOTS));
    const page = pageOf(vm.page, pageCount);
    const slice = vm.tactics.slice(page * KNOWLEDGE_SHOP_ROW_SLOTS, (page + 1) * KNOWLEDGE_SHOP_ROW_SLOTS);
    return { ...common, page, pageCount, totalRows, rows: slice.map((item) => tacticRow(item, vm, seasonDiscountPct)), spending: [] };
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
    const spendTab = model.tab === 'spend';
    const t = (key: string, ...args: (string | number)[]): string => textOf(lookup, K + key, ...args);
    const texts: Record<string, string> = {
        shopTitle: t('title'),
        shopBalance: t('balance', model.balance),
        shopTabTacticLabel: t('tab_tactic'),
        shopTabFacilityLabel: t('tab_facility'),
        shopTabSpendLabel: t('tab_spend'),
        shopSeasonDiscount: t('season_discount', model.seasonDiscountPct, model.facilityLevel),
        shopSeasonSpent: t('season_spent', model.spentThisSeason, ACADEMY_SKILL_POINT_CONFIG.perSeasonSpendCap),
        shopEmpty: t(spendTab ? 'spend_empty' : 'empty'),
        shopPageInfo: t('page', model.page + 1, model.pageCount),
        shopPagePrevLabel: t('prev'),
        shopPageNextLabel: t('next'),
        shopCloseLabel: t('close'),
    };
    const actives: Record<string, boolean> = {
        shopTabTacticOn: model.tab === 'tactic',
        shopTabFacilityOn: model.tab === 'facility',
        shopTabSpendOn: spendTab,
        shopEmpty: model.totalRows === 0,
    };
    const enabled: Record<string, boolean> = {
        shopTabTactic: true,
        shopTabFacility: true,
        shopTabSpend: true,
        shopPagePrev: model.page > 0,
        shopPageNext: model.page < model.pageCount - 1,
        shopClose: true,
    };

    const clearSlot = (i: number): void => {
        for (const key of ['Name', 'Price', 'Orig', 'Reason', 'Note', 'ActLabel']) texts[`shopRow${key}${i}`] = '';
        actives[`shopRowOrig${i}`] = false;
        actives[`shopRowReason${i}`] = false;
    };

    for (let i = 0; i < KNOWLEDGE_SHOP_ROW_SLOTS; i++) {
        if (spendTab) {
            // 花用明細：沿用同一組列節點，按鈕停用，只顯示明細。
            const entry = model.spending[i];
            actives[`shopRow${i}`] = entry !== undefined;
            enabled[`shopRowAct${i}`] = false;
            if (!entry) {
                clearSlot(i);
                continue;
            }
            texts[`shopRowName${i}`] = entry.category === 'tactic'
                ? t('spend_tactic', academyTacticNameText(lookup, entry.refId ?? '', tacticName))
                : t('spend_facility');
            texts[`shopRowPrice${i}`] = t('spend_amount', entry.amount);
            texts[`shopRowOrig${i}`] = '';
            texts[`shopRowReason${i}`] = '';
            texts[`shopRowNote${i}`] = t('spend_note', entry.balanceAfter);
            texts[`shopRowActLabel${i}`] = '';
            actives[`shopRowOrig${i}`] = false;
            actives[`shopRowReason${i}`] = false;
            continue;
        }

        const row = model.rows[i];
        actives[`shopRow${i}`] = row !== undefined;
        enabled[`shopRowAct${i}`] = row?.canAct === true;
        if (!row) {
            clearSlot(i);
            continue;
        }
        const priced = row.price > 0;
        const discounted = row.kind === 'tactic' && priced && row.originalPrice > row.price;
        const reason = row.needsReplace ? t('replace_hint') : reasonText(lookup, row);
        texts[`shopRowName${i}`] = row.kind === 'tactic'
            ? academyTacticNameText(lookup, row.id, tacticName)
            : t('facility_name', row.level ?? 0);
        texts[`shopRowPrice${i}`] = priced ? t('price', row.price) : '';
        texts[`shopRowOrig${i}`] = discounted ? t('orig', row.originalPrice) : '';
        texts[`shopRowReason${i}`] = reason;
        texts[`shopRowNote${i}`] = row.kind === 'facility'
            ? (row.nextLevel === undefined ? '' : t('facility_next', row.nextLevel, row.nextDiscountPct ?? 0))
            : tacticNoteText(t, row, discounted);
        texts[`shopRowActLabel${i}`] = row.kind === 'tactic' ? t('buy_btn') : t('upgrade_btn');
        actives[`shopRowOrig${i}`] = discounted;
        actives[`shopRowReason${i}`] = reason !== '';
    }
    return { texts, actives, enabled };
}

/**
 * 處理一次點選：只回呼 handlers，不改引擎與帳本。回傳 true 表示這次點選有效並已回呼。
 * 買不了的列、空格、翻不動的頁、已在的頁籤與不認得的節點一律回 false。
 * 戰法格已滿的可買列改發 onPendingReplace（不發 onBuy）。
 */
export function dispatchKnowledgeShopTap(
    nodeId: string,
    vm: Readonly<KnowledgeShopViewModel>,
    handlers: KnowledgeShopHandlers,
): boolean {
    const model = buildKnowledgeShopModel(vm);
    const act = /^shopRowAct(\d+)$/.exec(nodeId);
    if (act) {
        if (model.tab === 'spend') return false;
        const row = model.rows[Number(act[1])];
        if (!row || !row.canAct) return false;
        if (row.kind === 'tactic') {
            const bought = buyTactic(shopStateOf(vm), {
                tacticId: row.id,
                tier: row.tier as AcademySkillTier,
                hintLevel: row.hintLevel,
                seasonDiscountPct: row.discountPct,
                secretIds: vm.secretIds,
                turn: vm.turn,
            });
            if (!bought.ok) {
                if (bought.reason === 'slot-full' && bought.pendingReplace && handlers.onPendingReplace) {
                    handlers.onPendingReplace(bought.pendingReplace);
                    return true;
                }
                return false;
            }
            handlers.onBuy({
                tacticId: row.id,
                tier: row.tier as AcademySkillTier,
                hintLevel: row.hintLevel,
                price: bought.price,
                originalPrice: row.originalPrice,
                seasonDiscountPct: row.discountPct,
                quickLearnAfter: bought.state.quickLearn,
                stateAfter: bought.state,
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
        case 'shopTabFacility':
        case 'shopTabSpend': {
            const tab: KnowledgeShopTab = nodeId === 'shopTabTactic' ? 'tactic' : nodeId === 'shopTabFacility' ? 'facility' : 'spend';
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
