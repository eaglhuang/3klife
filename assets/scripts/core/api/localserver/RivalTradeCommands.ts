// @spec-source → 他國AI貿易資源兌換比率與結盟優惠冷卻規格書 (doc_spec_0496)；命令上傳與伺服器重演同步協定規格書 (doc_spec_1609) §3；PROG-2-12551
/**
 * RivalTradeCommands — 他國通商命令（rival.trade）在本機 adapter 的處理器。
 *
 * 玩家只送「和哪國、哪條路線、要收到多少」；邦交、交戰、存量、本季次數由宿主（GameSession.tradeWithRival）判定，
 * 黃金走錢包權威。成交後把「當下是否結盟、哪一季」寫進命令紀錄，伺服器用共用報價重演（RivalTradePricing）。
 * 純邏輯，不 import cc。
 *
 * Unity 對照：像一個 CommandHandler，收到按鈕的請求後交給遊戲邏輯，再把成交明細記進要上傳的日誌。
 */
import { ApiError } from '../../../shared/api/ApiErrors';
import { rivalTradeOutput, type TradeResource } from '../../../shared/economy/RivalTradePricing';
import type { LocalApiAdapter } from './LocalApiAdapter';
import type { WalletAuthority } from './WalletCommands';

export interface RivalTradeHostResult {
    ok: boolean;
    message: string;
    give?: { resource: TradeResource; amount: number };
    get?: { resource: TradeResource; amount: number };
    /** 成交當下與該國是否結盟（決定買糧是否打折） */
    allied: boolean;
    /** 成交的絕對季序 */
    season: number;
}

/** 通商權威 port：單機由 GameSession 實作 */
export interface RivalTradeHost {
    tradeWithRival(
        nationId: string, routeId: string, amount: number,
        wallet: { gold: number; spend: (n: number) => void; grant: (n: number) => void },
    ): Promise<RivalTradeHostResult>;
}

const ALLOWED_ARGS = ['nationId', 'routeId', 'amount'];

export function registerRivalTradeCommands(
    adapter: LocalApiAdapter,
    getHost: () => RivalTradeHost | null,
    getWallet: () => WalletAuthority | null,
): void {
    adapter.register('rival.trade', async (args) => {
        const extra = Object.keys(args).filter(k => ALLOWED_ARGS.indexOf(k) < 0);
        if (extra.length > 0) throw new ApiError('FORBIDDEN_FIELD', `rival.trade 不收 ${extra.join('、')}（是否結盟與季序由遊戲判定）`);
        const { nationId, routeId, amount } = args;
        if (typeof nationId !== 'string' || nationId.length === 0) throw new ApiError('INVALID_SCHEMA', 'nationId 不可為空');
        if (typeof routeId !== 'string' || routeId.length === 0) throw new ApiError('INVALID_SCHEMA', 'routeId 不可為空');
        if (typeof amount !== 'number' || !Number.isInteger(amount) || amount <= 0) throw new ApiError('INVALID_SCHEMA', 'amount 必須是正整數');
        const host = getHost();
        if (!host) throw new ApiError('MAINTENANCE', '通商宿主尚未綁定');
        const wallet = getWallet();
        if (!wallet) throw new ApiError('WALLET_UNAVAILABLE', '錢包尚未就緒');
        const goldWallet = {
            gold: wallet.balance('gold'),
            spend: (n: number) => {
                if (!wallet.spend('gold', n)) throw new ApiError('INSUFFICIENT_BALANCE', `黃金不足，需要 ${n}`);
            },
            grant: (n: number) => {
                if (!wallet.credit) throw new ApiError('WALLET_UNAVAILABLE', '錢包不接受入帳');
                wallet.credit('gold', n);
            },
        };
        const res = await host.tradeWithRival(nationId, routeId, amount, goldWallet);
        if (!res.ok || !res.give || !res.get) throw new ApiError('INVALID_SCHEMA', res.message);
        const recordArgs = { nationId, routeId, amount, allied: res.allied, season: res.season };
        return {
            result: { give: res.give, get: res.get, message: res.message },
            events: [{ evt: 'inventory.changed', data: { reason: 'rival.trade', nationId, give: res.give, get: res.get } }],
            recordArgs,
            output: rivalTradeOutput(recordArgs),
        };
    });
}
