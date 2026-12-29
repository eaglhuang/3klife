/**
 * ImprisonedPersuadeReroll.test.ts — 監獄勸降不可白拿重骰（v67 B）
 *
 * 規則：勸降擲點由「存檔種子＋俘虜＋季數」固定算出，同季內重勸、讀舊備份重勸、
 * 讀檔後先做別的事再勸，擲點都相同；換季才有新擲點；機率不變（抽樣仍等於原機率）。
 * 不加存檔欄位、不升存檔版本。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { imprisonedPersuadeRoll } from '../assets/scripts/core/systems/ImprisonedPrisoner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

function captive(id: string): GeneralConfig {
    return { id, name: `${id}名`, gender: '男', faction: 'wei', cha: 60, luk: 30, int: 70, pol: 50 } as unknown as GeneralConfig;
}

/** 每次呼叫都不同的隨機源（舊實作靠它產生不同擲點；新實作不應再讀它） */
function varyingRandom(): () => number {
    let n = 0;
    return () => ((++n) * 0.618034) % 1;
}

async function imprisonedSession(id: string): Promise<GameSession> {
    const session = new GameSession(20261105);
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    session.setRandomSource(varyingRandom());
    session.startNewGame(20261105);
    session.setRandomSource(varyingRandom());
    await session.capturePrisoner(captive(id));
    await session.resolvePrisoner(id, 'imprison');
    return session;
}

/** 找一位「兩次探望後首勸即失敗」的俘虜（失敗才會留在監獄、才有重勸的問題） */
async function failingPrisoner(): Promise<{ session: GameSession; id: string; first: { roll: number } }> {
    for (let i = 0; i < 10; i++) {
        const id = `p${i}`;
        const session = await imprisonedSession(id);
        await session.visitPrisoner(id);
        await session.visitPrisoner(id);
        const first = await session.persuadeImprisoned(id);
        if (first && !first.ok && first.reason === 'PERSUADE_FAILED') return { session, id, first };
    }
    throw new Error('找不到首勸失敗的俘虜（測試資料需調整）');
}

export function createImprisonedPersuadeRerollSuite(): TestSuite {
    const suite = new TestSuite('ImprisonedPersuadeReroll (勸降不可同季重骰、讀檔不可白拿)');

    suite.test('同季連勸 20 次（每次先探望）擲點相同，且仍失敗', async () => {
        const { session, id, first } = await failingPrisoner();
        for (let i = 0; i < 19; i++) {
            await session.visitPrisoner(id);
            const again = await session.persuadeImprisoned(id);
            assert.equals(first.roll, again!.roll, `第 ${i + 2} 次勸降擲點不應改變`);
            assert.equals('PERSUADE_FAILED', again!.reason!, `同季重勸不應翻盤（第 ${i + 2} 次）`);
        }
    });

    suite.test('讀舊備份重勸：倒回亂數狀態、再探望再勸，擲點與第一次相同', async () => {
        const { session, id, first } = await failingPrisoner();
        const oldBackupRng = session.omenSeed();
        // 模擬讀到失敗前的備份後，先做了別的事（亂數狀態已不同），再重勸
        session.restoreRandomState((oldBackupRng + 4242) >>> 0);
        await session.visitPrisoner(id);
        const afterDrift = await session.persuadeImprisoned(id);
        assert.equals(first.roll, afterDrift!.roll, '亂數狀態不同，擲點仍須相同');
        // 亂數倒回原值，再探望再勸：同樣擲點
        session.restoreRandomState(oldBackupRng);
        await session.visitPrisoner(id);
        const restored = await session.persuadeImprisoned(id);
        assert.equals(first.roll, restored!.roll, '讀舊備份重勸擲點須相同');
    });

    suite.test('換季擲點會變（同一俘虜不會每季都是同一擲點）', async () => {
        const { session, id } = await failingPrisoner();
        const rolls = new Set<number>();
        for (let season = 0; season < 6; season++) {
            if (!session.prison.prisoners.some((p) => p.targetUid === id)) break;
            await session.advanceSeason(0);
            if (!session.prison.prisoners.some((p) => p.targetUid === id)) break;
            await session.visitPrisoner(id);
            const r = await session.persuadeImprisoned(id);
            if (r && (r.reason === 'PERSUADE_FAILED' || r.ok)) rolls.add(r.roll);
        }
        assert.isTrue(rolls.size >= 2, `換季後擲點應有變化，實得 ${rolls.size} 種`);
    });

    suite.test('擲點函式：同鍵同值、落在 [0,100]（與舊公式同範圍）、抽樣 P(擲點<30) 約等於 30%（機率不變）', () => {
        assert.equals(imprisonedPersuadeRoll('k-a'), imprisonedPersuadeRoll('k-a'), '同鍵同值');
        let hit = 0;
        const N = 4000;
        for (let i = 0; i < N; i++) {
            const r = imprisonedPersuadeRoll(`clan|target-${i}|${i % 37}`);
            assert.isTrue(r >= 0 && r <= 100, `擲點越界：${r}`);
            if (r < 30) hit++;
        }
        const freq = hit / N;
        assert.isTrue(Math.abs(freq - 0.3) < 0.03, `抽樣機率 ${freq.toFixed(3)} 偏離 0.30 太多`);
    });

    return suite;
}
