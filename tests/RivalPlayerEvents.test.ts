import { TestSuite, assert } from './TestRunner';
import { advanceRivalSeason, createRivalWorld, normalizeRivalWorld, type NationState, type RivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { RAID_TUNING, prefersTradeOverAlliance, raidScaleOf, resolveRivalPlayerEvents } from '../assets/scripts/core/systems/RivalPlayerEvents';

const PLAYER = { troops: 1000, food: 500 };

function withNation(id: string, patch: Partial<NationState>): RivalWorld {
    const world = createRivalWorld();
    return { nations: world.nations.map((n) => (n.id === id ? { ...n, ...patch } : n)) };
}

function nation(world: RivalWorld, id: string): NationState {
    return world.nations.find((n) => n.id === id) as NationState;
}

export function createRivalPlayerEventsSuite(): TestSuite {
    const suite = new TestSuite('RivalPlayerEvents');

    suite.test('WARLORD 盟友在玩家兵力低於一半且擲中時背叛：解盟、邦交 -80', () => {
        const world = withNation('lvbu', { allied: true, relation: 50, troops: 5000 });
        const result = resolveRivalPlayerEvents(world, 1, PLAYER, () => 0);
        assert.isFalse(nation(result.world, 'lvbu').allied);
        assert.equals(-30, nation(result.world, 'lvbu').relation);
        assert.equals(['呂布軍 撕毀盟約！邦交驟降！'].join(), result.notices.join());
    });

    suite.test('沒擲中、玩家兵力夠強、或不是 WARLORD 都不背叛', () => {
        const allied = withNation('lvbu', { allied: true, relation: 50, troops: 5000 });
        assert.equals(0, resolveRivalPlayerEvents(allied, 1, PLAYER, () => 0.99).notices.length);
        assert.equals(0, resolveRivalPlayerEvents(allied, 1, { troops: 3000, food: 500 }, () => 0).notices.length);
        const shu = withNation('shu', { allied: true, relation: 50, troops: 5000 });
        assert.isTrue(nation(resolveRivalPlayerEvents(shu, 1, PLAYER, () => 0).world, 'shu').allied);
    });

    suite.test('南蠻每 6 季掠奪，損失照比例；其他季不掠奪', () => {
        const world = createRivalWorld();
        const raid = resolveRivalPlayerEvents(world, RAID_TUNING.intervalSeasons, PLAYER, () => 0.99);
        assert.equals(50, raid.foodLost);
        assert.equals(50, raid.troopsLost);
        assert.equals('南蠻蠻族再次入侵邊境！失去 50 糧草與 50 兵力！', raid.notices.join());
        assert.equals(0, resolveRivalPlayerEvents(world, 5, PLAYER, () => 0.99).foodLost);
        assert.equals(0, resolveRivalPlayerEvents(world, 0, PLAYER, () => 0.99).foodLost);
    });

    suite.test('掠奪損失依南蠻好戰軸放大；軸值 50 或未傳性格時倍率為 1', () => {
        const world = createRivalWorld();
        const axes = (aggression: number) => ({ aggression, ambition: 50, greed: 50, honor: 50, cunning: 50, charm: 50, caution: 50 });
        const personalities = { nanman: { rulerName: '孟獲', axes: axes(92) } } as unknown as Parameters<typeof resolveRivalPlayerEvents>[4];
        const hot = resolveRivalPlayerEvents(world, RAID_TUNING.intervalSeasons, PLAYER, () => 0.99, personalities);
        assert.equals(Math.floor(500 * RAID_TUNING.foodRate * raidScaleOf(92)), hot.foodLost);
        assert.equals(Math.floor(1000 * RAID_TUNING.troopRate * raidScaleOf(92)), hot.troopsLost);
        assert.isTrue(hot.foodLost > 50);
        assert.equals(1, raidScaleOf(50));
        assert.equals(0.5, raidScaleOf(-20));
        assert.equals(1.5, raidScaleOf(300));
    });

    suite.test('南蠻滅亡後不再掠奪', () => {
        const world = withNation('nanman', { territories: 0, fallen: true });
        assert.equals(0, resolveRivalPlayerEvents(world, RAID_TUNING.intervalSeasons, PLAYER, () => 0.99).foodLost);
    });

    suite.test('領地歸零時滅亡句只出現一次，領地恢復後解除', () => {
        const world = withNation('wei', { territories: 0, allied: true });
        const first = resolveRivalPlayerEvents(world, 1, PLAYER, () => 0.99);
        assert.equals('魏 已覆滅。曹操 下落不明... 殘餘武將流入各地傭兵市場。', first.notices.join());
        assert.isTrue(nation(first.world, 'wei').fallen === true);
        assert.isFalse(nation(first.world, 'wei').allied);
        assert.equals(0, resolveRivalPlayerEvents(first.world, 2, PLAYER, () => 0.99).notices.length);
        const restored = { nations: first.world.nations.map((n) => (n.id === 'wei' ? { ...n, territories: 2 } : n)) };
        assert.isTrue(nation(resolveRivalPlayerEvents(restored, 3, PLAYER, () => 0.99).world, 'wei').fallen === undefined);
    });

    suite.test('滅亡的國家即使敵對也不出兵', () => {
        const world = withNation('wei', { territories: 0, fallen: true, atWar: true, relation: -100 });
        const tick = advanceRivalSeason(world, () => 0, { troops: 0, food: 0, gold: 0 });
        assert.isFalse(tick.events.some((event) => event.nationId === 'wei'));
    });

    suite.test('貪婪明顯高於榮譽的諸侯，同時可結盟與交易時改提交易；預設軸仍結盟', () => {
        const base = createRivalWorld();
        const shuBase = base.nations.find((n) => n.id === 'shu') as NationState;
        const world = withNation('shu', { relation: 50, resources: { ...shuBase.resources!, gold: 5000 } });
        const rich = { troops: 1000, food: 1000 };
        const axes = (greed: number, honor: number) => ({ aggression: 50, ambition: 50, greed, honor, cunning: 50, charm: 50, caution: 50 });
        const greedy = { shu: { rulerName: '劉備', axes: axes(90, 40) } } as unknown as Parameters<typeof resolveRivalPlayerEvents>[4];
        const neutral = { shu: { rulerName: '劉備', axes: axes(50, 50) } } as unknown as Parameters<typeof resolveRivalPlayerEvents>[4];
        assert.equals('TRADE', nation(resolveRivalPlayerEvents(world, 1, rich, () => 0, greedy).world, 'shu').proposal?.kind);
        assert.equals('ALLIANCE', nation(resolveRivalPlayerEvents(world, 1, rich, () => 0, neutral).world, 'shu').proposal?.kind);
        assert.equals('ALLIANCE', nation(resolveRivalPlayerEvents(world, 1, rich, () => 0).world, 'shu').proposal?.kind);
        assert.isFalse(prefersTradeOverAlliance(undefined));
        assert.isFalse(prefersTradeOverAlliance(axes(60, 50)));
        assert.isTrue(prefersTradeOverAlliance(axes(70, 50)));
    });

    suite.test('提交易門檻邊界：貪婪減榮譽恰 20 改交易，差 19 仍結盟；缺單一軸時以 50 計', () => {
        assert.isFalse(prefersTradeOverAlliance(undefined));
        assert.isFalse(prefersTradeOverAlliance({ greed: 69, honor: 50 }));
        assert.isTrue(prefersTradeOverAlliance({ greed: 70, honor: 50 }));
        assert.isTrue(prefersTradeOverAlliance({ honor: 30 }));
        assert.isTrue(prefersTradeOverAlliance({ greed: 70 }));
        assert.isFalse(prefersTradeOverAlliance({ greed: 100, honor: 81 }));
    });

    suite.test('只提議交易但玩家糧草不足（未達 600）時不產生提議；糧草足夠才提交易', () => {
        const base = createRivalWorld();
        const world = withNation('shu', { relation: 10, resources: { ...(base.nations.find((n) => n.id === 'shu') as NationState).resources!, gold: 5000 } });
        assert.equals(undefined, nation(resolveRivalPlayerEvents(world, 1, { troops: 1000, food: 500 }, () => 0).world, 'shu').proposal);
        assert.equals('TRADE', nation(resolveRivalPlayerEvents(world, 1, { troops: 1000, food: 600 }, () => 0).world, 'shu').proposal?.kind);
    });

    suite.test('南蠻掠奪季數邊界：第 0 季與非 6 倍數季不掠奪；滅亡的南蠻不掠奪', () => {
        const world = createRivalWorld();
        assert.equals(0, resolveRivalPlayerEvents(world, 0, PLAYER, () => 0.99).foodLost);
        assert.equals(0, resolveRivalPlayerEvents(world, RAID_TUNING.intervalSeasons + 1, PLAYER, () => 0.99).foodLost);
        assert.equals(0, resolveRivalPlayerEvents(withNation('nanman', { fallen: true, territories: 0 }), RAID_TUNING.intervalSeasons, PLAYER, () => 0.99).foodLost);
    });

    suite.test('掠奪損失取整為 0 時不產生掠奪損失；缺性格的南蠻沿用倍率 1', () => {
        const world = createRivalWorld();
        const tiny = resolveRivalPlayerEvents(world, RAID_TUNING.intervalSeasons, { troops: 5, food: 5 }, () => 0.99);
        assert.equals(0, tiny.foodLost);
        assert.equals(0, tiny.troopsLost);
        const noRaiderAxes = resolveRivalPlayerEvents(world, RAID_TUNING.intervalSeasons, PLAYER, () => 0.99, {});
        assert.equals(Math.floor(PLAYER.food * RAID_TUNING.foodRate), noRaiderAxes.foodLost);
        assert.equals(1, raidScaleOf(undefined));
        assert.equals(1.25, raidScaleOf(75));
    });

    suite.test('滅亡狀態可存讀檔', () => {
        const world = withNation('wei', { territories: 0, fallen: true });
        const loaded = normalizeRivalWorld(JSON.parse(JSON.stringify(world)));
        assert.isTrue(nation(loaded, 'wei').fallen === true);
        assert.isTrue(nation(loaded, 'shu').fallen === undefined);
    });

    return suite;
}
