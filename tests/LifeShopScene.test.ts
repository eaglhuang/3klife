/**
 * LifeShopScene — 店內動作與對話排法測試（1223 店內活動）
 *
 * 驗證：鐵匠鋪 train＝打鐵、茶館 tea＝聊天配對、酒館 drink＝喝酒配對；打工中端茶／端酒；
 * 其他店或行程不符＝idle；落單無夥伴；對話只用句庫（停用的不用、先講的是句庫 aId）；
 * 圖示路徑在 resources 內找得到。由 run-cli.ts 自動蒐集 create*Suite()。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { planShopScene, shopActIcon, shopActOf, type ShopScenePerson } from '../assets/scripts/ui/life/LifeShopScene';
import type { DuoLine } from '../assets/scripts/ui/life/LifeDuoLines';
import duoJson from '../assets/resources/data/life-duo-lines.json';

const lines = (duoJson as unknown as { lines: DuoLine[] }).lines;
const zh = (k: string): string => `ZH:${k}`;
const person = (id: string, activity: string | null, working = false): ShopScenePerson => ({ id, realId: id, activity, working });

export function createLifeShopSceneSuite(): TestSuite {
    const suite = new TestSuite('LifeShopScene (店內動作 1223)');

    suite.test('行程對上本店才有動作：鐵匠鋪打鐵、茶館聊天、酒館喝酒', () => {
        assert.equals(shopActOf('mkt_smithy', person('a', 'train')), 'smith');
        assert.equals(shopActOf('mkt_teahouse', person('a', 'tea')), 'chat');
        assert.equals(shopActOf('mkt_tavern', person('a', 'drink')), 'drink');
        assert.equals(shopActOf('mkt_smithy', person('a', 'tea')), 'idle');
        assert.equals(shopActOf('mkt_bookshop', person('a', 'read')), 'idle');
        assert.equals(shopActOf('mkt_inn', person('a', 'sleep')), 'idle');
    });

    suite.test('打工中：鐵匠鋪打鐵、茶館與酒館端茶端酒，其他店不動', () => {
        assert.equals(shopActOf('mkt_smithy', person('a', null, true)), 'smith');
        assert.equals(shopActOf('mkt_teahouse', person('a', null, true)), 'serve');
        assert.equals(shopActOf('mkt_tavern', person('a', null, true)), 'serve');
        assert.equals(shopActOf('mkt_grocery', person('a', null, true)), 'idle');
    });

    suite.test('兩兩配對：茶館三人，前兩人成對，落單的人沒有夥伴', () => {
        const plan = planShopScene('mkt_teahouse', [person('c', 'tea'), person('a', 'tea'), person('b', 'tea')], lines, zh);
        assert.equals(plan.partner['a'], 'b');
        assert.equals(plan.partner['b'], 'a');
        assert.isTrue(plan.partner['c'] === undefined);
        assert.equals(plan.acts['c'], 'chat');
    });

    suite.test('對話只用句庫：指定店、兩人對得上、未停用；先講的是句庫的 aId', () => {
        const plan = planShopScene('mkt_teahouse', [person('zhang-fei', 'tea'), person('zhuge-liang', 'tea')], lines, zh);
        assert.equals(plan.talks.length, 1);
        const t = plan.talks[0];
        assert.equals(t.aId, 'zhang-fei');
        assert.equals(t.bId, 'zhuge-liang');
        assert.equals(t.textA, zh(t.keyA));
        assert.isTrue(t.keyA.indexOf('life.duo.') === 0 && t.keyB.indexOf('life.duo.') === 0);
    });

    suite.test('沒有對得上的句庫：仍有動作與夥伴，但不產生對話', () => {
        const plan = planShopScene('mkt_smithy', [person('x-no-1', 'train'), person('x-no-2', 'train')], lines, zh);
        assert.equals(plan.acts['x-no-1'], 'smith');
        assert.equals(plan.talks.length, 0);
    });

    suite.test('停用的句庫不用', () => {
        const fake: DuoLine[] = [{ id: 'd', no: 1, aId: 'p', bId: 'q', venue: 'mkt_tavern', when: {}, lines: { a: 'k.a', b: 'k.b' }, outcome: 'positive', disabled: true }];
        const plan = planShopScene('mkt_tavern', [person('p', 'drink'), person('q', 'drink')], fake, zh);
        assert.equals(plan.talks.length, 0);
        assert.equals(plan.partner['p'], 'q');
    });

    suite.test('圖示：鐵匠鋪用打鐵圖，酒館用酒圖，茶館用茶圖，idle 沒有圖', () => {
        assert.equals(shopActIcon('mkt_smithy', 'smith'), 'life/skill-art/smithing');
        assert.equals(shopActIcon('mkt_tavern', 'drink'), 'life/skill-art/cooking_brew');
        assert.equals(shopActIcon('mkt_teahouse', 'chat'), 'life/skill-art/music_tea');
        assert.isTrue(shopActIcon('mkt_teahouse', 'idle') === null);
        const root = path.join(__dirname, '..', 'assets', 'resources');
        for (const p of ['smithing', 'cooking_brew', 'music_tea']) {
            assert.isTrue(fs.existsSync(path.join(root, 'life', 'skill-art', `${p}.png`)), `缺圖 ${p}`);
        }
    });

    return suite;
}
