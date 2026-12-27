// @spec-source → 大廳任務完整循環規格書 doc_spec_1178 §5、§6；任務新畫面（PROG-2-12393）
/**
 * MissionDetailModel — 任務詳情與選人板要顯示的全部內容。純邏輯，不依賴 cc。
 *
 * 只讀任務服務投影後的資料，不推算真正的成功率；文字在這裡翻譯好，畫面元件照著排。
 *
 * Unity 對照：ViewModel，畫面（View）只負責畫和回報點擊。
 */
import { isLineBlockedFor } from '../../core/systems/AdultGate';
import type { MissionBlock, MissionStatKey } from '../../core/mission/MissionTypes';
import type { IMissionService, MissionCardView } from '../../core/mission/service/IMissionService';
import type { MissionTr } from '../core/HallDetailActionStates';
import type { GeneralPickerRow, GeneralPickerView } from '../core/GeneralPickerLayout';
import { pickerDimReason, pickerRarityTierOf } from '../core/PickerRarity';
import type { GeneralConfig } from '../../core/models/GeneralUnit';
import { findCard } from './MissionBoardPresenter';
import {
    buildMissionCostItems, buildMissionGainItems, buildMissionPickRows, missionChanceText, missionIntelHintKey, missionLineLevel, pickMissionBest, recommendForMission,
    type MissionPickRow, type MissionStatWeights, type MissionStock,
} from './MissionCardView';
import type { MissionIcon } from './MissionIconModel';
import { resolveOne, revealableText } from './MissionProjectionText';
import { missionUxText } from './MissionUxText';

export interface MissionDetailContext {
    service: IMissionService;
    /** 用武將 id 取設定，算名單格子的稀有度（頭像框配色） */
    generalOf?(generalId: string): GeneralConfig | undefined;
    season: number;
    stock: MissionStock;
    reconGrainCost: number;
    /** 滿分大獎揭曉的底細 */
    hiddenRevealIntel: number;
    /** 底細條上的兩條刻度 */
    intelMarks: readonly number[];
    statsOf(generalId: string): MissionStatWeights | undefined;
    personalityOf(generalId: string): string | undefined;
    blockLabel(block: MissionBlock): string;
    guideName: string;
    ringThresholds?: readonly number[];
    tr?: MissionTr;
}

/** 「要做」原文常以「任務名」加冒號開頭；名稱已在上一行，這裡拿掉（四語系引號不同，所以只認開頭的名稱與冒號） */
export function withoutMissionName(text: string, name: string): string {
    const at = name ? text.indexOf(name) : -1;
    if (at < 0 || at > 1) return text;
    const m = /^[」』”"]?\s*[：:]\s*(.+)$/.exec(text.slice(at + name.length));
    return m ? m[1].charAt(0).toUpperCase() + m[1].slice(1) : text;
}

export interface MissionCell { icon: MissionIcon; value: string; label: string; tone?: 'short' | 'secret' }
export interface MissionSideButton { label: string; sub: string; enabled: boolean }
export interface MissionSpeech { rank: string; line: string; side: string; recommendId: string | null }

/** 出發前的確認；每次派人都跳 */
export interface MissionConfirmView {
    title: string;
    chanceLabel: string;
    chance: string;
    costs: MissionCell[];
    time: string;
    note: string;
    /** 還看不出風險就是空字串 */
    risk: string;
    /** 底細太少又打聽得起時才有 */
    tip: { text: string; button: MissionSideButton } | null;
    think: string;
    go: string;
}

/** 每頁上方列：標題、年季、手上的資源 */
export interface MissionHeaderView { title: string; seasonText: string; stock: Array<{ label: string; value: string }> }

export interface MissionDetailScreenView extends MissionHeaderView {
    scene: string;
    difficulty: string;
    left: string;
    name: string;
    short: string;
    /** 「要做：」後面那句；還不知道就是空字串 */
    todo: string;
    todoLabel: string;
    intelLabel: string;
    intel: number;
    intelHint: string;
    intelMarks: readonly number[];
    /** 已派出時兩顆都不給 */
    recon: MissionSideButton | null;
    wait: MissionSideButton | null;
    who: GeneralPickerRow | null;
    speech: MissionSpeech | null;
    changeLabel: string | null;
    costLabel: string;
    costs: MissionCell[];
    gainLabel: string;
    /** 獎勵大小，1～3 顆星；看得到數量後就不寫 */
    stars: number;
    gains: MissionCell[];
    /** 已派出時沒有「交給阿米選」 */
    ami: string | null;
    go: { label: string; enabled: boolean; close: boolean };
    /** 實際選到的人；沒有人可選時為 null */
    selectedId: string | null;
    /** 不能出發時為 null */
    confirm: MissionConfirmView | null;
}

const PERSONALITIES = ['Loyal', 'Brave', 'Wise', 'Playful'];
const LINE_THEMES = ['military', 'domestic', 'diplomacy', 'espionage', 'expedition', 'romance'];
const STAT_LABEL: Readonly<Record<string, string>> = {
    str: 'ui.stat.str', lea: 'ui.stat.lea', int: 'ui.stat.int', pol: 'ui.stat.pol', cha: 'ui.stat.cha', luk: 'ui.glossary.luk.title',
};
const REASON: Readonly<Record<string, string>> = {
    pol: 'ui.domestic.reason.farming', cha: 'ui.domestic.reason.commerce', int: 'ui.domestic.reason.scouting', str: 'ui.domestic.reason.arms',
    lea: 'ui.mission.ux.reason.lea', luk: 'ui.mission.ux.reason.luk',
};
const ITEM_LABEL: Readonly<Record<string, string>> = { troops: 'ui.resource.troops' };
const MAX_GAINS = 3;
const DEFAULT_SCENE = 'gov_hall';

export const missionSceneOf = (scene: string | undefined): string => scene || DEFAULT_SCENE;

export function missionHeaderView(title: string, ctx: Readonly<Pick<MissionDetailContext, 'season' | 'stock' | 'tr'>>): MissionHeaderView {
    const T = (key: string, ...args: Array<string | number>): string => missionUxText(ctx.tr, key, ...args);
    return {
        title,
        seasonText: T('ui.season.display', 1 + Math.floor(ctx.season / 4), T(`battle.env.season.${(Math.max(0, ctx.season) % 4) + 1}`)),
        stock: (['grain', 'gold', 'troops'] as const).map((k) => ({ label: T(ITEM_LABEL[k] ?? `mission.proj.res.${k}`), value: Math.floor(ctx.stock[k]).toLocaleString('en-US') })),
    };
}

const statKeys = (weights: MissionStatWeights): MissionStatKey[] =>
    (Object.keys(weights) as MissionStatKey[]).filter((k) => (weights[k] ?? 0) > 0).sort((a, b) => weights[b]! - weights[a]!);

/** 詳情與選人板共用的一份資料；任務不存在回 null */
export function buildMissionDetailScreen(missionId: string, wantedId: string | null, ctx: Readonly<MissionDetailContext>): { view: MissionDetailScreenView; picker: GeneralPickerView } | null {
    const { service, tr } = ctx;
    const T = (key: string, ...args: Array<string | number>): string => missionUxText(tr, key, ...args);
    const first = service.getDetail(missionId, wantedId ? { generalId: wantedId } : {});
    if (!first.ok) return null;
    const d = first.value;
    const active = d.status === 'ACTIVE';
    const board = service.getBoard();
    const card: MissionCardView | undefined = board.ok ? findCard(board.value, missionId) : undefined;
    const found = service.getCandidates(missionId);
    const weights = d.keyStats ?? {};
    const candidates = (found.ok ? found.value : []).map((c) => ({ ...c, blockText: c.block.map((b) => ctx.blockLabel(b)).join(T('mission.proj.sep')) + (c.blockNote ? `（${c.blockNote}）` : '') }));
    const rows = buildMissionPickRows(candidates, (id) => ctx.statsOf(id), weights, ctx.ringThresholds, tr);
    const row = rows.find((r) => r.id === (active ? card?.executorId : wantedId)) ?? (active ? null : pickMissionBest(rows) ?? rows[0] ?? null);

    const rank = (r: MissionPickRow): string => T(`ui.domestic.ring.t${r.tier}`);
    const toPickerRow = (r: MissionPickRow): GeneralPickerRow => ({
        id: r.id, name: r.name, tier: r.tier, gain: 0, gainText: '', raising: r.volunteer,
        rarityTier: pickerRarityTierOf(r.id, ctx.generalOf),
        status: r.blockedText ? pickerDimReason(r.id, r.blockedText, T('ui.picker.unavailable')) : rank(r), tone: r.blockedText ? 'busy' : 'normal', dim: !!r.blockedText,
    });
    const lineOf = (r: MissionPickRow): { line: string; recommendId: string | null } => {
        if (active) return { line: T('ui.mission.ux.running_note', r.name), recommendId: null };
        if (r.blockedText) return { line: T('ui.mission.ux.busy_line', r.blockedText), recommendId: null };
        const type = ctx.personalityOf(r.id) ?? '';
        const who = PERSONALITIES.includes(type) ? type : PERSONALITIES[0];
        const level = missionLineLevel(r);
        const theme = LINE_THEMES.includes(d.theme) ? d.theme : 'domestic';
        // 年齡閘：主題句講到酒、情書而說話者未滿 18，改用內政的同級同性格句
        const themed = (...args: string[]): string => {
            const line = T(`mission.line.${theme}.${level}.${who}.1`, ...args);
            return isLineBlockedFor(r.id, line) ? T(`mission.line.domestic.${level}.${who}.1`, ...args) : line;
        };
        if (level !== 'weak') return { line: themed(), recommendId: null };
        const other = recommendForMission(rows, r.id);
        if (!other) return { line: T(`domestic.line.alone.${who}.1`), recommendId: null };
        const stats = ctx.statsOf(other.id) ?? {};
        const top = statKeys(weights).sort((a, b) => (stats[b] ?? 0) - (stats[a] ?? 0))[0];
        return { line: themed(other.name, T(REASON[top] ?? REASON.pol)), recommendId: other.id };
    };
    const speech: MissionSpeech | null = row ? {
        rank: row.volunteer && !active ? T('ui.mission.ux.volunteer') : rank(row),
        side: T('ui.mission.ux.chance', active ? missionChanceText(d.rate, tr) : row.chanceText),
        ...lineOf(row),
    } : null;

    const itemLabel = (kind: string): string => T(ITEM_LABEL[kind] ?? `mission.proj.res.${kind}`);
    const costItems = buildMissionCostItems(d.cost, ctx.stock);
    const seasonName = (code: number): string => T(`battle.env.season.${(Math.max(0, code) % 4) + 1}`);
    const back = active ? card?.returnSeason ?? ctx.season + d.durationSeasons : ctx.season + d.durationSeasons;
    const costs: MissionCell[] = costItems.map((c) => ({
        icon: c.icon, value: `${c.amount}`, label: c.short > 0 && !active ? T('battle.support.summary.gap', c.short) : itemLabel(c.icon),
        ...(c.short > 0 && !active ? { tone: 'short' as const } : {}),
    }));
    costs.push({ icon: 'time', value: T('mission.detail.seasons', d.durationSeasons), label: T('ui.mission.ux.back_in', seasonName(back)) });

    const gains: MissionCell[] = buildMissionGainItems(d.rewardItems ?? []).slice(0, MAX_GAINS).map((g) => ({ icon: g.icon, value: g.text, label: itemLabel(g.kind) }));
    if (gains.length === 0) gains.push({ icon: 'chestSmall', value: '？', label: T('ui.mission.ux.no_gain') });
    const revealed = d.intel >= ctx.hiddenRevealIntel;
    if (!revealed || d.hiddenRewards.length > 0) {
        gains.push({
            icon: 'chestSecret', value: T('ui.mission.ux.perfect'), tone: 'secret',
            label: revealed ? d.hiddenRewards.map((h, i) => resolveOne(d.hiddenRewardRefs?.[i], tr, h)).join(T('mission.proj.sep')) : T('ui.mission.ux.perfect_hint'),
        });
    }

    const lack = costItems.find((c) => c.short > 0);
    const go = active ? { label: T('ui.mission.ux.back_board'), enabled: true, close: true }
        : !row || rows.every((r) => r.blockedText) ? { label: T('ui.mission.ux.nobody'), enabled: false, close: false }
            : row.blockedText ? { label: `${row.name}${row.blockedText}`, enabled: false, close: false }
                : lack ? { label: T('ui.mission.ux.cannot_go', itemLabel(lack.icon), lack.short), enabled: false, close: false }
                    : { label: T('ui.mission.ux.send', row.name), enabled: true, close: false };
    const ami = active || !pickMissionBest(rows) ? null : T('ui.mission.ux.ami_pick', ctx.guideName);
    const poor = ctx.stock.grain < ctx.reconGrainCost;
    const name = resolveOne(d.titleRef, tr, d.title);

    const recon: MissionSideButton | null = active ? null : {
        label: T(d.reconCount ? 'ui.mission.ux.recon_again' : 'ui.mission.ux.recon_first'),
        sub: !d.canRecon ? T('ui.mission.ux.recon_done') : poor ? T('ui.mission.ux.recon_short', ctx.reconGrainCost) : T('ui.mission.ux.recon_sub', ctx.reconGrainCost, d.reconGain ?? 0),
        enabled: d.canRecon && !poor,
    };
    const chance = T('ui.mission.ux.chance', '').trim();
    const level = d.risk.i18n?.[0]?.key === 'mission.proj.risk.level' ? d.risk.i18n[0].args?.[0] : undefined;
    const riskText = d.risk.state === 'hidden' ? ''
        : level && typeof level === 'object' && 'key' in level && d.riskTags.length > 0 ? T('ui.mission.ux.risk', resolveOne(level, tr, level.fb ?? ''), d.riskTags.join(T('mission.proj.sep')))
            : revealableText(d.risk, tr);
    const confirm: MissionConfirmView | null = !row || !go.enabled || go.close ? null : {
        title: T('ui.mission.ux.confirm_title', row.name, name),
        chanceLabel: chance,
        chance: row.chanceText,
        costs: costItems.map((c) => ({ icon: c.icon, value: `−${c.amount}`, label: T('ui.mission.ux.confirm_left', itemLabel(c.icon), c.left.toLocaleString('en-US')) })),
        time: T('ui.mission.ux.confirm_time', d.durationSeasons, seasonName(back)),
        note: T('ui.mission.ux.confirm_note', row.name, d.cost.energy),
        risk: riskText,
        tip: recon?.enabled && d.intel < (ctx.intelMarks[ctx.intelMarks.length - 1] ?? 0) ? { text: T('ui.mission.ux.low_intel', d.intel), button: recon } : null,
        think: T('scout.confirmNo'),
        go: T('ui.mission.ux.go'),
    };

    const view: MissionDetailScreenView = {
        ...missionHeaderView(T('mission.detail.ui.title'), ctx),
        scene: missionSceneOf(d.scene),
        difficulty: T(`mission.detail.difficulty.${d.difficulty}`),
        left: active ? T('ui.mission.ux.remain', Math.max(0, back - ctx.season)) : T('treaty.term.seasons', Math.max(0, d.expireSeason - ctx.season + 1)),
        name,
        short: d.short ? resolveOne(d.shortRef, tr, d.short) : resolveOne(d.briefRef, tr, d.brief),
        todoLabel: T('ui.mission.ux.todo'),
        todo: withoutMissionName(revealableText(d.objective, tr), name),
        intelLabel: T('ui.mission.ux.intel'),
        intel: d.intel,
        intelHint: T(missionIntelHintKey(d.intel)),
        intelMarks: ctx.intelMarks,
        recon,
        wait: active ? null : {
            label: T(d.canWait ? 'ui.mission.ux.wait' : 'ui.mission.ux.wait_used'),
            sub: d.canWait ? T('ui.mission.ux.wait_sub', d.waitGain ?? 0) : T('ui.mission.ux.wait_used_sub'),
            enabled: d.canWait,
        },
        who: row ? toPickerRow(row) : null,
        speech,
        changeLabel: active ? null : T('ui.mission.ux.change'),
        costLabel: T('ui.mission.ux.cost'),
        costs,
        gainLabel: T('ui.mission.ux.gain'),
        stars: d.reward.state === 'hint' ? Math.max(0, Math.min(3, d.reward.value ?? 0)) : 0,
        gains,
        ami,
        go,
        selectedId: row?.id ?? null,
        confirm,
    };
    const picker: GeneralPickerView = {
        title: name,
        now: T('ui.mission.ux.pick_hint', statKeys(weights).slice(0, 2).map((k) => T(STAT_LABEL[k])).join(T('mission.proj.sep'))),
        compare: null,
        rows: rows.map(toPickerRow),
        selectedId: view.selectedId,
        speech,
        buttons: [{ id: 'go', label: go.label, primary: true, disabled: !go.enabled }, ...(ami ? [{ id: 'ami', label: ami }] : [])],
    };
    return { view, picker };
}
