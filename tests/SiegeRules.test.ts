/** 天下征戰包圍規則：敵我同一套、主城群上限、下一季才生效、解圍辦法 */
import { assert, TestSuite } from './TestRunner';
import { adjacencyOf, advanceSiege, besiegedNow, groupOf, HOME_GROUP_MAX, siegeReliefs, type SiegeWorld } from '../assets/scripts/core/world/SiegeRules';
import * as fs from 'fs';
import * as path from 'path';

/** 直線加一圈：鄰居用 'a-b' 寫 */
function world(edges: string, owners: Record<string, string>, opts: { homes?: Record<string, string>; war?: string[]; trade?: string[] } = {}): SiegeWorld {
    const pair = (list: string[] | undefined, a: string, b: string): boolean => (list ?? []).some((x) => x === `${a}-${b}` || x === `${b}-${a}`);
    return {
        adjacency: adjacencyOf(edges.split(' ').map((e) => ({ from: e.split('-')[0], to: e.split('-')[1] }))),
        owners, homes: opts.homes ?? {},
        atWar: (a, b) => pair(opts.war, a, b),
        trades: (a, b) => pair(opts.trade, a, b),
    };
}

export function createSiegeRulesSuite(): TestSuite {
    const suite = new TestSuite('SiegeRules（天下征戰包圍規則）');

    suite.test('參數：主城群上限 3', () => { assert.equals(3, HOME_GROUP_MAX); });

    suite.test('主城單城：鄰城全是交戰敵人才算；有一座沒交戰就不算', () => {
        const owners = { h: 'p', x: 'e', y: 'f' };
        assert.equals('h', besiegedNow(world('h-x h-y', owners, { homes: { p: 'h', e: 'x', f: 'y' }, war: ['p-e', 'p-f'] })).filter((c) => c === 'h').join());
        assert.equals(false, besiegedNow(world('h-x h-y', owners, { homes: { p: 'h', e: 'x', f: 'y' }, war: ['p-e'] })).includes('h'));
    });

    suite.test('主城群 3 座算圍、4 座不算', () => {
        const three = world('h-a a-b b-x', { h: 'p', a: 'p', b: 'p', x: 'e' }, { homes: { p: 'h', e: 'x' }, war: ['p-e'] });
        assert.equals('a,b,h', besiegedNow(three).filter((c) => c !== 'x').join());
        const four = world('h-a a-b b-c c-x', { h: 'p', a: 'p', b: 'p', c: 'p', x: 'e' }, { homes: { p: 'h', e: 'x' }, war: ['p-e'] });
        assert.equals('', besiegedNow(four).filter((c) => c !== 'x').join());
    });

    suite.test('一般群：走不到主城且沒有通商鄰國就算（不必交戰）；有通商就不算', () => {
        const owners = { h: 'p', m: 'e', a: 'p' };
        const homes = { p: 'h', e: 'm' };
        assert.isTrue(besiegedNow(world('h-m m-a', owners, { homes })).includes('a'));
        assert.equals(false, besiegedNow(world('h-m m-a', owners, { homes, trade: ['p-e'] })).includes('a'));
    });

    suite.test('敵我同一支：把兩邊勢力對調，結果跟著對調', () => {
        const edges = 'h-x h-y';
        const a = world(edges, { h: 'p', x: 'e', y: 'e' }, { homes: { p: 'h', e: 'x' }, war: ['p-e'] });
        const b = world(edges, { h: 'e', x: 'p', y: 'p' }, { homes: { e: 'h', p: 'x' }, war: ['p-e'] });
        assert.equals(besiegedNow(a).join(), besiegedNow(b).join());
    });

    suite.test('下一季才生效：第一季只預警、第二季算圍、城主換了重新預警', () => {
        const w = world('h-x', { h: 'p', x: 'e' }, { homes: { p: 'h', e: 'x' }, war: ['p-e'] });
        const first = advanceSiege(w, {});
        assert.equals('h,x', first.warned.join());
        assert.equals('', first.besieged.join());
        assert.equals('h,x', advanceSiege(w, first.marks).besieged.join());
        assert.equals('h,x', advanceSiege(w, { h: 'e', x: 'p' }).warned.join(), '舊記錄城主不同');
    });

    suite.test('中間解圍一季，之後再被圍要重新預警', () => {
        const war = world('h-x', { h: 'p', x: 'e' }, { homes: { p: 'h', e: 'x' }, war: ['p-e'] });
        const peace = world('h-x', { h: 'p', x: 'e' }, { homes: { p: 'h', e: 'x' }, trade: ['p-e'] });
        const gap = advanceSiege(peace, advanceSiege(war, {}).marks);
        assert.equals('h,x', advanceSiege(war, gap.marks).warned.join());
    });

    suite.test('解圍辦法：列得出打哪座、跟誰和；照做之後真的不算圍', () => {
        const owners = { h: 'p', x: 'e', y: 'f', z: 'g' };
        const w = world('h-x h-y y-z', owners, { homes: { p: 'h', e: 'x', g: 'z' }, war: ['p-e', 'p-f'] });
        const list = siegeReliefs(w, 'h');
        assert.equals('capture:y,peace:e,peace:f', list.map((r) => `${r.kind}:${r.kind === 'capture' ? r.cityId : r.nationId}`).join(),
            'x 打下來後身邊只剩交戰的 y，仍算圍；y 打下來後鄰著沒交戰的 z，解圍');
        assert.equals(false, besiegedNow({ ...w, owners: { ...owners, y: 'p' } }).includes('h'));
        assert.equals(0, siegeReliefs(w, 'z').length, '沒被圍的城沒有辦法可列');
    });

    suite.test('解圍辦法：打下某座會同時跟那家開戰，開戰後仍被圍的不列', () => {
        const w = world('h-n n-a h-m', { h: 'p', a: 'p', n: 'e', m: 'e' }, { homes: { p: 'h', e: 'm' } });
        assert.isTrue(besiegedNow(w).includes('a'), 'a 是走不到主城的孤城');
        assert.equals(false, siegeReliefs(w, 'a').some((r) => r.kind === 'capture' && r.cityId === 'n'), '打下 n 後 m 變交戰敵城，整群 3 座仍被圍');
        assert.isTrue(siegeReliefs(w, 'a').some((r) => r.kind === 'peace' && r.nationId === 'e'));
    });

    suite.test('解圍辦法：經無主城接回主城也要列得出來', () => {
        const w = world('h-o o-a h-b b-c c-d', { h: 'p', o: 'none', a: 'p', b: 'p', c: 'p', d: 'e' }, { homes: { p: 'h', e: 'd' }, war: ['p-e'] });
        assert.equals('capture:o', siegeReliefs(w, 'a').map((r) => (r.kind === 'capture' ? `capture:${r.cityId}` : `peace:${r.nationId}`)).join());
    });

    suite.test('真實地圖：徐州開局（下邳、郯是玩家）只對陶謙交戰，彭城不算圍', () => {
        const geo = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets/resources/data/world-geo.v1.json'), 'utf8')) as { roads: { from: string; to: string }[] };
        const adjacency = adjacencyOf(geo.roads);
        const owners = { pengcheng: 'taoqian', xiapi: 'player', tan: 'player', qiao: 'sunjian' };
        const w: SiegeWorld = {
            adjacency, owners, homes: { taoqian: 'pengcheng', player: 'xiapi', sunjian: 'qiao' },
            atWar: (a, b) => [a, b].includes('player') && [a, b].includes('taoqian'), trades: () => false,
        };
        assert.equals('pengcheng', groupOf(w, 'pengcheng').join());
        assert.equals(false, besiegedNow(w).includes('pengcheng'));
    });

    return suite;
}
