/**
 * TacticTooltipInfo.test.ts — 戰場長按戰法補充說明（消耗、冷卻、命中範圍形狀、目標陣營）
 *
 * 鎖住：形狀與陣營對照；缺資料不產生列；冷卻優先用資料值，沒填且為底排主動技才用預設；
 * 戰法庫每個 targetMode 都有形狀；四語新字串齊全、ja 不含簡中專用字。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { buildTacticTooltipRows, formatTacticTooltip, tacticShapeOf, tacticSideOf } from '../assets/scripts/core/systems/TacticTooltipInfo';

const ROOT = path.resolve(__dirname, '..');
const KEYS = ['cost', 'cost_value', 'cooldown', 'cooldown_value', 'shape', 'shape_single', 'shape_line', 'shape_fan', 'shape_grid9', 'shape_all', 'side', 'side_ally', 'side_enemy']
    .map((k) => `ui.battle.tactic_tip.${k}`);

export function createTacticTooltipInfoSuite(): TestSuite {
    const suite = new TestSuite('TacticTooltipInfo (長按戰法四項說明)');

    suite.test('形狀與陣營對照', () => {
        assert.equals('single', tacticShapeOf('enemy-single'));
        assert.equals('line', tacticShapeOf('line'));
        assert.equals('fan', tacticShapeOf('fan'));
        assert.equals('grid9', tacticShapeOf('adjacent-tiles'));
        assert.equals('ally', tacticSideOf('ally-all'));
        assert.equals('enemy', tacticSideOf('enemy-single'));
        assert.equals(null, tacticSideOf('line'));
        assert.equals(null, tacticShapeOf(undefined));
    });

    suite.test('四項都有資料時產生四列，數值來自傳入資料', () => {
        const rows = buildTacticTooltipRows({ def: { targetMode: 'enemy-single' as never, activeCooldown: 3 }, cost: 25 });
        assert.equals(4, rows.length);
        assert.equals(25, rows[0].args[0]);
        assert.equals(3, rows[1].args[0]);
        assert.equals('ui.battle.tactic_tip.shape_single', rows[2].valueKey);
        assert.equals('ui.battle.tactic_tip.side_enemy', rows[3].valueKey);
    });

    suite.test('缺資料不補假值；預設冷卻只給底排主動技', () => {
        assert.equals(0, buildTacticTooltipRows({ def: {}, defaultCooldownTurns: 4 }).length);
        const noSlot = buildTacticTooltipRows({ def: { targetMode: 'line' as never }, defaultCooldownTurns: 4 });
        assert.equals(1, noSlot.length);
        const slot = buildTacticTooltipRows({ def: { activeSlot: true }, defaultCooldownTurns: 4 });
        assert.equals(4, slot[0].args[0]);
    });

    suite.test('formatTacticTooltip 每列一行「名稱：值」', () => {
        const rows = buildTacticTooltipRows({ def: { targetMode: 'ally-all' as never }, cost: 10 });
        const text = formatTacticTooltip(rows, (k, ...a) => `${k}${a.join(',')}`);
        assert.equals(3, text.split('\n').length);
    });

    suite.test('戰法庫每個 targetMode 都對得到形狀', () => {
        const lib = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/data/master/tactic-library.json'), 'utf8')) as { data: { id: string; targetMode?: string }[] };
        for (const t of lib.data) {
            if (t.targetMode) assert.isTrue(tacticShapeOf(t.targetMode) !== null, `${t.id} 的 ${t.targetMode} 沒有形狀對照`);
        }
    });

    suite.test('四語新字串齊全，ja 為日文', () => {
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const dict = JSON.parse(fs.readFileSync(path.join(ROOT, `assets/resources/i18n/${lang}.json`), 'utf8')) as Record<string, string>;
            for (const k of KEYS) assert.isTrue(typeof dict[k] === 'string' && dict[k].length > 0, `${lang} 缺 ${k}`);
        }
        const ja = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/i18n/ja.json'), 'utf8')) as Record<string, string>;
        assert.isTrue(/[぀-ヿ]/.test(ja['ui.battle.tactic_tip.cooldown']), 'ja 冷卻要有假名');
        assert.isTrue(/[぀-ヿ]/.test(ja['ui.battle.tactic_tip.cost']), 'ja 消耗要有假名');
    });

    return suite;
}
