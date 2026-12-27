/** 「今天三件事」：在任務牆派出武將要打勾，而且要跟著任務派遣一起存進存檔（雲端抓蟲 D4） */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { ApiSaveGateway } from '../assets/scripts/core/api/localserver/ApiSaveGateway';
import { LegacyService } from '../assets/scripts/core/services/LegacyService';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { realBundle } from './mission/missionTestKit';

const ZHANG = { id: 'zhang', name: 'zhang', faction: 'shu', gender: '男', age: 30, hp: 1000, vitality: 100, maxVitality: 100,
    str: 85, int: 80, lea: 85, pol: 80, cha: 80, luk: 40, role: 'Combat' } as unknown as GeneralConfig;

function sessionOn(adapter: MemoryStorageAdapter): GameSession {
    const service = new PlayerSaveService(adapter);
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setLifecycle(new LegacyService(new MemoryStorageAdapter()));
    session.setSaveService(new ApiSaveGateway(createLocalApi(service).api, service));
    session.setAutoSave(true);
    return session;
}

function bind(session: GameSession): void {
    let gold = 5000;
    session.bindMissionData(realBundle(), { gold: () => gold, spend: (n: number) => { if (gold < n) return false; gold -= n; return true; }, grant: (n: number) => { gold += n; } });
}

const dispatchDone = (s: GameSession): boolean => s.todayThree.completed.indexOf('dispatch_general') >= 0;

export function createTodayThreeDispatchSuite(): TestSuite {
    const suite = new TestSuite('TodayThreeDispatch（任務牆派人要打勾）');
    suite.test('任務牆派出成功：該項完成，讀檔後仍完成', async () => {
        const adapter = new MemoryStorageAdapter();
        const s = sessionOn(adapter);
        s.startNewGame(7);
        s.configureFamily(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets/resources/data/family-config.json'), 'utf8')));
        await s.addGenerals([ZHANG]);
        bind(s);
        s.reportTodayThree({ type: 'battle-win' });
        assert.isFalse(dispatchDone(s));
        const board = s.missionService!.getBoard();
        if (!board.ok) throw new Error('board');
        let ok = false;
        for (const m of board.value.missions) {
            const r = await s.missionService!.dispatch({ requestId: s.nextMissionRequestId('dispatch'), missionId: m.id, generalIds: ['zhang'] });
            if (r.ok) { ok = true; break; }
        }
        assert.isTrue(ok, '前提：任務牆派出成功');
        assert.isTrue(dispatchDone(s), '派出後該項要完成');
        await new Promise((r) => setTimeout(r, 30));
        const again = sessionOn(adapter);
        assert.isTrue(await again.load());
        assert.isTrue(dispatchDone(again), '完成狀態要跟著派遣一起存檔');
    });
    return suite;
}
