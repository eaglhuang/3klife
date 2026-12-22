// @spec-source → 虎符卡面UI佈局與部隊卡圖備援渲染規格書.md（doc_spec_0355）§1.1 四大必備欄位；PROG-2-10881 卡面精簡：投入兵力、限調、效果文字、糧耗進長按快覽
/**
 * TallyCardPeek — 虎符卡長按快覽（State B）內容與缺口徽章的純邏輯（不依賴 cc，可直接單元測試）。
 *
 * - 快覽四項：投入兵力、全場限調、糧耗、效果文字；缺資源時再附缺口。
 *   數字優先取出征帳本的實際需求；沒有該兵種的帳本資料時，兵力與糧耗走 getFieldDeployTroopCost／getFieldDeployFoodCost（實際扣量）。
 * - 缺口徽章：卡面灰化後，右上角只掛一枚紅色數字徽章（兵缺口優先），卡名維持可讀。
 *
 * Unity 對照：像 Tooltip 的 ViewModel；畫面端只負責排版。
 */
import { TALLY_CARD_FIELD_LIMIT } from './TallyCardFace';
import { getFieldDeployFoodCost, getFieldDeployTroopCost } from './SortieDeploy';
import type { DeployShortfall } from './SortieDeployScripts';
import type { TallyTier } from './TallyCardStyle';

export type TallyPeekText = (key: string, ...args: string[]) => string;

export interface TallyPeekInput {
    name: string;
    /** 戰場兵種代號 */
    unitType: string;
    tier: TallyTier;
    starLevel: number;
    /** 該卡兵種目前的出牌缺口；沒有出征帳本時為 null */
    shortfall: DeployShortfall | null;
    /** 已經組好的效果文字（見 tallyEffectText）；殼戰法傳空字串並設 pending */
    effectText: string;
    pending: boolean;
}

export interface TallyPeekContent {
    title: string;
    /** 依序顯示的內文行（不含空字串） */
    lines: string[];
}

/** 千分位：1500 → 1,500 */
export function formatTallyNumber(n: number): string {
    return Math.max(0, Math.floor(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** 效果文字最長字數（快覽面板寬度有限，超過截斷加刪節號） */
export const TALLY_PEEK_EFFECT_MAX_CHARS = 56;

export function tallyEffectText(src: { abilityDetails?: ReadonlyArray<{ name: string; detail?: string }>; abilities?: readonly string[]; desc?: string }): string {
    const first = src.abilityDetails?.[0];
    const raw = first ? (first.detail ? `${first.name}：${first.detail}` : first.name) : (src.abilities?.[0] ?? src.desc ?? '');
    const chars = Array.from(raw.trim());
    return chars.length > TALLY_PEEK_EFFECT_MAX_CHARS ? `${chars.slice(0, TALLY_PEEK_EFFECT_MAX_CHARS - 1).join('')}…` : chars.join('');
}

export function buildTallyPeek(input: TallyPeekInput, t: TallyPeekText): TallyPeekContent {
    const troops = input.shortfall ? input.shortfall.troops.need : getFieldDeployTroopCost(input.unitType, false, input.tier);
    const food = input.shortfall ? input.shortfall.food.need : getFieldDeployFoodCost(input.unitType);
    const lines = [
        t('ui.tally.peek.troops', formatTallyNumber(troops)),
        t('ui.tally.peek.food', String(food)),
        t('ui.tally.peek.limit', String(TALLY_CARD_FIELD_LIMIT)),
    ];
    // 改派普通兵時不帶虎符效果：用說明行取代效果文字
    const plain = input.shortfall?.plain ?? false;
    if (plain) lines.push(t('ui.tally.peek.plain', formatTallyNumber(input.shortfall!.tallyTroops ?? 0)));
    const effect = plain ? '' : input.pending ? t('ui.tally.card.pending_effect') : input.effectText;
    if (effect) lines.push(effect);
    const sf = input.shortfall;
    if (sf && sf.kind !== 'ok') {
        if (sf.kind === 'field') lines.push(t(sf.eliteCapFull ? 'battle.deploy.short.eliteCap' : 'battle.deploy.short.field'));
        if (sf.troops.gap > 0) lines.push(t('battle.deploy.short.troops', String(sf.troops.gap)));
        if (sf.food.gap > 0) lines.push(t('battle.deploy.short.food', String(sf.food.gap)));
    }
    return { title: input.name, lines };
}

export interface TallyShortBadge {
    kind: 'troops' | 'food' | 'field';
    /** 徽章上的字：缺口數字（過千用 k），場上已滿用 i18n 單字 */
    text: string;
}

/** 缺口數字縮寫：<1000 原數；≥1000 以 k 表示一位小數（1200 → 1.2k） */
export function formatGapShort(n: number): string {
    const v = Math.max(0, Math.floor(n));
    if (v < 1000) return String(v);
    return `${(v / 1000).toFixed(1).replace(/\.0$/, '')}k`;
}

/** 缺口徽章：兵不足優先，其次糧不足，其次場上已滿；派得出去回 null */
export function tallyShortBadgeOf(sf: DeployShortfall | null | undefined, t: TallyPeekText): TallyShortBadge | null {
    if (!sf || sf.kind === 'ok') return null;
    if (sf.kind === 'field') return { kind: 'field', text: t('ui.tally.badge.field') };
    if (sf.troops.gap > 0) return { kind: 'troops', text: t('battle.tally.short_count', formatGapShort(sf.troops.gap)) };
    return { kind: 'food', text: t('battle.tally.short_count', formatGapShort(sf.food.gap)) };
}
