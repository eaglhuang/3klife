/**
 * LifeGeneralWorkSettle — 換季自動工錢：跟俸祿同一次結算、同一季只發一次、只存一次檔、未成年、在外、舊存檔
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { LifePurse } from '../assets/scripts/core/life/work/LifePurse';
import type { SeasonWorkLine } from '../assets/scripts/core/life/work/GeneralShift';
import { LifeWorkDesk } from '../assets/scripts/core/life/work/LifeWorkDesk';
import { emptyPracticeQuota } from '../assets/scripts/core/life/LifeSkillPracticeQuota';
import { parseSeasonPayrollConfig } from '../assets/scripts/core/economy/SeasonPayrollRule';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import payrollJson from '../assets/resources/data/season-payroll.provisional.json';

const cfg = () => parseSeasonPayrollConfig(payrollJson)!;

function general(id: string, rank = 0, age = 30): GeneralConfig {
    return { id, name: id, generalRank: rank, age, str: 50, int: 50, lea: 50, pol: 50, cha: 50, luk: 50 } as unknown as GeneralConfig;
}
function sessionWith(generals: GeneralConfig[]): GameSession {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore(generals));
    return session;
}
const goldOf = (s: GameSession, id: string): number => s.economySlice?.personalGold[id] ?? 0;
const expOf = (s: GameSession, id: string, skill: string): number => s.lifeSkills.snapshot()[id]?.[skill] ?? 0;

export function createLifeGeneralWorkSettleSuite(): TestSuite {
    const suite = new TestSuite('LifeGeneralWorkSettle (換季自動工錢)');

    suite.test('workAuto 只經 purse.earn 發錢、經驗整批交一次、不扣次數；沒經濟資料不發', () => {
        let slice: { treasury: { gold: number; grain: number }; personalGold: Record<string, number> } | null = null;
        const purse = new LifePurse({ read: () => slice, commit: (n) => { slice = n; } });
        const desk = new LifeWorkDesk({ purse, rng: () => 0, isBusy: () => false, quota: emptyPracticeQuota, commit: () => { throw new Error('不可逐人存檔'); } });
        const lines: SeasonWorkLine[] = [
            { generalId: 'a', jobId: 'guard', gold: 16, exp: { archery: 2 }, note: 'full' },
            { generalId: 'b', jobId: 'guard', gold: 0, exp: {}, note: 'away' },
        ];
        let commits = 0;
        assert.equals(0, desk.workAuto(lines, () => { commits++; }).length);
        slice = { treasury: { gold: 5, grain: 0 }, personalGold: {} };
        assert.equals(2, desk.workAuto(lines, () => { commits++; }).length);
        assert.equals(16, slice!.personalGold.a);
        assert.equals(undefined, slice!.personalGold.b);
        assert.equals(1, commits);
    });

    suite.test('俸祿與工錢一起結、同一季只發一次，0 階也有工錢', async () => {
        const session = sessionWith([general('zhang-fei', 1), general('zhao-yun', 0), general('nobody', 0)]);
        const report = await session.settleSeasonPayroll(cfg());
        assert.equals(66, goldOf(session, 'zhang-fei'));
        assert.equals(16, goldOf(session, 'zhao-yun'));
        assert.equals(0, goldOf(session, 'nobody'));
        assert.equals(2, expOf(session, 'zhang-fei', 'archery'));
        assert.equals(121, expOf(session, 'zhang-fei', 'cooking_brew')); // 起始 Lv2＝120 ＋副業 1
        assert.equals(2, report!.work!.length);
        assert.equals(null, await session.settleSeasonPayroll(cfg()));
        assert.equals(66, goldOf(session, 'zhang-fei'));
        assert.equals(2, expOf(session, 'zhang-fei', 'archery'));
    });

    suite.test('整批只存一次檔；讀檔後同一季不重發；舊存檔讀檔本身不發錢', async () => {
        const adapter = new MemoryStorageAdapter();
        const make = async (): Promise<GameSession> => {
            const s = sessionWith([general('zhang-fei'), general('zhao-yun')]);
            s.setSaveService(new PlayerSaveService(adapter));
            await s.load();
            return s;
        };
        const old = sessionWith([general('zhang-fei'), general('zhao-yun')]);
        old.setSaveService(new PlayerSaveService(adapter));
        await old.save();
        const first = await make();
        assert.equals(0, goldOf(first, 'zhang-fei'));
        let saves = 0;
        const save = first.save.bind(first);
        first.save = async () => { saves++; return save(); };
        await first.settleSeasonPayroll(cfg());
        assert.equals(1, saves);
        const second = await make();
        assert.equals(16, goldOf(second, 'zhang-fei'));
        assert.equals(2, expOf(second, 'zhang-fei', 'archery'));
        assert.equals(null, await second.settleSeasonPayroll(cfg()));
        assert.equals(16, goldOf(second, 'zhang-fei'));
    });

    suite.test('在外沒有工錢；未成年不做酒樓客棧；吵架未和好打 75 折', async () => {
        const session = sessionWith([general('zhang-fei', 0, 15), general('zhao-yun'), general('guan-yu')]);
        session.startTravel('zhao-yun', 9);
        const story = { kind: 'quarrel', actorId: 'guan-yu', targetId: 'x' };
        Reflect.set(session, '_lifeStory', { ...session.lifeStory, pairs: { 'guan-yu|x': [story] }, big: [] });
        const report = (await session.settleSeasonPayroll(cfg()))!;
        const line = (id: string) => report.work!.find((l) => l.generalId === id)!;
        assert.equals('away', line('zhao-yun').note);
        assert.equals(0, goldOf(session, 'zhao-yun'));
        assert.equals('quarrel', line('guan-yu').note);
        assert.equals(12, goldOf(session, 'guan-yu'));
        assert.equals(120, expOf(session, 'zhang-fei', 'cooking_brew')); // 起始值沒增加：沒去客棧
        assert.equals(16, goldOf(session, 'zhang-fei'));
    });

    return suite;
}
