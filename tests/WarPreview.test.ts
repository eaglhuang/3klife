/** 開戰前提醒與連續被圍季數（純規則） */
import { assert, TestSuite } from './TestRunner';
import { adjacencyOf, advanceSiege, advanceSiegeTurns, type SiegeWorld } from '../assets/scripts/core/world/SiegeRules';
import { warPreview } from '../assets/scripts/core/world/WarPreview';

/**
 * 地圖：h(我主城) — a(甲)、h — m(我) — b(乙)、a — a2(甲)
 * wars：已和我交戰的勢力
 */
function world(wars: string[] = [], owners: Record<string, string> = {}): SiegeWorld {
    const at = new Set(wars);
    const atWar = (x: string, y: string) => (x === 'me' && at.has(y)) || (y === 'me' && at.has(x));
    return {
        adjacency: adjacencyOf([{ from: 'h', to: 'a' }, { from: 'h', to: 'm' }, { from: 'm', to: 'b' }, { from: 'a', to: 'a2' }]),
        owners: { h: 'me', m: 'me', a: 'jia', a2: 'jia', b: 'yi', ...owners },
        homes: { me: 'h', jia: 'a2', yi: 'b' },
        trades: () => false,
        atWar,
    };
}

export function createWarPreviewSuite(): TestSuite {
    const suite = new TestSuite('WarPreview（開戰前提醒）');

    suite.test('打還沒交戰的鄰居：列出新敵人、接壤家數、變前線的城', () => {
        const p = warPreview(world(), 'me', 'a')!;
        assert.equals('jia', p.enemyId);
        assert.equals('jia', p.enemies.join());
        assert.equals('jia', p.bordering.join());
        assert.equals('h', p.newFronts.join());
        assert.equals('a', p.newFrontsIfWin.join()); // 打下 a 後它挨著 a2；h 不再挨敵
        assert.equals('', p.besiegedIfLose.join());
    });

    suite.test('第二家開戰後對外全是敵人：沒打下來也會被圍', () => {
        const p = warPreview(world(['jia']), 'me', 'b')!;
        assert.equals('jia,yi', p.enemies.join());
        assert.equals('m', p.newFronts.join());
        assert.equals('h,m', p.besiegedIfLose.join());
    });

    suite.test('主城紅字：一開打就被圍、只剩一面、本來就沒事', () => {
        const third = warPreview(world(['jia']), 'me', 'b')!.homeAlert!;
        assert.equals('besieged,always,2', [third.kind, third.when, third.sides].join());
        // h 另有兩座鄰城 c（丙）、d（丁）：打丙之後對外只剩丁
        const wide = (wars: string[]): SiegeWorld => {
            const w = world(wars, { c: 'bing', d: 'ding' });
            return { ...w, adjacency: adjacencyOf([{ from: 'h', to: 'a' }, { from: 'h', to: 'c' }, { from: 'h', to: 'd' }, { from: 'a', to: 'a2' }]) };
        };
        const last = warPreview(wide(['jia']), 'me', 'c')!.homeAlert!;
        assert.equals('lastExit,always,2', [last.kind, last.when, last.sides].join());
        assert.equals(null, warPreview(wide([]), 'me', 'c')!.homeAlert);
        // 打下 b 就接上中立的 x：只有沒打下才會被圍
        const exit: SiegeWorld = { ...world(['jia'], { b: 'yi', x: 'none' }), adjacency: adjacencyOf([{ from: 'h', to: 'a' }, { from: 'h', to: 'b' }, { from: 'b', to: 'x' }, { from: 'a', to: 'a2' }]) };
        const lose = warPreview(exit, 'me', 'b')!.homeAlert!;
        assert.equals('besieged,loseOnly,2', [lose.kind, lose.when, lose.sides].join());
    });

    suite.test('目標本來就被圍（敵方孤立群），打下來仍被圍也要列', () => {
        const cut = { ...world(['yi']), homes: { me: 'h', yi: 'b' } };
        assert.equals('a,h,m', warPreview(cut, 'me', 'a')!.besiegedIfWin.join());
    });

    suite.test('已經交戰、自家城、無主城：不用提醒', () => {
        assert.equals(null, warPreview(world(['jia']), 'me', 'a'));
        assert.equals(null, warPreview(world(), 'me', 'm'));
        assert.equals(null, warPreview(world([], { b: 'none' }), 'me', 'b'));
    });

    suite.test('連續被圍季數：第一季預警不算，之後逐季加一，解圍歸零', () => {
        const siege = world(['jia', 'yi']);
        const s1 = advanceSiege(siege, {});
        const t1 = advanceSiegeTurns({}, s1);
        assert.equals('{}', JSON.stringify(t1));
        const s2 = advanceSiege(siege, s1.marks);
        const t2 = advanceSiegeTurns(t1, s2);
        const t3 = advanceSiegeTurns(t2, advanceSiege(siege, s2.marks));
        assert.equals(1, t2.h);
        assert.equals(2, t3.h);
        // 乙停戰後我方解圍歸零；甲自己的城還被圍著，繼續累計
        const after = advanceSiegeTurns(t3, advanceSiege(world(['jia']), s2.marks));
        assert.equals(undefined, after.h);
        assert.equals(undefined, after.m);
        assert.equals(3, after.a);
        // 換城主（m 被乙打下）不沿用原本的季數
        assert.equals(undefined, advanceSiegeTurns(t3, advanceSiege(world(['jia', 'yi'], { h: 'yi' }), s2.marks)).h);
    });

    return suite;
}
