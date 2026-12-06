// PROG-2-10926：部隊踏入 buff 格的格面回饋（光環、粒子、倍數跳動）時間軸與設定檔契約（headless，run-cli suite）
import { REDUCE_MOTION_KEY, parseReduceMotion } from '../assets/scripts/core/systems/BattleSettingsView';
import {
  stepFxBumpScale,
  stepFxParticleAt,
  stepFxRing,
  stepFxToneOf,
  type StepFxParticle,
} from '../assets/scripts/battle/shared/TileBuffStepFxMath';
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';

const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/resources/data/tile-buff-step-fx.json'), 'utf8'));
const HEX = /^#[0-9A-Fa-f]{6}$/;

export function createTileBuffStepFxSuite(): TestSuite {
    const suite = new TestSuite('TileBuffStepFx');

    suite.test('光環：起點是起始半徑且不透明，終點是結束半徑且全透明，半徑單調變大', () => {
        const a = stepFxRing(0, 14, 60);
        const b = stepFxRing(1, 14, 60);
        assert.equals(14, a.radius);
        assert.equals(1, a.alpha);
        assert.equals(60, b.radius);
        assert.equals(0, b.alpha);
        let prev = -Infinity;
        for (let i = 0; i <= 10; i++) {
            const r = stepFxRing(i / 10, 14, 60).radius;
            assert.isTrue(r >= prev, `第 ${i} 步半徑倒退`);
            prev = r;
        }
    });

    suite.test('光環：超出 0～1 的進度夾住，不會飛出範圍或透明度變負數', () => {
        const over = stepFxRing(3, 14, 60);
        const under = stepFxRing(-2, 14, 60);
        assert.equals(60, over.radius);
        assert.equals(0, over.alpha);
        assert.equals(14, under.radius);
        assert.equals(1, under.alpha);
    });

    suite.test('倍數跳動：一開始與結束都是 1 倍，中段到峰值，超過時長後恢復 1', () => {
        assert.equals(1, stepFxBumpScale(0, 1.5, 0.3));
        const mid = stepFxBumpScale(0.15, 1.5, 0.3);
        assert.isTrue(Math.abs(mid - 1.5) < 1e-9, `峰值應為 1.5，實得 ${mid}`);
        assert.equals(1, stepFxBumpScale(0.3, 1.5, 0.3));
        assert.equals(1, stepFxBumpScale(1, 1.5, 0.3));
        assert.equals(1, stepFxBumpScale(-0.1, 1.5, 0.3));
    });

    suite.test('倍數跳動：時長為 0 或負數時不出錯，直接是 1 倍', () => {
        assert.equals(1, stepFxBumpScale(0.1, 1.5, 0));
        assert.equals(1, stepFxBumpScale(0.1, 1.5, -1));
        assert.equals(1, stepFxBumpScale(0.1, 1.5, NaN));
    });

    suite.test('粒子：數量由設定決定，每顆角度不同（彼此不重疊）', () => {
        const opts = { speedPx: 100, gravityPx: 0, radiusPx: 3 };
        const out: StepFxParticle = { x: 0, y: 0, alpha: 0, radius: 0 };
        const seen = new Set<string>();
        for (let i = 0; i < 10; i++) {
            stepFxParticleAt(i, 10, 0.5, opts, 42, out);
            seen.add(`${out.x.toFixed(3)},${out.y.toFixed(3)}`);
        }
        assert.equals(10, seen.size);
    });

    suite.test('粒子：起手在踏入點、透明度由 1 降到 0，飛得越久越遠、越小', () => {
        const opts = { speedPx: 100, gravityPx: 60, radiusPx: 3 };
        const out: StepFxParticle = { x: 0, y: 0, alpha: 0, radius: 0 };
        stepFxParticleAt(2, 8, 0, opts, 7, out);
        assert.isTrue(Math.abs(out.x) < 1e-9 && Math.abs(out.y) < 1e-9, '起手應在原點');
        assert.equals(1, out.alpha);
        const r0 = out.radius;
        stepFxParticleAt(2, 8, 1, opts, 7, out);
        assert.equals(0, out.alpha);
        assert.isTrue(out.radius < r0, '壽命末段粒子應縮小');
        const flat = { speedPx: 100, gravityPx: 0, radiusPx: 3 };
        const near = stepFxParticleAt(2, 8, 0.2, flat, 7, { x: 0, y: 0, alpha: 0, radius: 0 });
        const far = stepFxParticleAt(2, 8, 0.8, flat, 7, { x: 0, y: 0, alpha: 0, radius: 0 });
        assert.isTrue(Math.hypot(far.x, far.y) > Math.hypot(near.x, near.y), '離開原點的距離應隨時間增加');
    });

    suite.test('粒子：同種子結果一致（可重播）；不同種子方向有別（不是每次都同一個扇形）', () => {
        const opts = { speedPx: 100, gravityPx: 0, radiusPx: 3 };
        const a = stepFxParticleAt(1, 10, 0.5, opts, 5, { x: 0, y: 0, alpha: 0, radius: 0 });
        const b = stepFxParticleAt(1, 10, 0.5, opts, 5, { x: 0, y: 0, alpha: 0, radius: 0 });
        assert.equals(a.x, b.x);
        assert.equals(a.y, b.y);
        const c = stepFxParticleAt(1, 10, 0.5, opts, 6, { x: 0, y: 0, alpha: 0, radius: 0 });
        assert.isTrue(Math.abs(a.x - c.x) > 1e-6 || Math.abs(a.y - c.y) > 1e-6, '不同種子應有不同方向');
    });

    suite.test('減少動態：只有明確存成 1 或 true 才開啟；缺值、空字串或亂寫一律關閉', () => {
        assert.equals('3klife.reduceMotion', REDUCE_MOTION_KEY);
        assert.isTrue(parseReduceMotion('1'));
        assert.isTrue(parseReduceMotion('true'));
        assert.isFalse(parseReduceMotion(null));
        assert.isFalse(parseReduceMotion(undefined));
        assert.isFalse(parseReduceMotion(''));
        assert.isFalse(parseReduceMotion('0'));
        assert.isFalse(parseReduceMotion('yes'));
    });

    suite.test('顏色組：減益走 loss、增益走 gain', () => {
        assert.equals('loss', stepFxToneOf(true));
        assert.equals('gain', stepFxToneOf(false));
    });

    suite.test('設定檔契約：時長、池大小、倍數跳動合理，粒子壽命不超過整段時長', () => {
        assert.isTrue(cfg.durationSec > 0 && cfg.durationSec <= 2, '時長應介於 0～2 秒');
        assert.isTrue(cfg.poolMax >= 1 && cfg.poolMax <= 6, '池大小 1～6（手機記憶體優先）');
        assert.isTrue(cfg.bump.scale > 1 && cfg.bump.scale <= 2, '跳動峰值應大於 1 且不過頭');
        assert.isTrue(cfg.bump.sec > 0 && cfg.bump.sec <= cfg.durationSec, '跳動時長不超過整段');
        assert.isTrue(cfg.particles.lifeSec > 0 && cfg.particles.lifeSec <= cfg.durationSec, '粒子壽命不超過整段');
        assert.isTrue(cfg.particles.count >= 4 && cfg.particles.count <= 24, '粒子數 4～24');
        assert.isTrue(cfg.ring.endRadius > cfg.ring.startRadius, '光環要往外擴');
        assert.isTrue(cfg.ring.ry > 0 && cfg.ring.ry <= 1, '橢圓扁度 0～1（貼地）');
    });

    suite.test('設定檔契約：增益與減益都有合法色碼，且兩組顏色不同', () => {
        for (const tone of ['gain', 'loss']) {
            for (const key of ['ring', 'particle', 'text']) {
                assert.isTrue(HEX.test(cfg[tone][key]), `${tone}.${key} 應為 #RRGGBB，實得 ${cfg[tone][key]}`);
            }
        }
        assert.isTrue(cfg.gain.particle !== cfg.loss.particle, '增益與減益粒子要分得出來');
        assert.isTrue(cfg.gain.ring !== cfg.loss.ring, '增益與減益光環要分得出來');
    });

    return suite;
}
