/** 把「誰不在城裡」接到遊戲現況：大街名單、找人頁與分區地圖共用 */
import { services } from '../../../core/managers/ServiceLoader';
import { cityOutsiderIds, type RivalRosterTable } from '../../../core/life/LifeCityPresence';
import { NOT_AWAY, type Whereabouts } from '../../../core/life/LifeWhereabouts';
import rivalRostersJson from '../../../../resources/data/rival-rosters.json';

const ROSTERS = (rivalRostersJson as unknown as { nations: RivalRosterTable }).nations;

/** 別國諸侯與麾下、大牢俘虜（遊戲 id） */
export function outsiderIds(): Set<string> {
    const session = services().session;
    return cityOutsiderIds(session.rivals, ROSTERS, session.heldPrisonerIds());
}

/** 我方武將被俘或出使中（占用表沒有的兩種）；其他情況回 null */
export function captiveOrEnvoy(realId: string): Whereabouts | null {
    const session = services().session;
    if (session.roster.some((g) => g.id === realId && !!(g as { captivity?: unknown }).captivity)) {
        return { ...NOT_AWAY, away: true, placeKey: 'life.where.place.captive' };
    }
    if (session.governanceAssignments.some((a) => a.generalUid === realId && a.task === 'diplomacy')) {
        return { ...NOT_AWAY, away: true, placeKey: 'life.where.place.envoy' };
    }
    return null;
}

/** 分區地圖亂數補位時要避開的人：城外的人，以及我方所有武將（在城的已由名單帶入） */
export function mapFillerExcluded(): string[] {
    return Array.from(outsiderIds()).concat(services().session.roster.map((g) => g.id));
}
