// @spec-source → 大廳「更多」整頁（PROG-2-12433）
/** MoreMenuModel — 「更多」有哪些入口、分在哪組、每格下面那行小字與「新」標記；數字都取自現在的遊戲狀態。純 TS。 */
import type { TournamentStatus } from '../../core/systems/TournamentLocal';
import type { MoreMenuT, MoreMenuTextKey } from './MoreMenuText';

export type MoreMenuItemId = 'domestic' | 'recruitHall' | 'governorHall' | 'sandtable' | 'outing' | 'prison'
    | 'dailyReport' | 'honorWall' | 'rankingBoard' | 'lordsBoard' | 'clan' | 'battleReview'
    | 'settings' | 'tournament';

/** GameSession 直接符合這個形狀 */
export interface MoreMenuSession {
    readonly silverLedger: { silverBalance(): number };
    readonly military: { readonly cityTroops: number };
    readonly prison: { readonly prisoners: readonly unknown[] };
    readonly offlineBattleSnapshots: readonly unknown[];
    tournamentStatus(nowMs: number): Pick<TournamentStatus, 'phase' | 'entriesLeftToday' | 'team'>;
    pendingTournamentRewards(nowMs: number): readonly unknown[];
}

export interface MoreMenuSource {
    session: MoreMenuSession;
    nowMs: number;
    /** 監獄要不要出現、有沒有人等處置（LobbyPrisonEntry.prisonMenuView 的結果） */
    prison: { visible: boolean; dot: boolean };
    lockedOf: (id: MoreMenuItemId) => boolean;
    /** 其他入口的亮點（內政、日報、剛解鎖的功能）；監獄與挑戰賽由這裡自己算 */
    dotOf: (id: MoreMenuItemId) => boolean;
}

export interface MoreMenuItem { id: MoreMenuItemId; title: string; sub: string; dot: boolean; locked: boolean }
export interface MoreMenuGroup { title: string; items: MoreMenuItem[] }
export interface MoreMenuView { resources: string; groups: MoreMenuGroup[] }

const TITLE: Readonly<Record<MoreMenuItemId, MoreMenuTextKey>> = {
    domestic: 'ui.portrait.menu.item.domestic', recruitHall: 'ui.portrait.menu.item.recruitHall', governorHall: 'ui.portrait.menu.item.governorHall',
    sandtable: 'ui.portrait.menu.item.sandtable', outing: 'ui.portrait.menu.item.outing', prison: 'prison.title',
    dailyReport: 'ui.portrait.menu.item.dailyReport', honorWall: 'ui.portrait.menu.item.honorWall', rankingBoard: 'ui.portrait.menu.item.rankingBoard',
    lordsBoard: 'ui.lords.title', clan: 'ui.more.item.dojo', battleReview: 'battle.review.title',
    settings: 'ui.portrait.menu.item.settings', tournament: 'ui.more.item.tournament',
};

const GROUPS: ReadonlyArray<{ title: MoreMenuTextKey; items: readonly MoreMenuItemId[] }> = [
    { title: 'ui.portrait.menu.group.domestic', items: ['domestic', 'recruitHall', 'governorHall', 'sandtable', 'outing', 'prison'] },
    { title: 'ui.portrait.menu.group.records', items: ['dailyReport', 'honorWall', 'rankingBoard', 'lordsBoard', 'clan', 'battleReview'] },
    { title: 'ui.more.group.other', items: ['settings', 'tournament'] },
];

function tournamentSub(src: MoreMenuSource, t: MoreMenuT): string {
    if (src.session.pendingTournamentRewards(src.nowMs).length > 0) return t('ui.more.sub.tourReward');
    const { phase, entriesLeftToday, team } = src.session.tournamentStatus(src.nowMs);
    if (phase === 'PREPARATION') return t(team ? 'ui.more.sub.tourWait' : 'ui.more.sub.tourJoin');
    if (phase === 'ENDED') return t('ui.more.sub.tourEnd');
    return entriesLeftToday > 0 ? t('ui.more.sub.tourLeft', String(entriesLeftToday)) : t('ui.more.sub.tourDone');
}

function dotOf(id: MoreMenuItemId, src: MoreMenuSource): boolean {
    if (src.lockedOf(id)) return false;
    if (id === 'prison') return src.prison.visible && src.prison.dot;
    if (id === 'tournament') return src.session.pendingTournamentRewards(src.nowMs).length > 0;
    return src.dotOf(id);
}

function subOf(id: MoreMenuItemId, dot: boolean, src: MoreMenuSource, t: MoreMenuT): string {
    switch (id) {
        case 'domestic': return dot ? t('ui.more.sub.domestic') : '';
        case 'recruitHall': return t('ui.more.sub.recruitHall');
        case 'prison': {
            if (dot) return t('ui.more.sub.prisonTodo');
            const n = src.session.prison.prisoners.length;
            return n > 0 ? t('ui.more.sub.prison', String(n)) : t('ui.more.sub.prisonEmpty');
        }
        case 'dailyReport': return t('ui.mailbox.note.dailySub');
        case 'battleReview': return t(src.session.offlineBattleSnapshots.length > 0 ? 'ui.more.sub.review' : 'ui.more.sub.reviewNone');
        case 'settings': return t('ui.more.sub.settings');
        case 'tournament': return tournamentSub(src, t);
        default: return '';
    }
}

/** ☰ 鈕要不要亮：任何一格有「新」就亮 */
export function moreMenuHasDot(src: MoreMenuSource): boolean {
    return GROUPS.some((g) => g.items.some((id) => dotOf(id, src)));
}

export function moreMenuView(src: MoreMenuSource, t: MoreMenuT): MoreMenuView {
    const { session } = src;
    return {
        resources: `${t('ui.portrait.menu.silver')} ${session.silverLedger.silverBalance().toLocaleString('en-US')}　${t('ui.portrait.menu.troops')} ${session.military.cityTroops.toLocaleString('en-US')}`,
        groups: GROUPS.map((g) => ({
            title: t(g.title),
            items: g.items.filter((id) => id !== 'prison' || src.prison.visible).map((id) => {
                const locked = src.lockedOf(id);
                const dot = dotOf(id, src);
                return { id, title: t(TITLE[id]), sub: locked ? t('ui.more.locked') : subOf(id, dot, src, t), dot, locked };
            }),
        })),
    };
}
