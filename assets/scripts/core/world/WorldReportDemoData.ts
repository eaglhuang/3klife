/**
 * 【假資料】諸侯戰報與城主轉移的開發示範，只給示範參數用，正式路徑不得引用。
 * 勢力名、城名、戰事都是虛構的，不代表任何真實狀態。
 */
import type { LordWorldEvent, WorldWar } from './WorldEventContract';
import type { WorldReportNames } from './WorldReportModel';

const LORDS: Record<string, string> = {
    'demo-lord-a': '【假】甲家',
    'demo-lord-b': '【假】乙家',
    player: '【假】我方',
};
const CITIES: Record<string, string> = {
    'demo-city-1': '【假】示範城一',
    'demo-city-2': '【假】示範城二',
};

export const DEMO_WORLD_REPORT_NAMES: WorldReportNames = {
    lordName: (id) => LORDS[id],
    cityName: (id) => CITIES[id],
};

export const DEMO_WORLD_REPORT_WARS: readonly WorldWar[] = [
    {
        warId: 'demo-war-1', attackerId: 'demo-lord-a', defenderId: 'player', cityId: 'demo-city-1', startSeason: 1, outcome: 'captured',
        rounds: [{ season: 1, attackerLoss: 320, defenderLoss: 410 }, { season: 2, attackerLoss: 150, defenderLoss: 90 }],
    },
    {
        warId: 'demo-war-2', attackerId: 'demo-lord-b', defenderId: 'demo-lord-a', cityId: 'demo-city-2', startSeason: 2, outcome: 'repelled',
        rounds: [],
    },
];

export const DEMO_WORLD_REPORT_EVENTS: readonly LordWorldEvent[] = [
    { season: 2, kind: 'warEnded', lordId: 'demo-lord-a', targetLordId: 'player', cityId: 'demo-city-1', warId: 'demo-war-1', outcome: 'captured' },
    { season: 2, kind: 'cityCaptured', lordId: 'demo-lord-a', targetLordId: 'player', cityId: 'demo-city-1', warId: 'demo-war-1' },
    { season: 2, kind: 'warEnded', lordId: 'demo-lord-b', targetLordId: 'demo-lord-a', cityId: 'demo-city-2', warId: 'demo-war-2', outcome: 'repelled' },
];
