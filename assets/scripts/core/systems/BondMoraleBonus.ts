// @spec-source → 感情加成試算-1223.md（甲案，總PM 2026-12-23 核准）
/**
 * BondMoraleBonus — 出戰名單內武將好感（配對友誼 friendshipPairs，-100~100）換算成部隊士氣的純邏輯（不依賴 cc）。
 *
 * 規則：好感 ≥ 40 → 士氣 +1；≥ 80 → +2。整份出戰名單只取「最高那一對」，不相加，最多 +2。
 * 缺資料（沒有配對、值非數字）視為 0。只有一般單機關卡（BOND_MORALE_ALLOWED_KINDS）套用，未標類型一律不套用。
 * 出戰名單＝主將＋副將＋軍師（出戰畫面看到的三位），開戰前算一次、整場固定；手牌虎符的來源武將不計入。
 * 與義兄弟同陣下限（SWORN_DEPLOY_MORALE）取較大者，不疊加（見 BattleController.applyDeployMorale）。
 * 不新增存檔欄位：好感值沿用既有 friendshipPairs，由場景注入查詢函式。
 */

export const BOND_MORALE_TIER1_AT = 40;
export const BOND_MORALE_TIER2_AT = 80;
export const BOND_MORALE_MAX = 2;

/**
 * 套用感情加成的戰場類型（正面表列）：只有明確標成一般單機關卡才開；
 * 沒標、未知、排行／競技這類類型一律關閉。目前 encounters.json 的 battleKind 有 field／siege／defense，field＝一般野戰關。
 */
export const BOND_MORALE_ALLOWED_KINDS: ReadonlyArray<string> = ['field'];

/** 這種戰場類型要不要套用感情加成：只認 BOND_MORALE_ALLOWED_KINDS，缺省視為關閉 */
export function isBondMoraleBattle(battleKind: string | null | undefined): boolean {
  return typeof battleKind === 'string' && BOND_MORALE_ALLOWED_KINDS.includes(battleKind);
}

/** 單一配對好感 → 士氣加成（0／1／2） */
export function bondMoraleForValue(value: number | null | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  if (value >= BOND_MORALE_TIER2_AT) return 2;
  if (value >= BOND_MORALE_TIER1_AT) return 1;
  return 0;
}

export interface BondPairResult {
  /** 士氣加成 0～2 */
  bonus: number;
  /** 好感最高的那一對武將 id；沒有加成時為 null */
  pair: [string, string] | null;
  value: number;
}

/** 在出戰名單內找好感最高的一對並換算加成；名單重複 id 只算一次。 */
export function bestBondPairOf(lineupIds: Iterable<string>, pairValue: (a: string, b: string) => number): BondPairResult {
  const ids = Array.from(new Set(Array.from(lineupIds).filter((id) => !!id)));
  let bestValue = 0;
  let best: [string, string] | null = null;
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const v = pairValue(ids[i], ids[j]);
      if (typeof v === 'number' && Number.isFinite(v) && v > bestValue) {
        bestValue = v;
        best = [ids[i], ids[j]];
      }
    }
  }
  const bonus = Math.min(BOND_MORALE_MAX, bondMoraleForValue(bestValue));
  return bonus > 0 ? { bonus, pair: best, value: bestValue } : { bonus: 0, pair: null, value: 0 };
}

/** 出戰名單：主將＋副將＋軍師（依序、去空、去重） */
export function bondRosterOf(commanderId: string | null | undefined, deputyId: string | null | undefined, strategistId: string | null | undefined): string[] {
  return Array.from(new Set([commanderId, deputyId, strategistId].filter((id): id is string => typeof id === 'string' && id.length > 0)));
}

/**
 * 戰鬥輸入裡的感情加成紀錄：存名單與戰場類型，bonus 只是留底。
 * 伺服器不採信 bonus，用 verifyBondMoraleInput 依名單與自己的好感資料重算。
 */
export interface BondMoraleInput {
  kind: string | null;
  roster: string[];
  bonus: number;
}

/** 依戰場類型與名單算加成（客戶端開戰前與伺服器重算共用同一個函式） */
export function computeBondMorale(kind: string | null | undefined, roster: Iterable<string>, pairValue: (a: string, b: string) => number): number {
  if (!isBondMoraleBattle(kind)) return 0;
  return bestBondPairOf(roster, pairValue).bonus;
}

/** 開戰前一次算好，整場固定；回傳要寫進戰鬥輸入的紀錄 */
export function buildBondMoraleInput(kind: string | null | undefined, roster: readonly string[], pairValue: (a: string, b: string) => number): BondMoraleInput {
  return { kind: typeof kind === 'string' ? kind : null, roster: [...roster], bonus: computeBondMorale(kind, roster, pairValue) };
}

/** 伺服器重算：只看 kind 與 roster，回傳權威加成；客戶端送來的 bonus 只用來判斷是否作假（claimedMatches） */
export function verifyBondMoraleInput(input: Readonly<BondMoraleInput>, pairValue: (a: string, b: string) => number): { bonus: number; claimedMatches: boolean } {
  const roster = Array.isArray(input?.roster) ? input.roster.filter((id) => typeof id === 'string') : [];
  const bonus = computeBondMorale(input?.kind, roster.slice(0, 3), pairValue);
  return { bonus, claimedMatches: input?.bonus === bonus };
}

/**
 * 感情加成的伺服器端配對好感查詢：只讀玩家最新 save_snapshot 的 `friendshipPairs`
 * （客戶端 GameSession.exportPairs 寫入，鍵為「小id|大id」，與 FriendshipService._pairKey 同）。
 * 沒有快照、快照無法解析、或 friendshipPairs 不是物件 → available=false，呼叫端回 'bond_morale_unverified'；
 * 快照有效但沒有 friendshipPairs 鍵 → available=true（全部 0）。細節見 bondPairLookupFromSnapshot。
 */
export interface BondPairLookup {
    readonly available: boolean;
    readonly pairValue: (a: string, b: string) => number;
}

/** 友誼合法範圍，與 FriendshipService.ts（_minCap/_maxCap，-100/100）同 */
export const BOND_FRIENDSHIP_MIN = -100;
export const BOND_FRIENDSHIP_MAX = 100;

/**
 * 可用性（伺服器判定，三種明確結果）：
 * - 快照存在且可解析，但沒有 friendshipPairs 鍵 → VERIFIED，每對都是 0。
 *   原因：客戶端在好感表為空時會省略這個鍵（不是寫成 {}），所以「沒有鍵」代表「確定沒有好感」，
 *   刪掉鍵最多只會讓加成變 0，不會讓玩家多拿加成，因此可以當作已核對。
 * - friendshipPairs 是一般物件 → VERIFIED，缺的配對視為 0。
 * - UNVERIFIED（available=false，呼叫端回 'bond_morale_unverified'）只在這幾種情況：
 *   沒有快照（undefined／空字串）、快照無法解析、快照根不是物件、
 *   friendshipPairs 鍵存在但不是一般物件（null、陣列、字串、數字等）。
 * 每個配對值：必須是有限數字，夾到 [-100, 100]；非數字（字串、NaN、null、物件）視為缺，取 0。
 */
export function bondPairLookupFromSnapshot(body: string | undefined | null): BondPairLookup {
    const none: BondPairLookup = { available: false, pairValue: () => 0 };
    if (!body) return none;
    let root: unknown;
    try {
        root = JSON.parse(body);
    } catch {
        return none;
    }
    if (!root || typeof root !== 'object' || Array.isArray(root)) return none;
    const obj = root as Record<string, unknown>;
    let map: Record<string, unknown> = {};
    if ('friendshipPairs' in obj) {
        const pairs = obj.friendshipPairs;
        if (!pairs || typeof pairs !== 'object' || Array.isArray(pairs)) return none;
        map = pairs as Record<string, unknown>;
    }
    return {
        available: true,
        pairValue: (a, b) => {
            if (!a || !b || a === b) return 0;
            const v = map[a < b ? `${a}|${b}` : `${b}|${a}`];
            if (typeof v !== 'number' || !Number.isFinite(v)) return 0;
            return Math.max(BOND_FRIENDSHIP_MIN, Math.min(BOND_FRIENDSHIP_MAX, v));
        },
    };
}
