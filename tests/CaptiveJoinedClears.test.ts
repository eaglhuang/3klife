/** 大牢／待處置的人從任何管道入冊，牢籍一併註銷（不給錢、不扣錢） */
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import * as fs from 'fs';
import * as path from 'path';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const captive = (id: string, gender: '男' | '女' = '男'): GeneralConfig =>
    ({ id, name: id, gender, age: 25, faction: 'wei', hp: 1000, rarityTier: 'common', cha: 60, luk: 30, int: 70, pol: 50 }) as unknown as GeneralConfig;

async function held(target: GeneralConfig, where: '大牢' | '待處置', random = 0.99): Promise<GameSession> {
    const s = new GameSession(11); // 固定種子：勸降擲點由種子決定，測試須可重現
    s.setRosterStore(new InMemoryRosterStore([]));
    s.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    s.startNewGame(11);
    s.configureFamily(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets/resources/data/family-config.json'), 'utf8')));
    s.setRandomSource(() => random);
    await s.capturePrisoner(target);
    if (where === '大牢') await s.resolvePrisoner(target.id, 'imprison');
    return s;
}

const cleared = (s: GameSession, id: string): void => {
    assert.equals(0, s.prison.prisoners.length + s.prison.pending.length, '牢籍要清掉');
    assert.equals(1, s.roster.filter((g) => g.id === id).length);
};

export function createCaptiveJoinedClearsSuite(): TestSuite {
    const suite = new TestSuite('CaptiveJoinedClears（入冊即註銷牢籍）');
    for (const where of ['大牢', '待處置'] as const) {
        suite.test(`${where}：傭兵結義`, async () => {
            const s = await held(captive('m'), where);
            s.setMercenaries({
                mercenaries: [{ uid: 'merc-1', daysLeft: 0, bond: 6, status: 'Trial', generalId: 'm', affection: 60 }],
                upkeep: [{ uid: 'merc-1', status: 'Active', unpaidDays: 0, frozenDaysLeft: 0 }],
                cooldowns: [],
            });
            (s as unknown as { _bondPoints: number })._bondPoints = 9999;
            const r = await s.bondMercenaryToRoster('merc-1', captive('m'));
            assert.isTrue(r.ok, `前提：結義成功（${r.reason}）`);
            cleared(s, 'm');
        });
        suite.test(`${where}：名將池抽到`, async () => {
            const s = await held(captive('g'), where);
            s.enrollGenerals([captive('g')], { rebirthOnDuplicate: true, fromGacha: true });
            cleared(s, 'g');
        });
        suite.test(`${where}：聯姻`, async () => {
            const s = await held(captive('w', '女'), where);
            // 成親要有成年當家
            s.enrollGenerals([captive('head')]);
            (s as unknown as { _leadGeneralId: string })._leadGeneralId = 'head';
            assert.isTrue(s.enrollSpouse(captive('w', '女')).ok, '前提：納為配偶');
            cleared(s, 'w');
        });
    }
    suite.test('勸降成功與俘虜當場招降照舊', async () => {
        // 擲點由 id 固定：逐一找一位首勸即成功的俘虜（成功即離監，不重骰）
        let jailed: GameSession | null = null;
        let jailedId = '';
        for (let i = 0; i < 80 && !jailed; i++) {
            const id = `p${i}`;
            // 低 cha、低忠誠：基礎率約 20%，探望加成才有作用
            const s = await held({ ...captive(id), cha: 0, loyalty: 0 } as unknown as GeneralConfig, '大牢', 0);
            for (let v = 0; v < 5; v++) await s.visitPrisoner(id);
            if ((await s.persuadeImprisoned(id))!.ok) { jailed = s; jailedId = id; }
        }
        assert.isTrue(jailed !== null, '前提：找得到首勸成功的俘虜');
        cleared(jailed!, jailedId);
        const fresh = await held(captive('q'), '待處置', 0);
        assert.isTrue((await fresh.resolvePrisoner('q', 'persuade'))!.joined, '前提：招降成功');
        cleared(fresh, 'q');
    });
    suite.test('釋放後再相遇：可再俘、可再招降', async () => {
        const s = await held(captive('r'), '待處置', 0);
        await s.resolvePrisoner('r', 'release');
        assert.equals(0, s.prison.prisoners.length + s.prison.pending.length, '前提：已釋放');
        assert.isTrue((await s.capturePrisoner(captive('r'))) !== null, '再次相遇可再俘');
        assert.equals(1, s.prison.pending.length);
        assert.isTrue((await s.resolvePrisoner('r', 'persuade'))!.joined);
        cleared(s, 'r');
    });
    suite.test('收贖金後再相遇：可再俘、可再招降', async () => {
        const s = await held(captive('t'), '大牢', 0);
        assert.isTrue((await s.acceptRansom('t', () => undefined))!.ok, '前提：贖走');
        assert.isTrue((await s.capturePrisoner(captive('t'))) !== null);
        assert.isTrue((await s.resolvePrisoner('t', 'persuade'))!.joined);
        cleared(s, 't');
    });
    // 兵符：持有表裡那一枚最後只在他身上，不多不少
    const tallyCase = (name: string, join: (s: GameSession) => Promise<unknown>): void => {
        suite.test(name, async () => {
            const s = new GameSession();
            s.setRosterStore(new InMemoryRosterStore([]));
            s.startNewGame(11);
            s.setRandomSource(() => 0);
            (s as unknown as { _tallyHoldings: { holders: Record<string, string | null> } })._tallyHoldings = { holders: { t1: null } };
            await s.capturePrisoner(captive('z'), 't1');
            await join(s);
            const holders = (s as unknown as { _tallyHoldings: { holders: Record<string, string | null> } })._tallyHoldings.holders;
            assert.equals(JSON.stringify({ t1: 'z' }), JSON.stringify(holders));
            cleared(s, 'z');
        });
    };
    tallyCase('帶兵符：當場招降只有一份', (s) => s.resolvePrisoner('z', 'persuade'));
    tallyCase('帶兵符：待處置時從別的管道入冊，兵符跟人走', async (s) => { s.enrollGenerals([captive('z')]); });
    return suite;
}
