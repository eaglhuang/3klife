/**
 * SharedBaseContracts — 共用基底介面契約與本機 adapter 契約測試（PROG-2-10591）
 *
 * 驗證：本機 adapter 符合 Port 契約（占用只有 owner 可釋放、友誼稀疏、存檔分區、事件訂閱取消）。
 * 不測玩法規則；各系統的規則由各自的測試負責。
 */
import { assert, TestSuite } from './TestRunner';
import {
    InMemoryOccupancyPort,
    LocalSharedBaseEventBus,
    MemorySaveSlicePort,
    SparseFriendshipPort,
    createLocalSharedBasePorts,
    pairKeyOf,
} from '../assets/scripts/core/shared-base/SharedBaseLocalAdapters';
import { SHARED_BASE_SAVE_KEYS } from '../assets/scripts/core/shared-base/SharedBaseTypes';

export function createSharedBaseContractsSuite(): TestSuite {
    const suite = new TestSuite('SharedBaseContracts (共用基底介面契約 PROG-2-10591)');

    suite.test('占用：idle 可占用；同 owner 可重入；他人占用時 refused 且原狀態不變', () => {
        const occ = new InMemoryOccupancyPort();
        assert.equals(null, occ.currentOf('g1'));
        assert.equals('ok', occ.occupy('g1', 'training', 'lifeSkill').code);
        assert.equals('training', occ.currentOf('g1') as string);
        assert.equals('ok', occ.occupy('g1', 'training', 'lifeSkill').code);
        const denied = occ.occupy('g1', 'academy', 'academy');
        assert.equals('refused', denied.code);
        assert.equals('training', occ.currentOf('g1') as string);
    });

    suite.test('占用：只有原 owner 能釋放；釋放後回到 idle', () => {
        const occ = new InMemoryOccupancyPort();
        occ.occupy('g1', 'lineage', 'lineage');
        assert.equals('refused', occ.release('g1', 'academy').code);
        assert.equals('lineage', occ.currentOf('g1') as string);
        assert.equals('ok', occ.release('g1', 'lineage').code);
        assert.equals(null, occ.currentOf('g1'));
    });

    suite.test('占用：空武將 id 回 invalidInput', () => {
        const occ = new InMemoryOccupancyPort();
        assert.equals('invalidInput', occ.occupy('', 'idle', 'lifeSkill').code);
    });

    suite.test('友誼：未接觸配對查詢為 0 且 hasContact 為 false；順序無關', () => {
        const fr = new SparseFriendshipPort();
        assert.equals(0, fr.valueOf('a', 'b'));
        assert.isFalse(fr.hasContact('a', 'b'));
        assert.equals(3, fr.addDelta('b', 'a', 3).value as number);
        assert.equals(3, fr.valueOf('a', 'b'));
        assert.isTrue(fr.hasContact('a', 'b'));
    });

    suite.test('友誼：稀疏儲存只記錄接觸過的配對；自我配對與非有限值被拒', () => {
        const fr = new SparseFriendshipPort();
        fr.addDelta('a', 'b', 2);
        fr.addDelta('a', 'b', -1);
        assert.lengthEquals(1, fr.entries());
        assert.equals(1, fr.valueOf('a', 'b'));
        assert.equals('invalidInput', fr.addDelta('a', 'a', 1).code);
        assert.equals('invalidInput', fr.addDelta('a', 'c', Number.NaN).code);
        assert.lengthEquals(1, fr.entries());
    });

    suite.test('pairKeyOf：固定順序 a <= b', () => {
        assert.equals('a', pairKeyOf('b', 'a')[0]);
        assert.equals('b', pairKeyOf('b', 'a')[1]);
    });

    suite.test('存檔分區：以保留鍵讀寫；未寫入時回 undefined', () => {
        const slice = new MemorySaveSlicePort();
        assert.equals(undefined, slice.read<number>(SHARED_BASE_SAVE_KEYS.friendshipSparse));
        assert.equals('ok', slice.write(SHARED_BASE_SAVE_KEYS.friendshipSparse, { n: 1 }).code);
        assert.equals(1, slice.read<{ n: number }>(SHARED_BASE_SAVE_KEYS.friendshipSparse)!.n);
    });

    suite.test('保留鍵：既有 lifeSkills／lifeWorks 鍵名不變（舊存檔相容）', () => {
        assert.equals('lifeSkills', SHARED_BASE_SAVE_KEYS.lifeSkills);
        assert.equals('lifeWorks', SHARED_BASE_SAVE_KEYS.lifeWorks);
    });

    suite.test('事件：訂閱後收到同型別事件；取消訂閱後不再收到', () => {
        const bus = new LocalSharedBaseEventBus();
        const seen: number[] = [];
        const off = bus.on('friendship.changed', (e) => { seen.push(e.delta); });
        bus.emit({ type: 'friendship.changed', a: 'a', b: 'b', delta: 2 });
        bus.emit({ type: 'occupancy.changed', generalId: 'g', from: null, to: 'idle' });
        off();
        bus.emit({ type: 'friendship.changed', a: 'a', b: 'b', delta: 5 });
        assert.lengthEquals(1, seen);
        assert.equals(2, seen[0]);
    });

    suite.test('注入點：createLocalSharedBasePorts 回傳完整 Port 集合，overrides 可替換單一 Port', () => {
        const defaults = createLocalSharedBasePorts();
        assert.isDefined(defaults.occupancy);
        assert.isDefined(defaults.friendship);
        assert.isDefined(defaults.inventory);
        assert.isDefined(defaults.reward);
        assert.isDefined(defaults.skill);
        assert.isDefined(defaults.saveSlice);
        assert.isDefined(defaults.clock);
        assert.isDefined(defaults.events);
        assert.equals(0, defaults.clock.currentSeason());
        assert.equals(0, defaults.inventory.countOf('any-item'));
        assert.equals('unavailable', defaults.reward.grant({ source: 'lineage', sourceId: 'x' }).code);

        const custom = new InMemoryOccupancyPort();
        custom.occupy('g9', 'tutoring', 'privateTutoring');
        const wired = createLocalSharedBasePorts({ occupancy: custom });
        assert.equals('tutoring', wired.occupancy.currentOf('g9') as string);
    });

    suite.test('空實作：道具、獎勵、技能皆回 unavailable 或 false，不拋錯', () => {
        const ports = createLocalSharedBasePorts();
        assert.equals('unavailable', ports.inventory.consume('x', 1).code);
        assert.equals('unavailable', ports.inventory.grant('x', 1).code);
        assert.equals('unavailable', ports.skill.grant('g', 's', 'academy').code);
        assert.isFalse(ports.skill.has('g', 's'));
    });

    return suite;
}
