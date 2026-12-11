// @spec-source → 戰場適性系統.md §J 名詞定義「環境偵察」；PROG-2-0403（WBS APT-12 畫面接線）
/**
 * EnvScoutPresenter — 環境偵察面板的文字（純邏輯，不依賴 cc）
 *
 * 把 BattlefieldRecon（PROG-2-0404）轉成兩行文字：地形格數、天氣預報。
 * 只產生字串，不碰節點；節點由 LobbyMissionDetailDialogComposite 綁定。
 *
 * Unity 對照：Presenter 把 Model 轉成 Label 的字串，View 只負責 SetText。
 */
import { TerrainType, Weather } from '../../shared/CommonEnums';
import { TERRAIN_LABEL, WEATHER_LABEL } from '../../shared/BattleEntryParams';
import type { BattlefieldRecon } from '../../core/systems/BattlefieldRecon';
import { battleTr } from '../../core/managers/BattleTr';

/** 地形中文名已搬到 shared/BattleEntryParams（PROG-2-1893），這裡轉出以免改動既有引用 */
export { TERRAIN_LABEL };

export interface EnvScoutLines {
    terrainLine: string;
    weatherLine: string;
}

/** 文字翻譯函式：(i18n 鍵, 繁中預設, 參數…) → 顯示字串；預設走當前語系（鍵缺時退回繁中預設） */
export type EnvScoutTranslate = (key: string, fallback: string, ...args: (string | number)[]) => string;

const TERRAIN_KEY: Readonly<Record<TerrainType, string>> = {
    [TerrainType.Plain]: 'battle.terrain.plain',
    [TerrainType.River]: 'battle.terrain.river',
    [TerrainType.Mountain]: 'battle.terrain.mountain',
    [TerrainType.Fortress]: 'battle.terrain.fortress',
    [TerrainType.Desert]: 'battle.terrain.desert',
    [TerrainType.Forest]: 'battle.terrain.forest',
};

const WEATHER_KEY: Readonly<Record<Weather, string>> = {
    [Weather.Clear]: 'battle.weather.clear',
    [Weather.Rain]: 'battle.weather.rain',
    [Weather.Fog]: 'battle.weather.fog',
    [Weather.Windy]: 'battle.weather.windy',
    [Weather.Night]: 'battle.weather.night',
    [Weather.Thunder]: 'battle.weather.thunder',
    [Weather.Snow]: 'battle.weather.snow',
    [Weather.Sandstorm]: 'battle.weather.sandstorm',
};

/** 地形行：只列出有格數的地形，例如「地形 5×8：平原 30、山地 6」 */
function buildTerrainLine(recon: BattlefieldRecon, tr: EnvScoutTranslate): string {
    const { lanes, depth, counts } = recon.terrain;
    const parts = (Object.values(TerrainType) as TerrainType[])
        .filter((type) => counts[type] > 0)
        .map((type) => `${tr(TERRAIN_KEY[type], TERRAIN_LABEL[type])} ${counts[type]}`);
    return tr('battle.scout.terrain_line', '地形 {0}×{1}：{2}', lanes, depth, parts.join(tr('battle.log.list_sep', '、')));
}

/** 天氣行：逐回合列出預報，並標出變化的回合；整段不變時明說 */
function buildWeatherLine(recon: BattlefieldRecon, tr: EnvScoutTranslate): string {
    const { forecast, changes } = recon.weather;
    if (forecast.length === 0) return tr('battle.scout.weather_none', '天氣預報：無');
    const sep = tr('battle.log.list_sep', '、');
    const days = forecast.map((item) => tr(WEATHER_KEY[item.weather] ?? '', WEATHER_LABEL[item.weather] ?? item.weather)).join(sep);
    const change = changes.length > 0
        ? tr('battle.scout.weather_change', '；變化於第{0}回合', changes.map((item) => item.turn).join(sep))
        : tr('battle.scout.weather_steady', '；整段不變');
    return tr('battle.scout.weather_line', '天氣預報（{0} 回合）：{1}{2}', forecast.length, days, change);
}

export function buildEnvScoutLines(recon: BattlefieldRecon, tr: EnvScoutTranslate = battleTr): EnvScoutLines {
    return {
        terrainLine: buildTerrainLine(recon, tr),
        weatherLine: buildWeatherLine(recon, tr),
    };
}
