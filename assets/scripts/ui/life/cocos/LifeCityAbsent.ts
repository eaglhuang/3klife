/** 把「誰不在城裡」接到遊戲現況：大街名單、找人頁與分區地圖共用 */
import { services } from '../../../core/managers/ServiceLoader';
import { cityOutsiderIds, type CityKinTable, type RivalRosterTable } from '../../../core/life/LifeCityPresence';
import kinJson from '../../../../resources/data/life-city-kin.json';
import rivalRostersJson from '../../../../resources/data/rival-rosters.json';

const ROSTERS = (rivalRostersJson as unknown as { nations: RivalRosterTable }).nations;

/** 別國諸侯、麾下與親屬、大牢俘虜（遊戲 id） */
export function outsiderIds(): Set<string> {
    const session = services().session;
    return cityOutsiderIds(session.rivals, ROSTERS, session.heldPrisonerIds(), (kinJson as unknown as { members: CityKinTable }).members);
}

/** 分區地圖亂數補位時要避開的人：城外的人，以及我方所有武將（在城的已由名單帶入） */
export function mapFillerExcluded(): string[] {
    return Array.from(outsiderIds()).concat(services().session.roster.map((g) => g.id));
}
