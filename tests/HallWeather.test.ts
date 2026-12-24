/**
 * HallWeather.test.ts - screen-only lobby weather and sunbeam tiers.
 */
import { assert, TestSuite } from './TestRunner';
import {
    buildSunBeams,
    deriveHallWeather,
    hallWeatherDateKey,
    hallWeatherProvince,
    NEW_FRAME_GUARD,
    stepFrameGuard,
    sunBeamBreath,
    sunBeamDeviceTier,
    sunBeamTier,
} from '../assets/scripts/core/systems/HallWeather';

function dayKeys(count: number): string[] {
    return Array.from({ length: count }, (_, i) => hallWeatherDateKey(new Date(2026, 0, 1 + i)));
}

export function createHallWeatherSuite(): TestSuite {
    const suite = new TestSuite('HallWeather');

    suite.test('province comes from the home-city seat with a fallback', () => {
        assert.equals('you', hallWeatherProvince('you'));
        assert.equals('jing', hallWeatherProvince('nowhere'));
        assert.equals('jing', hallWeatherProvince(null));
        assert.equals('2026-01-05', hallWeatherDateKey(new Date(2026, 0, 5)));
    });

    suite.test('same province, season and date give the same weather', () => {
        const input = { province: 'yu', seasonIndex: 3, dateKey: '2026-12-24' } as const;
        assert.equals(deriveHallWeather(input), deriveHallWeather(input));
        assert.equals('clear', deriveHallWeather({ ...input, seasonIndex: 9 }));
    });

    suite.test('cloudy exists; snow only in winter and never in jiao', () => {
        const all = (province: 'you' | 'jiao', seasonIndex: number) =>
            dayKeys(400).map((dateKey) => deriveHallWeather({ province, seasonIndex, dateKey }));
        assert.isTrue(all('you', 4).includes('snow'), 'winter snow');
        assert.isTrue(all('you', 4).includes('cloudy'), 'cloudy');
        for (const season of [1, 2, 3]) assert.isFalse(all('you', season).includes('snow'), `season ${season}`);
        assert.isFalse(all('jiao', 4).includes('snow'), 'jiao');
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
