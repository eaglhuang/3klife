/**
 * OutingStorySettle — 停在「這趟的故事」頁就重整／關閉，民心、本季累計與盲盒不遺失、不重複
 */
import { TestSuite, assert } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { peekPendingBox } from '../assets/scripts/core/outing/OutingBoxGate';
import { OutingFlow } from '../assets/scripts/ui/outing/OutingFlow';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

function newSession(adapter: MemoryStorageAdapter): GameSession {
    services().initialize();
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(new PlayerSaveService(adapter));
    session.startNewGame(7);
    return session;
}

async function reopen(adapter: MemoryStorageAdapter): Promise<GameSession> {
    const s = new GameSession();
    s.setRosterStore(new InMemoryRosterStore([]));
    s.setSaveService(new PlayerSaveService(adapter));
    assert.isTrue(await s.load(), '讀檔失敗');
    return s;
}

export function createOutingStorySettleSuite(): TestSuite {
    const suite = new TestSuite('OutingStorySettle (故事頁重整不遺失)');

    suite.test('民心入帳即存檔：不經其他存檔直接重開，民心與本季累計都在', async () => {
        const adapter = new MemoryStorageAdapter();
        const session = newSession(adapter);
        await session.save();
        const base = session.cityMorale;
        assert.equals(4, await session.commitOutingMorale(4, 0));
        const restored = await reopen(adapter);
        assert.equals(base + 4, restored.cityMorale);
        assert.equals(5, restored.applyOutingMorale(5, 0));
        assert.equals(1, restored.applyOutingMorale(5, 0), '本季累計 4 有存下來');
    });

    suite.test('存檔失敗回 null 並退回記憶體，重算只加一次', async () => {
        const adapter = new MemoryStorageAdapter();
        const session = newSession(adapter);
        await session.save();
        const base = session.cityMorale;
        const real = session.save.bind(session);
        session.save = async () => { throw new Error('disk'); };
        assert.equals(null, await session.commitOutingMorale(4, 0));
        assert.equals(base, session.cityMorale);
        session.save = real;
        assert.equals(4, await session.commitOutingMorale(4, 0));
        assert.equals(base + 4, (await reopen(adapter)).cityMorale);
    });

    suite.test('守城戰敗不清掉本季出巡民心額度', async () => {
        const session = newSession(new MemoryStorageAdapter());
        await session.save();
        session.applyOutingMorale(5, 0);
        session.applyOutingMorale(5, 0);
        assert.equals(0, session.applyOutingMorale(5, 0), '本季已滿 10');
        await session.applyDefenseDefeat('defeat');
        assert.equals(0, session.applyOutingMorale(5, 0), '戰敗後本季額度仍是滿的');
    });

    suite.test('本季出巡累計是負的，重開後照樣保留', async () => {
        const adapter = new MemoryStorageAdapter();
        const session = newSession(adapter);
        await session.save();
        assert.equals(-3, await session.commitOutingMorale(-3, 0));
        const restored = await reopen(adapter);
        // 本季累計 -3：可再加 13（單次夾幅不論，累加到滿為止）
        let total = 0;
        for (let i = 0; i < 6; i++) total += restored.applyOutingMorale(5, 0);
        assert.equals(13, total);
    });

    suite.test('大廳結算走存檔版本，存檔失敗不清快照', () => {
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets', 'scripts', 'ui', 'scenes', 'LobbyScene.ts'), 'utf8');
        assert.isTrue(src.indexOf('await session.commitOutingMorale(') >= 0);
        assert.isTrue(src.indexOf('if (real === null) return false;') >= 0);
    });

    suite.test('故事頁顯示時盲盒已記為待領（還沒按看獎勵就關掉也補得回來）', () => {
        const data: Record<string, string> = {};
        const store = {
            getItem: (k: string) => data[k] ?? null,
            setItem: (k: string, v: string) => { data[k] = v; },
            removeItem: (k: string) => { delete data[k]; },
        };
        const flow = new OutingFlow({} as never, [], 'lobby', 'season0', () => undefined, () => true, async () => 1);
        flow.setBoxStore(store);
        const hidden = flow as unknown as { _panel: unknown; _showResult(r: unknown): void };
        let shown = '';
        hidden._panel = { show: (title: string) => { shown = title; }, hide: () => undefined };
        hidden._showResult({
            seed: 'run-1', actorId: 'a', box: { kind: 'small', type: 'grain', amount: 3 }, retreated: false, perfect: true,
            wins: 1, stages: 1, rewardMult: 1, diary: [], bubble: '', eventMorale: 0,
            route: [{ stageIndex: 0, kind: 'arrive', place: '徐州', title: '抵達', success: true }],
        });
        assert.isTrue(shown.length > 0, '應顯示頁面');
        assert.equals('run-1', peekPendingBox(store)?.seed);
    });

    suite.test('本季這趟已領過：畫面照實寫沒有再入帳，不寫領到什麼、也不寫滿額', () => {
        const flow = new OutingFlow({} as never, [], 'lobby', 'season0', () => undefined);
        const hidden = flow as unknown as { _panel: unknown; _showBoxOutcome(name: string, box: unknown, applied: number): void };
        let body = '';
        hidden._panel = { show: (_t: string, b: string) => { body = b; }, hide: () => undefined };
        hidden._showBoxOutcome('小錦囊', { type: 'gold', amount: 120 }, -1);
        assert.contains(body, '沒有再入帳');
        assert.isFalse(body.includes('120'));
        assert.isFalse(body.includes('滿額'));
    });

    return suite;
}
