// @spec-source → 大廳任務規格 doc_spec_1178 §9（結算回報）；任務新畫面（PROG-2-12393）
/**
 * MissionResultModel — 任務回報要顯示的內容。純邏輯，不依賴 cc。
 *
 * 數字一律用結算後實際入帳的量；經過還沒翻譯時顯示中文。
 *
 * Unity 對照：ViewModel。
 */
import { chainTagText } from '../../core/mission/MissionChain';
import { isGoodTier, type HallMissionReportCardWithLine } from '../../core/mission/MissionReactionCards';
import { missionTextKey } from '../../core/mission/MissionTextKeys';
import type { MissionTier } from '../../core/mission/MissionTypes';
import type { GeneralRingTier } from '../core/GeneralRingAvatarModel';
import { missionRingTier } from './MissionCardView';
import { missionHeaderView, missionSceneOf, type MissionCell, type MissionDetailContext, type MissionHeaderView } from './MissionDetailModel';
import type { MissionIcon } from './MissionIconModel';
import { resolveOne } from './MissionProjectionText';
import { missionUxText } from './MissionUxText';

export type MissionResultContext = Pick<MissionDetailContext, 'season' | 'statsOf' | 'ringThresholds' | 'tr'>;

export interface MissionResultView extends MissionHeaderView {
    /** 「第 1 件，共 3 件」；只有一件時是空字串 */
    progress: string;
    index: number;
    total: number;
    tier: MissionTier;
    stamp: string;
    scene: string;
    name: string;
    /** 連續任務第幾段、整串完成 */
    tag: string;
    story: string;
    who: { id: string; name: string; tier: GeneralRingTier };
    line: string;
    gains: MissionCell[];
    all: string;
    go: string;
}

const STAMP: Readonly<Record<MissionTier, string>> = {
    critical: 'ui.hallMission.tier.critical', success: 'ui.hallMission.tier.success', fail: 'ui.mission.ux.tier_fail', disaster: 'ui.mission.ux.tier_disaster',
};

/** 字的寬度，單位是一個中文字；英數字約占一半多 */
export const textUnits = (text: string): number => Array.from(text).reduce((sum, ch) => sum + (ch.charCodeAt(0) < 0x250 ? 0.56 : 1), 0);

export function buildMissionResultScreen(cards: readonly HallMissionReportCardWithLine[], index: number, ctx: Readonly<MissionResultContext>): MissionResultView | null {
    const card = cards[index];
    if (!card) return null;
    const T = (key: string, ...args: Array<string | number>): string => missionUxText(ctx.tr, key, ...args);
    const total = cards.length;
    const hasNext = index < total - 1;
    const gains: MissionCell[] = [];
    const add = (icon: MissionIcon, label: string, amount: number | undefined): void => {
        if (!amount) return;
        gains.push({ icon, value: `${amount > 0 ? '+' : '−'}${Math.abs(amount).toLocaleString('en-US')}`, label, tone: amount < 0 ? 'short' : undefined });
    };
    add('grain', T('mission.proj.res.grain'), card.gains.grain);
    add('gold', T('mission.proj.res.gold'), card.gains.gold);
    add('silver', T('mission.proj.res.silver'), card.gains.silver);
    add('troops', T('ui.resource.troops'), card.gains.troops);
    add('fame', T('mission.proj.res.fame'), card.fame);
    add('generalExp', T('ui.mission.ux.exp_of', card.generalName), card.gains.generalExp);
    add('officerExp', T('mission.proj.res.officerExp'), card.officerExp);
    add(card.friendship < 0 ? 'relationDown' : 'friend', T('ui.mission.ux.liking', card.generalName), card.friendship);
    if (card.injuredSeasons) gains.push({ icon: 'injured', value: T('ui.mission.ux.rest', card.injuredSeasons), label: T('ui.mission.ux.injured', card.generalName), tone: 'short' });
    const good = isGoodTier(card.tier);
    const go = hasNext ? (good ? 'ui.mission.ux.result_next' : 'ui.mission.ux.result_see_next')
        : good ? 'ui.academy.oppview.confirm' : card.injuredSeasons ? 'ui.mission.ux.go_rest' : 'ui.academy.opportunity.confirm';
    const chain = card.chain;
    return {
        // 回報時不列資源，免得和剛拿到的數字搞混
        ...missionHeaderView(T('ui.hallMission.report.title'), { season: ctx.season, tr: ctx.tr, stock: { grain: 0, gold: 0, silver: 0, troops: 0 } }),
        stock: [],
        progress: total > 1 ? T('ui.mission.ux.result_progress', index + 1, total) : '',
        index,
        total,
        tier: card.tier,
        stamp: T(STAMP[card.tier]),
        scene: missionSceneOf(card.scene),
        name: resolveOne(card.titleRef, ctx.tr, card.title),
        tag: !chain ? '' : chain.completed ? T('ui.hallMission.report.chainDone') : chainTagText(chain.depth, chain.total, T),
        story: card.story ? resolveOne({ key: missionTextKey.story(card.story), fb: card.story }, ctx.tr, card.story) : '',
        who: { id: card.generalId, name: card.generalName, tier: missionRingTier(card.keyStats ?? {}, ctx.statsOf(card.generalId) ?? {}, ctx.ringThresholds) },
        line: card.line,
        gains,
        all: hasNext ? T('ui.mission.ux.result_all') : '',
        go: T(go),
    };
}
