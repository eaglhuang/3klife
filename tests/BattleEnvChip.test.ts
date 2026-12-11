// @spec-source → docs/主戰場UI規格書.md §1 配色、§2.4 結束回合墨綠、§6.3 天氣摘要；PROG-2-10387
/**
 * BattleEnvChip.test.ts
 *
 * 鎖住戰場 UI 第一批缺口修復：
 *  1. 頂列「季節・天氣」標籤：資料檔與程式預設一致、壞欄位逐欄退回預設、文字與字色、四語系 key 齊全。
 *  2. HUD 宿主拉滿 Canvas（4:3／手機橫式不再置中縮在 1920x1080 裡）。
 *  3. 主將名牌：補武將名、我藍敵紅（色票走陣營表，不是兩邊同一組金框）。
 *  4. 結束回合鈕走墨綠色系，不再是紅色（紅＝敵方）。
 */
import { TestSuite, assert } from './TestRunner';
import {
    DEFAULT_BATTLE_ENV_CHIP,
    envChipText,
    envChipTint,
    parseBattleEnvChipConfig,
} from '../assets/scripts/core/systems/BattleEnvChip';

const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const read = (p: string): string => fs.readFileSync(path.join(ROOT, p), 'utf8');
const json = (p: string): any => JSON.parse(read(p));
const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'];
const WEATHER_CODES = ['SUNNY', 'RAINY', 'FOG', 'WINDY', 'NIGHT', 'THUNDER'];

export function createBattleEnvChipSuite(): TestSuite {
    const suite = new TestSuite('BattleEnvChip (戰場 UI 第一批缺口 PROG-2-10387)');

    const zh = json('assets/resources/i18n/zh-TW.json');
    const tr = (key: string, ...args: string[]): string => {
        let s: string = zh[key] ?? key;
        args.forEach((a, i) => { s = s.replace(`{${i}}`, a); });
        return s;
    };

    suite.test('資料檔與程式內預設一致（資料檔缺漏時退回的值不會讓版面跳掉）', () => {
        const parsed = parseBattleEnvChipConfig(json('assets/resources/data/battle-env-chip.json'));
        assert.equals(JSON.stringify(DEFAULT_BATTLE_ENV_CHIP), JSON.stringify(parsed));
    });

    suite.test('壞欄位逐欄退回預設：型別錯、負寬度、壞色碼不連累其他欄位', () => {
        const p = parseBattleEnvChipConfig({ top: 40, right: 'x', width: -5, fontSize: 30, fill: 'red', weatherTint: { RAINY: '#112233', FOG: 7 }, fillAlpha: 999 });
        assert.equals(40, p.top);
        assert.equals(DEFAULT_BATTLE_ENV_CHIP.right, p.right);
        assert.equals(DEFAULT_BATTLE_ENV_CHIP.width, p.width);
        assert.equals(30, p.fontSize);
        assert.equals(DEFAULT_BATTLE_ENV_CHIP.fill, p.fill);
        assert.equals('#112233', p.weatherTint.RAINY);
        assert.equals(DEFAULT_BATTLE_ENV_CHIP.weatherTint.FOG, p.weatherTint.FOG);
        assert.equals(255, p.fillAlpha);
        assert.equals(JSON.stringify(DEFAULT_BATTLE_ENV_CHIP), JSON.stringify(parseBattleEnvChipConfig(null)));
    });

    suite.test('標籤文字：季節・天氣；缺一半只顯示另一半；都沒有回空字串', () => {
        assert.equals('夏・雷暴', envChipText(tr, 'THUNDER', 2));
        assert.equals('春・晴天', envChipText(tr, 'SUNNY', 1));
        assert.equals('晴天', envChipText(tr, 'SUNNY', 0));
        assert.equals('冬', envChipText(tr, null, 4));
        assert.equals('', envChipText(tr, null, 9));
    });

    suite.test('字色：六種天氣各有色票，沒色票的用預設', () => {
        for (const code of WEATHER_CODES) assert.isTrue(!!DEFAULT_BATTLE_ENV_CHIP.weatherTint[code], `${code} 缺色票`);
        assert.equals(DEFAULT_BATTLE_ENV_CHIP.defaultTint, envChipTint(DEFAULT_BATTLE_ENV_CHIP, 'UNKNOWN'));
        assert.equals(DEFAULT_BATTLE_ENV_CHIP.weatherTint.RAINY, envChipTint(DEFAULT_BATTLE_ENV_CHIP, 'RAINY'));
    });

    suite.test('四語系：季節四個、天氣六個、組字模板齊全且不是占位', () => {
        for (const lang of LANGS) {
            const loc = json(`assets/resources/i18n/${lang}.json`);
            const keys = ['battle.env.chip', ...[1, 2, 3, 4].map(n => `battle.env.season.${n}`), ...WEATHER_CODES.map(c => `battle.env.weather.${c}`)];
            for (const k of keys) {
                assert.isTrue(typeof loc[k] === 'string' && loc[k].trim().length > 0, `${lang} 缺 ${k}`);
                assert.isFalse(/^\[?(TODO|XX|\?\?)/i.test(loc[k]), `${lang} ${k} 是占位`);
            }
            assert.isTrue(loc['battle.env.chip'].includes('{0}') && loc['battle.env.chip'].includes('{1}'), `${lang} 組字模板缺佔位`);
        }
    });

    suite.test('HUD 接線：宿主拉滿 Canvas、標籤走資料檔與 i18n、戰中天氣事件更新、場景開戰帶入季節與天氣', () => {
        const hud = read('assets/scripts/ui/components/BattleHUDComposite.ts');
        assert.contains(hud, 'stretchWidgetToParent(this.node.getComponent(Widget) ?? this.node.addComponent(Widget))');
        assert.contains(hud, 'BATTLE_ENV_CHIP_PATH');
        assert.contains(hud, 'EVENT_NAMES.WeatherChanged');
        assert.contains(hud, 'widget.isAlignRight = true');
        const scene = read('assets/scripts/battle/views/BattleScene.ts');
        assert.contains(scene, 'setBattleEnvironment?.(this.ctrl.state.weather, services().session.gameTime.currentSeason)');
        const flow = read('assets/scripts/battle/views/BattleSceneFlow.ts');
        assert.contains(flow, 'setBattleEnvironment?.(ctrl.state.weather');
    });

    suite.test('主將名牌：寫入武將名、我藍敵紅色票、名字不再留空字串', () => {
        const src = read('assets/scripts/battle/views/UnitRenderer.ts');
        assert.contains(src, 'GENERAL_PLATE_SIDE');
        assert.contains(src, 'view.nameLabel.string !== generalShownName');
        assert.contains(src, 'battleGeneralDisplayName(general.id, general.name, battleTr)');
        const side = /const GENERAL_PLATE_SIDE = \{\s*player: \{ ring: new Color\((\d+), (\d+), (\d+)[^)]*\)[\s\S]*?enemy: \{ ring: new Color\((\d+), (\d+), (\d+)/.exec(src);
        assert.isTrue(!!side, '找不到陣營色票');
        const [pr, pg, pb, er, eg, eb] = side!.slice(1).map(Number);
        assert.isTrue(pb > pr && pb > pg * 1.1 - 1 && pb > 200, '我方外框要偏藍');
        assert.isTrue(er > eg * 1.5 && er > eb * 1.5, '敵方外框要偏紅');
        assert.isFalse(pr === er && pg === eg && pb === eb, '我敵不得同色');
    });

    suite.test('結束回合鈕：墨綠色系（綠分量大於紅與藍），不再用紅色', () => {
        const theme = json('assets/resources/ui-spec/battle-button-theme.json');
        const hex = (h: string): number[] => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
        const [r, g, b] = hex(theme.variants.jade.top);
        assert.isTrue(g > r * 1.5 && g > b, '墨綠偏綠');
        const act = read('assets/scripts/ui/components/ActionCommandComposite.ts');
        assert.contains(act, "variant: 'jade', icon: 'endturn'");
    });

    return suite;
}
