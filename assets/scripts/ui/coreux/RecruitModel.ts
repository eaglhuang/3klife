// @spec-source → 招賢館新畫面（PROG-2-12431）；招募規則在 RecruitHallController、尋訪規則在 DungeonRescue
/**
 * RecruitModel — 招賢館的畫面資料（純 TS）：把規則算好的結果整理成字。
 * Unity 對照：ViewModel；RecruitPage 是 Presenter。
 */
import type { GeneralConfig } from '../../core/models/GeneralUnit';
import type { RescueOutcome } from '../../core/systems/DungeonRescue';
import { expRequiredForTier, lobbyActionLock } from '../../core/systems/OfficerFeatureUnlocks';
import type { RecruitT, RecruitTextKey } from './RecruitText';

const STATS = ['str', 'int', 'lea', 'pol', 'cha'] as const;
const FACTIONS: Readonly<Record<string, RecruitTextKey>> = { wei: 'life.faction.wei', shu: 'life.faction.shu', wu: 'life.faction.wu', qun: 'life.faction.qun', enemy: 'life.faction.qun' };

export const money = (n: number): string => String(Math.max(0, Math.floor(n))).replace(/\B(?=(\d{3})+$)/g, ',');

export interface RecruitPerson { id: string; name: string; owned: boolean }

export interface RecruitHallView {
    title: string;
    sub: string;
    gold: string;
    people: RecruitPerson[];
    page: number;
    pages: number;
    /** 名將池是空的就沒有 */
    picked: { id: string; name: string; faction: string; stats: { label: string; value: string }[] } | null;
    visit: { label: string; ready: boolean };
    go: { action: 'hire' | 'roster'; label: string; sub?: string; disabled?: boolean } | null;
    /** 路人傳聞一句；沒有就空字串 */
    rumor: string;
}

export interface RecruitHallSource {
    all: readonly GeneralConfig[];
    page: readonly GeneralConfig[];
    pageIndex: number;
    pageCount: number;
    picked: GeneralConfig | null;
    owned: ReadonlySet<string>;
    gold: number;
    cost: number;
    visitWaitMs: number;
    /** 剛招到的人 */
    joinedId: string;
    rumor?: string;
}

/** 不足一分鐘算一分鐘 */
export function waitText(ms: number, t: RecruitT): string {
    const minutes = Math.max(1, Math.ceil(ms / 60000));
    const hours = Math.floor(minutes / 60);
    return hours > 0 ? t('ui.recruit.time.hm', String(hours), String(minutes % 60)) : t('ui.recruit.time.m', String(minutes));
}

export function recruitHallView(s: RecruitHallSource, t: RecruitT): RecruitHallView {
    const g = s.picked;
    const ready = s.visitWaitMs <= 0;
    const faction = g ? FACTIONS[g.faction] : undefined;
    return {
        title: g && g.id === s.joinedId ? t('prisonerDisposal.res.joined', g.name) : t('ui.recruit.title'),
        sub: t('ui.recruit.sub', String(s.all.length), String(s.all.filter((x) => s.owned.has(x.id)).length)),
        gold: money(s.gold),
        people: s.page.map((x) => ({ id: x.id, name: x.name, owned: s.owned.has(x.id) })),
        page: s.pageIndex, pages: s.pageCount,
        picked: g && {
            id: g.id, name: g.name, faction: faction ? t(faction) : '',
            stats: STATS.map((k) => ({ label: t(`ui.stat.${k}`), value: String(g[k] ?? 0) })),
        },
        visit: { ready, label: ready ? t('ui.recruit.visitReady') : t('ui.recruit.visitWait', waitText(s.visitWaitMs, t)) },
        go: g && goOf(g, s, t),
        rumor: g ? s.rumor ?? '' : '',
    };
}

function goOf(g: GeneralConfig, s: RecruitHallSource, t: RecruitT): RecruitHallView['go'] {
    if (s.owned.has(g.id)) return { action: 'roster', label: t('ui.recruit.roster', g.name) };
    if (s.gold < s.cost) return { action: 'hire', disabled: true, label: t('ui.recruit.short'), sub: t('ui.recruit.shortSub', money(s.cost), money(s.cost - s.gold)) };
    return { action: 'hire', label: t('ui.recruit.hire', g.name), sub: t('ui.recruit.hireSub', money(s.cost)) };
}

export interface RecruitVisit { outcome: RescueOutcome; name: string; quality: string }

export function visitLines(v: RecruitVisit, t: RecruitT): string[] {
    return [t('ui.recruit.story.scene'), t(v.outcome === 'noble-lady' ? 'ui.recruit.story.lady' : `ui.recruit.story.${v.outcome}`), t('ui.recruit.story.joined', v.name, v.quality)];
}

export interface RecruitLockedView { title: string; exp: number; need: number }

/** 官職還不到就回傳「還沒開放」的內容；可以進就是 null（和大廳選單同一個判斷） */
export function recruitLockedView(tier: number, exp: number, t: RecruitT): RecruitLockedView | null {
    const lock = lobbyActionLock('recruitHall', tier);
    if (!lock.locked) return null;
    return { title: t('ui.recruit.locked.title', lock.requiredTitle), exp: Math.max(0, Math.floor(exp)), need: expRequiredForTier(lock.requiredTier) };
}
