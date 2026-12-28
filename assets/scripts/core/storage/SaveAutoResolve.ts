/**
 * SaveAutoResolve — 手機存檔與雲端存檔誰蓋誰（純函式，只供設計與測試，不接呼叫端；總PM 20261228-1558）。
 * 手機為主、不跳二選一、不看手機時鐘。遊戲編號沿用 npcPlayerId（每開一條新遊戲重抽）。
 * 「重新開始換掉的舊編號」不是存檔欄位：由呼叫端另記（手機本機紀錄／伺服器帳號紀錄）。
 * 「還原上一局」會撤銷該判斷：呼叫端用 noteRestore 更新紀錄；雲端紀錄要等上傳驗證通過後才改，期間以手機的 revivedGameIds 為準。
 */
import { isPristineSave, type SaveCarryFields } from '../services/SaveCarryFields';

export interface SaveSummary {
    accountId: string | null;
    gameId: string | null;
    /** 舊檔或被舊版改寫過（號碼不可信）為 null */
    seq: number | null;
    year: number;
    season: number;
    /** 讀得完整且有武將名冊 */
    complete: boolean;
    pristine: boolean;
    /** 這一側知道「已被重新開始換掉」的遊戲編號 */
    retiredGameIds: readonly string[];
    /** 「還原上一局」拿回來的編號：另一側若還記為已換掉，不採信 */
    revivedGameIds: readonly string[];
}

/** 一支手機對編號的紀錄 */
export interface RetiredRecord { retired: readonly string[]; revived: readonly string[] }

const without = (list: readonly string[], id: string): string[] => list.filter((x) => x !== id);

/** 重新開始：oldId 被換掉 */
export function noteRestart(record: RetiredRecord, oldId: string): RetiredRecord {
    return { retired: [...without(record.retired, oldId), oldId], revived: without(record.revived, oldId) };
}

/** 還原上一局：restoredId 撤銷換掉，目前這局 replacedId 改記為換掉 */
export function noteRestore(record: RetiredRecord, restoredId: string, replacedId: string | null): RetiredRecord {
    const next = { retired: without(record.retired, restoredId), revived: [...without(record.revived, restoredId), restoredId] };
    return replacedId && replacedId !== restoredId ? noteRestart(next, replacedId) : next;
}

/**
 * 伺服器帳號紀錄（只有設計與測試，未部署）：手機上傳時附上自己的紀錄，上傳驗證通過才合併。
 * 之後伺服器對 retired 內編號的推送應拒收、拉取時回報 retired，讓另一台裝置不把舊局推回。
 */
export function mergeAccountRetired(account: readonly string[], phone: RetiredRecord, verified: boolean): string[] {
    if (!verified) return [...account];
    return Array.from(new Set(account.concat(phone.retired))).filter((id) => !phone.revived.includes(id));
}

export interface SummarizableSave extends SaveCarryFields {
    savedAt: string;
    npcPlayerId?: string;
    roster?: unknown;
    gameTime?: { currentYear?: number; currentSeason?: number };
}

export function summarizeSave(save: SummarizableSave, accountId: string | null, retiredGameIds: readonly string[] = [],
    revivedGameIds: readonly string[] = []): SaveSummary {
    const year = save.gameTime?.currentYear;
    const season = save.gameTime?.currentSeason;
    return {
        accountId,
        gameId: save.npcPlayerId || null,
        seq: save.progressSeq?.at === save.savedAt ? save.progressSeq.n : null,
        year: year ?? 0,
        season: season ?? 0,
        complete: Array.isArray(save.roster) && save.roster.length > 0 && typeof year === 'number' && typeof season === 'number',
        pristine: isPristineSave(save),
        retiredGameIds,
        revivedGameIds,
    };
}

export interface SaveDecision {
    /** use-local＝手機照玩並送驗證；keep-both＝兩份都不動（不詢問） */
    action: 'use-local' | 'adopt-cloud' | 'keep-both';
    reason: 'not-comparable' | 'no-cloud' | 'restarted' | 'fresh-device' | 'local-ahead' | 'cloud-ahead' | 'incomplete' | 'nothing';
    /** 覆蓋前要先備份的那一份；備份寫不成就不可覆蓋 */
    backup: 'local' | 'cloud' | null;
    /** 「已接回第 X 年 X 季的進度」 */
    notice: { year: number; season: number } | null;
}

const decide = (action: SaveDecision['action'], reason: SaveDecision['reason'], backup: SaveDecision['backup'] = null,
    notice: SaveDecision['notice'] = null): SaveDecision => ({ action, reason, backup, notice });

function useLocal(local: SaveSummary, reason: SaveDecision['reason'], backup: SaveDecision['backup']): SaveDecision {
    return local.complete ? decide('use-local', reason, backup) : decide('keep-both', 'incomplete');
}

function adopt(cloud: SaveSummary, reason: SaveDecision['reason'], hasLocal: boolean): SaveDecision {
    return cloud.complete
        ? decide('adopt-cloud', reason, hasLocal ? 'local' : null, { year: cloud.year, season: cloud.season })
        : decide('keep-both', 'incomplete');
}

export function resolveSaves(local: SaveSummary | null, cloud: SaveSummary | null): SaveDecision {
    // 沒登入或不同帳號不比對
    if ([local, cloud].some((s) => s !== null && !s.accountId) || (local && cloud && local.accountId !== cloud.accountId)) {
        return decide('keep-both', 'not-comparable');
    }
    if (!cloud) return local ? useLocal(local, 'no-cloud', null) : decide('keep-both', 'nothing');
    if (!local) return adopt(cloud, 'fresh-device', false);
    const sameGame = !!local.gameId && local.gameId === cloud.gameId;
    if (!sameGame) {
        // 重新開始過：被換掉的那條永遠不蓋回來
        if (cloud.gameId && local.retiredGameIds.includes(cloud.gameId)) return useLocal(local, 'restarted', 'cloud');
        if (local.gameId && cloud.retiredGameIds.includes(local.gameId) && !local.revivedGameIds.includes(local.gameId)) {
            return adopt(cloud, 'restarted', true);
        }
        // 重灌後自動開的新局
        if (local.pristine) return adopt(cloud, 'fresh-device', true);
    }
    // 缺名冊或讀不完整：不覆蓋任何一份
    if (!local.complete || !cloud.complete) return decide('keep-both', 'incomplete');
    const bySeq = sameGame && local.seq !== null && cloud.seq !== null ? Math.sign(local.seq - cloud.seq) : 0;
    const ahead = bySeq || Math.sign(local.year - cloud.year) || Math.sign(local.season - cloud.season);
    if (ahead < 0) return adopt(cloud, 'cloud-ahead', true);
    return useLocal(local, 'local-ahead', sameGame ? null : 'cloud');
}

/** 送驗證的結果：手機一律照玩不倒退；通過雲端才更新，沒過記原因 */
export function afterVerify(result: { ok: boolean; reason?: string } | null): { keepPending: boolean; cloudUpdated: boolean; failureReason: string | null } {
    if (!result) return { keepPending: true, cloudUpdated: false, failureReason: null };
    return { keepPending: false, cloudUpdated: result.ok, failureReason: result.ok ? null : result.reason ?? 'unknown' };
}
