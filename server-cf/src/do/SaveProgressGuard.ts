/**
 * SaveProgressGuard：帳號已有進度時，拒收會弄丟較新進度的整份存檔（PROG-2-12723）。
 * 總PM 12/29 04:50 第 3 點、11:41：pristine 加遊戲編號（npcPlayerId）與 progressSeq 倒退兩個都看。
 * - 雲端那份沒有流水號（舊版客戶端寫的）→ 不擋，照舊收。
 * - 上傳的是剛開的新局（pristine）→ 擋。
 * - 遊戲編號不同（別的一局蓋過來）→ 擋。
 * - 流水號比雲端小（舊手機沒接回就上傳）→ 擋；相同或更大照收（重送、離線玩很久）。
 * Unity 對照：像存檔管理器在覆寫前先比對 SaveSlot 的版本號，比較舊就不覆寫。
 */
export type ProgressRejectReason = 'pristine' | 'game-changed' | 'seq-regressed';

const rec = (v: unknown): Record<string, unknown> | undefined => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : undefined);
const seqOf = (v: unknown): number | undefined => {
    const n = rec(rec(v)?.progressSeq)?.n;
    return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
};

export function progressRejectReason(stored: unknown, incoming: unknown): ProgressRejectReason | null {
    const cloud = rec(stored);
    const next = rec(incoming);
    if (!cloud || !next) return null;
    const cloudSeq = seqOf(cloud);
    if (cloudSeq === undefined) return null;
    if (next.pristine === true) return 'pristine';
    if (typeof cloud.npcPlayerId === 'string' && typeof next.npcPlayerId === 'string' && cloud.npcPlayerId !== next.npcPlayerId) return 'game-changed';
    const nextSeq = seqOf(next);
    return nextSeq !== undefined && nextSeq < cloudSeq ? 'seq-regressed' : null;
}
