// @spec-source → 伺服器API端點與命令封包規格書 (doc_spec_1614) §9 契約測試；共用框架總綱規格書 (doc_spec_1182) §5.8；PROG-2-11667
/**
 * ApiContract — LocalApiAdapter 與 RemoteApiAdapter 共用的契約案例（不綁測試框架）。
 *
 * 每個執行環境提供一個 ContractHarness：怎麼建 client、怎麼給玩家寶石、怎麼讓時間往前（避開冷卻）。
 * 同一份案例在本機與遠端都要過，確保兩邊回應長相一致（Unity 對照：同一組 PlayMode 測試跑 BackendStub 與真伺服器）。
 */
import type { ApiResult } from '../../assets/scripts/shared/api/ApiProtocol';
import type { IApiClient } from '../../assets/scripts/shared/api/IApiClient';

export interface ContractHarness {
    /** 一位乾淨的新玩家 */
    newClient(): Promise<IApiClient>;
    /** 以權威來源給這位玩家寶石（本機：錢包 port；遠端：伺服器 grant） */
    grantGems(client: IApiClient, amount: number): Promise<void>;
    /** 讓時間往前，避開同一命令的冷卻與令牌桶 */
    tick(): void;
}

export type ContractCheck = (cond: boolean, message: string) => void;

export interface ContractCase {
    name: string;
    run(h: ContractHarness, check: ContractCheck): Promise<void>;
}

let seq = 0;
function key(prefix: string): string {
    seq += 1;
    return `contract-${prefix}-${seq}-${Math.random().toString(36).slice(2, 8)}`;
}

function describeFail(res: ApiResult): string {
    return res.ok ? 'ok' : `${res.errorCode} ${res.message}`;
}

async function gems(client: IApiClient): Promise<number> {
    const res = await client.query<Record<string, number>>('wallet.balance', { currency: 'gems' });
    if (!res.ok) throw new Error(`wallet.balance 失敗：${describeFail(res)}`);
    return res.result.gems ?? 0;
}

export const CONTRACT_CASES: readonly ContractCase[] = [
    {
        name: '扣寶石成功：回 currency／spent／balance，餘額同步減少',
        async run(h, check) {
            const c = await h.newClient();
            await h.grantGems(c, 100);
            h.tick();
            const res = await c.cmd<{ currency: string; spent: number; balance: number }>('wallet.spend', { currency: 'gems', amount: 30, reason: 'CONTRACT' }, { idemKey: key('spend') });
            check(res.ok, `扣款應成功：${describeFail(res)}`);
            if (!res.ok) return;
            check(res.result.currency === 'gems' && res.result.spent === 30 && res.result.balance === 70, `結果不符：${JSON.stringify(res.result)}`);
            check((await gems(c)) === 70, '查詢餘額應為 70');
        },
    },
    {
        name: '餘額不足回 E301，不扣',
        async run(h, check) {
            const c = await h.newClient();
            await h.grantGems(c, 10);
            h.tick();
            const res = await c.cmd('wallet.spend', { currency: 'gems', amount: 11, reason: 'CONTRACT' }, { idemKey: key('short') });
            check(!res.ok && res.errorCode === 'E301', `應回 E301：${describeFail(res)}`);
            check((await gems(c)) === 10, '餘額不應變動');
        },
    },
    {
        name: '同一個 idemKey 重送：第二次回 replayed，只扣一次',
        async run(h, check) {
            const c = await h.newClient();
            await h.grantGems(c, 50);
            const k = key('idem');
            h.tick();
            const a = await c.cmd('wallet.spend', { currency: 'gems', amount: 20, reason: 'CONTRACT' }, { idemKey: k });
            h.tick();
            const b = await c.cmd('wallet.spend', { currency: 'gems', amount: 20, reason: 'CONTRACT' }, { idemKey: k });
            check(a.ok && !a.replayed, `第一次應正常成功：${describeFail(a)}`);
            check(b.ok && b.replayed === true, `第二次應回 replayed：${describeFail(b)}`);
            check((await gems(c)) === 30, '只應扣一次（剩 30）');
        },
    },
    {
        name: 'amount 為負數一律失敗，不扣（錯誤碼兩端可不同）',
        async run(h, check) {
            const c = await h.newClient();
            await h.grantGems(c, 5);
            h.tick();
            const res = await c.cmd('wallet.spend', { currency: 'gems', amount: -1, reason: 'CONTRACT' }, { idemKey: key('bad') });
            check(!res.ok, '負數應失敗');
            check((await gems(c)) === 5, '餘額不應變動');
        },
    },
];
