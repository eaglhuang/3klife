/**
 * LifeDuelSparDojo.test.ts — 道場「找人切磋」名單（dojoSparRowsOf，PROG-2-10231 qduel 預覽）
 */
import { TestSuite, assert } from './TestRunner';
import { dojoSparRowsOf } from '../assets/scripts/ui/life/cocos/DuelSparLaunch';
import type { SparCandidate } from '../assets/scripts/core/life/duel/DuelSparFlow';

function cand(id: string, extra: Partial<SparCandidate['general']> = {}): SparCandidate {
    return { name: `武將${id}`, general: { id, force: 60, intellect: 60, stage: 'adult', ...extra } };
}

const key = (k: string): string => k;

export function createLifeDuelSparDojoSuite(): TestSuite {
    const suite = new TestSuite('LifeDuelSparDojo 道場找人切磋名單 (PROG-2-10231)');

    suite.test('空名單：沒有在城武將時回傳空陣列', () => {
        assert.equals(0, dojoSparRowsOf([], () => 100, key).length);
    });

    suite.test('只有一位在城武將時沒有對手，名單為空', () => {
        assert.equals(0, dojoSparRowsOf([cand('a')], () => 100, key).length);
    });

    suite.test('重傷的武將不進名單（checkDuelInvite 擋下）', () => {
        const own = [cand('a'), cand('b'), cand('sev', { injury: 'severe' })];
        const rows = dojoSparRowsOf(own, () => 100, key);
        const ids = rows.map((r) => r.id).sort();
        assert.equals('a,b', ids.join(','));
    });

    suite.test('接受度分級：高友誼＝願意；零友誼＝不太想', () => {
        const own = [cand('a'), cand('b')];
        const high = dojoSparRowsOf(own, () => 100, key);
        assert.equals('life.qduel.dojo.accept.high', high[0].label);
        // 零友誼；演武場 +20%，所以接受率 0.2，仍是不太想
        const low = dojoSparRowsOf(own, () => 0, key);
        assert.equals('life.qduel.dojo.accept.low', low[0].label);
    });

    suite.test('輕傷者：演武場 +20% 與輕傷 −20% 互抵，友誼 50 時為看心情', () => {
        const own = [cand('a'), cand('hurt', { injury: 'light' })];
        const rows = dojoSparRowsOf(own, () => 50, key);
        assert.equals(2, rows.length);
        const hurt = rows.find((r) => r.id === 'hurt');
        assert.isTrue(!!hurt);
        assert.equals('life.qduel.dojo.accept.mid', hurt!.label);
    });

    suite.test('名字與 id 原樣帶出', () => {
        const rows = dojoSparRowsOf([cand('a'), cand('b')], () => 100, key);
        const b = rows.find((r) => r.id === 'b');
        assert.isTrue(!!b);
        assert.equals('武將b', b!.name);
    });

    return suite;
}
