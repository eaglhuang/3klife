/**
 * DailyJadeColdStart — 冷啟動（獎勵表還沒載入）就記登入：登入靈玉要等表載好才發；載入失敗不標已領、可再領
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { DEFAULT_REWARD_CONFIG } from '../assets/scripts/shared/reward/RewardConfig';

const rewardJson = (): unknown => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', 'reward-config.json'), 'utf8'));
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 50));

async function run(fn: (session: GameSession, bag: Record<string, number>, loader: { fail: boolean }) => Promise<void>): Promise<void> {
    services().initialize();
    const s = services() as unknown as { rewardConfig: unknown; applyRewardConfig(): void; resource: { loadJson: unknown } };
    const original = s.resource.loadJson;
    const loader = { fail: false };
    s.resource.loadJson = async () => { if (loader.fail) throw new Error('offline'); return rewardJson(); };
    s.rewardConfig = DEFAULT_REWARD_CONFIG;
    s.applyRewardConfig();
    const bag: Record<string, number> = {};
    services().bindWalletAuthority({
        balance: (c: string) => bag[c] ?? 0,
        spend: () => false,
        snapshot: () => ({ ...bag }),
        credit: (c: string, a: number) => { bag[c] = (bag[c] ?? 0) + a; },
    } as never);
    const session = services().session;
    session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    session.startNewGame(7);
    session.setDailyJadeServerProbe(() => false);
    try { await fn(session, bag, loader); } finally { s.resource.loadJson = original; }
}

export function createDailyJadeColdStartSuite(): TestSuite {
    const suite = new TestSuite('DailyJadeColdStart (冷啟動登入靈玉)');
    const now = Date.parse('2026-12-25T04:00:00Z');

    suite.test('表還沒載入就記登入：載好後入帳一次，同日再記不重發', async () => {
        await run(async (session, bag) => {
            session.recordLoginAt(now);
            await settle();
            assert.equals(50, bag.gems ?? 0);
            session.recordLoginAt(now);
            await settle();
            assert.equals(50, bag.gems ?? 0);
        });
    });

    suite.test('表載入失敗不標已領，同日下次記登入補得到', async () => {
        await run(async (session, bag, loader) => {
            const day = Date.parse('2026-12-26T04:00:00Z');
            loader.fail = true;
            session.recordLoginAt(day);
            await settle();
            assert.equals(0, bag.gems ?? 0);
            loader.fail = false;
            session.recordLoginAt(day);
            await settle();
            assert.equals(50, bag.gems ?? 0);
        });
    });

    return suite;
}
