/**
 * OutingReveal.test.ts — 伏筆→揭曉引擎（PROG-2-12590）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import {
    counterModifier, enemyUnitFor, playerUnitFromTags, revealRate, unitOfTroop, writeForeshadow, type UnitType,
} from '../assets/scripts/core/outing/OutingReveal';
import { OutingCardPool } from '../assets/scripts/core/outing/OutingCardPool';
import { chooseOption, startRun, successRate, revealShift, type OutingActor } from '../assets/scripts/core/outing/OutingStageFlow';
import { actorFromGeneral } from '../assets/scripts/core/outing/OutingSession';

const dataDir = path.join(__dirname, '..', 'assets', 'resources', 'data');
const loadPool = () => OutingCardPool.fromJson(JSON.parse(fs.readFileSync(path.join(dataDir, 'outing-cards.json'), 'utf8')));
const plain: OutingActor = { name: '測將', personality: 'cautious', stats: { str: 50, lea: 50, int: 50, cha: 50 } };

export function createOutingRevealSuite(): TestSuite {
    const suite = new TestSuite('OutingReveal (伏筆→揭曉)');

    suite.test('伏筆最多 2 個、去重、不改原陣列', () => {
        const base = ['a'];
        const r = writeForeshadow(base, ['a', 'b', 'c']);
        assert.equals('a,b', r.join(','));
        assert.equals(1, base.length);
        assert.equals('a,b', writeForeshadow(r, ['z']).join(','));
    });

    suite.test('剋制 +25%、被剋 -25%、同兵種 0、無兵種 0', () => {
        assert.equals(0.25, counterModifier('spear', 'cavalry'));
        assert.equals(0.25, counterModifier('cavalry', 'archer'));
        assert.equals(0.25, counterModifier('archer', 'spear'));
        assert.equals(-0.25, counterModifier('cavalry', 'spear'));
        assert.equals(0, counterModifier('spear', 'spear'));
        assert.equals(0, counterModifier(null, 'spear'));
    });

    suite.test('同種子敵方兵種固定；不同卡會有變化', () => {
        assert.equals(enemyUnitFor('m#s', 'H02'), enemyUnitFor('m#s', 'H02'));
        const seen: Record<string, boolean> = {};
        for (let i = 0; i < 60; i++) seen[enemyUnitFor(`m${i}#s`, 'H02')] = true;
        assert.equals(3, Object.keys(seen).length);
    });

    suite.test('讀兵種標記；揭曉成功率含修正並夾範圍', () => {
        assert.equals('cavalry', playerUnitFromTags(['x', 'unit:cavalry']) as string);
        assert.isTrue(playerUnitFromTags(['x']) === null);
        const enemy = enemyUnitFor('m#s', 'H02');
        const beats: Record<string, string> = { cavalry: 'archer', spear: 'cavalry', archer: 'spear' };
        const mine = beats[enemy]; // 我方被敵方剋
        const countered = revealRate(0.6, ['unit:' + mine], 'm#s', 'H02');
        assert.equals(-0.25, countered.modifier);
        assert.equals(35, Math.round(countered.rate * 100));
        assert.equals(90, Math.round(revealRate(0.9, [], 'm#s', 'H02').rate * 100));
    });

    suite.test('兵種對應：騎兵、弓兵直接對應；步兵視為槍兵；其餘無剋制回 null', () => {
        assert.equals('cavalry', unitOfTroop('cavalry') as string);
        assert.equals('archer', unitOfTroop('archer') as string);
        assert.equals('spear', unitOfTroop('infantry') as string);
        assert.isTrue(unitOfTroop('navy') === null);
        assert.isTrue(unitOfTroop(undefined) === null);
        assert.equals('cavalry', actorFromGeneral({ troopAptitude: { CAVALRY: 'S', INFANTRY: 'B' } }).troop as string);
    });

    suite.test('揭曉卡：領隊剋敵 +25、被敵剋 -25；非揭曉卡不受影響', () => {
        const pool = loadPool();
        const h02 = pool.get('H02')!;
        const run = startRun('m', 's', 'H', 'mid');
        const o = h02.options[0];
        const enemy = enemyUnitFor(run.seed, 'H02');
        const beatsEnemy: Record<string, UnitType> = { cavalry: 'spear', archer: 'cavalry', spear: 'archer' };
        const enemyBeats: Record<string, UnitType> = { cavalry: 'archer', spear: 'cavalry', archer: 'spear' };
        const neutral = successRate(plain, run, o, h02);
        const up = successRate({ ...plain, troop: beatsEnemy[enemy] }, run, o, h02);
        const down = successRate({ ...plain, troop: enemyBeats[enemy] }, run, o, h02);
        assert.equals(25, Math.round((up - neutral) * 100));
        assert.equals(-25, Math.round((down - neutral) * 100));
        assert.equals(25, revealShift({ ...plain, troop: beatsEnemy[enemy] }, run, h02) * 100);
        const h01 = pool.get('H01')!;
        assert.equals(0, revealShift({ ...plain, troop: beatsEnemy[enemy] }, run, h01));
        assert.equals(successRate(plain, run, h01.options[0], h01), successRate({ ...plain, troop: beatsEnemy[enemy] }, run, h01.options[0], h01));
    });

    suite.test('揭曉顯示與擲骰同一數字：選項的判定率等於 chooseOption 寫進紀錄的 rate', () => {
        const pool = loadPool();
        const h02 = pool.get('H02')!;
        const run = startRun('m', 's', 'H', 'mid');
        const enemy = enemyUnitFor(run.seed, 'H02');
        const beatsEnemy: Record<string, UnitType> = { cavalry: 'spear', archer: 'cavalry', spear: 'archer' };
        const actor = { ...plain, troop: beatsEnemy[enemy] };
        const shown = successRate(actor, run, h02.options[0], h02);
        const next = chooseOption(h02, h02.options[0].key, actor, run);
        assert.equals(shown, next.log[0].rate);
    });

    return suite;
}
