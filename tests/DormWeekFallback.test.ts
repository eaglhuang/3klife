import { TestSuite, assert } from './TestRunner';

/** 學府保底播宿舍兩段：只在修業中、只挑 opening_roommates，其他週劇情不在學府冒出來 */
export function createDormWeekFallbackSuite(): TestSuite {
    const suite = new TestSuite('DormWeekFallback');
    const run = async (active: boolean, weekId: string | null): Promise<string[]> => {
        const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
        const real = require('../assets/scripts/core/managers/ServiceLoader').services() as any;
        const before = Object.getOwnPropertyDescriptor(real, 'session');
        Object.defineProperty(real, 'session', { configurable: true, value: { isAcademyActive: active } });
        const opened: string[] = [];
        const scene = Object.create(LobbyScene.prototype);
        Object.defineProperty(scene, 'isValid', { value: true });
        scene.node = {};
        scene._dormWeek = {
            isOpen: false, load: async () => undefined,
            available: () => (weekId ? { id: weekId } : null),
            open: (_node: unknown, week: { id: string }) => { opened.push(week.id); },
        };
        try { await scene._playDormWeek(); } finally {
            if (before) Object.defineProperty(real, 'session', before); else delete real.session;
        }
        return opened;
    };

    suite.test('修業中播宿舍劇情；沒修業、沒有可看、別的週劇情都不開', async () => {
        assert.equals('opening_roommates_01', (await run(true, 'opening_roommates_01')).join());
        assert.equals('', (await run(false, 'opening_roommates_01')).join());
        assert.equals('', (await run(true, null)).join());
        assert.equals('', (await run(true, 'zf_zy')).join());
    });

    return suite;
}
