/**
 * StreetResidents — 大街上放哪些街坊、用哪種職業的大頭與台詞（純函式，不依賴 cc）
 *
 *  - 名冊與作息一律來自 core/life/LifeTownResidents；這裡只挑大街（mkt_street）的；
 *  - 人數超過上限時，指名的街坊（陳伯、阿米）先上；
 *  - 職業借路人的 8 種大頭（npc_qheads），沒有相近職業的用小販。
 */
import { townResidentsAt, type TownResident } from '../../core/life/LifeTownResidents';
import { generalArtCandidates } from '../../core/systems/GeneralArtPaths';
import { passerbyQHeadPath } from '../civilian/PasserbyQHead';

const FEATURED_IDS: readonly string[] = ['npc_01', 'npc_02'];
/** 未滿 18 歲的街坊（驛站小信差、街童） */
const MINOR_IDS: readonly string[] = ['npc_02', 'npc_20'];
const OCCUPATION_BY_ID: Readonly<Record<string, string>> = {
    npc_02: 'student',
    npc_20: 'student',
    npc_23: 'patrol_soldier',
    npc_34: 'patrol_soldier',
};

/** 有正式頭像的街坊（走 GeneralArt 的頭像目錄，不借大頭） */
const OFFICIAL_AVATAR_IDS: readonly string[] = ['npc_01', 'npc_02'];

/** 女性街坊：頭像借女性大頭（茶館老闆娘）；台詞職業不變 */
const FEMALE_IDS: readonly string[] = ['npc_03', 'npc_09', 'npc_12', 'npc_21', 'npc_28', 'npc_32', 'npc_38'];

/** 有專屬大頭的女性街坊：石大嫂（攤販大嬸）、林嫂（洗衣娘）、許婆（老婆婆） */
const OWN_QHEAD_BY_ID: Readonly<Record<string, string>> = {
    npc_12: 'vendor_auntie',
    npc_03: 'laundry_woman',
    npc_09: 'old_granny',
};

export function residentOccupation(id: string): string {
    return OCCUPATION_BY_ID[id] ?? 'street_vendor';
}

/** 街坊的頭像素材路徑（LifeProtoScene 用）：陳伯、阿米走正式頭像，其他沿用職業大頭；沒有就回 null。 */
export function residentHeadPath(id: string): string | null {
    if (OFFICIAL_AVATAR_IDS.indexOf(id) >= 0) return `${generalArtCandidates(id, 'avatar')[0]}/texture`;
    if (OWN_QHEAD_BY_ID[id]) return `life/street/npc_qheads/${OWN_QHEAD_BY_ID[id]}/texture`;
    return passerbyQHeadPath(FEMALE_IDS.indexOf(id) >= 0 ? 'teahouse_keeper' : residentOccupation(id));
}

export function pickStreetResidents(slot: number, seasonsElapsed: number, cap: number): TownResident[] {
    const here = townResidentsAt(slot, seasonsElapsed).filter((r) => r.scene === 'mkt_street');
    const featured = here.filter((r) => FEATURED_IDS.indexOf(r.id) >= 0);
    return featured.concat(here.filter((r) => FEATURED_IDS.indexOf(r.id) < 0)).slice(0, Math.max(0, cap));
}

export function hasMinorResident(list: readonly TownResident[]): boolean {
    return list.some((r) => MINOR_IDS.indexOf(r.id) >= 0);
}
