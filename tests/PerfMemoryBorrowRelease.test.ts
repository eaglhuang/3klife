/**
 * PerfMemoryBorrowRelease.test.ts — 手機玩久變重：借了就要還，而且只還自己借的（PERF-1222）
 * 1. ResourceManager.releaseByTag 只扣該標籤借走的次數，別的畫面仍持有的圖不被提早放掉。
 * 2. ArtRefKeeper（城市地圖場景圖）借還次數相等、重複進出不增加、景點圖只留目前＋上一張。
 */
import { assert, TestSuite } from './TestRunner';
import { ResourceManager } from '../assets/scripts/core/systems/ResourceManager';
import { ArtRefKeeper } from '../assets/scripts/ui/life/ArtRefKeeper';
import { BATTLE_ART_TAG } from '../assets/scripts/core/systems/GeneralArtPaths';

const PATH = 'sprites/generals/lu_bu_portrait';
const KEY = `${PATH}/spriteFrame`;

/** 引用計數的假圖：refCount 歸零就視為已釋放 */
class FakeAsset {
    public refCount = 0;
    public isValid = true;
    public addRef(): void { this.refCount++; }
    public decRef(): void {
        this.refCount--;
        if (this.refCount <= 0) this.isValid = false;
    }
}

interface RmInternals {
    singleSpriteFrameCache: Map<string, FakeAsset>;
    singleSpriteFrameHolders: Map<string, number>;
}

function internals(rm: ResourceManager): RmInternals {
    return rm as unknown as RmInternals;
}

/** 模擬一次新載入：快取寫入、持有 +1（等同 loadSpriteFrame 第一次成功） */
function seedLoaded(rm: ResourceManager, frame: FakeAsset, tags?: string[]): void {
    const i = internals(rm);
    frame.addRef();
    i.singleSpriteFrameCache.set(KEY, frame);
    i.singleSpriteFrameHolders.set(KEY, 1);
    if (tags) {
        (rm as unknown as { recordTagBorrow(p: string, t?: string[]): void }).recordTagBorrow(PATH, tags);
    }
}

export function createPerfMemoryBorrowReleaseSuite(): TestSuite {
    const suite = new TestSuite('PERF-1222 借還次數與共用圖不被提早放掉');

    suite.test('releaseByTag 只還該標籤借的次數：大廳還持有時不放掉', async () => {
        const rm = new ResourceManager();
        const frame = new FakeAsset();
        seedLoaded(rm, frame);                                              // 大廳先載（沒標籤）
        await rm.loadSpriteFrame(PATH, { tags: [BATTLE_ART_TAG] });         // 戰鬥借 1
        await rm.loadSpriteFrame(PATH, { tags: [BATTLE_ART_TAG] });         // 戰鬥借 2
        assert.equals(2, rm.tagBorrowCount(BATTLE_ART_TAG, PATH));
        assert.equals(3, internals(rm).singleSpriteFrameHolders.get(KEY));

        rm.releaseByTag(BATTLE_ART_TAG);
        assert.isTrue(frame.isValid, '大廳仍持有，不得銷毀');
        assert.isTrue(internals(rm).singleSpriteFrameCache.has(KEY));
        assert.equals(1, internals(rm).singleSpriteFrameHolders.get(KEY));
        assert.equals(0, rm.tagBorrowCount(BATTLE_ART_TAG, PATH));

        rm.releaseAsset(PATH);                                              // 大廳也還
        assert.isFalse(frame.isValid, '全部還完才銷毀');
        assert.isFalse(internals(rm).singleSpriteFrameCache.has(KEY));
    });

    suite.test('借還次數相等：戰鬥借 N 次 releaseByTag 後持有數回到 0', async () => {
        const rm = new ResourceManager();
        const frame = new FakeAsset();
        seedLoaded(rm, frame, [BATTLE_ART_TAG]);                            // 第 1 次借（新載入）
        for (let i = 0; i < 4; i++) await rm.loadSpriteFrame(PATH, { tags: [BATTLE_ART_TAG] });
        assert.equals(5, rm.tagBorrowCount(BATTLE_ART_TAG, PATH));
        rm.releaseByTag(BATTLE_ART_TAG);
        assert.isFalse(internals(rm).singleSpriteFrameCache.has(KEY), '借 5 還 5，快取清空');
        assert.isFalse(internals(rm).singleSpriteFrameHolders.has(KEY));
        assert.equals(1, frame.refCount === 0 ? 1 : 0, '底層 decRef 恰一次到 0');
    });

    suite.test('重複進出戰鬥十次：快取與持有數都不增加', async () => {
        const rm = new ResourceManager();
        const outside = new FakeAsset();
        seedLoaded(rm, outside);                                            // 大廳常駐一張
        for (let round = 0; round < 10; round++) {
            await rm.loadSpriteFrame(PATH, { tags: [BATTLE_ART_TAG] });
            await rm.loadSpriteFrame(PATH, { tags: [BATTLE_ART_TAG] });
            rm.releaseByTag(BATTLE_ART_TAG);
            assert.equals(1, internals(rm).singleSpriteFrameHolders.get(KEY), `第 ${round + 1} 輪後持有數應回到 1`);
        }
        assert.equals(1, internals(rm).singleSpriteFrameCache.size);
        assert.isTrue(outside.isValid);
    });

    suite.test('ArtRefKeeper：借還相等，releaseAll 後全部歸零', () => {
        const keeper = new ArtRefKeeper<FakeAsset>(2);
        const paper = new FakeAsset();
        const a = new FakeAsset();
        const b = new FakeAsset();
        keeper.adopt('paper', paper, true);
        keeper.adopt('a', a);
        keeper.adopt('b', b);
        keeper.adopt('b', b);                                               // 重複不重複借
        assert.equals(1, b.refCount);
        keeper.releaseAll();
        assert.equals(0, paper.refCount);
        assert.equals(0, a.refCount);
        assert.equals(0, b.refCount);
        assert.equals(0, keeper.heldCount());
    });

    suite.test('ArtRefKeeper：景點圖只留目前＋上一張，更早的立刻還', () => {
        const keeper = new ArtRefKeeper<FakeAsset>(2);
        const frames = ['s1', 's2', 's3', 's4'].map(() => new FakeAsset());
        const dropped: string[] = [];
        ['s1', 's2', 's3', 's4'].forEach((p, i) => dropped.push(...keeper.adopt(p, frames[i])));
        assert.equals(2, keeper.heldCount());
        assert.equals('s1,s2', dropped.join(','));
        assert.isFalse(frames[0].isValid);
        assert.isFalse(frames[1].isValid);
        assert.isTrue(frames[2].isValid);
        assert.isTrue(frames[3].isValid);
    });

    suite.test('ArtRefKeeper：共用的圖（別的畫面也持有）不會被提早放掉', () => {
        const keeper = new ArtRefKeeper<FakeAsset>(2);
        const shared = new FakeAsset();
        shared.addRef();                                                    // LifeProtoScene 自己借的那一份
        keeper.adopt('shared', shared);
        keeper.adopt('x', new FakeAsset());
        keeper.adopt('y', new FakeAsset());                                 // shared 被擠出
        assert.equals(1, shared.refCount, '城市地圖只還自己那份，場景那份還在');
        assert.isTrue(shared.isValid);
        keeper.discard(shared);                                             // 未採用的圖：有人持有時什麼都不做
        assert.isTrue(shared.isValid);
        assert.equals(1, shared.refCount);
    });

    suite.test('ArtRefKeeper 重複進出十次：持有數不增加', () => {
        const scene = new FakeAsset();
        scene.addRef();
        for (let round = 0; round < 10; round++) {
            const keeper = new ArtRefKeeper<FakeAsset>(2);
            keeper.adopt('paper', new FakeAsset(), true);
            keeper.adopt('scene', scene);
            keeper.adopt('other', new FakeAsset());
            keeper.releaseAll();
            assert.equals(1, scene.refCount, `第 ${round + 1} 輪後共用圖只剩場景自己的一份`);
        }
        assert.isTrue(scene.isValid);
    });

    return suite;
}
