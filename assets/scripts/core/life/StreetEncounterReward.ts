/**
 * StreetEncounterReward — 街頭奇遇謝禮銀兩入帳（純邏輯，不依賴 cc）
 * wallet.earn 可能失敗（API 回 ok:false 或丟例外）；失敗時不能顯示「收到銀兩」。
 */
export interface EncounterEarnApi {
    cmd(name: string, args: Record<string, unknown>): Promise<{ ok: boolean }>;
}

export type EncounterEarnOutcome = 'none' | 'earned' | 'failed';

export async function earnEncounterSilver(api: EncounterEarnApi, silver: number): Promise<EncounterEarnOutcome> {
    if (!(silver > 0)) return 'none';
    try {
        const res = await api.cmd('wallet.earn', { currency: 'silver', amount: silver, reason: 'street-encounter' });
        return res.ok === true ? 'earned' : 'failed';
    } catch {
        return 'failed';
    }
}
