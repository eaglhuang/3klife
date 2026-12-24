/**
 * OutingStageFlow.test.ts — 出巡三段流程與三選一（PROG-2-12583）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { OutingCardPool } from '../assets/scripts/core/outing/OutingCardPool';
import {
    OUTING_REWARD_MULT, autoAdvance, chooseOption, currentCard, isFinished, isKeyCard, stageCount, stageKind,
    startRun, successRate, type OutingActor,
} from '../assets/scripts/core/outing/OutingStageFlow';

function loadPool(): OutingCardPool {
    const p = path.join(__dirname, '..', 'assets', 'resources', 'data', 'outing-cards.json');
    return OutingCardPool.fromJson(JSON.parse(fs.readFileSync(p, 'utf8')));
}

const bold: OutingActor = { name: '張飛', personality: 'bold', stats: { str: 95, lea: 70, int: 40, cha: 50 } };
const trader: OutingActor = { name: '甄姜', personality: 'merchant', stats: { str: 30, lea: 50, int: 80, cha: 90 } };

export function createOutingStageFlowSuite(): TestSuite {
    const suite = new TestSuite('OutingStageFlow (出巡三段流程)');

    suite.test('段數與倍率：近2×1.0、中3×1.5、遠4×2.2；段落種類依序為抵達/進行/收尾', () => {
        assert.equals(2, stageCount('near'));
        assert.equals(3, stageCount('mid'));
        assert.equals(4, stageCount('far'));
        assert.equals(1.5, OUTING_REWARD_MULT.mid);
        assert.equals(2.2, OUTING_REWARD_MULT.far);
        assert.equals('arrive,progress,progress,closing', [0, 1, 2, 3].map(i => stageKind('far', i)).join(','));
        assert.equals('arrive,closing', [0, 1].map(i => stageKind('near', i)).join(','));
    });

    suite.test('每多一段失敗風險 +10%：同選項遠距比近距低 20 個百分點', () => {
        const pool = loadPool();
        const card = pool.get('H11')!;
        const near = successRate(bold, startRun('m', 's', 'H', 'near'), card.options[0], card);
        const far = successRate(bold, startRun('m', 's', 'H', 'far'), card.options[0], card);
        assert.equals(20, Math.round((near - far) * 100));
    });

    suite.test('個性與能力：豪勇局猛將成功率高於商人；商路局反之', () => {
        const pool = loadPool();
        const hc = pool.get('H11')!;
        const mc = pool.get('M09')!;
        const h = hc.options[0];
        const m = mc.options[0];
        assert.isTrue(successRate(bold, startRun('m', 's', 'H', 'mid'), h, hc) > successRate(trader, startRun('m', 's', 'H', 'mid'), h, hc));
        assert.isTrue(successRate(trader, startRun('m', 's', 'M', 'mid'), m, mc) > successRate(bold, startRun('m', 's', 'M', 'mid'), m, mc));
    });

    suite.test('伏筆強化：選了伏筆後，揭曉卡對應選項成功率 +25 個百分點', () => {
        const pool = loadPool();
        let run = startRun('m', 's', 'H', 'mid');
        const h02 = pool.get('H02')!;
        const before = successRate(bold, run, h02.options[0], h02);
        run = chooseOption(pool.get('H01')!, 'A', bold, run);
        const after = successRate(bold, run, h02.options[0], h02);
        assert.equals(25, Math.round((after - before) * 100));
    });

    suite.test('流程走完：段數用盡、已出卡不重複、同種子同結果', () => {
        const pool = loadPool();
        const play = () => {
            let run = startRun('m1', 'save', 'H', 'far');
            while (!isFinished(run)) {
                const c = currentCard(pool, run)!;
                run = chooseOption(c, 'A', bold, run);
            }
            return run;
        };
        const a = play();
        const b = play();
        assert.equals(4, a.log.length);
        assert.equals(4, new Set(a.usedIds).size);
        assert.equals(JSON.stringify(a), JSON.stringify(b));
    });

    suite.test('關鍵卡：遇當地武將的卡必停；單張無武將無地圖數值且成功率高的卡不停', () => {
        const pool = loadPool();
        const run = startRun('m', 's', 'H', 'near');
        assert.isTrue(isKeyCard(pool.get('H02')!, bold, run));
        assert.isFalse(isKeyCard(pool.get('H01')!, bold, run));
    });

    suite.test('交給武將：遇關鍵卡停下且不替玩家選；停下時尚未消耗該卡', () => {
        const pool = loadPool();
        const run = startRun('m1', 'save', 'H', 'far');
        const res = autoAdvance(pool, run, bold);
        assert.isTrue(res.stoppedAt === null || isKeyCard(res.stoppedAt, bold, res.run));
        if (res.stoppedAt) assert.isFalse(res.run.usedIds.indexOf(res.stoppedAt.id) >= 0);
        const again = autoAdvance(pool, run, bold);
        assert.equals(JSON.stringify(res), JSON.stringify(again));
    });

    suite.test('不存在的選項丟錯誤', () => {
        const pool = loadPool();
        let threw = false;
        try { chooseOption(pool.get('H01')!, 'Z', bold, startRun('m', 's', 'H', 'near')); } catch { threw = true; }
        assert.isTrue(threw);
    });

    return suite;
}
