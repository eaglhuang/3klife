/**
 * SceneTint.test.ts — background and panel tint model (draft, pure logic).
 *
 * Covers: summing and clamping, excluded noble-style pages, the 0.6 s transition,
 * fixed-hash weather derivation (never snow from the battle table), slot-to-period mapping,
 * and the multiply/overlay and 4x4 matrix forms.
 */
import { assert, TestSuite } from './TestRunner';
import {
    SCENE_TINT,
    applyTintMatrix,
    clampTintParams,
    deriveTintWeather,
    lerpTintParams,
    periodOfLifeSlot,
    resolveTintParams,
    sampleTintTransition,
    startTintTransition,
    sumTintParams,
    tintAppliesTo,
    toTintMatrix,
    toTintRender,
    type TintParams,
    type TintProvince,
    type TintWeather,
} from '../assets/scripts/core/systems/SceneTint';

const NEUTRAL: TintParams = { temp: 0, value: 0, sat: 0, tint: [0, 0, 0], strength: 0 };
const PROVINCES: readonly TintProvince[] = ['sili', 'yu', 'yan', 'xu', 'qing', 'ji', 'you', 'bing', 'liang', 'jing', 'yang', 'yi', 'jiao'];
const WEATHERS: readonly TintWeather[] = ['clear', 'cloudy', 'rain', 'snow', 'fog'];

function near(expected: number, actual: number, msg: string): void {
    assert.isTrue(Math.abs(expected - actual) < 1e-9, `${msg}: expected ${expected}, got ${actual}`);
}

export function createSceneTintSuite(): TestSuite {
    const suite = new TestSuite('SceneTint (背景色溫草案)');

    suite.test('sumTintParams adds each field and channel', () => {
        const a: TintParams = { temp: 0.1, value: -0.2, sat: 0.05, tint: [10, 20, 30], strength: 0.1 };
        const b: TintParams = { temp: 0.05, value: -0.1, sat: 0.02, tint: [1, 2, 3], strength: 0.05 };
        const s = sumTintParams([a, b]);
        near(0.15, s.temp, 'temp');
        near(-0.3, s.value, 'value');
        near(0.07, s.sat, 'sat');
        near(11, s.tint[0], 'tint r');
        near(33, s.tint[2], 'tint b');
        near(0.15, s.strength, 'strength');
    });

    suite.test('clampTintParams pins every field to its limits', () => {
        const hot: TintParams = { temp: 9, value: -9, sat: 9, tint: [999, -999, 0], strength: 9 };
        const c = clampTintParams(hot, SCENE_TINT.limits);
        near(SCENE_TINT.limits.temp.max, c.temp, 'temp max');
        near(SCENE_TINT.limits.value.min, c.value, 'value min');
        near(SCENE_TINT.limits.sat.max, c.sat, 'sat max');
        near(SCENE_TINT.limits.tint.max, c.tint[0], 'tint max');
        near(SCENE_TINT.limits.tint.min, c.tint[1], 'tint min');
        near(SCENE_TINT.limits.strength.max, c.strength, 'strength max');
    });

    suite.test('resolve stacks the four parts and stays inside limits', () => {
        const p = resolveTintParams({ period: 'lateNight', province: 'liang', season: 'winter', weather: 'fog' });
        assert.isTrue(p.value >= SCENE_TINT.limits.value.min, 'value floor');
        assert.isTrue(p.strength <= SCENE_TINT.limits.strength.max, 'strength cap');
        assert.isTrue(p.temp >= SCENE_TINT.limits.temp.min && p.temp <= SCENE_TINT.limits.temp.max, 'temp range');
        const neutralCity = resolveTintParams({ period: 'noon', province: 'sili', season: 'summer', weather: 'clear' });
        const raw = sumTintParams([SCENE_TINT.period.noon, SCENE_TINT.province.sili, SCENE_TINT.season.summer, SCENE_TINT.weather.clear]);
        near(raw.sat, neutralCity.sat, 'sat sums without clamp when in range');
    });

    suite.test('every province in the data has an entry and a 州 name', () => {
        for (const id of PROVINCES) {
            assert.isTrue(SCENE_TINT.province[id].name !== undefined, `name for ${id}`);
        }
        near(0, SCENE_TINT.province.sili.temp, 'sili is the neutral reference');
        assert.isTrue(SCENE_TINT.province.liang.temp < 0, 'liang is cool');
        assert.isTrue(SCENE_TINT.province.jiao.temp > 0, 'jiao is hot');
    });

    suite.test('period mapping covers slots 1..7 and clamps out-of-range', () => {
        const expected = ['dawn', 'morning', 'noon', 'noon', 'dusk', 'night', 'lateNight'];
        for (let slot = 1; slot <= 7; slot++) {
            assert.equals(expected[slot - 1], periodOfLifeSlot(slot), `slot ${slot}`);
        }
        assert.equals('dawn', periodOfLifeSlot(0), 'slot 0 clamps to first');
        assert.equals('lateNight', periodOfLifeSlot(99), 'large slot clamps to last');
    });

    suite.test('noble-style pages never use the tint', () => {
        assert.isTrue(tintAppliesTo('sceneBackground'), 'scene background');
        assert.isTrue(tintAppliesTo('panelBackground'), 'panel background');
        assert.isFalse(tintAppliesTo('generalDetail'), 'general detail');
        assert.isFalse(tintAppliesTo('shop'), 'shop');
        assert.isFalse(tintAppliesTo('gacha'), 'gacha');
        assert.isFalse(tintAppliesTo('codex'), 'codex');
    });

    suite.test('transition is linear over 0.6 s and lands on the target', () => {
        assert.equals(0.6, SCENE_TINT.transitionSec, 'data transition length');
        const from: TintParams = { ...NEUTRAL, temp: 0 };
        const to: TintParams = { ...NEUTRAL, temp: 0.4 };
        const st = startTintTransition(from, to, 10);
        const mid = sampleTintTransition(st, 10.3);
        near(0.2, mid.params.temp, 'half way');
        assert.isFalse(mid.done, 'not done at 0.3 s');
        const end = sampleTintTransition(st, 10.6);
        near(0.4, end.params.temp, 'end value');
        assert.isTrue(end.done, 'done at 0.6 s');
        const late = sampleTintTransition(st, 99);
        near(0.4, late.params.temp, 'stays at target');
        const at0 = sampleTintTransition(st, 9);
        near(0, at0.params.temp, 'before start is the source');
    });

    suite.test('lerpTintParams clamps t to 0..1', () => {
        const a: TintParams = { ...NEUTRAL, sat: 0 };
        const b: TintParams = { ...NEUTRAL, sat: 1 };
        near(0, lerpTintParams(a, b, -5).sat, 'below 0');
        near(1, lerpTintParams(a, b, 5).sat, 'above 1');
    });

    suite.test('weather derivation is a fixed hash of province, season and date', () => {
        const first = deriveTintWeather({ province: 'yu', seasonIndex: 2, dateKey: '2026-07-01' });
        const again = deriveTintWeather({ province: 'yu', seasonIndex: 2, dateKey: '2026-07-01' });
        assert.equals(first, again, 'same key gives same weather');
        assert.isTrue(WEATHERS.some((w) => w === first), 'result is a known tint weather');
    });

    suite.test('weather derivation never yields snow from the battle table, and unknown season is clear', () => {
        const seen = new Set<TintWeather>();
        for (let day = 1; day <= 60; day++) {
            const dateKey = `2026-01-${String(day).padStart(2, '0')}`;
            for (const province of PROVINCES) {
                for (let season = 1; season <= 4; season++) {
                    seen.add(deriveTintWeather({ province, seasonIndex: season, dateKey }));
                }
            }
        }
        assert.isFalse(seen.has('snow'), 'snow is not in the battle season table');
        assert.isTrue(seen.has('clear'), 'clear appears');
        assert.isTrue(seen.has('rain'), 'rain appears');
        assert.equals('clear', deriveTintWeather({ province: 'yu', seasonIndex: 9, dateKey: 'x' }), 'unknown season');
    });

    suite.test('neutral params give an identity colour matrix', () => {
        const m = toTintMatrix(NEUTRAL);
        const out = applyTintMatrix(m, [0.2, 0.5, 0.8]);
        near(0.2, out[0], 'r');
        near(0.5, out[1], 'g');
        near(0.8, out[2], 'b');
    });

    suite.test('full overlay strength returns the overlay colour for any input', () => {
        const m = toTintMatrix({ ...NEUTRAL, strength: 1 });
        const out = applyTintMatrix(m, [0.1, 0.9, 0.4]);
        near(128 / 255, out[0], 'grey overlay r');
        near(128 / 255, out[2], 'grey overlay b');
    });

    suite.test('full desaturation makes the output grey', () => {
        const m = toTintMatrix({ ...NEUTRAL, sat: -1 });
        const out = applyTintMatrix(m, [1, 0, 0]);
        near(out[0], out[1], 'r equals g');
        near(out[1], out[2], 'g equals b');
    });

    suite.test('multiply and overlay form reflects temp and tint direction', () => {
        const warm = toTintRender({ ...NEUTRAL, temp: 0.5 });
        assert.isTrue(warm.multiply[0] > warm.multiply[2], 'warm boosts red over blue');
        const blue = toTintRender({ ...NEUTRAL, tint: [-80, 0, 80] });
        assert.isTrue(blue.overlay[2] > blue.overlay[0], 'blue overlay is bluer');
    });

    return suite;
}
