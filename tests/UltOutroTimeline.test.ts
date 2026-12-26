/**
 * UltOutroTimeline.test.ts — 奧義特寫收尾與落地震波的時間軸（1226-d）
 */
import { assert, TestSuite } from './TestRunner';
import { BLADE_SECONDS, LANDING_SECONDS, LANDING_TEX_SIZE, TITLE_FADE_SECONDS, buildLandingPixels, landingPieces, sampleLanding, sampleOutro } from '../assets/scripts/ui/core/UltOutroTimeline';

export function createUltOutroTimelineSuite(): TestSuite {
    const suite = new TestSuite('UltOutroTimeline');

    suite.test('刀光 0.12 秒內收掉，不停在畫面上', () => {
        assert.isTrue(sampleOutro(0.04, 0.3, false).bladeAlpha > 0.9);
        assert.equals(0, sampleOutro(BLADE_SECONDS, 0.3, false).bladeAlpha);
        assert.equals(0, sampleOutro(0.29, 0.3, false).bladeAlpha);
    });

    suite.test('招名淡完，立繪才開始衝出；收尾結束時立繪已不見', () => {
        const s = sampleOutro(TITLE_FADE_SECONDS, 0.3, false);
        assert.equals(0, s.titleAlpha);
        assert.equals(0, s.dash);
        const end = sampleOutro(0.3, 0.3, false);
        assert.equals(0, end.heroAlpha);
        assert.isTrue(end.dash > 0.8);
    });

    suite.test('重播把收尾壓短時，各段等比縮，一樣播得完', () => {
        const end = sampleOutro(0.15, 0.15, false);
        assert.equals(0, end.heroAlpha);
        assert.equals(0, end.bladeAlpha);
        assert.equals(0, end.titleAlpha);
    });

    suite.test('減少動態：不衝出、沒有刀光、不飛石', () => {
        for (const t of [0, 0.05, 0.15, 0.3]) {
            const s = sampleOutro(t, 0.3, true);
            assert.equals(0, s.dash);
            assert.equals(0, s.bladeAlpha);
            const l = sampleLanding(t, true);
            assert.equals(0, l.rockAlpha);
            assert.equals(0, l.dustAlpha);
            assert.equals(0, l.core);
            assert.equals(0, l.scorch);
            assert.equals(1, l.ring);
        }
    });

    suite.test('落地播完全部歸零，不會留東西在戰場上', () => {
        const end = sampleLanding(LANDING_SECONDS, false);
        for (const a of [end.core, end.scorch, end.ringAlpha, end.dustAlpha, end.rockAlpha]) assert.equals(0, a);
    });

    suite.test('貼圖：塵團與碎石四角全透明；塵石散開不擠在一起', () => {
        for (const kind of ['dust', 'ring', 'rock'] as const) {
            const px = buildLandingPixels(kind);
            assert.equals(LANDING_TEX_SIZE * LANDING_TEX_SIZE * 4, px.length);
            assert.isTrue(px[3] < 8, `${kind} 角落應透明`);
            assert.isTrue(px.some((v, i) => i % 4 === 3 && v > 150), `${kind} 看不見`);
        }
        const angles = landingPieces(12, 0.1).map((p) => p.angle).sort((a, b) => a - b);
        for (let i = 1; i < angles.length; i++) assert.isTrue(angles[i] - angles[i - 1] > 0.1);
    });

    return suite;
}
