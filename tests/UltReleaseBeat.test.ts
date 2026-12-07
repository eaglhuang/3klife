/**
 * UltReleaseBeat.test.ts — 奧義 cut-in 出手頓幀（vfx-ux-backlog-1207 第 2 項）
 *
 * 1. 參數：預設頓幀 0.1 秒、夾在 min～max；JSON 亂填時退回預設；實際 battle-juice.json 可解析且與預設一致。
 * 2. 開關：鏡頭震動關閉 → 不震但頓幀仍可；頓幀關閉 → 不頓但震動仍可；cast 總開關關閉 → 全部不做。
 * 3. 時序：傷害開始＝cut-in 結束＋頓幀秒數；邏輯結算時刻不因頓幀延後（頓幀不影響結算時間）。
 * 4. 白閃透明度曲線：起點 0、第一段拉到峰值、結束歸零、輸入超界會夾住。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { DEFAULT_BATTLE_JUICE, parseBattleJuice, type BattleJuiceConfig } from '../assets/scripts/battle/shared/BattleJuice';
import { clampSec, planUltReleaseBeat, ultFlashAlphaAt, ultReleaseTimeline } from '../assets/scripts/battle/shared/UltReleaseBeat';

const near = (a: number, b: number, eps = 1e-9): boolean => Math.abs(a - b) <= eps;
const clone = (): BattleJuiceConfig => JSON.parse(JSON.stringify(DEFAULT_BATTLE_JUICE)) as BattleJuiceConfig;

export function createUltReleaseBeatSuite(): TestSuite {
    const suite = new TestSuite('UltReleaseBeat (奧義出手頓幀)');

    suite.test('預設頓幀 0.1 秒，落在 80～120 毫秒之間，並帶微震與白閃', () => {
        const beat = planUltReleaseBeat(clone());
        assert.isTrue(near(beat.hitStopSec, 0.1), `${beat.hitStopSec}`);
        assert.isTrue(beat.hitStopSec >= 0.08 && beat.hitStopSec <= 0.12);
        assert.isTrue(beat.shake === 'light', `${beat.shake}`);
        assert.isTrue(beat.flashSec > 0 && beat.flashAlpha > 0 && beat.flashAlpha <= 1);
    });

    suite.test('減少動態：不震動、白閃峰值降到 0.4 倍、頓幀保留；峰值不超過 0.5', () => {
        const normal = planUltReleaseBeat(clone());
        const rm = planUltReleaseBeat(clone(), true);
        assert.isTrue(normal.flashAlpha <= 0.5, `${normal.flashAlpha}`);
        assert.isTrue(rm.shake === null && near(rm.hitStopSec, normal.hitStopSec));
        assert.isTrue(near(rm.flashAlpha, normal.flashAlpha * 0.4), `${rm.flashAlpha}`);
    });

    suite.test('頓幀秒數夾在 min～max：超出範圍時收回區間內', () => {
        const cfg = clone();
        cfg.cast.ultRelease.hitStopSec = 0.5;
        assert.isTrue(near(planUltReleaseBeat(cfg).hitStopSec, cfg.cast.ultRelease.maxHitStopSec));
        cfg.cast.ultRelease.hitStopSec = 0.001;
        assert.isTrue(near(planUltReleaseBeat(cfg).hitStopSec, cfg.cast.ultRelease.minHitStopSec));
        assert.isTrue(near(clampSec(Number.NaN, 0.08, 0.12), 0.08));
    });

    suite.test('鏡頭震動偏好關閉：不震，但頓幀與白閃照常', () => {
        const cfg = clone();
        cfg.cameraShake.enabled = false;
        const beat = planUltReleaseBeat(cfg);
        assert.isTrue(beat.shake === null);
        assert.isTrue(beat.hitStopSec > 0, '頓幀仍可');
        assert.isTrue(beat.flashSec > 0, '白閃仍可');
    });

    suite.test('頓幀偏好關閉：不頓，但震動照常；白閃跟著頓幀一起關', () => {
        const cfg = clone();
        cfg.hitStop.enabled = false;
        const beat = planUltReleaseBeat(cfg);
        assert.isTrue(beat.hitStopSec === 0);
        assert.isTrue(beat.shake === 'light', '震動不受頓幀開關影響');
        assert.isTrue(beat.flashSec === 0 && beat.flashAlpha === 0);
    });

    suite.test('奧義特效總開關關閉：什麼都不做', () => {
        const cfg = clone();
        cfg.cast.enabled = false;
        const beat = planUltReleaseBeat(cfg);
        assert.isTrue(beat.hitStopSec === 0 && beat.shake === null && beat.flashSec === 0 && beat.flashAlpha === 0);
    });

    suite.test('時序：傷害在頓幀結束後才開始，邏輯結算時刻不因頓幀延後', () => {
        const beat = planUltReleaseBeat(clone());
        const tl = ultReleaseTimeline(12.5, beat);
        assert.isTrue(near(tl.damageAtSec, 12.5 + beat.hitStopSec), `${tl.damageAtSec}`);
        assert.isTrue(tl.settleAtSec === 12.5, '結算時刻不加頓幀秒數');
        const off = ultReleaseTimeline(12.5, { hitStopSec: 0, shake: null, flashSec: 0, flashAlpha: 0 });
        assert.isTrue(off.damageAtSec === off.settleAtSec, '沒有頓幀時傷害與結算同一刻');
    });

    suite.test('白閃曲線：起點為 0、峰值在前段、結束歸零，超界輸入會夾住', () => {
        assert.isTrue(near(ultFlashAlphaAt(0, 0.85), 0));
        assert.isTrue(near(ultFlashAlphaAt(0.15, 0.85), 0.85));
        assert.isTrue(ultFlashAlphaAt(0.5, 0.85) < 0.85 && ultFlashAlphaAt(0.5, 0.85) > 0);
        assert.isTrue(near(ultFlashAlphaAt(1, 0.85), 0));
        assert.isTrue(near(ultFlashAlphaAt(-3, 0.85), 0));
        assert.isTrue(near(ultFlashAlphaAt(9, 0.85), 0));
    });

    suite.test('解析：亂填的頓幀欄位退回預設；min 大於 max 時 max 不會小於 min', () => {
        const d = DEFAULT_BATTLE_JUICE.cast.ultRelease;
        const bad = parseBattleJuice({ cast: { ultRelease: { hitStopSec: 'x', minHitStopSec: 0.2, maxHitStopSec: 0.05, shake: 'bad', flashAlpha: 5 } } }).cast.ultRelease;
        assert.isTrue(near(bad.hitStopSec, d.hitStopSec));
        assert.isTrue(bad.maxHitStopSec >= bad.minHitStopSec);
        assert.isTrue(bad.shake === d.shake, '震動等級不合法退回預設');
        assert.isTrue(bad.flashAlpha === d.flashAlpha, '超界透明度退回預設');
    });

    suite.test('實際 battle-juice.json 的 cast.ultRelease 可解析且與預設一致', () => {
        const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets/resources/data/battle-juice.json'), 'utf8')) as unknown;
        const parsed = parseBattleJuice(raw).cast.ultRelease;
        const d = DEFAULT_BATTLE_JUICE.cast.ultRelease;
        assert.isTrue(near(parsed.hitStopSec, d.hitStopSec) && near(parsed.minHitStopSec, d.minHitStopSec) && near(parsed.maxHitStopSec, d.maxHitStopSec));
        assert.isTrue(parsed.shake === d.shake && near(parsed.flashSec, d.flashSec) && near(parsed.flashAlpha, d.flashAlpha));
    });

    return suite;
}
