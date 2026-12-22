/**
 * AttackerCueScale — 攻擊者閃光連續出手時 scale 不得逐次放大（PROG-2-12497 後續）
 *
 * 1. 單次閃光：放大到 1.12 倍後回到原值。
 * 2. 連續出手（間隔 < 0.19 秒）：結束後必須回到原值，中途不得超過 1.12 倍。
 * 3. 間隔足夠的出手：每次都回到原值（不影響既有行為）。
 *
 * 引擎模型：測試環境沒有 Cocos tween，這裡以 1 毫秒為單位模擬「同節點多段 tween 同時寫入、後啟動者後寫」。
 * 關鍵時間與倍率取自 AttackerCueScale.ts（即 UnitRenderer 實際使用的常數與計算）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import {
    ATTACKER_CUE_DOWN_SEC, ATTACKER_CUE_PEAK_RATIO, ATTACKER_CUE_TOTAL_SEC, ATTACKER_CUE_UP_SEC,
    AttackerCueScaler,
} from '../assets/scripts/battle/shared/AttackerCueScale';

const UP_MS = Math.round(ATTACKER_CUE_UP_SEC * 1000);
const DOWN_MS = Math.round(ATTACKER_CUE_DOWN_SEC * 1000);
const TOTAL_MS = UP_MS + DOWN_MS;
const EPS = 1e-6;

interface Playing { t0: number; from: number; peak: number; base: number; token: number; }

/** 模擬一個攻擊者節點（只看 x 軸，x、y 同步變化）在一連串出手下的 scale 軌跡。 */
function simulate(hitsMs: number[], endMs: number): { final: number; max: number } {
    const scaler = new AttackerCueScaler();
    const key = {};
    let node = 1;
    let max = 1;
    let playing: Playing[] = [];
    for (let t = 0; t <= endMs; t++) {
        for (const hit of hitsMs) {
            if (hit !== t) continue;
            const start = scaler.begin(key, { x: node, y: node, z: 1 });
            if (start.stopPrevious) {
                playing = [];
                node = start.base.x;
            }
            playing.push({ t0: t, from: node, peak: start.peak.x, base: start.base.x, token: start.token });
        }
        for (const p of playing) {
            const e = t - p.t0;
            if (e < UP_MS) node = p.from + (p.peak - p.from) * (e / UP_MS);
            else if (e < TOTAL_MS) node = p.peak + (p.base - p.peak) * ((e - UP_MS) / DOWN_MS);
            else node = p.base;
        }
        playing = playing.filter((p) => {
            if (t - p.t0 < TOTAL_MS) return true;
            scaler.end(key, p.token);
            return false;
        });
        max = Math.max(max, node);
    }
    return { final: node, max };
}

export function createAttackerCueScaleSuite(): TestSuite {
    const suite = new TestSuite('AttackerCueScale（攻擊者閃光縮放）');

    suite.test('閃光常數：0.07 秒放大到 1.12 倍、0.12 秒回落，合計 190 毫秒', () => {
        assert.equals(190, TOTAL_MS, '閃光總長應為 0.19 秒');
        assert.equals(1.12, ATTACKER_CUE_PEAK_RATIO);
    });

    suite.test('單次閃光：中途最高 1.12 倍，結束回到原值 1', () => {
        const r = simulate([0], 500);
        assert.inRange(r.max, 1 + 0.12 - EPS, 1 + 0.12 + EPS, '最高值應為 1.12');
        assert.inRange(r.final, 1 - EPS, 1 + EPS, '結束應回到原值');
    });

    suite.test('連續受擊（間隔 100 毫秒，共 5 次）：結束後回到原值 1，不逐次放大', () => {
        const r = simulate([0, 100, 200, 300, 400], 1000);
        assert.inRange(r.final, 1 - EPS, 1 + EPS, `結束時 scale 應為 1，實際 ${r.final.toFixed(4)}`);
    });

    suite.test('連續受擊期間 scale 不得超過 1.12 倍', () => {
        const r = simulate([0, 100, 200, 300, 400], 1000);
        assert.inRange(r.max, 1 - EPS, 1 + 0.12 + EPS, `最高值應 ≤ 1.12，實際 ${r.max.toFixed(4)}`);
    });

    suite.test('UnitRenderer.playAttackerCue 接上同一套計算：先停舊閃光、基準來自 scaler，且不停同節點其他 tween', () => {
        const src = fs.readFileSync(path.resolve(__dirname, '../assets/scripts/battle/views/UnitRenderer.ts'), 'utf8');
        const m = /private playAttackerCue\(/.exec(src);
        assert.isTrue(!!m, '找不到 playAttackerCue');
        const body = src.slice(m!.index, src.indexOf('\n  }\n', m!.index));
        assert.contains(body, 'this.attackCueScaler.begin(vis');
        assert.contains(body, 'this.attackCueTweens.get(vis)?.stop()');
        assert.notContains(body, 'Tween.stopAllByTarget(vis)');
    });

    suite.test('間隔足夠（每次 500 毫秒）：每次閃光結束都回到原值', () => {
        const r = simulate([0, 500, 1000, 1500], 2000);
        assert.inRange(r.final, 1 - EPS, 1 + EPS, '結束應回到原值');
        assert.inRange(r.max, 1 - EPS, 1 + 0.12 + EPS, '最高值應 ≤ 1.12');
    });

    return suite;
}
