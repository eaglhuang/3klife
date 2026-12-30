// @spec-source → 大廳任務完整循環規格書 doc_spec_1178 §5、§7.3；任務新畫面（PROG-2-12393）
/**
 * MissionBoardModel — 任務榜與「正在進行」要顯示的內容。純邏輯，不依賴 cc。
 *
 * 只讀任務服務投影後的資料；文字在這裡翻譯好，畫面元件照著排。
 *
 * Unity 對照：ViewModel。
 */
import { fallbackLineKey } from '../../core/mission/MissionReactionCards';
import type { MissionCardView } from '../../core/mission/service/IMissionService';
import type { HallBoardKey } from '../../core/systems/HallMissionBoard';
import type { GeneralRingTier } from '../core/GeneralRingAvatarModel';
import type { WallOfTheme } from './MissionBoardPresenter';
import { BOARD_CARDS_PER_PAGE, BOARD_STRIPS_PER_PAGE } from './MissionBoardLayout';
import { buildMissionGainItems, buildMissionPickRows } from './MissionCardView';
import { buildMissionDetailScreen, missionHeaderView, missionSceneOf, type MissionCell, type MissionDetailContext, type MissionHeaderView, type MissionSpeech } from './MissionDetailModel';
import { missionChestIcon, type MissionIcon } from './MissionIconModel';
import { resolveOne } from './MissionProjectionText';
import { missionUxText } from './MissionUxText';

export interface MissionBoardContext extends MissionDetailContext {
    wallOfTheme: WallOfTheme;
    /** 極限挑戰現在還能打幾次（每週免費次數＋挑戰令）；還沒開放就給 0 */
    extremeLeft: number;
}

export interface MissionBoardTab { id: HallBoardKey | 'Extreme'; label: string; on: boolean; /** 沒得挑戰時畫鎖頭 */ locked: boolean }
export interface MissionBoardStrip { missionId: string; generalId: string; title: string; fullTitle: string; left: string }
export interface MissionBoardCard {
    id: string;
    scene: string;
    difficulty: string;
    left: string;
    /** 只剩最後一季 */
    hot: boolean;
    name: string;
    short: string;
    /** 能派的人裡最拿手的三位 */
    experts: Array<{ id: string; tier: GeneralRingTier }>;
    gainIcon: MissionIcon;
    gainText: string;
}
export interface MissionBoardScreenView extends MissionHeaderView {
    tabs: MissionBoardTab[];
    strips: MissionBoardStrip[];
    /** 沒顯示出來的進行中件數；沒有就是空字串 */
    more: string;
    cards: MissionBoardCard[];
    page: number;
    pages: number;
    goodAt: string;
    mayGet: string;
    empty: string;
}

const WALLS: readonly HallBoardKey[] = ['Military', 'Domestic', 'Expedition'];
const TAB_KEY: Readonly<Record<HallBoardKey, string>> = {
    Military: 'mission.detail.wall.Military', Domestic: 'mission.detail.wall.Domestic', Expedition: 'season_show.parade.worldGroup',
};
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
const EXPERTS = 3;

const wrap = (wanted: number, count: number): number => ((wanted % count) + count) % count;

/** 可能拿到：看得出大小就畫寶箱和星，看得到數量就寫第一項的數量，完全不清楚寫「？」 */
function gainOf(card: Readonly<MissionCardView>): { gainIcon: MissionIcon; gainText: string } {
    const r = card.reward;
    if (r.state === 'hint') {
        const stars = Math.max(1, Math.min(3, r.value ?? 1));
        return { gainIcon: missionChestIcon(stars), gainText: '★'.repeat(stars) };
    }
    const first = r.state === 'hidden' ? undefined : buildMissionGainItems(card.rewardItems ?? [])[0];
    return first ? { gainIcon: first.icon, gainText: first.text } : { gainIcon: 'chestSmall', gainText: '？' };
}

export function buildMissionBoardScreen(wall: HallBoardKey, wantedPage: number, wantedStrips: number, ctx: Readonly<MissionBoardContext>): MissionBoardScreenView {
    const { service, tr, season } = ctx;
    const T = (key: string, ...args: Array<string | number>): string => missionUxText(tr, key, ...args);
    const found = service.getBoard();
    const all = found.ok ? found.value.missions : [];
    const open = (w: HallBoardKey): MissionCardView[] => all.filter((m) => m.status === 'OPEN' && ctx.wallOfTheme(m.theme) === w);
    const active = all.filter((m) => m.status === 'ACTIVE' && !!m.executorId).sort((a, b) => (a.returnSeason ?? season) - (b.returnSeason ?? season));
    const mine = open(wall);
    const pages = Math.max(1, Math.ceil(mine.length / BOARD_CARDS_PER_PAGE));
    const page = wrap(wantedPage, pages);
    const from = wrap(wantedStrips, Math.max(1, Math.ceil(active.length / BOARD_STRIPS_PER_PAGE))) * BOARD_STRIPS_PER_PAGE;
    const shown = active.slice(from, from + BOARD_STRIPS_PER_PAGE);
    const extreme = Math.max(0, Math.floor(ctx.extremeLeft));

    const card = (m: MissionCardView): MissionBoardCard => {
        const got = service.getDetail(m.id, {});
        const d = got.ok ? got.value : null;
        const people = service.getCandidates(m.id);
        const free = (people.ok ? people.value : []).filter((c) => c.block.length === 0);
        const rows = buildMissionPickRows(free, (id) => ctx.statsOf(id), d?.keyStats ?? {}, ctx.ringThresholds, tr);
        const left = Math.max(0, m.expireSeason - season + 1);
        return {
            id: m.id,
            scene: missionSceneOf(m.scene),
            difficulty: T(`mission.detail.difficulty.${m.difficulty}`),
            left: T('treaty.term.seasons', left),
            hot: left <= 1,
            name: resolveOne(d?.titleRef, tr, m.title),
            short: m.short ? resolveOne(m.shortRef, tr, m.short) : d ? resolveOne(d.briefRef, tr, d.brief) : '',
            experts: rows.map((r, i) => ({ id: r.id, tier: r.tier, i })).sort((a, b) => b.tier - a.tier || a.i - b.i).slice(0, EXPERTS).map(({ id, tier }) => ({ id, tier })),
            ...gainOf(m),
        };
    };

    return {
        ...missionHeaderView(T('ui.mission.ux.board_title'), ctx),
        tabs: [
            ...WALLS.map((id) => ({ id, label: `${T(TAB_KEY[id])} ${open(id).length}`, on: id === wall, locked: false })),
            { id: 'Extreme' as const, label: `${T('ui.mission.ux.tab_extreme')}${extreme > 0 ? ` ${extreme}` : ''}`, on: false, locked: extreme === 0 },
        ],
        strips: shown.map((m) => {
            const got = service.getDetail(m.id, {});
            const title = resolveOne(got.ok ? got.value.titleRef : undefined, tr, m.title);
            return {
                missionId: m.id, generalId: m.executorId!, title, fullTitle: `${m.executorName ?? ''}・${title}`,
                left: T('ui.mission.ux.remain', Math.max(0, (m.returnSeason ?? season) - season)),
            };
        }),
        more: active.length > BOARD_STRIPS_PER_PAGE ? T('ui.hallMission.pinned.more', active.length - shown.length) : '',
        cards: mine.slice(page * BOARD_CARDS_PER_PAGE, (page + 1) * BOARD_CARDS_PER_PAGE).map(card),
        page,
        pages,
        goodAt: T('ui.mission.ux.good_at'),
        mayGet: T('ui.mission.ux.may_get'),
        empty: mine.length === 0 ? T('ui.mission.ux.board_empty') : '',
    };
}

export interface MissionRunningView extends MissionHeaderView {
    scene: string;
    difficulty: string;
    left: string;
    name: string;
    note: string;
    who: { id: string; name: string; tier: GeneralRingTier } | null;
    speech: MissionSpeech | null;
    steps: Array<{ label: string; sub: string }>;
    gainLabel: string;
    gains: MissionCell[];
    back: string;
}

/** 已派出的任務；任務不存在或還沒派出回 null */
export function buildMissionRunningScreen(missionId: string, ctx: Readonly<MissionDetailContext>): MissionRunningView | null {
    const T = (key: string, ...args: Array<string | number>): string => missionUxText(ctx.tr, key, ...args);
    const d = ctx.service.getDetail(missionId, {});
    if (!d.ok || d.value.status !== 'ACTIVE') return null;
    const base = buildMissionDetailScreen(missionId, null, ctx)!.view;
    const found = ctx.service.getBoard();
    const back = (found.ok ? found.value.missions.find((m) => m.id === missionId)?.returnSeason : undefined) ?? ctx.season + d.value.durationSeasons;
    const seasonWord = (code: number): string => T(`ui.academy.ux.season.${SEASONS[Math.max(0, code) % 4]}`);
    // 同一件任務每次打開都說同一句
    const pick = Array.from(missionId).reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
    return {
        title: T('ui.mission.ux.running_title'),
        seasonText: base.seasonText,
        stock: base.stock,
        scene: base.scene,
        difficulty: base.difficulty,
        left: base.left,
        name: base.name,
        note: base.who ? T('ui.mission.ux.running_note', base.who.name) : '',
        who: base.who && { id: base.who.id, name: base.who.name, tier: base.who.tier },
        speech: base.speech && { ...base.speech, line: T(fallbackLineKey('dispatch', undefined, pick)) },
        steps: [
            { label: T('ui.mission.ux.step_go'), sub: seasonWord(back - d.value.durationSeasons) },
            { label: T('ui.mission.ux.step_do'), sub: base.left },
            { label: T('ui.mission.ux.step_back'), sub: seasonWord(back) },
        ],
        gainLabel: base.gainLabel,
        // 還沒揭曉的大獎不寫：派出後已經不能再打聽
        gains: d.value.hiddenRewards.length > 0 ? base.gains : base.gains.filter((g) => g.tone !== 'secret'),
        back: T('ui.mission.ux.back_board'),
    };
}
