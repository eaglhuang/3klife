// @spec-source → 學府夏訓方針選擇（academy-gap-audit-1211 A9；畫面稿 71-summer-camp；doc_spec_1597）
/**
 * AcademySummerCampSelectView — 夏訓方針選擇畫面（獨立元件，純邏輯，不依賴 cc）。
 *
 * 做三件事：
 * 1. 列出四個夏訓方針（文院、武館、遊學、均衡），順序與資料全部來自夏訓引擎（AcademySummerCamp）。
 * 2. 每列附上加成內容（主修屬性倍率、其餘倍率、外出事件次數）與能不能開始；不能開始就帶出原因。
 *    時間窗口（第 19～23 回合可開始，第 24 回合起不能開始）由本檔判定，精力與進行中／已完成沿用夏訓 view model。
 * 3. 點選只回呼 onPick(id)，不改引擎、不改快照；真的開始夏訓由接線端呼叫 startAcademySummerCamp。
 *
 * 輸出 AcademyFlowViewState，節點 id 見 academy-summer-camp-select-main.json，由 applyFlowView 套用。
 * 所有函式都是純函式：不修改傳入的狀態。
 */
import {
    ACADEMY_SUMMER_CAMP_POLICIES,
    summerCampRules,
    type AcademySummerCampPolicy,
    type AcademySummerCampState,
} from '../../core/systems/nurture/AcademySummerCamp';
import { buildAcademySummerCampViewModel } from '../../core/systems/nurture/AcademySummerCampView';
import { ACADEMY_SUMMER_CAMP_LAST_START_TURN, ACADEMY_SUMMER_CAMP_TURN } from '../../core/systems/nurture/AcademyYear2HomeView';
import type { AcademyFlowTextLookup, AcademyFlowViewState } from './AcademyFlowView';

export const ACADEMY_SUMMER_CAMP_SELECT_SLOTS = ACADEMY_SUMMER_CAMP_POLICIES.length;

const K = 'ui.academy.summercampselect.';

/** 不可選原因的參數順序（{0}、{1}…）；依名稱取值，不依物件鍵的插入順序 */
const BLOCK_REASON_ARG_ORDER: readonly string[] = ['required'];

function blockReasonArgs(params: Readonly<Record<string, number>>): number[] {
    const out: number[] = [];
    BLOCK_REASON_ARG_ORDER.forEach((name, i) => {
        const v = params[name];
        if (v !== undefined) out[i] = v;
    });
    return out;
}

/** 語系檔還沒載入時的繁中後備字（與 zh-TW.json 同值，測試會對照） */
export const ACADEMY_SUMMER_CAMP_SELECT_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    [`${K}title`]: '夏訓方針',
    [`${K}sub`]: '第 {0} 回合 ・ 選一個方針，連練 {1} 回合',
    [`${K}energy`]: '精力 {0}　需要 {1}',
    [`${K}close`]: '返回',
    [`${K}focus`]: '主修 {0}',
    [`${K}other`]: '其餘 ×{0}',
    [`${K}outing`]: '外出事件 {0} 次',
    [`${K}pick`]: '選這個方針',
    [`${K}reason.tooEarly`]: '第 {0} 回合才能開始夏訓',
    [`${K}reason.tooLate`]: '第 {0} 回合起不能開始夏訓',
};

export interface AcademySummerCampSelectReason {
    /** 原因語系鍵；內容由 args 代入 {0}{1}… */
    readonly key: string;
    readonly args: readonly number[];
}

export interface AcademySummerCampSelectFocusRow {
    readonly stat: string;
    readonly statLabelKey: string;
    readonly pct: number;
}

export interface AcademySummerCampSelectItem {
    readonly id: AcademySummerCampPolicy;
    readonly nameKey: string;
    readonly descKey: string;
    readonly focus: readonly AcademySummerCampSelectFocusRow[];
    /** 非主修屬性的倍率（百分比整數，80 = ×0.8） */
    readonly otherPct: number;
    readonly outingEvents: number;
    readonly enabled: boolean;
    /** 不能開始的原因；能開始為 null */
    readonly reason: AcademySummerCampSelectReason | null;
}

export interface AcademySummerCampSelectModel {
    readonly turn: number;
    readonly energy: number;
    readonly requiredEnergy: number;
    readonly items: readonly AcademySummerCampSelectItem[];
}

export interface AcademySummerCampSelectInput {
    /** 目前回合（1 起算） */
    readonly turn: number;
    /** 角色目前精力 */
    readonly energy: number;
    /** 進行中或已練完的夏訓狀態；沒有為 null */
    readonly state?: AcademySummerCampState | null;
}

/** 依回合窗口、精力與夏訓狀態建立四列資料。不修改傳入的狀態。 */
export function buildAcademySummerCampSelectModel(input: Readonly<AcademySummerCampSelectInput>): AcademySummerCampSelectModel {
    const state = input.state ?? null;
    const base = buildAcademySummerCampViewModel({ energy: input.energy, state });
    const turnReason = turnWindowReason(input.turn, state);

    const items: AcademySummerCampSelectItem[] = base.policies.map((card) => {
        const reason: AcademySummerCampSelectReason | null = turnReason ?? (card.blockReason
            ? { key: card.blockReason.key, args: blockReasonArgs(card.blockReason.params) }
            : null);
        return {
            id: card.id,
            nameKey: card.nameKey,
            descKey: card.descKey,
            focus: card.focus,
            otherPct: card.otherPct,
            outingEvents: card.outingEvents,
            enabled: reason === null,
            reason,
        };
    });

    return {
        turn: input.turn,
        energy: base.energy,
        requiredEnergy: base.requiredEnergy,
        items,
    };
}

/**
 * 時間窗口原因：已開始或已練完時不在這裡判（沿用夏訓 view 的進行中／已完成原因）；
 * 第 19 回合前、第 24 回合起都不能開始，回傳對應原因，否則為 null。
 */
function turnWindowReason(turn: number, state: AcademySummerCampState | null): AcademySummerCampSelectReason | null {
    if (state) return null;
    if (turn < ACADEMY_SUMMER_CAMP_TURN) return { key: `${K}reason.tooEarly`, args: [ACADEMY_SUMMER_CAMP_TURN] };
    if (turn > ACADEMY_SUMMER_CAMP_LAST_START_TURN) return { key: `${K}reason.tooLate`, args: [ACADEMY_SUMMER_CAMP_LAST_START_TURN + 1] };
    return null;
}

function textOf(lookup: AcademyFlowTextLookup, key: string, ...args: (string | number)[]): string {
    const localized = lookup(key);
    const template = localized === key ? (ACADEMY_SUMMER_CAMP_SELECT_FALLBACK_ZH_TW[key] ?? key) : localized;
    return template.replace(/\{(\d+)\}/g, (match, index: string) => {
        const value = args[Number(index)];
        return value === undefined ? match : String(value);
    });
}

/** 倍率顯示：整十（150、120）顯示一位小數；其餘（115、125）顯示兩位，避免被截成 ×1.1／×1.3 */
function multiplierText(pct: number): string {
    return (pct / 100).toFixed(pct % 10 === 0 ? 1 : 2);
}

/** 把四列資料轉成畫面節點內容（文字、顯示、可點） */
export function academySummerCampSelectView(
    model: Readonly<AcademySummerCampSelectModel>,
    lookup: AcademyFlowTextLookup,
): AcademyFlowViewState {
    const turnsTotal = summerCampRules().turns;
    const texts: Record<string, string> = {
        summerCampSelectTitle: textOf(lookup, `${K}title`),
        summerCampSelectSub: textOf(lookup, `${K}sub`, model.turn, turnsTotal),
        summerCampSelectEnergy: textOf(lookup, `${K}energy`, model.energy, model.requiredEnergy),
        summerCampSelectCloseLabel: textOf(lookup, `${K}close`),
    };
    const actives: Record<string, boolean> = {};
    const enabled: Record<string, boolean> = { summerCampSelectClose: true };

    for (let i = 0; i < ACADEMY_SUMMER_CAMP_SELECT_SLOTS; i++) {
        const item = model.items[i];
        const present = item !== undefined;
        const blocked = present && item.reason !== null;
        const focusText = present
            ? item.focus.map((row) => `${textOf(lookup, row.statLabelKey)} ×${multiplierText(row.pct)}`).join('、')
            : '';
        texts[`summerCampItemName${i}`] = present ? textOf(lookup, item.nameKey) : '';
        texts[`summerCampItemDesc${i}`] = present ? textOf(lookup, item.descKey) : '';
        texts[`summerCampItemFocus${i}`] = present && focusText !== '' ? textOf(lookup, `${K}focus`, focusText) : '';
        texts[`summerCampItemOther${i}`] = present ? textOf(lookup, `${K}other`, multiplierText(item.otherPct)) : '';
        texts[`summerCampItemOuting${i}`] = present ? textOf(lookup, `${K}outing`, item.outingEvents) : '';
        texts[`summerCampItemReason${i}`] = blocked ? textOf(lookup, item.reason!.key, ...item.reason!.args) : '';
        texts[`summerCampItemPickLabel${i}`] = textOf(lookup, `${K}pick`);
        actives[`summerCampItem${i}`] = present;
        actives[`summerCampItemOther${i}`] = present;
        actives[`summerCampItemReason${i}`] = blocked;
        enabled[`summerCampItemPick${i}`] = present && item.enabled;
    }
    return { texts, actives, enabled };
}

/**
 * 點選一列。只有存在且可開始的列才回呼 onPick(id) 並回傳 true；
 * 不能開始或不存在的列不回呼、回傳 false。這裡不改引擎、不改狀態。
 */
export function pickAcademySummerCampSelectItem(
    model: Readonly<AcademySummerCampSelectModel>,
    id: AcademySummerCampPolicy,
    onPick: (id: AcademySummerCampPolicy) => void,
): boolean {
    const item = model.items.find((i) => i.id === id);
    if (item === undefined || !item.enabled) return false;
    onPick(item.id);
    return true;
}
