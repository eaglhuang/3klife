/**
 * 【量測用，全綠＝記錄現況】極速決戰「自動」鈕連按三下（跳過、重開代打、再跳過）是否扣兩張軍令狀。
 * 真的：BattleUIBridge._onAutoBattleToggled／_skipToQuickResolve、GameSession 計次、LocalApi item.consume、TapGuard。
 * 假的：戰場狀態、畫面方法、儲存後端（每次寫入延遲 delayMs）。
 */
import { assert, TestSuite } from '../TestRunner';
import { GameSession, InMemoryRosterStore } from '../../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../../assets/scripts/core/services/PlayerSaveService';
import { createLocalApi } from '../../assets/scripts/core/api/localserver/createLocalApi';
import { TapGuard } from '../../assets/scripts/core/systems/TapGuardCore';

/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */

const WRIT = 'ITEM_QUICK_RESOLVE_WRIT';
let delayMs = 0;
class SlowStorage extends MemoryStorageAdapter {
    async set<T>(key: string, value: T): Promise<void> {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        await super.set(key, value);
    }
}

async function run(delay: number, times: number[], freeUsed: number) {
    delayMs = 0;
    const { BattleUIBridge } = require('../../assets/scripts/battle/views/BattleUIBridge');
    const { services } = require('../../assets/scripts/core/managers/ServiceLoader');
    const store = new PlayerSaveService(new SlowStorage());
    const bundle = createLocalApi(store, { now: () => 1_000 });
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(store);
    bundle.setWallet({ balance: () => 0, spend: () => false, snapshot: () => ({}), credit: () => undefined } as never);
    bundle.setItemAuthority(session.itemAuthority());
    session.setItemApi(bundle.api);
    await bundle.api.cmd('item.grant', { itemId: WRIT, qty: 5, source: 'REWARD' });
    for (let i = 0; i < freeUsed; i++) await session.spendQuickResolveUse({ id: 's', allowQuickResolve: true } as any);
    delayMs = delay;
    let ended = 0;
    Object.assign(services(), { session, event: { emit: () => { ended++; }, on: () => () => undefined }, i18n: { t: (k: string) => k, tr: (_k: string, z: string) => z } });
    const state = { battleEndAnnounced: false, units: new Map(), playerFortressHp: 100, enemyFortressHp: 100, getGeneral: () => null, siegeDefender: null };
    const bridge: any = Object.create(BattleUIBridge.prototype);
    let active = true;
    Object.assign(bridge, {
        ctx: { ctrl: { state, getSortieState: () => ({ poolCurrent: 100 }), canDelegate: () => false, isWaitingDuelPlacement: false }, deployRuntime: { showToast: () => undefined }, encounterId: 's', encounterStage: { allowQuickResolve: true }, isDuelPanelActive: false },
        autoPlay: { get active() { return active; }, press: () => { active = !active; } },
        duelCapture: null, onAutoPlayStarted: null,
        appendLog: () => undefined, _syncAutoButton: () => undefined, _syncDelegateButton: () => undefined, _recordAutoBattleSnapshot: () => undefined,
    });
    const guard = new TapGuard();
    const node = { name: 'btnAutoBattle' };
    const start = Date.now();
    for (const at of times) {
        await new Promise((resolve) => setTimeout(resolve, Math.max(0, at - (Date.now() - start))));
        if (guard.accept(node)) bridge._onAutoBattleToggled(true);
    }
    await new Promise((resolve) => setTimeout(resolve, delay * 8 + 50));
    const res = await bundle.api.cmd<{ count: number }>('item.count', { itemId: WRIT });
    return { writUsed: 5 - (res.ok === true ? res.result.count : -1), ended };
}

export function createQuickResolveDoubleClickSuite(): TestSuite {
    const suite = new TestSuite('量測：極速決戰連按');
    suite.test('對照組：免費次數用完按一次，扣 1 張', async () => {
        assert.equals(1, (await run(2, [0], 3)).writUsed);
    });
    suite.test('寫入快（每筆 2ms）：0/350/700ms 三下只扣 1 張', async () => {
        const r = await run(2, [0, 350, 700], 3);
        console.log(`    ${JSON.stringify(r)}`);
        assert.equals(1, r.writUsed);
    });
    suite.test('寫入極慢（每筆 400ms）：0/350/700ms 三下扣 2 張', async () => {
        const r = await run(400, [0, 350, 700], 3);
        console.log(`    ${JSON.stringify(r)}`);
        assert.equals(2, r.writUsed);
    });
    return suite;
}

if (require.main === module) {
    const { TestRunner } = require('../TestRunner') as typeof import('../TestRunner');
    const runner = new TestRunner();
    runner.register(createQuickResolveDoubleClickSuite());
    void runner.runAll().then((s) => process.exit(s.failed > 0 ? 1 : 0));
}
