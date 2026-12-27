/**
 * HallWeather.test.ts - lobby sunbeam tiers and date key.
 */
import { assert, TestSuite } from './TestRunner';
import {
    buildSunBeams,
    hallWeatherDateKey,
    NEW_FRAME_GUARD,
    stepFrameGuard,
    sunBeamBreath,
    sunBeamDeviceTier,
    sunBeamTier,
} from '../assets/scripts/core/systems/HallWeather';

export function createHallWeatherSuite(): TestSuite {
    const suite = new TestSuite('HallWeather');

    suite.test('date key is the local calendar day', () => {
        assert.equals('2026-01-05', hallWeatherDateKey(new Date(2026, 0, 5)));
    });

    suite.test('beams only on clear days, reduced on mobile, off on weak phones', () => {
        const base = { weather: 'clear', daypart: 'day', reduceMotion: false, deviceTier: 'full' } as const;
        assert.equals('full', sunBeamTier(base));
        assert.equals('off', sunBeamTier({ ...base, weather: 'cloudy' }));
        assert.equals('off', sunBeamTier({ ...base, daypart: 'night' }));
        assert.equals('off', sunBeamTier({ ...base, reduceMotion: true }));
        assert.equals('full', sunBeamDeviceTier({ isMobile: false, memoryGb: 2 }));
        assert.equals('lite', sunBeamDeviceTier({ isMobile: true }));
        assert.equals('off', sunBeamDeviceTier({ isMobile: true, memoryGb: 2 }));
        assert.equals('off', sunBeamDeviceTier({ isMobile: true, cores: 4 }));
    });

    suite.test('beam geometry is soft and smaller on lite', () => {
        const full = buildSunBeams(1920, 1080, 'full');
        const lite = buildSunBeams(1920, 1080, 'lite');
        assert.lengthEquals(120, full);
        assert.lengthEquals(48, lite);
        assert.lengthEquals(0, buildSunBeams(1920, 1080, 'off'));
        for (const q of full) {
            assert.lengthEquals(8, q.points);
            assert.inRange(q.alpha, 0, 16);
        }
        assert.inRange(sunBeamBreath(3.3, 0), 178, 255);
    });

    suite.test('slow frames latch the guard; 60 fps does not', () => {
        let slow = NEW_FRAME_GUARD;
        let fast = NEW_FRAME_GUARD;
        for (let i = 0; i < 400; i++) {
            slow = stepFrameGuard(slow, 1 / 25);
            fast = stepFrameGuard(fast, 1 / 60);
        }
        assert.isTrue(slow.slow);
        assert.isFalse(fast.slow);
    });

    return suite;
}
