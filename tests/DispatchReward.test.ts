/**
 * PROG-2-1182：派遣完成發放獎勵（JRN-03 第五段）
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { DISPATCH_JOB_CATALOG } from '../assets/scripts/core/systems/DispatchCatalog';
import { dispatchRewardAmount } from '../assets/scripts/core/systems/DispatchJobs';
import { BASE_RESOURCE_CAPS } from '../assets/scripts/core/systems/ResourceCap';
import type { JournalEntry } from '../assets/scripts/core/systems/JournalLog';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const HOUR = 60 * 60 * 1000;

function hero(id: string, careerClass: string, stats: Partial<Record<'str' | 'int' | 'lea' | 'pol' | 'cha', number>>): GeneralConfig {
    return { id, name: id, faction: 'shu', hp: 1000, str: 60, int: 60, lea: 60, pol: 60, cha: 60, careerClass, ...stats } as unknown as GeneralConfig;
}

function sessionWith(general: GeneralConfig): GameSession {
    const session = new GameSession(1);
    session.enrollGenerals([general]);
    return session;
}

export function createDispatchRewardSuite(): TestSuite {
    const suite = new TestSuite('DispatchReward (PROG-2-1182 派遣完成發獎)');

    suite.test('品質倍率向下取整；非法數量不發；清單每個任務都有獎勵', () => {
        const reward = { resource: 'food' as const, amount: 51 };
        assert.equals(25, dispatchRewardAmount(reward, 'POOR'));
        assert.equals(51, dispatchRewardAmount(reward, 'NORMAL'));
        assert.equals(61, dispatchRewardAmount(reward, 'GOOD'));
        assert.equals(76, dispatchRewardAmount(reward, 'EXCELLENT'));
        assert.equals(0, dispatchRewardAmount({ resource: 'gold', amount: -5 }, 'EXCELLENT'));
        assert.isTrue(DISPATCH_JOB_CATALOG.every((j) => j.reward !== undefined && j.reward.amount > 0));
    });

    suite.test('糧草：完成時依品質入帳且不超過上限', () => {
        const session = sessionWith(hero('farmer', 'Scholar', { pol: 99 }));
        const before = session.military.food;
        assert.isTrue(session.dispatchJobById('FARM', 0).ok);
        const done = session.settleDispatchJobs(6 * HOUR);
        assert.equals(1, done.length);
        const expected = Math.min(session.military.foodCap, before + dispatchRewardAmount({ resource: 'food', amount: 120 }, done[0].quality));
        assert.equals(expected, session.military.food);
        assert.isTrue(session.military.food <= session.military.foodCap);
    });

    suite.test('名聲入帳；黃金交呼叫端；未到期不發', () => {
        const fameSession = sessionWith(hero('talker', 'Scholar', { cha: 99, int: 99 }));
        const fameBefore = fameSession.fame;
        fameSession.dispatchJobById('PERSUADE', 0);
        assert.equals(0, fameSession.settleDispatchJobs(HOUR).length);
        assert.equals(fameBefore, fameSession.fame);
        const done = fameSession.settleDispatchJobs(8 * HOUR);
        assert.equals(Math.min(BASE_RESOURCE_CAPS.fame, fameBefore + dispatchRewardAmount({ resource: 'fame', amount: 10 }, done[0].quality)), fameSession.fame);

        const goldSession = sessionWith(hero('guard', 'Combat', { str: 99 }));
        const granted: number[] = [];
        goldSession.dispatchJobById('ESCORT', 0);
        goldSession.recordLoginAt(3 * HOUR, (amount) => granted.push(amount));
        assert.equals(1, granted.length);
        assert.isTrue(granted[0] > 0);
    });

    suite.test('名聲獎勵走共用入帳點：一般入帳、接近上限只入剩餘量、已滿為 0，數量與文字一致', () => {
        const fameLast = (session: GameSession) => (session as unknown as { _journal: { entries: JournalEntry[] } })._journal.entries.filter((e) => e.entryId.startsWith('DISPATCH_JOB-'))[0];
        const withFame = (value: number) => {
            const session = sessionWith(hero('talker', 'Scholar', { cha: 99, int: 99 }));
            (session as unknown as { _fame: number })._fame = value;
            return session;
        };
        const cap = BASE_RESOURCE_CAPS.fame;

        const normal = withFame(0);
        normal.dispatchJobById('PERSUADE', 0);
        const doneNormal = normal.settleDispatchJobs(8 * HOUR);
        const expectNormal = dispatchRewardAmount({ resource: 'fame', amount: 10 }, doneNormal[0].quality);
        assert.equals(expectNormal, normal.fame);
        assert.equals(`名聲 ${expectNormal}`, fameLast(normal).summaryArgs![2]);

        const near = withFame(cap - 3);
        near.dispatchJobById('PERSUADE', 0);
        const doneNear = near.settleDispatchJobs(8 * HOUR);
        const expectNear = Math.min(3, dispatchRewardAmount({ resource: 'fame', amount: 10 }, doneNear[0].quality));
        assert.equals(Math.min(cap, cap - 3 + dispatchRewardAmount({ resource: 'fame', amount: 10 }, doneNear[0].quality)), near.fame);
        assert.equals(`名聲 ${expectNear}`, fameLast(near).summaryArgs![2]);

        const full = withFame(cap);
        full.dispatchJobById('PERSUADE', 0);
        full.settleDispatchJobs(8 * HOUR);
        assert.equals(cap, full.fame);
        assert.equals('名聲 0', fameLast(full).summaryArgs![2]);
    });

    suite.test('完成日誌寫實際入帳的數量；快滿時只寫裝得下的；夜探敵營只寫名聲', () => {
        const last = (session: GameSession) => (session as unknown as { _journal: { entries: JournalEntry[] } })._journal.entries.filter((e) => e.entryId.startsWith('DISPATCH_JOB-'))[0];
        const farm = sessionWith(hero('farmer', 'Scholar', { pol: 99 }));
        const before = farm.military.food;
        farm.dispatchJobById('FARM', 0);
        farm.settleDispatchJobs(6 * HOUR);
        assert.isTrue(farm.military.food > before);
        assert.isTrue(last(farm).summary.includes(`糧草 ${farm.military.food - before}`));
        assert.equals(`糧草 ${farm.military.food - before}`, last(farm).summaryArgs![2]);

        const full = sessionWith(hero('farmer', 'Scholar', { pol: 99 }));
        (full as unknown as { _military: { food: number; foodCap: number } })._military.food = full.military.foodCap - 7;
        full.dispatchJobById('FARM', 0);
        full.settleDispatchJobs(6 * HOUR);
        assert.equals('糧草 7', last(full).summaryArgs![2]);

        const raid = sessionWith(hero('spy', 'Scout', { int: 99 }));
        const fame = raid.fame;
        raid.dispatchJobById('RAID', 0);
        raid.settleDispatchJobs(2 * HOUR);
        assert.equals(`名聲 ${raid.fame - fame}`, last(raid).summaryArgs![2]);
        assert.isTrue(raid.fame > fame);
        assert.equals('名聲 15', DISPATCH_JOB_CATALOG.find((j) => j.jobId === 'RAID')!.rewardText);
    });

    return suite;
}
