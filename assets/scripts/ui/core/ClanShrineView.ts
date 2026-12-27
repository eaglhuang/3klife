// @spec-source → 祠堂聲望與家族福祉 (doc_spec_0310) §3；PROG-2-1958
/**
 * ClanShrineView — 祠堂聲望畫面的檢視模型（純邏輯，不依賴 cc）
 *
 * 把聲望值、階層、今日供奉可否領取轉成畫面文字與按鈕狀態：聲望值、階層稱號、距下一階差額、
 * 目前福祉清單、供奉按鈕（不能領時灰掉並說明原因）。規則全在 core，這裡只照單顯示。
 */
import { CLAN_PRESTIGE_THRESHOLDS, CLAN_PRESTIGE_TIER_NAMES } from '../../core/systems/GenerationalLegacy';
import { clanPrestigeBenefitOf } from '../../core/systems/MvpLoopController';
import { zhOnly, type ZhTr } from '../../shared/ZhTr';

export interface ClanShrineViewInput {
    prestige: number;
    /** 聲望階層 1~5 */
    tier: number;
    /** 今天能否領供奉（core 判定：Lv.5 且今天尚未領） */
    canClaim: boolean;
    /** 供奉每次發的補元散數量，用於按鈕字樣 */
    offeringPills: number;
}

export interface ClanShrineView {
    texts: Record<string, string>;
    actives: Record<string, boolean>;
    enabled: Record<string, boolean>;
    heads?: Record<string, { id: string; name: string } | null>;
}

export const CLAN_SHRINE_CLAIM_BUTTON_ID = 'btnClaimShrine';

/** 階層稱號（鍵 ui.shrine.tier.1～5；缺鍵時用核心表的繁中） */
function tierNameOf(tier: number, tr: ZhTr): string {
    const i = Math.min(CLAN_PRESTIGE_TIER_NAMES.length, Math.max(1, Math.floor(tier))) - 1;
    return tr(`ui.shrine.tier.${i + 1}`, CLAN_PRESTIGE_TIER_NAMES[i]);
}

/** 該階福祉逐項說明；高階含低階的起點與精力上限，沒有加成的階回「尚無福祉」 */
export function clanShrineBenefitLines(tier: number, tr: ZhTr = zhOnly): string[] {
    const b = clanPrestigeBenefitOf(tier);
    const lines: string[] = [];
    if (b.statBonusPct > 0) lines.push(tr('ui.shrine.benefit.stat_bonus', '子嗣五維 +{0}%', String(b.statBonusPct)));
    if (b.startRank > 0) lines.push(tr('ui.shrine.benefit.start_rank', '子嗣起始將階 {0}', String(b.startRank)));
    if (b.academyVitalityMax !== null) lines.push(tr('ui.shrine.benefit.vitality_max', '學府精力上限 {0}', String(b.academyVitalityMax)));
    if (b.guaranteedPurpleFactor) lines.push(tr('ui.shrine.benefit.purple_factor', '子嗣保證紫因子'));
    if (b.extraMentorSlot) lines.push(tr('ui.shrine.benefit.mentor_slot', '教官欄位 +1'));
    if (b.dailyShrinePill) lines.push(tr('ui.shrine.benefit.daily_pill', '每日祠堂供奉'));
    return lines.length > 0 ? lines : [tr('ui.shrine.benefit.none', '尚無福祉')];
}

export function clanShrineView(input: Readonly<ClanShrineViewInput>, tr: ZhTr = zhOnly): ClanShrineView {
    const prestige = Number.isFinite(input.prestige) ? Math.max(0, Math.floor(input.prestige)) : 0;
    const tier = Math.min(CLAN_PRESTIGE_TIER_NAMES.length, Math.max(1, Math.floor(input.tier)));
    const next = CLAN_PRESTIGE_THRESHOLDS[tier];
    const benefit = clanPrestigeBenefitOf(tier);
    const claimLabel = input.canClaim
        ? tr('ui.shrine.claim.ready', '領取供奉（補元散 ×{0}）', String(input.offeringPills))
        : benefit.dailyShrinePill ? tr('ui.shrine.claim.done', '今日供奉已領取') : tr('ui.shrine.claim.locked', '聲望達 Lv.5 解鎖每日供奉');
    return {
        texts: {
            shrineTitle: tr('ui.hub.nurture.shrine', '祠堂'),
            shrinePrestige: tr('ui.shrine.prestige', '家族聲望 {0}', String(prestige)),
            shrineTier: tr('ui.shrine.tier_line', 'Lv.{0}　{1}', String(tier), tierNameOf(tier, tr)),
            shrineProgress: next === undefined
                ? tr('ui.shrine.progress.max', '已達最高階')
                : tr('ui.shrine.progress.next', '距 Lv.{0}「{1}」還差 {2}', String(tier + 1), tierNameOf(tier + 1, tr), String(Math.max(0, next - prestige))),
            shrineBenefits: `${tr('ui.shrine.benefit.head', '目前福祉')}\n${clanShrineBenefitLines(tier, tr).join(tr('battle.log.list_sep', '、'))}`,
            shrineClaimLabel: claimLabel,
        },
        actives: {},
        enabled: { [CLAN_SHRINE_CLAIM_BUTTON_ID]: input.canClaim },
    };
}
