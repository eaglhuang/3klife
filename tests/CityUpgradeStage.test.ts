/**
 * CityUpgradeStage.test.ts — 洛陽中升大播放器（v66 原型）：開關、時間軸、低幀率降級、跳過
 */
import { assert, TestSuite } from './TestRunner';
import { Node } from 'cc';
import { setCityPagesOnForTest } from '../assets/scripts/core/economy/CityPagesFlag';
import {
    CityUpgradeStage,
    LOW_FPS_FRAMES,
    LOW_FPS_THRESHOLD,
    LowFpsDegrader,
    segmentActive,
    segmentProgress,
    UPGRADE_SEGMENTS,
    UPGRADE_TOTAL_MS,
} from '../assets/scripts/ui/components/CityUpgradeStage';

// 執行期 cc 替身（register-cc-test-stub）沒有 addChild／destroy；這裡補最小實作，只給測試用
function patchStubNode(): void {
    const proto = Node.prototype as any;
    if (!proto.addChild) {
        proto.addChild = function (n: any) {
            n.parent = this;
            this.children.push(n);
        };
    }
    if (!proto.destroy) {
        proto.destroy = function () {
            if (this.parent) this.parent.children = this.parent.children.filter((c: any) => c !== this);
            this.parent = null;
            this.active = false;
            return true;
        };
    }
}

function makeHost(): Node {
    patchStubNode();
    return new Node('host');
}

export function createCityUpgradeStageSuite(): TestSuite {
    const suite = new TestSuite('CityUpgradeStage');

    suite.test('開關關（預設）：playUpgradeAnimation 直接 resolve，不建節點、不播', async () => {
        setCityPagesOnForTest(false);
        try {
            const stage = new CityUpgradeStage(makeHost());
            await stage.playUpgradeAnimation(2, 3);
            assert.isFalse(stage.isPlaying(), '開關關著不應進入播放');
        } finally {
            setCityPagesOnForTest(null);
        }
    });

    suite.test('時間軸：段數 20、總長 4500 毫秒（4.5 秒）、每段 start ≤ end、最大 end 等於總長', () => {
        assert.equals(20, UPGRADE_SEGMENTS.length, '段數');
        assert.equals(4500, UPGRADE_TOTAL_MS, '總長常數');
        let maxEnd = 0;
        for (const seg of UPGRADE_SEGMENTS) {
            assert.isTrue(seg.startMs <= seg.endMs, `段 ${seg.id} 起訖顛倒`);
            assert.isTrue(seg.endMs <= UPGRADE_TOTAL_MS, `段 ${seg.id} 超過總長`);
            maxEnd = Math.max(maxEnd, seg.endMs);
        }
        assert.equals(UPGRADE_TOTAL_MS, maxEnd, '最大 end 應為 4500');
    });

    suite.test('時間軸：段進度在段內 0..1，段外為 -1；easeOut 在中點大於 0.5', () => {
        const seg = UPGRADE_SEGMENTS.find((s) => s.id === 'new_wall_rise')!;
        assert.equals(-1, segmentProgress(seg, seg.startMs - 1), '段前');
        assert.equals(0, segmentProgress(seg, seg.startMs), '段起');
        assert.equals(1, segmentProgress(seg, seg.endMs), '段訖');
        assert.isTrue(segmentProgress(seg, (seg.startMs + seg.endMs) / 2) > 0.5, 'easeOut 中點應 > 0.5');
    });

    suite.test('低階降級：砍掉的段是人群、駱駝小舟、大樓船、煙火；保留光環、城牆、房子、印章', () => {
        const dropIds = UPGRADE_SEGMENTS.filter((s) => s.lowEnd === 'drop').map((s) => s.id).sort();
        assert.equals(['animal_boat', 'big_boat', 'crowd_fade', 'fireworks'].join(','), dropIds.join(','), '砍掉清單');
        const keep = (id: string): boolean => UPGRADE_SEGMENTS.find((s) => s.id === id)!.lowEnd === 'keep';
        assert.isTrue(keep('halo') && keep('new_wall_rise') && keep('house_grow') && keep('seal'), '保留清單');
        const fireworks = UPGRADE_SEGMENTS.find((s) => s.id === 'fireworks')!;
        assert.isTrue(segmentActive(fireworks, 4000, false), '未降級時煙火要播');
        assert.isFalse(segmentActive(fireworks, 4000, true), '降級後煙火不播');
    });

    suite.test('低幀率降級：連續慢幀達門檻才開；中間插一幀快就重算', () => {
        const d = new LowFpsDegrader();
        const slowDt = 1000 / (LOW_FPS_THRESHOLD - 5);
        const fastDt = 1000 / 60;
        for (let i = 0; i < LOW_FPS_FRAMES - 1; i++) d.sample(slowDt);
        assert.isFalse(d.degraded, '差一幀不該降級');
        d.sample(fastDt);
        for (let i = 0; i < LOW_FPS_FRAMES - 1; i++) d.sample(slowDt);
        assert.isFalse(d.degraded, '快幀打斷後要重算');
        d.sample(slowDt);
        assert.isTrue(d.degraded, '連續 LOW_FPS_FRAMES 幀慢就降級');
        d.sample(fastDt);
        assert.isTrue(d.degraded, '降級後本次播放內不回頭');
        d.reset();
        assert.isFalse(d.degraded, 'reset 後清除');
    });

    suite.test('跳過：開關開、播放中呼叫 skip 直接到完成，Promise resolve', async () => {
        setCityPagesOnForTest(true);
        try {
            const stage = new CityUpgradeStage(makeHost());
            const p = stage.playUpgradeAnimation(2, 3);
            assert.isTrue(stage.isPlaying(), '開關開應進入播放');
            stage.skip();
            await p;
            assert.isFalse(stage.isPlaying(), '跳過後不應還在播');
            assert.equals(UPGRADE_TOTAL_MS, stage.elapsed(), '跳過後時間到總長');
            stage.destroy();
        } finally {
            setCityPagesOnForTest(null);
        }
    });

    suite.test('播完：tick 推到總長後 Promise resolve；destroy 可重複呼叫', async () => {
        setCityPagesOnForTest(true);
        try {
            const stage = new CityUpgradeStage(makeHost());
            const p = stage.playUpgradeAnimation(3, 4);
            let t = 0;
            stage.tick(t);
            while (stage.isPlaying()) {
                t += 16;
                stage.tick(t);
            }
            await p;
            assert.isTrue(t >= UPGRADE_TOTAL_MS, '播完時間應 ≥ 總長');
            stage.destroy();
            stage.destroy();
        } finally {
            setCityPagesOnForTest(null);
        }
    });

    return suite;
}
