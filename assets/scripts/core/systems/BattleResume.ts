/**
 * BattleResume — 戰鬥中途暫存的資料格式與存讀驗證（純邏輯，不依賴 cc）。
 *
 * 暫存放在本機另一把鑰匙，不進正式存檔、不動 SAVE_VERSION、不上傳。內容是「開場的亂數狀態＋玩家與敵方的每一步操作」，
 * 重開後照原樣重播到中斷點（BattleJournal），所以結果與沒中斷時相同。
 * 每場有編號 battleId＝`battle-${掉寶種子}`，種子由存檔亂數狀態推出（battleSeedOf）。recordBattle 把已結算的編號
 * 跟結算寫進同一份正式存檔；讀暫存時編號已結算就丟，所以清暫存那步沒做到也接不回來（清掉只是收尾）。
 *
 * 畫面層接線的規定（少一項重播就會和沒中斷不同）：
 *   1. 畫面與副將、戰功等事件監聽全部掛好後才重播（副將自動放招、擒將與戰功統計都靠事件）。
 *   2. 開戰準備照原值：委任開關、免費重打身分、缺糧折扣、掉寶種子、出征支援都從 setup 帶回，不讀現在的偏好。
 *   3. 重播後先看 pendingDuelChoice()（要重開單挑窗），再看 interruptedBattleStep()（補完敵方回合）。
 *   4. 同一頁重打：先 detach、清暫存，準備完再掛新的紀錄器。
 *   5. 重播前不可讓玩家進大廳（重播會把亂數源撥回戰鬥當時）。
 *
 * Unity 對照：像把 replay file 寫進 PlayerPrefs 的另一個 key。
 */
export const BATTLE_RESUME_KEY = '3klife.battleResume';
export const BATTLE_RESUME_VERSION = 1;
export const BATTLE_RESUME_TTL_MS = 24 * 60 * 60 * 1000;
/** 以 UTF-16 兩位元組計的上限（瀏覽器實際佔用） */
export const BATTLE_RESUME_MAX_BYTES = 200 * 1024;

/** [控制器方法名, 參數（undefined 以記號保留）, 執行前的亂數狀態, 當時有丟例外記 1] */
export type BattleJournalOp = [string, unknown[], number, 1?];

export interface BattleResumeSnapshot {
    v: number;
    /** 這一場的編號（同 recordBattle 的 battleClaimId） */
    battleId: string;
    ruleVer: number;
    savedAt: number;
    /** 存檔指紋（battleResumeSaveKey）：換存檔、換進度就不接 */
    saveKey: string;
    /** 再進同一場要用的入口參數（IBattleEntryParams），畫面層原樣帶回 */
    entry: unknown;
    setup: {
        /** 開戰準備「之前」的亂數狀態 */
        rng: number;
        /** 勝利掉寶的種子：不帶回來就能靠重開重抽 */
        rewardSeed: number;
        /** 開戰準備完成時的戰場摘要；重開後對不上就不接 */
        digest: string;
        /** 畫面層開戰準備用到、重開後不會自己回來的值（出征支援、折扣旗標等） */
        extra?: unknown;
    };
    ops: BattleJournalOp[];
    /** 最後一步之後的戰場摘要 */
    digest: string;
    turn: number;
}

export interface BattleResumeStorage { getItem(key: string): string | null; setItem(key: string, value: string): void }

export type BattleResumeDiscardReason = 'corrupt' | 'version' | 'expired' | 'save-changed' | 'settled';
export type BattleResumeRead =
    | { status: 'none' }
    | { status: 'ok'; snapshot: BattleResumeSnapshot }
    | { status: 'discard'; reason: BattleResumeDiscardReason };

/**
 * 新一場的掉寶種子（1～0xffffffff）。只由存檔裡的值推出：沒結算就重開拿到同一個（不能靠重開重抽），
 * 結算後上一場編號變了就換新。FNV-1a。
 */
export function battleSeedOf(randomState: number, saveId: string, lastClaimId: string | null): number {
    let h = 0x811c9dc5;
    for (const c of `${randomState}|${saveId}|${lastClaimId ?? ''}`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
    return h || 1;
}

/** 同一份存檔的同一個進度：出征到結算之間這些值不會變，結算或換檔後會變 */
export function battleResumeSaveKey(parts: {
    saveId: string; season: number; leadId: string; leadProgress: string; rosterIds: readonly string[]; cityTroops: number;
    /** 出戰隊伍身上的裝備；換了就不是同一場 */
    team?: string;
}): string {
    return [parts.saveId, parts.season, parts.leadId, parts.leadProgress, parts.cityTroops, [...parts.rosterIds].sort().join(','), ...(parts.team ? [parts.team] : [])].join('|');
}

interface BattleTeamSource {
    readonly inventoryRecords?: readonly { equippedBy?: string | null; slotId?: string | null; Gear_ID?: string | null; Inventory_ID: string }[];
}

/** 出戰那幾位身上的裝備。副手編制不進存檔，名單由呼叫端從暫存帶進來 */
function battleTeamOf(session: BattleTeamSource, members: readonly string[]): string {
    return (session.inventoryRecords ?? [])
        .filter((r) => !!r.equippedBy && members.includes(r.equippedBy))
        .map((r) => `${r.equippedBy}:${r.slotId ?? ''}:${r.Gear_ID ?? r.Inventory_ID}`)
        .sort()
        .join(',');
}

/**
 * 從目前存檔算指紋（寫入與讀取兩邊都用這支）。saveId 用存檔裡固定的玩家擁有者 id（session.clanUuid），
 * 不新增欄位。兵糧可能在大廳自己增減，不列入；兵力不同時重播摘要會擋。
 */
export function battleResumeSaveKeyOfSession(session: BattleTeamSource & {
    readonly clanUuid: string; readonly gameTime: { totalSeasonsElapsed: number };
    readonly clearedStageIds: unknown; readonly tallyCards: object;
}, leadId: string, supportIds: readonly string[] = []): string {
    return battleResumeSaveKey({
        saveId: session.clanUuid, season: session.gameTime.totalSeasonsElapsed, leadId,
        leadProgress: JSON.stringify(session.clearedStageIds), rosterIds: Object.keys(session.tallyCards), cityTroops: 0,
        team: battleTeamOf(session, [leadId, ...supportIds]),
    });
}

/** 寫入；超過上限或本機儲存不可用回 false（不影響戰鬥），超過上限時連舊的一起清掉，避免接回舊進度 */
export function writeBattleResume(storage: BattleResumeStorage | null, snapshot: BattleResumeSnapshot): boolean {
    if (!storage) return false;
    try {
        const text = JSON.stringify(snapshot);
        if (text.length * 2 > BATTLE_RESUME_MAX_BYTES) { clearBattleResume(storage); return false; }
        storage.setItem(BATTLE_RESUME_KEY, text);
        return true;
    } catch {
        // 寫不進去（例如配額滿）時舊的不能留，否則接回較早的進度等於悔棋
        clearBattleResume(storage);
        return false;
    }
}

/** 暫存停在半個回合時，畫面層要補做的步驟（和 TurnFlowManager 中斷收尾相同） */
export function interruptedBattleStep(ops: readonly BattleJournalOp[]): 'none' | 'enemy-turn' | 'enemy-finalize' {
    for (let i = ops.length - 1; i >= 0; i -= 1) {
        const name = ops[i][0];
        if (name === 'finalizeEnemyTurn' || name === 'advanceTurn' || name === 'finalizeAdvanceTurn') return 'none';
        if (name === 'resolveEnemyTurn') return 'enemy-finalize';
        if (name === 'resolvePlayerTurn') return 'enemy-turn';
    }
    return 'none';
}

export function clearBattleResume(storage: BattleResumeStorage | null): void {
    try { storage?.setItem(BATTLE_RESUME_KEY, ''); } catch { /* 本機儲存不可用 */ }
}

export function readBattleResume(
    storage: BattleResumeStorage | null, now: number, ruleVer: number, saveKey: string,
    /** session.lastBattleClaimId */
    settledBattleId: string | null,
): BattleResumeRead {
    let text: string | null = null;
    try { text = storage?.getItem(BATTLE_RESUME_KEY) ?? null; } catch { return { status: 'none' }; }
    if (!text) return { status: 'none' };
    let s: BattleResumeSnapshot;
    try { s = JSON.parse(text) as BattleResumeSnapshot; } catch { return { status: 'discard', reason: 'corrupt' }; }
    if (!s || typeof s !== 'object') return { status: 'discard', reason: 'corrupt' };
    if (s.v !== BATTLE_RESUME_VERSION || s.ruleVer !== ruleVer) return { status: 'discard', reason: 'version' };
    const opOk = (op: unknown): boolean => Array.isArray(op) && typeof op[0] === 'string' && Array.isArray(op[1]) && Number.isInteger(op[2]);
    if (!Array.isArray(s.ops) || !s.ops.every(opOk) || !s.setup || !Number.isInteger(s.setup.rng) || !Number.isInteger(s.setup.rewardSeed)
        || typeof s.setup.digest !== 'string' || typeof s.battleId !== 'string' || typeof s.digest !== 'string' || !Number.isFinite(s.savedAt)) return { status: 'discard', reason: 'corrupt' };
    if (s.battleId === settledBattleId) return { status: 'discard', reason: 'settled' };
    if (now - s.savedAt > BATTLE_RESUME_TTL_MS) return { status: 'discard', reason: 'expired' };
    if (s.saveKey !== saveKey) return { status: 'discard', reason: 'save-changed' };
    return { status: 'ok', snapshot: s };
}
