/**
 * RivalTradeCommand.test.ts — 他國通商寫成 B 級命令 rival.trade（PROG-2-12551）。
 *
 * 通商在本機照常完成，同時寫一筆命令紀錄進 outbox；紀錄的摘要（localResultHash）由共用的報價函式算出，
 * 伺服器用同一個函式重演，宣稱的付出／換得對不上就記異常。
 *
 * Unity 對照：EditMode Test，不開 Scene；本機 adapter＋假宿主＋假錢包。
 */
import { assert, TestSuite } from './TestRunner';
import { LocalApiAdapter } from '../assets/scripts/core/api/localserver/LocalApiAdapter';
import { registerRivalTradeCommands, type RivalTradeHost } from '../assets/scripts/core/api/localserver/RivalTradeCommands';
import type { WalletAuthority } from '../assets/scripts/core/api/localserver/WalletCommands';
import { MAX_TRADE_FOOD, quoteRivalTrade, rivalTradeOutput } from '../assets/scripts/shared/economy/RivalTradePricing';
import { commandResultHash } from '../assets/scripts/shared/api/CommandResultHash';
import { isApiFail } from '../assets/scripts/shared/api/ApiProtocol';
import type { CommandRecord } from '../assets/scripts/shared/api/ServerProtocol';

function fakeWallet(gold: number): WalletAuthority & { gold: number } {
    const w = {
        gold,
        balance: (c: string) => (c === 'gold' ? w.gold : 0),
        spend: (c: string, n: number) => { if (c !== 'gold' || w.gold < n) return false; w.gold -= n; return true; },
        credit: (c: string, n: number) => { if (c === 'gold') w.gold += n; },
        snapshot: () => ({ gold: w.gold }),
    };
    return w;
}

function fakeHost(opts: { allied: boolean; season: number; ok?: boolean }): RivalTradeHost & { calls: number } {
    const host = {
        calls: 0,
        async tradeWithRival(nationId: string, routeId: string, amount: number, wallet: { gold: number; spend: (n: number) => void; grant: (n: number) => void }) {
            host.calls += 1;
            if (opts.ok === false) return { ok: false, message: '邦交不足', allied: opts.allied, season: opts.season };
            const q = quoteRivalTrade(routeId, amount, opts.allied);
            if (!q.ok) return { ok: false, message: q.message, allied: opts.allied, season: opts.season };
            if (q.give.resource === 'gold') wallet.spend(q.give.amount);
            if (q.get.resource === 'gold') wallet.grant(q.get.amount);
            return { ok: true, message: 'ok', give: q.give, get: q.get, allied: opts.allied, season: opts.season };
        },
    };
    return host;
}

function setup(host: RivalTradeHost, wallet: WalletAuthority) {
    const records: CommandRecord[] = [];
    const api = new LocalApiAdapter({ onCommandRecord: (r) => records.push(r), configVer: () => 'cv1' });
    registerRivalTradeCommands(api, () => host, () => wallet);
    return { api, records };
}

export function createRivalTradeCommandSuite(): TestSuite {
    const suite = new TestSuite('RivalTradeCommand (通商命令與伺服器重演 PROG-2-12551)');

    suite.test('報價：買糧結盟打 8 折、賣糧不打折；單筆搬動超過 100 糧拒絕；未知路線、數量不合法拒絕', () => {
        const buy = quoteRivalTrade('goldToFood', 10, true);
        assert.isTrue(buy.ok);
        if (buy.ok) assert.equals(5, buy.give.amount);
        const sell = quoteRivalTrade('foodToGold', 10, true);
        if (sell.ok) assert.equals(25, sell.give.amount);
        assert.equals(false, quoteRivalTrade('goldToFood', MAX_TRADE_FOOD + 1, false).ok);
        assert.equals(false, quoteRivalTrade('foodToGold', 41, false).ok, '換 41 金要付 103 糧，超過單筆上限');
        assert.equals(false, quoteRivalTrade('nope', 1, false).ok);
        assert.equals(false, quoteRivalTrade('goldToFood', 0, false).ok);
    });

    suite.test('rivalTradeOutput：同樣的參數算出同樣的結果；竄改 allied 或數量算出不同摘要', () => {
        const args = { nationId: 'wei', routeId: 'goldToFood', amount: 10, allied: false, season: 7 };
        const a = commandResultHash('rival.trade', rivalTradeOutput(args));
        assert.equals(a, commandResultHash('rival.trade', rivalTradeOutput({ ...args })));
        assert.isTrue(a !== commandResultHash('rival.trade', rivalTradeOutput({ ...args, allied: true })));
        assert.throws(() => rivalTradeOutput({ ...args, amount: 500 }));
        assert.throws(() => rivalTradeOutput({ ...args, season: -1 }));
        assert.throws(() => rivalTradeOutput({ ...args, extra: 1 }));
    });

    suite.test('rival.trade 成功：照宿主結果扣／入黃金，寫一筆 B 級紀錄，摘要等於共用報價', async () => {
        const wallet = fakeWallet(100);
        const { api, records } = setup(fakeHost({ allied: true, season: 7 }), wallet);
        const res = await api.cmd('rival.trade', { nationId: 'wei', routeId: 'goldToFood', amount: 10 });
        assert.isTrue(!isApiFail(res));
        assert.equals(95, wallet.gold);
        assert.equals(1, records.length);
        const rec = records[0];
        assert.equals('rival.trade', rec.name);
        const recArgs = rec.args as Record<string, unknown>;
        assert.equals(true, recArgs.allied);
        assert.equals(7, recArgs.season);
        const expected = commandResultHash('rival.trade', rivalTradeOutput(recArgs));
        assert.equals(expected, rec.localResultHash);
    });

    suite.test('rival.trade 失敗：不寫紀錄、不動黃金；參數不合法不打宿主', async () => {
        const wallet = fakeWallet(100);
        const host = fakeHost({ allied: false, season: 7, ok: false });
        const { api, records } = setup(host, wallet);
        assert.isTrue(isApiFail(await api.cmd('rival.trade', { nationId: 'wei', routeId: 'goldToFood', amount: 10 })));
        assert.isTrue(isApiFail(await api.cmd('rival.trade', { nationId: 'wei', routeId: 'goldToFood', amount: 1.5 })));
        assert.isTrue(isApiFail(await api.cmd('rival.trade', { nationId: 'wei', routeId: 'goldToFood', amount: 10, allied: true })));
        assert.equals(1, host.calls);
        assert.equals(0, records.length);
        assert.equals(100, wallet.gold);
    });

    return suite;
}
