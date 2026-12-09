/**
 * WalletEarn.test.ts — wallet.earn（入帳）在本機 adapter 的行為：比照 wallet.spend 的欄位檢查、
 * 入帳後餘額正確、權威端不支援入帳時不改動餘額。
 */
import { assert, TestSuite } from './TestRunner';
import { LocalApiAdapter } from '../assets/scripts/core/api/localserver/LocalApiAdapter';
import { registerWalletCommands, type WalletAuthority } from '../assets/scripts/core/api/localserver/WalletCommands';

class CreditWallet implements WalletAuthority {
    public gold = 100;
    public credits = 0;
    public balance(currency: string): number { return currency === 'gold' ? this.gold : 0; }
    public spend(currency: string, amount: number): boolean {
        if (currency !== 'gold' || this.gold < amount) return false;
        this.gold -= amount;
        return true;
    }
    public credit(currency: string, amount: number): void {
        this.credits++;
        if (currency === 'gold') this.gold += amount;
    }
    public snapshot(): Record<string, number> { return { gold: this.gold }; }
}

/** 沒有 credit 的權威端（代表不接受入帳）。 */
class NoCreditWallet implements WalletAuthority {
    public gold = 100;
    public balance(currency: string): number { return currency === 'gold' ? this.gold : 0; }
    public spend(currency: string, amount: number): boolean {
        if (currency !== 'gold' || this.gold < amount) return false;
        this.gold -= amount;
        return true;
    }
    public snapshot(): Record<string, number> { return { gold: this.gold }; }
}

function serverWith(wallet: WalletAuthority): LocalApiAdapter {
    const server = new LocalApiAdapter({ now: () => 1_000 });
    registerWalletCommands(server, () => wallet);
    return server;
}

/** 失敗回應的 reason 為錯誤名稱（例如 CURRENCY_UNKNOWN），errorCode 為 E 碼。 */
function reasonOf(res: unknown): string | undefined {
    return (res as { reason?: string }).reason;
}

export function createWalletEarnSuite(): TestSuite {
    const suite = new TestSuite('WalletEarn (wallet.earn 入帳)');

    suite.test('入帳成功：餘額增加、回傳 earned 與新餘額，並帶 delta', async () => {
        const wallet = new CreditWallet();
        const res = await serverWith(wallet).cmd<{ currency: string; earned: number; balance: number }>('wallet.earn', { currency: 'gold', amount: 40, reason: 'T' });
        assert.isTrue(res.ok);
        if (!res.ok) return;
        assert.equals(140, wallet.gold);
        assert.equals(1, wallet.credits);
        assert.equals('gold', res.result.currency);
        assert.equals(40, res.result.earned);
        assert.equals(140, res.result.balance);
        assert.equals(1, res.delta?.length ?? 0);
    });

    suite.test('欄位檢查與 wallet.spend 對齊：幣別未知、金額非正整數、reason 空白都拒絕且不入帳', async () => {
        const wallet = new CreditWallet();
        const server = serverWith(wallet);
        const cases: { args: Record<string, unknown>; code: string }[] = [
            { args: { currency: 'xx', amount: 1, reason: 'T' }, code: 'CURRENCY_UNKNOWN' },
            { args: { currency: 'gold', amount: 0, reason: 'T' }, code: 'INVALID_SCHEMA' },
            { args: { currency: 'gold', amount: -5, reason: 'T' }, code: 'INVALID_SCHEMA' },
            { args: { currency: 'gold', amount: 1.5, reason: 'T' }, code: 'INVALID_SCHEMA' },
            { args: { currency: 'gold', amount: 10, reason: '' }, code: 'INVALID_SCHEMA' },
        ];
        for (const c of cases) {
            const res = await server.cmd('wallet.earn', c.args);
            assert.isFalse(res.ok);
            assert.equals(c.code, reasonOf(res));
        }
        assert.equals(100, wallet.gold);
        assert.equals(0, wallet.credits);
    });

    suite.test('權威端不接受入帳：回 CREDIT_UNSUPPORTED，餘額不變', async () => {
        const wallet = new NoCreditWallet();
        const res = await serverWith(wallet).cmd('wallet.earn', { currency: 'gold', amount: 10, reason: 'T' });
        assert.isFalse(res.ok);
        assert.equals('CREDIT_UNSUPPORTED', reasonOf(res));
        assert.equals(100, wallet.gold);
    });

    suite.test('入帳後可被 wallet.spend 花掉（入帳與扣款共用同一餘額）', async () => {
        const wallet = new CreditWallet();
        const server = serverWith(wallet);
        await server.cmd('wallet.earn', { currency: 'gold', amount: 50, reason: 'T' });
        const spent = await server.cmd('wallet.spend', { currency: 'gold', amount: 150, reason: 'T' });
        assert.isTrue(spent.ok);
        assert.equals(0, wallet.gold);
    });

    return suite;
}
