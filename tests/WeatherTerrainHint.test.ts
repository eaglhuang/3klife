/**
 * WeatherTerrainHint.test.ts — 戰場內點天氣／地格時的效果說明（只寫程式真的有做的效果）
 *
 * 鎖住：
 *  1. 天氣說明數字與 WeatherTacticRestriction 一致（雨遠程命中 -20%、霧 -30%、夜 -25%、大風射程 -2、火計禁用、水攻範圍 +1）。
 *  2. 沒有效果的天氣（晴天）說「無額外戰場效果」；雷暴只列火計禁用，不列規格有寫但程式沒做的機械損毀。
 *  3. 地形說明：平原騎兵 +2；山地騎兵 -2、步兵防禦 +30%；林地騎兵 -1、弓兵隱蔽 -20% 命中、適性 S 守軍 -30%、適性 D 射程上限 1；
 *     水域弓兵射程 -1、適性 D 攻擊 ×0.5；沙漠每回合精力 -4（S 減半）；關隘無效果。
 *  4. 四語系都有說明用的 key，且不為空。
 */
import { TestSuite, assert } from './TestRunner';
import { weatherBattleHint, terrainBattleHint } from '../assets/scripts/core/systems/WeatherTerrainHint';
import { Weather, TerrainType } from '../assets/scripts/shared/CommonEnums';

const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');

/** 假翻譯：把 key 與參數串起來，測試可以直接比對 key 與數字 */
const fakeT = (key: string, ...args: string[]): string => [key, ...args].join('|');

const HINT_KEYS = [
    'battle.hint.join', 'battle.hint.line',
    'battle.hint.weather.none', 'battle.hint.weather.ranged_hit', 'battle.hint.weather.ranged_range',
    'battle.hint.weather.fire_ban', 'battle.hint.weather.fire_mult', 'battle.hint.weather.flood', 'battle.hint.weather.night_raid',
    'battle.hint.terrain.none', 'battle.hint.terrain.cavalry_move', 'battle.hint.terrain.infantry_def',
    'battle.hint.terrain.archer_range', 'battle.hint.terrain.archer_stealth', 'battle.hint.terrain.water_d',
    'battle.hint.terrain.desert_drain', 'battle.hint.terrain.forest_s', 'battle.hint.terrain.forest_d',
    'battle.hint.terrain_name.plain', 'battle.hint.terrain_name.river', 'battle.hint.terrain_name.mountain',
    'battle.hint.terrain_name.fortress', 'battle.hint.terrain_name.desert', 'battle.hint.terrain_name.forest',
];

export function createWeatherTerrainHintSuite(): TestSuite {
    const suite = new TestSuite('WeatherTerrainHint (戰場天氣／地形效果說明)');

    suite.test('天氣：沒有值時不顯示；晴天說無額外效果', () => {
        assert.isTrue(weatherBattleHint(fakeT, null) === null);
        assert.equals('battle.hint.line|battle.env.weather.SUNNY|battle.hint.weather.none', weatherBattleHint(fakeT, Weather.Clear)!);
    });

    suite.test('天氣：雨天 遠程命中 -20%、火計禁用、水攻範圍 +1', () => {
        const line = weatherBattleHint(fakeT, Weather.Rain)!;
        assert.isTrue(line.includes('battle.hint.weather.ranged_hit|-20'));
        assert.isTrue(line.includes('battle.hint.weather.fire_ban'));
        assert.isTrue(line.includes('battle.hint.weather.flood|1'));
        assert.isTrue(!line.includes('ranged_range'));
    });

    suite.test('天氣：大霧 遠程命中 -30%、火計禁用', () => {
        const line = weatherBattleHint(fakeT, Weather.Fog)!;
        assert.isTrue(line.includes('battle.hint.weather.ranged_hit|-30'));
        assert.isTrue(line.includes('battle.hint.weather.fire_ban'));
    });

    suite.test('天氣：大風 遠程射程 -2、火計傷害 ×2，不寫規格有但程式沒做的弓兵限定', () => {
        const line = weatherBattleHint(fakeT, Weather.Windy)!;
        assert.isTrue(line.includes('battle.hint.weather.ranged_range|-2'));
        assert.isTrue(line.includes('battle.hint.weather.fire_mult|2'));
        assert.isTrue(!line.includes('fire_ban'));
    });

    suite.test('天氣：夜戰 遠程命中 -25%，並註明夜襲場景改為全軍', () => {
        const line = weatherBattleHint(fakeT, Weather.Night)!;
        assert.isTrue(line.includes('battle.hint.weather.ranged_hit|-25'));
        assert.isTrue(line.includes('battle.hint.weather.night_raid|25'));
    });

    suite.test('天氣：雷暴只列火計禁用（機械損毀、士氣變化程式未做，不列）', () => {
        const line = weatherBattleHint(fakeT, Weather.Thunder)!;
        assert.equals('battle.hint.line|battle.env.weather.THUNDER|battle.hint.weather.fire_ban', line);
    });

    suite.test('地形：平原只列騎兵移動 +2', () => {
        assert.equals('battle.hint.line|battle.hint.terrain_name.plain|battle.hint.terrain.cavalry_move|+2',
            terrainBattleHint(fakeT, TerrainType.Plain)!);
    });

    suite.test('地形：山地 騎兵移動 -2、步兵防禦 +30%', () => {
        const line = terrainBattleHint(fakeT, TerrainType.Mountain)!;
        assert.isTrue(line.includes('battle.hint.terrain.cavalry_move|-2'));
        assert.isTrue(line.includes('battle.hint.terrain.infantry_def|30'));
    });

    suite.test('地形：林地 騎兵 -1、弓兵隱蔽 20%、適性 S 守軍 30%、適性 D 射程上限 1', () => {
        const line = terrainBattleHint(fakeT, TerrainType.Forest)!;
        assert.isTrue(line.includes('battle.hint.terrain.cavalry_move|-1'));
        assert.isTrue(line.includes('battle.hint.terrain.archer_stealth|20'));
        assert.isTrue(line.includes('battle.hint.terrain.forest_s|30'));
        assert.isTrue(line.includes('battle.hint.terrain.forest_d|1'));
    });

    suite.test('地形：水域 弓兵射程 -1、適性 D 攻擊 ×0.5、移動固定 1', () => {
        const line = terrainBattleHint(fakeT, TerrainType.River)!;
        assert.isTrue(line.includes('battle.hint.terrain.archer_range|-1'));
        assert.isTrue(line.includes('battle.hint.terrain.water_d|0.5|1'));
    });

    suite.test('地形：沙漠 每回合精力 -4，S 減半為 -2；關隘無效果；空值回 null', () => {
        const desert = terrainBattleHint(fakeT, TerrainType.Desert)!;
        assert.isTrue(desert.includes('battle.hint.terrain.desert_drain|4|2'));
        const fortress = terrainBattleHint(fakeT, TerrainType.Fortress)!;
        assert.equals('battle.hint.line|battle.hint.terrain_name.fortress|battle.hint.terrain.none', fortress);
        assert.isTrue(terrainBattleHint(fakeT, null) === null);
    });

    suite.test('四語系都有說明用的 key，且不為空', () => {
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const dict = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/i18n', `${lang}.json`), 'utf8'));
            for (const key of HINT_KEYS) {
                assert.isTrue(typeof dict[key] === 'string' && dict[key].length > 0, `${lang} 缺少 ${key}`);
            }
        }
    });

    return suite;
}
