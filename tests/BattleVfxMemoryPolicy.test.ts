/**
 * 戰場記憶體釋放策略 headless 測試（PROG-2-12223）
 * - VfxAssetRefTracker：addRef／decRef 成對、同資產去重、close 後不再登記。
 * - chooseBuffGainSlot：BuffGainEffectPool 節點池上限。
 */
import { TestSuite, assert } from './TestRunner';
import { VfxAssetRefTracker } from '../assets/scripts/battle/shared/VfxAssetRefTracker';
import { chooseBuffGainSlot, BUFF_GAIN_MAX_SLOTS } from '../assets/scripts/battle/shared/BuffGainSlotPolicy';

class FakeAsset {
    refs = 0;
    addCalls = 0;
    decCalls = 0;
    lastAutoRelease: boolean | undefined;
    addRef(): void { this.refs += 1; this.addCalls += 1; }
    decRef(autoRelease?: boolean): this { this.refs -= 1; this.decCalls += 1; this.lastAutoRelease = autoRelease; return this; }
}

export function createVfxAssetRefTrackerSuite(): TestSuite {
    const suite = new TestSuite('VfxAssetRefTracker (戰場 VFX 引用配對 PROG-2-12223)');

    suite.test('acquire 會 addRef 一次，close 時 decRef(false) 一次', () => {
        const tracker = new VfxAssetRefTracker<FakeAsset>();
        const a = new FakeAsset();
        tracker.acquire(a);
        assert.equals(1, a.refs);
        assert.equals(1, tracker.heldCount);
        const released = tracker.close();
        assert.equals(1, released);
        assert.equals(0, a.refs);
        assert.equals(1, a.decCalls);
        assert.equals(false, a.lastAutoRelease);
    });

    suite.test('同一資產重複 acquire 只計一次（不會多 addRef）', () => {
        const tracker = new VfxAssetRefTracker<FakeAsset>();
        const a = new FakeAsset();
        tracker.acquire(a);
        tracker.acquire(a);
        tracker.acquire(a);
        assert.equals(1, a.addCalls);
        assert.equals(1, tracker.heldCount);
        tracker.close();
        assert.equals(1, a.decCalls);
        assert.equals(0, a.refs);
    });

    suite.test('多個資產各自配對，close 後計數全部歸零', () => {
        const tracker = new VfxAssetRefTracker<FakeAsset>();
        const assets = [new FakeAsset(), new FakeAsset(), new FakeAsset()];
        assets.forEach((x) => tracker.acquire(x));
        assert.equals(3, tracker.close());
        assets.forEach((x) => assert.equals(0, x.refs));
    });

    suite.test('close 之後的 acquire 不計數（非同步載入晚到不洩漏）', () => {
        const tracker = new VfxAssetRefTracker<FakeAsset>();
        tracker.close();
        const late = new FakeAsset();
        const returned = tracker.acquire(late);
        assert.equals(late, returned);
        assert.equals(0, late.addCalls);
        assert.equals(0, tracker.heldCount);
    });

    suite.test('close 可重複呼叫且第二次不會再 decRef', () => {
        const tracker = new VfxAssetRefTracker<FakeAsset>();
        const a = new FakeAsset();
        tracker.acquire(a);
        tracker.close();
        assert.equals(0, tracker.close());
        assert.equals(1, a.decCalls);
    });

    return suite;
}

export function createBuffGainSlotPolicySuite(): TestSuite {
    const suite = new TestSuite('BuffGainSlotPolicy (獲得 buff 節點池上限 PROG-2-12223)');

    suite.test('有閒置槽時重用第一個閒置槽', () => {
        const slots = [{ active: true }, { active: false }, { active: false }];
        const choice = chooseBuffGainSlot(slots);
        assert.equals('reuse', choice.kind);
        if (choice.kind === 'reuse') assert.equals(1, choice.index);
    });

    suite.test('全忙且未達上限時新建', () => {
        const slots = [{ active: true }, { active: true }];
        assert.equals('grow', chooseBuffGainSlot(slots, 4).kind);
    });

    suite.test('全忙且達上限時丟棄，節點數不再增加', () => {
        const slots = Array.from({ length: BUFF_GAIN_MAX_SLOTS }, () => ({ active: true }));
        assert.equals('drop', chooseBuffGainSlot(slots).kind);
    });

    suite.test('模擬大量重疊播放，節點數不超過上限', () => {
        const slots: Array<{ active: boolean }> = [];
        for (let i = 0; i < 200; i++) {
            const choice = chooseBuffGainSlot(slots);
            if (choice.kind === 'grow') slots.push({ active: true });
            else if (choice.kind === 'reuse') slots[choice.index].active = true;
        }
        assert.equals(true, slots.length <= BUFF_GAIN_MAX_SLOTS);
    });

    return suite;
}
