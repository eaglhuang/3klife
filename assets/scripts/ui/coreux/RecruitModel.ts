// @spec-source → 招賢館新畫面（PROG-2-12431）；招募規則在 RecruitHallController、尋訪規則在 DungeonRescue
/**
 * RecruitModel — 招賢館的畫面資料（純 TS）：把規則算好的結果整理成翻譯鍵、數值、狀態與可做的動作。
 * 不翻字、不排版；人名與傳聞句子本來就是字，直接帶過。
 * Unity 對照：ViewModel；RecruitPage 是 Presenter。
 */
import type { GeneralConfig } from '../../core/models/GeneralUnit';
import type { RescueOutcome } from '../../core/systems/DungeonRescue';
import { expRequiredForTier, lobbyActionLock } from '../../core/systems/OfficerFeatureUnlocks';
import { recruitMsg, type RecruitMsg, type RecruitTextKey } from './RecruitText';

const STATS = ['str', 'int', 'lea', 'pol', 'cha'] as const;
const FACTIONS: Readonly<Record<string, RecruitTextKey>> = { wei: 'life.faction.wei', shu: 'life.faction.shu', wu: 'life.faction.wu', qun: 'life.faction.qun', enemy: 'life.faction.qun' };

export const money = (n: number): string => String(Math.max(0, Math.floor(n))).replace(/\B(?=(\d{3})+$)/g, ',');

export interface RecruitPerson { id: string; name: string; owned: boolean }

export interface RecruitHallView {
    title: RecruitMsg;
    sub: RecruitMsg;
    gold: string;
    people: RecruitPerson[];
    page: number;
    pages: number;
    /** 名將池是空的就沒有 */
    picked: { id: string; name: string; faction: RecruitMsg | null; stats: { label: RecruitMsg; value: string }[] } | null;
    visit: { label: RecruitMsg; ready: boolean };
    go: { action: 'hire' | 'roster'; label: RecruitMsg; sub?: RecruitMsg; disabled?: boolean } | null;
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
export function waitText(ms: number): RecruitMsg {
    const minutes = Math.max(1, Math.ceil(ms / 60000));
    const hours = Math.floor(minutes / 60);
    return hours > 0 ? recruitMsg('ui.recruit.time.hm', String(hours), String(minutes % 60)) : recruitMsg('ui.recruit.time.m', String(minutes));
}

export function recruitHallView(s: RecruitHallSource): RecruitHallView {
    const g = s.picked;
    const ready = s.visitWaitMs <= 0;
    const faction = g ? FACTIONS[g.faction] : undefined;
    return {
        title: g && g.id === s.joinedId ? recruitMsg('prisonerDisposal.res.joined', g.name) : recruitMsg('ui.recruit.title'),
        sub: recruitMsg('ui.recruit.sub', String(s.all.length), String(s.all.filter((x) => s.owned.has(x.id)).length)),
        gold: money(s.gold),
        people: s.page.map((x) => ({ id: x.id, name: x.name, owned: s.owned.has(x.id) })),
        page: s.pageIndex, pages: s.pageCount,
        picked: g && {
            id: g.id, name: g.name, faction: faction ? recruitMsg(faction) : null,
            stats: STATS.map((k) => ({ label: recruitMsg(`ui.stat.${k}`), value: String(g[k] ?? 0) })),
        },
        visit: { ready, label: ready ? recruitMsg('ui.recruit.visitReady') : recruitMsg('ui.recruit.visitWait', waitText(s.visitWaitMs)) },
        go: g && goOf(g, s),
        rumor: g ? s.rumor ?? '' : '',
    };
}

function goOf(g: GeneralConfig, s: RecruitHallSource): RecruitHallView['go'] {
    if (s.owned.has(g.id)) return { action: 'roster', label: recruitMsg('ui.recruit.roster', g.name) };
    if (s.gold < s.cost) return { action: 'hire', disabled: true, label: recruitMsg('ui.recruit.short'), sub: recruitMsg('ui.recruit.shortSub', money(s.cost), money(s.cost - s.gold)) };
    return { action: 'hire', label: recruitMsg('ui.recruit.hire', g.name), sub: recruitMsg('ui.recruit.hireSub', money(s.cost)) };
}

export interface RecruitVisit { outcome: RescueOutcome; name: string; quality: string }

export function visitLines(v: RecruitVisit): RecruitMsg[] {
    return [recruitMsg('ui.recruit.story.scene'), recruitMsg(v.outcome === 'noble-lady' ? 'ui.recruit.story.lady' : `ui.recruit.story.${v.outcome}`), recruitMsg('ui.recruit.story.joined', v.name, v.quality)];
}

export interface RecruitLockedView { title: RecruitMsg; exp: number; need: number }

/** 官職還不到就回傳「還沒開放」的內容；可以進就是 null（和大廳選單同一個判斷） */
export function recruitLockedView(tier: number, exp: number): RecruitLockedView | null {
    const lock = lobbyActionLock('recruitHall', tier);
    if (!lock.locked) return null;
    return { title: recruitMsg('ui.recruit.locked.title', lock.requiredTitle), exp: Math.max(0, Math.floor(exp)), need: expRequiredForTier(lock.requiredTier) };
}
