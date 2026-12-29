/**
 * LordAttackNotice — 諸侯來攻玩家城：換季提示的「同季只一次」與來攻日誌（純邏輯，不依賴 cc）
 *
 * - 同季只跳一次守城提示：已看記在本機（和 WarShowSeen 同一種做法），不是存檔欄位；換季號變了才會再跳。
 * - 待守的戰事不因為看過提示而消失：守城戰仍在 GameSession.pendingLordDefense，出征時照舊會問。
 * - 日誌句子沿用舊來犯的「X 來犯」（RivalWorldEvents.battleWorldEvents 同一句）。
 */
import { PLAYER_LORD_ID } from '../../shared/lords/WorldState';
import type { WorldWar } from '../../shared/lords/WorldTruth';
import type { WorldEventInput } from '../systems/RivalWorldEvents';
import type { SeenStorage } from './WarShowSeen';
import { defaultKeyValueStore } from '../api/remote/ServerLink';

const keyOf = (clanUuid: string): string => `ucuf.lord-attack.notice.${clanUuid}`;

/** 這一季的來攻提示是不是已經跳過了（讀不到或壞掉就當沒跳過） */
export function lordAttackNoticeSeen(storage: SeenStorage, clanUuid: string, season: number): boolean {
    try {
        const raw = JSON.parse(storage.getItem(keyOf(clanUuid)) ?? 'null') as { season?: unknown } | null;
        return !!raw && raw.season === season;
    } catch {
        return false;
    }
}

/** 拿不到本機儲存時的記憶體後備（同一行程內有效） */
const lordAttackMemory = new Map<string, string>();
const lordAttackMemoryStore: SeenStorage = {
    getItem: (k) => lordAttackMemory.get(k) ?? null,
    setItem: (k, v) => { lordAttackMemory.set(k, v); },
};

/** 來攻提示的已跳過紀錄存放：本機儲存優先，拿不到才退回記憶體 */
export function lordAttackNoticeStore(local: SeenStorage | null = defaultKeyValueStore()): SeenStorage {
    return local ?? lordAttackMemoryStore;
}

/** 開新局：清掉這個 clanUuid 的來攻已跳過紀錄（同種子會撞同一個 clanUuid，不清就漏跳） */
export function clearLordAttackNoticeSeen(storage: SeenStorage, clanUuid: string): void {
    try { storage.setItem(keyOf(clanUuid), 'null'); } catch { /* 寫不進去就維持原樣 */ }
}

/** 記下這一季已經跳過來攻提示；寫不進去就下次再跳 */
export function markLordAttackNoticeSeen(storage: SeenStorage, clanUuid: string, season: number): void {
    try { storage.setItem(keyOf(clanUuid), JSON.stringify({ season })); } catch { /* 寫不進去就下次再跳 */ }
}

/**
 * 本季新冒出來、打玩家城的戰事 → 日誌一行「X 來犯」。
 * before＝季推進前的戰事清單，只有 warId 不在裡面的才算新的（同一場戰事不重複記）。
 */
export function newLordAttackLogInputs(
    season: number,
    before: readonly WorldWar[],
    after: readonly WorldWar[],
    nameOf: (lordId: string) => string,
): WorldEventInput[] {
    const known = new Set(before.map((w) => w.warId));
    return after
        .filter((w) => !known.has(w.warId) && w.defenderId === PLAYER_LORD_ID)
        .map((w): WorldEventInput => ({ season, kind: 'attack', source: 'ai', nationId: w.attackerId, message: `${nameOf(w.attackerId)} 來犯` }));
}
