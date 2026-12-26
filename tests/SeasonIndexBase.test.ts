// 季節編號 1 春～4 冬（GameClock.currentSeason）在各畫面的對照
import { readFileSync } from 'fs';
import { join } from 'path';
import { TestSuite, assert } from './TestRunner';
import themeJson from '../assets/resources/data/hall-map/hall-theme.json';
import { districtSeasonOfIndex } from '../assets/scripts/ui/life/DistrictAssembly';
import { seasonOfQuarter } from '../assets/scripts/core/life/LifeClock';
import { resolveHallTheme, type HallThemeConfig } from '../assets/scripts/core/systems/HallTheme';
import { resolveAmbientPlan } from '../assets/scripts/core/systems/AmbientWeatherFx';

const FOUR = ['spring', 'summer', 'autumn', 'winter'];

export function createSeasonIndexBaseSuite(): TestSuite {
    const suite = new TestSuite('季節編號起算');

    suite.test('分區地圖：1～4＝春夏秋冬', () => {
        assert.equals(FOUR.join(), [1, 2, 3, 4].map(districtSeasonOfIndex).join());
        const panel = readFileSync(join(__dirname, '../assets/scripts/ui/life/cocos/LifeCityMapPanel.ts'), 'utf8');
        assert.contains(panel, 'return districtSeasonOfIndex(this.host.weather?.().seasonIndex ?? 1);');
    });

    suite.test('大街：第 1～4 季＝春夏秋冬', () => {
        assert.equals(FOUR.join(), [1, 2, 3, 4].map(seasonOfQuarter).join());
    });

    suite.test('大廳背景：1～4＝春夏秋冬', () => {
        const themes = [1, 2, 3, 4].map((seasonIndex) => resolveHallTheme({ seasonIndex, hour: 12, portrait: false }, themeJson as unknown as HallThemeConfig));
        assert.equals(FOUR.join(), themes.map((t) => t.season).join());
    });

    suite.test('粒子：晴天時春櫻、秋楓，夏冬沒有', () => {
        const dry = [1, 2, 3, 4].map((seasonIndex) => resolveAmbientPlan({ weather: 'clear', seasonIndex, dateKey: '2026-01-01' }).effects.join('+'));
        assert.equals('sakura||maple|', dry.join('|'));
    });

    return suite;
}
