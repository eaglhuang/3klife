// PROG-2-10858：棋盤 buff 格圖例（首戰教學第六步「格子倍數」）與點格小卡文案的 i18n 鍵。
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { FirstBattleOperationGuide, OPERATION_GUIDE } from '../assets/scripts/core/systems/FirstBattleOperationGuide';

const ROOT = path.resolve(__dirname, '..');
const loadLocale = (loc: string): Record<string, string> =>
    JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/i18n', `${loc}.json`), 'utf8'));

const CARD_KEYS = [
    'ui.battle.tile_buff.card.title.gain',
    'ui.battle.tile_buff.card.title.debuff',
    'ui.battle.tile_buff.card.title.rare_gain',
    'ui.battle.tile_buff.card.title.rare_debuff',
    'ui.battle.tile_buff.card.stat.attack',
    'ui.battle.tile_buff.card.stat.hp',
    'ui.battle.tile_buff.card.amount',
    'ui.battle.tile_buff.card.effect_mul',
    'ui.battle.tile_buff.card.effect_div',
    'ui.battle.tile_buff.card.source',
];

export function createTileBuffLegendSuite(): TestSuite {
    const suite = new TestSuite('TileBuffLegend');

    suite.test('首戰教學第六步「格子倍數」：翻頁可達、說明紫為減益、綠為增益，文字不超過 60 字', () => {
        const g = new FirstBattleOperationGuide();
        g.advance('next'); // deploy -> clash
        g.advance('next'); // -> ultimate
        g.advance('next'); // -> victory
        g.advance('next'); // -> retreat
        g.advance('next'); // -> tile
        assert.equals('tile', g.step);
        const message = OPERATION_GUIDE.tile.message;
        assert.contains(message, '紫');
        assert.contains(message, '綠');
        assert.isTrue(message.length <= 60, `tile ${message.length}`);
        assert.equals(message, loadLocale('zh-TW')['battle.guide.step.tile']);
    });

    suite.test('四語系都有格子倍數與點格小卡的文案鍵', () => {
        for (const loc of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const t = loadLocale(loc);
            assert.isTrue(typeof t['battle.guide.step.tile'] === 'string' && t['battle.guide.step.tile'].length > 0, `${loc} step.tile`);
            for (const k of CARD_KEYS) assert.isTrue(typeof t[k] === 'string' && t[k].length > 0, `${loc} 缺 ${k}`);
            assert.contains(t['ui.battle.tile_buff.card.amount'], '{1}');
            assert.contains(t['ui.battle.tile_buff.card.effect_div'], '{1}');
        }
    });

    return suite;
}
