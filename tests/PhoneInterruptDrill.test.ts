/**
 * PhoneInterruptDrill — 手機常見中斷（關頁重開、連點、凍結後恢復）的演練。
 * 做法：記下每一次寫進磁碟的存檔，任何一筆都當成「就在這裡被關掉」來讀。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { TapGuard, TapNode } from '../assets/scripts/core/systems/TapGuardCore';
import { coalesceSave } from '../assets/scripts/core/systems/CoalesceSave';
import { GachaSpendConfirmGate } from '../assets/scripts/core/gacha/GachaSpendConfirmGate';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

function general(id: string): GeneralConfig {
    return { id, name: id, faction: 'shu', gender: '男', age: 30, hp: 1000, maxLifespan: 70, str: 50, int: 50, cha: 50, luk: 10 } as unknown as GeneralConfig;
}

export function createPhoneInterruptDrillSuite(): TestSuite {
    const suite = new TestSuite('PhoneInterruptDrill 手機中斷演練');

    suite.test('選擇視窗撥款：任何一筆落盤的存檔都不會「扣了錢、事件還在」', async () => {
        const written: { gold: number; pending: boolean }[] = [];
        const adapter = new MemoryStorageAdapter();
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore([general('zhang-fei')]));
        const service = new PlayerSaveService(adapter);
        const original = service.save.bind(service);
        service.save = async (snapshot, rev) => {
            const s = snapshot as any;
            written.push({ gold: s.gachaWallet?.gold ?? -1, pending: (s.seasonPersonality?.pending?.length ?? 0) > 0 });
            await original(snapshot, rev);
        };
        session.setSaveService(service);
        session.setAutoSave(false);
        session.setGovernanceEventRandom(() => 0.99);
        session.setSeasonEventRandom(() => 0);
        await session.advanceSeason();
        session.setGachaWalletSave({ ...(session.gachaWalletSave as any), gold: 500 });
        session.setAutoSave(true);
        written.length = 0;
        // 大廳的錢包接法：扣款就寫回並要求存檔
        const save = coalesceSave(() => { void session.save().catch(() => undefined); });
        const result = await session.resolveSeasonEvent(0, {
            gold: () => 500,
            spendGold: (amount) => { session.setGachaWalletSave({ ...(session.gachaWalletSave as any), gold: 500 - amount }); save(); return true; },
        });
        assert.isTrue(result.ok);
        await new Promise((resolve) => setTimeout(resolve, 0));
        assert.isTrue(written.length > 0);
        assert.isFalse(written.some((w) => w.gold === 450 && w.pending), JSON.stringify(written));
        assert.isFalse(written[written.length - 1].pending);
    });

    suite.test('同一顆按鈕 50ms 內連點 5 次只算一次', () => {
        let now = 1000;
        const guard = new TapGuard({ now: () => now, setTimer: () => 0, clearTimer: () => undefined });
        const node: TapNode = { name: 'btnSeasonOptionA' };
        let accepted = 0;
        for (let i = 0; i < 5; i++) { if (guard.accept(node)) accepted++; now += 12; }
        assert.equals(1, accepted);
    });

    suite.test('花錢二次確認：切背景 10 分鐘回來再點，重新提示、不直接扣', () => {
        let now = 1000;
        const gate = new GachaSpendConfirmGate(() => now);
        assert.equals('prompt', gate.tap('pool:10'));
        now += 10 * 60 * 1000;
        assert.equals('prompt', gate.tap('pool:10'));
    });

    suite.test('動作做到一半凍結 10 分鐘：按鈕鎖自己解開，不會永遠按不了', () => {
        let now = 1000;
        const guard = new TapGuard({ now: () => now, setTimer: () => 0, clearTimer: () => undefined });
        void guard.runExclusive(() => new Promise(() => undefined));
        assert.isTrue(guard.isBusy());
        now += 10 * 60 * 1000;
        assert.isFalse(guard.isBusy());
    });

    suite.test('大廳的轉蛋／金錢存檔走併寫', () => {
        const lobby = require('fs').readFileSync('assets/scripts/ui/scenes/LobbyScene.ts', 'utf8') as string;
        const body = lobby.slice(lobby.indexOf('private _saveGachaState()'), lobby.indexOf('private _saveGachaState()') + 200);
        assert.isTrue(body.includes('_queueGachaSave()'));
    });

    return suite;
}
