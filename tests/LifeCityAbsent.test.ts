/**
 * LifeCityAbsent.test.ts — R33：我方被俘、出使的人不在城裡；分區補位避開城外的人與我方全員。
 */
import { TestSuite, assert } from './TestRunner';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { mapFillerExcluded, outsiderIds } from '../assets/scripts/ui/life/cocos/LifeCityAbsent';
import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';

/** 暫時換掉 services().session，跑完還原（同步，不影響別的測試） */
function withSession(fake: object, run: () => void): void {
    const host = services() as unknown as { session: unknown };
    const real = host.session;
    host.session = fake;
    try { run(); } finally { host.session = real; }
}

const session = {
    rivals: createRivalWorld(),
    heldPrisonerIds: () => ['cai-yan'],
    roster: [{ id: 'guan-yu', captivity: { by: 'wei' } }, { id: 'zhao-yun' }, { id: 'ma-chao' }],
    governanceAssignments: [{ generalUid: 'zhao-yun', task: 'diplomacy' }, { generalUid: 'ma-chao', task: 'farming' }],
};

/** 真的 GameSession.whereaboutsNowOf，只給它行蹤判定讀得到的欄位 */
function whereabouts(generalId: string) {
    const fake = Object.create(GameSession.prototype);
    const fields: Record<string, unknown> = {
        _roster: { getAll: () => session.roster },
        governanceAssignments: session.governanceAssignments,
        occupancyHost: { service: { query: () => [] } },
        _clock: { state: { totalSeasonsElapsed: 0 } },
        travel: undefined,
    };
    for (const [key, value] of Object.entries(fields)) Object.defineProperty(fake, key, { value, configurable: true });
    return (fake as GameSession).whereaboutsNowOf(generalId);
}

export function createLifeCityAbsentSuite(): TestSuite {
    const suite = new TestSuite('LifeCityAbsent（俘虜、出使不在城）');

    suite.test('R33 我方被俘、出使回 away 與原因；其他人在城', () => {
        const captive = whereabouts('guan-yu');
        assert.equals(true, captive.away);
        assert.equals('life.where.place.captive', captive.placeKey);
        const envoy = whereabouts('zhao-yun');
        assert.equals(true, envoy.away);
        assert.equals('life.where.place.envoy', envoy.placeKey);
        assert.equals(false, whereabouts('ma-chao').away);
        assert.equals(false, whereabouts('nobody').away);
    });

    suite.test('R33 分區補位避開：別國君臣、大牢俘虜、我方全員', () => {
        withSession(session, () => {
            const out = outsiderIds();
            for (const id of ['cao-cao', 'sun-quan', 'cai-yan']) assert.equals(true, out.has(id), id);
            const excluded = new Set(mapFillerExcluded());
            for (const id of ['cao-cao', 'sun-quan', 'cai-yan', 'guan-yu', 'zhao-yun', 'ma-chao']) assert.equals(true, excluded.has(id), id);
        });
    });

    return suite;
}
