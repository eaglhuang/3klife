/**
 * AmbientWeatherFx.test.ts - weather particle plan, caps, stepping and lightning spacing.
 */
import { assert, TestSuite } from './TestRunner';
import {
    AMBIENT_CONFIG,
    ambientParticleCount,
    createLightning,
    LIGHTNING_MIN_INTERVAL_SEC,
    MAPLE_OUTLINE,
    parseForcedWeather,
    placeOutline,
    resolveAmbientPlan,
    spawnAmbientParticles,
    stepAmbientParticles,
    stepLightning,
} from '../assets/scripts/core/systems/AmbientWeatherFx';

export function createAmbientWeatherFxSuite(): TestSuite {
    const suite = new TestSuite('AmbientWeatherFx');
    const day = { dateKey: '2026-12-24' };

    suite.test('QA switch parses known values only', () => {
        assert.equals('rain', parseForcedWeather('?weather=rain'));
        assert.equals('maple', parseForcedWeather('?a=1&weather=maple'));
        assert.equals(null, parseForcedWeather('?weather=hail'));
        assert.equals(null, parseForcedWeather('?battleWeather=rain'));
        assert.equals(null, parseForcedWeather(undefined));
    });

    suite.test('weather and season pick the visuals', () => {
        const effects = (weather: 'clear' | 'cloudy' | 'rain' | 'snow' | 'fog', seasonIndex: number) =>
            resolveAmbientPlan({ ...day, weather, seasonIndex }).effects.join(',');
        assert.equals('sakura', effects('clear', 1));
        assert.equals('maple', effects('cloudy', 3));
        assert.equals('', effects('clear', 2));
        assert.equals('snow', effects('snow', 4));
        assert.equals('fog', effects('fog', 1));
        assert.equals('rain', effects('rain', 1));
        const summer = Array.from({ length: 40 }, (_, i) => resolveAmbientPlan({ weather: 'rain', seasonIndex: 2, dateKey: `d${i}` }).effects.length);
        assert.isTrue(summer.includes(1) && summer.includes(2), 'summer rain is sometimes a thunderstorm');
    });

    suite.test('forced weather wins and keeps the sky consistent', () => {
        const forced = (value: 'lightning' | 'sakura' | 'off') =>
            resolveAmbientPlan({ ...day, weather: 'fog', seasonIndex: 4, forced: value });
        assert.equals('rain,lightning', forced('lightning').effects.join(','));
        assert.equals('rain', forced('lightning').sky);
        assert.equals('clear', forced('sakura').sky);
        assert.equals('fog', forced('off').sky);
        assert.lengthEquals(0, forced('off').effects);
    });

    suite.test('counts respect device tier, reduce motion and the hard cap', () => {
        const kinds = ['rain', 'snow', 'fog', 'sakura', 'maple'] as const;
        for (const kind of kinds) {
            const full = ambientParticleCount(kind, 'full', false);
            const lite = ambientParticleCount(kind, 'lite', false);
            assert.isTrue(full <= AMBIENT_CONFIG.maxParticles.desktop && lite <= AMBIENT_CONFIG.maxParticles.mobile, kind);
            assert.isTrue(lite < full && ambientParticleCount(kind, 'weak', false) <= lite, kind);
            assert.isTrue(ambientParticleCount(kind, 'lite', true) < lite, kind);
            assert.equals(Math.round(AMBIENT_CONFIG.kinds[kind].count.mobile * 0.5), ambientParticleCount(kind, 'weak', false), 'weak phones get half');
        }
        const huge = { ...AMBIENT_CONFIG, kinds: { ...AMBIENT_CONFIG.kinds, rain: { ...AMBIENT_CONFIG.kinds.rain, count: { desktop: 9999, mobile: 9999 } } } };
        assert.equals(AMBIENT_CONFIG.maxParticles.desktop, ambientParticleCount('rain', 'full', false, huge));
        assert.equals(AMBIENT_CONFIG.maxParticles.mobile, ambientParticleCount('rain', 'lite', false, huge));
    });

    suite.test('particles wrap inside the screen and keep their number', () => {
        const style = AMBIENT_CONFIG.kinds.rain;
        const particles = spawnAmbientParticles(style, 30, 800, 600, 7);
        for (let i = 0; i < 200; i++) stepAmbientParticles(particles, 800, 600, 0.1);
        assert.lengthEquals(30, particles);
        for (const p of particles) {
            assert.inRange(p.x, -400 - p.size, 400 + p.size);
            assert.inRange(p.y, -300 - p.size, 300 + p.size);
        }
        assert.lengthEquals(MAPLE_OUTLINE.length, placeOutline(MAPLE_OUTLINE, 0, 0, 10, 1, 0.5, []));
    });

    suite.test('particles are visible on phones, in three depth layers', () => {
        // About 412 css px across a 1080 wide design.
        const css = (units: number): number => units * 412 / 1080;
        const { rain, snow, sakura, maple } = AMBIENT_CONFIG.kinds;
        assert.inRange(css(rain.size.min), 39.9, 60);
        assert.inRange(css(rain.size.max), 40, 60.1);
        assert.inRange(rain.lineWidth ?? 0, 6, 8);
        assert.isTrue(rain.alpha.min >= 0.5, 'rain alpha');
        for (const style of [sakura, maple]) {
            assert.inRange(css(style.size.min * 2), 9.9, 18);
            assert.inRange(css(style.size.max * 2), 10, 18.4);
        }
        // 雪花另訂：使用者實機嫌大白點太搶眼（12/27），改小改柔
        assert.inRange(css(snow.size.min * 2), 5.9, 11);
        assert.inRange(css(snow.size.max * 2), 6, 11);
        assert.isTrue(snow.alpha.max <= 0.8);
        const layers = spawnAmbientParticles(snow, 30, 1080, 1920, 5);
        const third = (snow.size.max - snow.size.min) / 3;
        for (const p of layers) assert.inRange(p.size, snow.size.min + third * p.tone, snow.size.min + third * (p.tone + 1));
    });

    suite.test('lightning strikes are at least 8 seconds apart', () => {
        const style = { ...AMBIENT_CONFIG.lightning, intervalSec: { min: 1, max: 2 } };
        const state = createLightning(style, 3);
        const starts: number[] = [];
        let wasActive = false;
        for (let i = 0; i < 1800; i++) {
            const light = stepLightning(state, style, 800, 600, 1 / 30);
            assert.inRange(light, 0, 1);
            if (state.active && !wasActive) {
                starts.push(i / 30);
                assert.isTrue(light > 0, 'first frame is lit');
            }
            wasActive = state.active;
        }
        assert.isTrue(starts.length >= 3, 'several strikes in a minute');
        for (let i = 1; i < starts.length; i++) assert.isTrue(starts[i] - starts[i - 1] >= LIGHTNING_MIN_INTERVAL_SEC);
    });

    return suite;
}
