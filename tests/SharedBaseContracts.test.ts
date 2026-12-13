/**
 * SharedBaseContracts — 共用基底介面契約與本機 adapter 契約測試（PROG-2-10591）
 *
 * 驗證：本機 adapter 符合 Port 契約（占用只有 owner 可釋放、友誼稀疏、存檔分區、事件訂閱取消）。
 * 不測玩法規則；各系統的規則由各自的測試負責。
 */
import { assert, TestSuite } from './TestRunner';
import {
    FunctionSeasonClockPort,
    InMemoryOccupancyPort,
    LocalSharedBaseEventBus,
    MemorySaveSlicePort,
    SparseFriendshipPort,
    createLocalSharedBasePorts,
    pairKeyOf,
} from '../assets/scripts/core/shared-base/SharedBaseLocalAdapters';
import {
    FACTION_ATTITUDE_AXES,
    SHARED_BASE_SAVE_KEYS,
    normalizeEconomySlice,
    normalizeMarketListings,
} from '../assets/scripts/core/shared-base/SharedBaseTypes';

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
        assert.isDefined(defaults.economy);
        assert.isDefined(defaults.market);
        assert.equals(0, defaults.inventory.countOf('any-item'));
        assert.equals('unavailable', defaults.reward.grant({ source: 'lineage', sourceId: 'x' }).code);

        const custom = new InMemoryOccupancyPort();
        custom.occupy('g9', 'tutoring', 'privateTutoring');
        const wired = createLocalSharedBasePorts({ occupancy: custom });
        assert.equals('tutoring', wired.occupancy.currentOf('g9') as string);
    });

    suite.test('道具庫存：入庫後可扣；不足回 refused 且數量不變', () => {
        const ports = createLocalSharedBasePorts();
        assert.equals('ok', ports.inventory.grant('tuition', 2).code);
        assert.equals('ok', ports.inventory.consume('tuition', 1).code);
        assert.equals(1, ports.inventory.countOf('tuition'));
        assert.equals('refused', ports.inventory.consume('tuition', 5).code);
        assert.equals(1, ports.inventory.countOf('tuition'));
        assert.equals('invalidInput', ports.inventory.grant('tuition', 0).code);
    });

    suite.test('空實作：獎勵、技能皆回 unavailable 或 false，不拋錯', () => {
        const ports = createLocalSharedBasePorts();
        assert.equals('unavailable', ports.reward.grant({ source: 'academy', sourceId: 'x' }).code);
        assert.equals('unavailable', ports.skill.grant('g', 's', 'academy').code);
        assert.isFalse(ports.skill.has('g', 's'));
    });

    suite.test('經濟：府庫入帳與扣款；餘額不足回 refused 且不變負；每筆發事件', () => {
        const ports = createLocalSharedBasePorts();
        const seen: number[] = [];
        ports.events.on('economy.walletChanged', (e) => { seen.push(e.delta); });
        const treasury = { kind: 'treasury' as const };
        assert.equals('ok', ports.economy.credit(treasury, 'gold', 100, 'test-income').code);
        assert.equals('ok', ports.economy.debit(treasury, 'gold', 30, 'test-spend').code);
        assert.equals(70, ports.economy.balanceOf(treasury, 'gold'));
        assert.equals('refused', ports.economy.debit(treasury, 'gold', 999, 'too-much').code);
        assert.equals(70, ports.economy.balanceOf(treasury, 'gold'));
        assert.equals('invalidInput', ports.economy.credit(treasury, 'gold', 0, 'zero').code);
        assert.equals('invalidInput', ports.economy.credit(treasury, 'gold', 5, '').code);
        assert.lengthEquals(2, seen);
        assert.equals(100, seen[0]);
        assert.equals(-30, seen[1]);
    });

    suite.test('經濟：個人錢包只承載金；grain 回 invalidInput；寫回 economy 分區', () => {
        const ports = createLocalSharedBasePorts();
        const hero = { kind: 'personal' as const, generalId: 'g1' };
        assert.equals('ok', ports.economy.credit(hero, 'gold', 50, 'reward').code);
        assert.equals(50, ports.economy.balanceOf(hero, 'gold'));
        assert.equals('invalidInput', ports.economy.credit(hero, 'grain', 1, 'x').code);
        const saved = ports.saveSlice.read<{ personalGold: Record<string, number> }>(SHARED_BASE_SAVE_KEYS.economy);
        assert.equals(50, saved!.personalGold.g1);
    });

    suite.test('舊檔相容：缺 economy 與 marketListings 鍵時補預設值，不拋錯', () => {
        const empty = new MemorySaveSlicePort();
        const ports = createLocalSharedBasePorts({ saveSlice: empty });
        assert.equals(0, ports.economy.balanceOf({ kind: 'treasury' }, 'gold'));
        assert.equals(0, ports.economy.balanceOf({ kind: 'treasury' }, 'grain'));
        assert.lengthEquals(0, ports.market.listings());
        assert.equals(0, normalizeEconomySlice(undefined).treasury.gold);
        assert.equals(0, normalizeEconomySlice({ treasury: { gold: 'bad' } }).treasury.gold);
        assert.equals(7, normalizeEconomySlice({ treasury: { gold: 7 } }).treasury.gold);
        assert.lengthEquals(0, normalizeMarketListings('not-an-array'));
    });

    suite.test('市場：掛單入表；成交後發 market.listingSettled；重複成交被拒', () => {
        const ports = createLocalSharedBasePorts();
        const settled: string[] = [];
        ports.events.on('market.listingSettled', (e) => { settled.push(e.buyerId); });
        const listing = { id: 'L1', sellerId: 's1', itemId: 'rice', count: 3, unitPriceGold: 10, buyerId: null, createdSeason: 1, settledAt: null };
        assert.equals('ok', ports.market.post(listing).code);
        assert.equals('refused', ports.market.post(listing).code);
        assert.equals('notFound', ports.market.markSettled('nope', 'b1', 2).code);
        assert.equals('ok', ports.market.markSettled('L1', 'b1', 2).code);
        assert.equals('refused', ports.market.markSettled('L1', 'b2', 3).code);
        assert.equals('b1', ports.market.listings()[0].buyerId as string);
        assert.equals(2, ports.market.listings()[0].settledAt as number);
        assert.lengthEquals(1, settled);
    });

    suite.test('季節時鐘：預設回 0；注入遊戲時鐘後回傳真實季年', () => {
        const defaults = createLocalSharedBasePorts();
        assert.equals(0, defaults.clock.currentYear());
        const wired = createLocalSharedBasePorts({ clock: new FunctionSeasonClockPort(() => 3, () => 1200) });
        assert.equals(3, wired.clock.currentSeason());
        assert.equals(1200, wired.clock.currentYear());
    });

    suite.test('勢力態度：四軸固定，新增軸只需追加陣列（K-06）', () => {
        assert.lengthEquals(4, FACTION_ATTITUDE_AXES);
        assert.equals('affinity', FACTION_ATTITUDE_AXES[0]);
    });

    return suite;
}
