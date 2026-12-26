/** 大牢／待處置的俘虜不可在招賢館再雇；舊存檔兩邊都有的人只清牢籍、不給錢（雲端長跑） */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { RecruitHallController } from '../assets/scripts/ui/core/RecruitHallController';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const captive = { id: 'p', name: '甲', gender: '男', faction: 'wei', cha: 60, luk: 30, int: 70, pol: 50 } as unknown as GeneralConfig;

async function session(): Promise<GameSession> {
    const s = new GameSession();
    s.setRosterStore(new InMemoryRosterStore([]));
    s.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    s.startNewGame(11);
    await s.capturePrisoner(captive);
    return s;
}

function hall(s: GameSession) {
    let gold = 10000;
    const controller = new RecruitHallController({
        candidates: () => [captive],
        ownedIds: () => new Set(s.roster.map((g) => g.id)),
        heldIds: () => s.heldPrisonerIds(),
        gold: () => gold,
        spendGold: (n) => { gold -= n; return true; },
        recruit: async (g) => { await s.addGenerals([{ ...g }]); },
    });
    return { controller, gold: () => gold };
}

export function createPrisonerNotRecruitableSuite(): TestSuite {
    const suite = new TestSuite('PrisonerNotRecruitable（俘虜不可再雇）');
    for (const state of ['待處置', '大牢'] as const) {
        suite.test(`${state}中的人：不列候選、不扣金、不入冊`, async () => {
            const s = await session();
            if (state === '大牢') await s.resolvePrisoner('p', 'imprison');
            const h = hall(s);
            h.controller.select(0);
            assert.isFalse(await h.controller.recruitSelected());
            assert.equals(10000, h.gold());
            assert.equals(0, s.roster.length);
        });
    }
    suite.test('舊存檔兩邊都有：收贖金與勸降都只清牢籍，不給錢', async () => {
        for (const action of ['ransom', 'persuade'] as const) {
            const s = await session();
            await s.resolvePrisoner('p', 'imprison');
            (s as unknown as { _roster: { replaceAll(g: unknown[]): void } })._roster.replaceAll([{ ...captive }]); // 舊存檔的重複資料
            let paid = 0;
            const res = action === 'ransom' ? await s.acceptRansom('p', (n) => { paid += n; }) : await s.persuadeImprisoned('p');
            assert.isFalse(res!.ok);
            assert.equals(0, paid);
            assert.equals(0, s.prison.prisoners.length);
            assert.equals(1, s.roster.length);
        }
    });
    suite.test('新舊招賢館頁都接上關押名單', () => {
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        assert.equals(2, src.split('services().session.heldPrisonerIds()').length - 1);
    });
    return suite;
}
