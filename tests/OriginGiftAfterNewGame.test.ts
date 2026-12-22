/**
 * OriginGiftAfterNewGame.test.ts — 開局出身禮物不被 startNewGame 洗掉（總PM 12/22）
 *
 * 選出身在宿命開局之前；startNewGame 會把道具、糧草重設。禮物改在 DestinyOpeningController.onNewGame 發。
 * 鎖住：每個出身開局完禮物都在、同一次開新局只發一次（存檔失敗重試不重發）、舊做法（開局前發）確實會被洗掉。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import type { GachaConfig } from '../assets/scripts/core/models/GachaConfig';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import type { WalletAuthority } from '../assets/scripts/core/api/localserver/WalletCommands';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PLAYER_ORIGIN_DEFS, giftForPlayerOrigin } from '../assets/scripts/core/systems/PlayerOriginPick';
import { DestinyOpeningController } from '../assets/scripts/ui/core/DestinyOpeningController';
import { grantPlayerOriginGift } from '../assets/scripts/ui/core/PlayerOriginOpening';

const generals = JSON.parse(readFileSync(join(__dirname, '..', 'assets/resources/data/generals.json'), 'utf8')) as GeneralConfig[];
const heroPool = (JSON.parse(readFileSync(join(__dirname, '..', 'assets/resources/data/gacha-config.json'), 'utf8')) as GachaConfig[]).find(c => c.poolId === 'destiny-pool')!;

class FakeWallet implements WalletAuthority {
    public bag: Record<string, number> = {};
    public balance(c: string): number { return this.bag[c] ?? 0; }
    public spend(c: string, a: number): boolean { if (this.balance(c) < a) return false; this.bag[c] = this.balance(c) - a; return true; }
    public snapshot(): Record<string, number> { return { ...this.bag }; }
    public credit(c: string, a: number): void { this.bag[c] = this.balance(c) + a; }
}

function rig() {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    session.setRandomSource(() => 0.99);
    const wallet = new FakeWallet();
    const bundle = createLocalApi(new PlayerSaveService(new MemoryStorageAdapter()));
    bundle.setWallet(wallet);
    bundle.setItemAuthority(session.itemAuthority());
    bundle.setGrainHost({ creditMilitaryFood: (n: number) => session.creditMilitaryFood(n) });
    return { session, wallet, api: bundle.api };
}

function controllerFor(session: GameSession, onNewGame: () => Promise<void> | void, onStarted: () => Promise<void> | void = () => undefined) {
    const controller = new DestinyOpeningController({
        config: () => heroPool, generals: () => generals, session, random: () => 0.3, seed: () => 7, onNewGame, onStarted,
    });
    return controller;
}

export function createOriginGiftAfterNewGameSuite(): TestSuite {
    const suite = new TestSuite('OriginGiftAfterNewGame (出身禮物開局後才發)');

    suite.test('每個出身：開局後銀兩、道具、糧草都在；糧草以開局基準為底', async () => {
        for (const def of PLAYER_ORIGIN_DEFS) {
            const { session, wallet, api } = rig();
            session.setPlayerOriginId(def.id); // 選出身那一步只記 id
            const controller = controllerFor(session, () => grantPlayerOriginGift(session.playerOriginId, api));
            controller.roll();
            assert.isTrue(await controller.confirm(), `${def.id} 開局失敗`);
            const gift = giftForPlayerOrigin(def.id)!;
            assert.equals(gift.silver, wallet.balance('silver'), `${def.id} 銀兩`);
            for (const item of gift.items) assert.isTrue(session.itemCount(item.itemId) >= item.count, `${def.id} 道具 ${item.itemId}`);
            if (gift.grain > 0) assert.isTrue(session.creditMilitaryFood(0).value > 0, `${def.id} 糧草`);
        }
    });

    suite.test('舊做法（開局前發）會被 startNewGame 洗掉道具——證明禮物必須放開局後', async () => {
        const withItems = PLAYER_ORIGIN_DEFS.find((d) => giftForPlayerOrigin(d.id)!.items.length > 0);
        if (!withItems) return;
        const { session, api } = rig();
        session.setPlayerOriginId(withItems.id);
        await grantPlayerOriginGift(withItems.id, api);
        const item = giftForPlayerOrigin(withItems.id)!.items[0];
        const before = session.itemCount(item.itemId);
        assert.isTrue(before >= item.count);
        const controller = controllerFor(session, () => undefined);
        controller.roll();
        await controller.confirm();
        assert.isTrue(session.itemCount(item.itemId) < before, '開新局後提早發的禮物被洗掉');
    });

    suite.test('同一次開新局只發一次：存檔失敗重按確定不重發', async () => {
        const { session, wallet, api } = rig();
        const def = PLAYER_ORIGIN_DEFS.find((d) => giftForPlayerOrigin(d.id)!.silver > 0)!;
        session.setPlayerOriginId(def.id);
        let grants = 0;
        let saveCalls = 0;
        const controller = controllerFor(session, async () => { grants += 1; await grantPlayerOriginGift(session.playerOriginId, api); }, () => {
            saveCalls += 1;
            if (saveCalls === 1) throw new Error('存檔失敗');
        });
        controller.roll();
        assert.equals(false, await controller.confirm());
        assert.equals(true, await controller.confirm());
        assert.equals(2, saveCalls);
        assert.equals(1, grants, 'onNewGame 只呼叫一次');
        assert.equals(giftForPlayerOrigin(def.id)!.silver, wallet.balance('silver'), '銀兩只入一次');
    });

    suite.test('沒選出身（null）不發禮物也不報錯', async () => {
        const { session, wallet, api } = rig();
        const controller = controllerFor(session, () => grantPlayerOriginGift(session.playerOriginId, api));
        controller.roll();
        assert.isTrue(await controller.confirm());
        assert.equals(0, wallet.balance('silver'));
    });

    return suite;
}
