/**
 * LifeGrabFriendship.test.ts — 生活圈抓放「丟到人旁、對方開口」的友誼累計（派工 12/18：友誼值）
 *
 * 鎖住：權重表含 life_grab_talk、每季每位武將最多 3 次、超過就不再加分、
 * 累計值寫進 FriendshipService（存檔走既有 friendships 欄位）。
 */
import { assert, TestSuite } from './TestRunner';
import { FriendshipService, friendshipTierOf } from '../assets/scripts/core/services/FriendshipService';
import { FriendshipActionEngine, normalizeFriendshipActionTable } from '../assets/scripts/core/systems/FriendshipActionEngine';

function loadTable() {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('fs') as typeof import('fs');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const path = require('path') as typeof import('path');
    const raw = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'assets', 'resources', 'data', 'friendship-action-weights.json'), 'utf-8')) as unknown;
    return normalizeFriendshipActionTable(raw)!;
}

export function createLifeGrabFriendshipSuite(): TestSuite {
    const suite = new TestSuite('LifeGrabFriendship（生活圈抓放友誼累計）');

    suite.test('權重表有 life_grab_talk，tag 為 life、delta 為正、每季上限 3', () => {
        const def = loadTable().actions['life_grab_talk'];
        assert.isTrue(!!def, '缺 life_grab_talk');
        assert.equals(def.tag, 'life');
        assert.isTrue(def.delta > 0, 'delta 應為正');
        assert.equals(def.perSeasonCap, 3);
    });

    suite.test('同一季丟到人三次有加分，第四次被上限擋下', () => {
        const service = new FriendshipService();
        const engine = new FriendshipActionEngine(() => service, loadTable());
        const season = 5;
        const r1 = engine.apply({ actionId: 'life_grab_talk', generalId: 'liubei', season });
        const r2 = engine.apply({ actionId: 'life_grab_talk', generalId: 'liubei', season });
        const r3 = engine.apply({ actionId: 'life_grab_talk', generalId: 'liubei', season });
        const r4 = engine.apply({ actionId: 'life_grab_talk', generalId: 'liubei', season });
        assert.isTrue(r1.applied && r2.applied && r3.applied, '前三次應加分');
        assert.equals(r4.applied, false, '第四次應被擋');
        assert.equals(r4.reason, 'season-cap');
        assert.equals(service.get('liubei'), 6, '累計 3 × delta 2');
    });

    suite.test('下一季重新計次數', () => {
        const service = new FriendshipService();
        const engine = new FriendshipActionEngine(() => service, loadTable());
        for (let i = 0; i < 3; i++) engine.apply({ actionId: 'life_grab_talk', generalId: 'caocao', season: 1 });
        const next = engine.apply({ actionId: 'life_grab_talk', generalId: 'caocao', season: 2 });
        assert.isTrue(next.applied, '新季應可再加分');
    });

    suite.test('五階：負值歸陌生，0～100 每 20 分一階，邊界正確', () => {
        assert.equals(friendshipTierOf(-100), 'stranger');
        assert.equals(friendshipTierOf(-1), 'stranger');
        assert.equals(friendshipTierOf(0), 'stranger');
        assert.equals(friendshipTierOf(19), 'stranger');
        assert.equals(friendshipTierOf(20), 'acquaintance');
        assert.equals(friendshipTierOf(40), 'friend');
        assert.equals(friendshipTierOf(60), 'sworn_close');
        assert.equals(friendshipTierOf(80), 'golden_orchid');
        assert.equals(friendshipTierOf(100), 'golden_orchid');
        assert.equals(friendshipTierOf(250), 'golden_orchid');
    });

    return suite;
}
