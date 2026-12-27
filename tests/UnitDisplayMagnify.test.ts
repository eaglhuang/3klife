import { strict as assert } from 'assert';
import { PORTRAIT_UNIT_DISPLAY_MAGNIFY, unitDisplayMagnifyFor } from '../assets/scripts/battle/shared/UnitDisplayMagnify';
import { UnitPresentationCore, type ActionClip, type UnitAction } from '../assets/scripts/battle/shared/UnitPresentationCore';
import { troopSpineConfig } from '../assets/scripts/battle/shared/UnitPresentationConfig';
import { TestSuite } from './TestRunner';

/** 直拿放大 1.25、橫拿與非戰場為 1；步行速度只看 UnitPresentationConfig，顯示倍率不進來。 */
export function createUnitDisplayMagnifySuite(): TestSuite {
    const suite = new TestSuite('UnitDisplayMagnify');
    suite.test('顯示放大：直拿 1.25，橫拿／非戰場為 1', () => {
        assert.equal(PORTRAIT_UNIT_DISPLAY_MAGNIFY, 1.25);
        assert.equal(unitDisplayMagnifyFor('portrait'), 1.25);
        assert.equal(unitDisplayMagnifyFor('landscape'), 1);
        assert.equal(unitDisplayMagnifyFor(null), 1);
        assert.equal(unitDisplayMagnifyFor(undefined), 1);
    });
    suite.test('顯示放大不改步行速度：displayScale 與 walkGroundSpeed 維持原值，走路位移與改前相同', () => {
        const cfg = troopSpineConfig('pikeman');
        // 改前的值（0.18 與 100）；放大倍率不得回寫進設定
        assert.equal(cfg.displayScale, 0.18);
        assert.equal(cfg.walkGroundSpeed, 100);
        const clip = (name: string, loop: boolean, duration: number): ActionClip => ({ name, loop, duration });
        const clips: Record<UnitAction, ActionClip> = {
          idle: clip('idle', true, 2), move: clip('walk', true, 1.2),
          attack: clip('attack', false, 1), hit: clip('hit', false, 0.5),
          dodge: clip('dodge', false, 0.5), fall: clip('fall', false, 1),
          retreat: clip('walk', true, 1.2),
        };
        const run = (): number[] => {
          const core = new UnitPresentationCore({ clips, walkGroundSpeed: cfg.walkGroundSpeed, displayScale: cfg.displayScale, speedMultiplier: cfg.speedMultiplier }, { x: 0, y: 0 });
          core.moveTo({ x: 500, y: 0 });
          const xs: number[] = [];
          for (let i = 0; i < 20; i++) xs.push(core.step(1 / 30).foot.x);
          return xs;
        };
        const before = run();
        // 模擬直拿：只算放大倍率，不改設定
        unitDisplayMagnifyFor('portrait');
        const after = run();
        assert.deepEqual(after, before);
        // 位移公式與改前相同：每秒 = walkGroundSpeed * displayScale * speedMultiplier
        const perStep = cfg.walkGroundSpeed * cfg.displayScale * cfg.speedMultiplier / 30;
        assert.ok(Math.abs(before[0] - perStep) < 1e-9, `first step ${before[0]} vs ${perStep}`);
    });
    return suite;
}
