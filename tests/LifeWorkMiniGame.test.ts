import { TestSuite, assert } from './TestRunner';
import { LIFE_WORK } from '../assets/scripts/core/life/work/LifeWork';
import { LifeWorkDesk } from '../assets/scripts/core/life/work/LifeWorkDesk';
import type { LifeWorkDeskPort, LifeWorkRequest } from '../assets/scripts/core/life/work/LifeWorkDesk';
import { workUsesMiniGame } from '../assets/scripts/ui/life/LifeWorkButtonPlan';

function setup() {
    const log = { gold: [] as number[], commits: 0 };
    let quota: ReturnType<LifeWorkDeskPort['quota']> = {} as ReturnType<LifeWorkDeskPort['quota']>;
    const desk = new LifeWorkDesk({
        purse: { ready: true, earn: (_id: string, g: number) => { log.gold.push(g); return true; } } as unknown as LifeWorkDeskPort['purse'],
        rng: () => 0,
        isBusy: () => false,
        quota: () => quota,
        commit: (_g, _s, _e, q) => { quota = q; log.commits++; },
    });
    const req: LifeWorkRequest = { venueId: 'mkt_smithy', worker: { generalId: 'zhao-yun', personality: 'Loyal', levelOf: () => 0 }, seasonKey: '1-spring' };
    return { desk, req, log };
}

export function createLifeWorkMiniGameSuite(): TestSuite {
    const suite = new TestSuite('LifeWorkMiniGame（小遊戲結算）');

    suite.test('鐵匠鋪、藥鋪與渡口走小遊戲', () => {
        assert.isTrue(workUsesMiniGame('mkt_smithy'));
        assert.isTrue(workUsesMiniGame('mkt_pharmacy'));
        assert.isTrue(workUsesMiniGame('out_ferry'));
        assert.isFalse(workUsesMiniGame('mkt_tavern'));
    });

    suite.test('中途離開：不付錢、不扣次數', () => {
        const { desk, req, log } = setup();
        assert.equals(desk.workMini(req, null), null);
        assert.equals(desk.left('zhao-yun', req.seasonKey), LIFE_WORK.perSeason);
        assert.equals(log.gold.length + log.commits, 0);
    });

    suite.test('grade 0/1/2 依序為 flop/ok/great，工錢照表、扣一次', () => {
        (['flop', 'ok', 'great'] as const).forEach((name, i) => {
            const { desk, req, log } = setup();
            const out = desk.workMini(req, { grade: i as 0 | 1 | 2 });
            assert.isTrue(!!out && out.ok);
            if (out && out.ok) {
                assert.equals(out.result.grade, name);
                assert.equals(out.left, LIFE_WORK.perSeason - 1);
            }
            assert.equals(log.gold.join(), String(LIFE_WORK.gold[name]));
        });
    });

    return suite;
}
