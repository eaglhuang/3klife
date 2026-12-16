/**
 * StarUpReloadPersistence.test.ts — 升星結果重載不丟（新手轉蛋流程 PR4）headless 測試
 *
 * 鎖住：第一年自動升星的結果照原規則寫進名冊（星數、同名卡數、奧義上限）；
 * 只有「要不要跳出升星頁」的暫存留在記憶體，重新載入名冊後升星結果仍在。
 *
 * 做法：用 InMemoryRosterStore 把升星後的名冊整份交給新的 GameSession，模擬重載。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

function general(extra: Record<string, unknown> = {}): GeneralConfig {
    return { id: 'gen_reload', name: '武將', genes: [], ...extra } as unknown as GeneralConfig;
}

function sessionWith(...generals: GeneralConfig[]): GameSession {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore(generals));
    return session;
}

export function createStarUpReloadPersistenceSuite(): TestSuite {
    const suite = new TestSuite('StarUpReloadPersistence (升星結果重載不丟 新手轉蛋 PR4)');

    suite.test('第一年自動升星：升星結果寫進名冊，重載後星數與上限仍在', async () => {
        const session = sessionWith(general({ bloodlineUltimate: { stageCap: 1, stageCurrent: 1 } }));
        let raisedStars = 0;
        for (let i = 0; i < 50 && raisedStars === 0; i++) {
            const result = await session.addStarUpCard('gen_reload');
            if (result?.raised) raisedStars = result.stars;
        }
        assert.isTrue(raisedStars > 1);

        const reloaded = new GameSession();
        reloaded.setRosterStore(new InMemoryRosterStore(session.roster));
        const g = reloaded.roster.find((x) => x.id === 'gen_reload');
        assert.equals(raisedStars, g?.bloodlineUltimate?.stageCap);
        assert.equals(session.roster[0].starUpCards, g?.starUpCards);
    });

    suite.test('升星暫存只在記憶體：重載後名冊不帶任何「待跳頁」旗標', async () => {
        const session = sessionWith(general({ bloodlineUltimate: { stageCap: 1, stageCurrent: 1 } }));
        await session.addStarUpCard('gen_reload');
        const reloaded = new GameSession();
        reloaded.setRosterStore(new InMemoryRosterStore(session.roster));
        const g = reloaded.roster.find((x) => x.id === 'gen_reload') as unknown as Record<string, unknown>;
        assert.equals(undefined, g.pendingStarUpPage);
        assert.equals(undefined, g.starUpBatch);
    });

    return suite;
}
