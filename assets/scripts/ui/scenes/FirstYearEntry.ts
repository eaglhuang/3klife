/**
 * FirstYearEntry — ?firstYear=1、?battleWeatherShared=1 驗收入口：僅預覽模式有效（比照 QaSaveEntry）；判斷在 core。
 */
import { PREVIEW } from 'cc/env';
import { resolveBattleWeatherPreview, setBattleWeatherPreview } from '../../core/systems/BattleSharedWeather';
import { setPreviewUrlSwitches } from '../../core/systems/PreviewUrl';
import { resolveFirstYearPreview, setFirstYearPreview } from '../../core/systems/FirstYearFlow';

/** 登入場景最早期呼叫 */
export function applyFirstYearEntry(search: string = typeof location !== 'undefined' ? location.search : ''): void {
    setFirstYearPreview(resolveFirstYearPreview(PREVIEW, search));
    setPreviewUrlSwitches(PREVIEW);
    setBattleWeatherPreview(resolveBattleWeatherPreview(PREVIEW, search));
}
