/**
 * LobbyAttackAlert — 本季被他國攻打、還沒點開大地圖看過（純邏輯，不依賴 cc）
 *
 * 只放記憶體、不寫存檔。每次換季整個換掉（沒被打就熄），快轉期間改成累加；點大廳「圖」鈕就熄；
 * 記 clanUuid，換了存檔不會帶過去。
 */
let pending: { readonly clanId: string; readonly count: number } | null = null;

/** accumulate＝快轉中：加到已記的場數上（快轉開始時呼叫端先 ackAttackAlert） */
export function noteSeasonAttacks(clanId: string, count: number, accumulate = false): void {
    const total = count + (accumulate ? unseenAttackCount(clanId) : 0);
    pending = total > 0 ? { clanId, count: total } : null;
}

export function unseenAttackCount(clanId: string): number {
    return pending && pending.clanId === clanId ? pending.count : 0;
}

export function ackAttackAlert(): void {
    pending = null;
}

export const ATTACK_TOAST_KEY = 'lobby.rival.attack_toast';

/** 翻譯鍵還沒進主翻譯檔時用內建中文 */
export function attackToastText(t: (key: string, line: string) => string, line: string): string {
    const text = t(ATTACK_TOAST_KEY, line);
    return !text || text === ATTACK_TOAST_KEY ? `敵軍來犯！${line}` : text;
}
