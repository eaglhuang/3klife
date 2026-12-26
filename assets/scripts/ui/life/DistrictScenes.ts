/**
 * DistrictScenes — 哪一區用哪份排列資料（城市圖的區代號 → 拼裝內容）。
 * 加一區＝加一份 JSON 與這裡一行，並在 data/life-districts.json 開 ready。
 */
import piecesJson from '../../../resources/data/district/pieces.json';
import militaryJson from '../../../resources/data/district/luoyang-military.json';
import residenceJson from '../../../resources/data/district/luoyang-residence.json';
import governmentJson from '../../../resources/data/district/luoyang-government.json';
import cultureJson from '../../../resources/data/district/luoyang-culture.json';
import outskirtsJson from '../../../resources/data/district/luoyang-outskirts.json';
import mountainJson from '../../../resources/data/district/luoyang-mountain.json';
import streetJson from '../../../resources/data/life-market-street.json';
import { districtSceneOfStreet } from './DistrictAssembly';
import type { DistrictCatalog, DistrictLayout, DistrictScene } from './DistrictAssembly';
import type { MarketMapFile } from './LifeMarketMapModel';

const PIECES = (piecesJson as unknown as { pieces: DistrictCatalog }).pieces;
const assembled = (layout: unknown): DistrictScene => ({ layout: layout as DistrictLayout, catalog: PIECES });

const SCENES: Readonly<Record<string, DistrictScene>> = {
    mkt: districtSceneOfStreet('market', streetJson as unknown as MarketMapFile & { art: string[] }),
    mil: assembled(militaryJson),
    home: assembled(residenceJson),
    gov: assembled(governmentJson),
    edu: assembled(cultureJson),
    out: assembled(outskirtsJson),
    mtn: assembled(mountainJson),
};

export function districtSceneOf(zoneId: string): DistrictScene | null {
    return SCENES[zoneId] ?? null;
}
