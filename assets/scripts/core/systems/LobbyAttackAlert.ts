/**
 * LobbyAttackAlert — 本季被他國攻打、還沒點開大地圖看過（純邏輯，不依賴 cc）
 *
 * 只放記憶體、不寫存檔。每次換季整個換掉（沒被打就熄），快轉期間改成累加；點大廳「圖」鈕熄紅點、點提示條收提示；
 * 記 clanUuid，換了存檔不會帶過去。
 */
let pending: { readonly clanId: string; readonly count: number } | null = null;
let notice: { readonly clanId: string; readonly lines: readonly string[] } | null = null;

/** lines＝這一季每場來犯一句；accumulate＝快轉中：接在還沒看的後面，一律不清掉 */
export function noteSeasonAttacks(clanId: string, lines: readonly string[], accumulate = false): void {
    const total = lines.length + (accumulate ? unseenAttackCount(clanId) : 0);
    const all = accumulate ? [...attackNoticeLines(clanId), ...lines] : [...lines];
    pending = total > 0 ? { clanId, count: total } : null;
    notice = all.length > 0 ? { clanId, lines: all } : null;
}

export function unseenAttackCount(clanId: string): number {
    return pending && pending.clanId === clanId ? pending.count : 0;
}

/** 點「圖」鈕：熄紅點 */
export function ackAttackAlert(): void {
    pending = null;
}

export function attackNoticeLines(clanId: string): readonly string[] {
    return notice && notice.clanId === clanId ? notice.lines : [];
}

/** 點提示條：收掉 */
export function dismissAttackNotice(): void {
    notice = null;
}

/** 換局（開新局／讀別局）：紅點與提示條整個清掉，不靠 clanUuid 過濾（同種子會撞） */
export function clearAttackAlerts(): void {
    pending = null;
    notice = null;
}

export const ATTACK_TOAST_KEY = 'lobby.rival.attack_toast';

/** 翻譯鍵還沒進主翻譯檔時用內建中文 */
export function attackToastText(t: (key: string, line: string) => string, line: string): string {
    const text = t(ATTACK_TOAST_KEY, line);
    return !text || text === ATTACK_TOAST_KEY ? `敵軍來犯！${line}` : text;
}
