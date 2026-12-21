/**
 * OutingCardPool.test.ts — 出巡卡局標籤引擎與 50 張卡池（PROG-2-12582）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { OutingCardPool, addTags, contrastCardsFor, optionState, pickCard } from '../assets/scripts/core/outing/OutingCardPool';

function loadPool(): OutingCardPool {
    const p = path.join(__dirname, '..', 'assets', 'resources', 'data', 'outing-cards.json');
    return OutingCardPool.fromJson(JSON.parse(fs.readFileSync(p, 'utf8')));
}

export function createOutingCardPoolSuite(): TestSuite {
    const suite = new TestSuite('OutingCardPool (出巡標籤引擎與卡池)');

    suite.test('卡池 60 張：豪勇 25、商路 25、反差 10（含 10 張劇情單張）；每張都有選項', () => {
        const pool = loadPool();
        assert.equals(60, pool.cards.length);
        assert.equals(25, pool.ofFamily('H').length);
        assert.equals(25, pool.ofFamily('M').length);
        assert.equals(10, pool.cards.filter(c => c.role === 'contrast').length);
        assert.isTrue(pool.cards.every(c => c.options.length >= 1));
    });

    suite.test('伏筆與揭曉成對：每張揭曉卡配對的卡存在且為伏筆卡', () => {
        const pool = loadPool();
        const reveals = pool.cards.filter(c => c.role === 'reveal');
        assert.equals(14, reveals.length);
        for (const r of reveals) {
            const f = pool.get(r.pairWith as string);
            assert.isTrue(!!f && f.role === 'foreshadow');
        }
    });

    suite.test('揭曉卡要求的標籤，都有伏筆卡選項授予', () => {
        const pool = loadPool();
        for (const r of pool.cards.filter(c => c.role === 'reveal')) {
            const f = pool.get(r.pairWith as string)!;
            const granted = f.options.flatMap(o => o.grants);
            for (const o of r.options) for (const t of o.requires) assert.isTrue(granted.indexOf(t) >= 0);
        }
    });

    suite.test('optionState：標籤齊全強化，缺標籤與無要求為一般', () => {
        const pool = loadPool();
        const h02 = pool.get('H02')!;
        const a = h02.options[0];
        assert.equals('boost', optionState(a, ['重裝']));
        assert.equals('neutral', optionState(a, ['遠射']));
        assert.equals('neutral', optionState(h02.options[2], ['重裝']));
    });

    suite.test('addTags：授予標籤並去重，不改原陣列', () => {
        const pool = loadPool();
        const opt = pool.get('H01')!.options[0];
        const base = ['x'];
        const next = addTags(addTags(base, opt), opt);
        assert.equals('x,重裝', next.join(','));
        assert.equals('x', base.join(','));
    });

    suite.test('pickCard：同種子同結果；揭曉卡在伏筆卡前不會出現', () => {
        const pool = loadPool();
        const ctx = { family: 'H' as const, usedIds: [] as string[], stageIndex: 0, seed: 'm1#save' };
        const a = pickCard(pool, ctx)!;
        const b = pickCard(pool, ctx)!;
        assert.equals(a.id, b.id);
        for (let i = 0; i < 40; i++) {
            const c = pickCard(pool, { ...ctx, seed: `s${i}` })!;
            assert.isTrue(c.role !== 'reveal');
        }
    });

    suite.test('pickCard：已出伏筆卡後，下一張必是其揭曉配對', () => {
        const pool = loadPool();
        for (let i = 0; i < 20; i++) {
            const out = pickCard(pool, { family: 'H', usedIds: ['H01'], stageIndex: 1, seed: `r${i}` })!;
            assert.equals('H02', out.id);
        }
    });

    suite.test('pickCard：商路只出商路卡；全部出完回 null', () => {
        const pool = loadPool();
        const c = pickCard(pool, { family: 'M', usedIds: [], stageIndex: 0, seed: 'z' })!;
        assert.equals('M', c.family);
        const all = pool.ofFamily('M').map(x => x.id);
        assert.isTrue(pickCard(pool, { family: 'M', usedIds: all, stageIndex: 0, seed: 'z' }) === null);
    });

    suite.test('contrastCardsFor：流派相同且隊上有指定武將或原型才出', () => {
        const pool = loadPool();
        const a = contrastCardsFor(pool, { family: 'H', generalNames: ['諸葛亮'], archetypes: [] });
        assert.equals('T01', a.map(c => c.id).join(','));
        const b = contrastCardsFor(pool, { family: 'M', generalNames: ['諸葛亮'], archetypes: [] });
        assert.equals(0, b.length);
        const c = contrastCardsFor(pool, { family: 'M', generalNames: ['張飛'], archetypes: [] });
        assert.equals('T03,T10', c.map(x => x.id).join(','));
        const d = contrastCardsFor(pool, { family: 'H', generalNames: [], archetypes: ['healer'] });
        assert.equals('T07', d.map(x => x.id).join(','));
    });

    return suite;
}
