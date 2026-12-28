// @spec-source → 俘虜處理系統（POW_Record）；PROG-2-12381 虎牢關俘虜改指定名單
import { battleSeedOf } from './BattleResume';
import { SeededRandom } from './SeededRandom';
/**
 * EncounterCaptive — 本關俘虜名單（純邏輯，不依賴 cc）
 *
 * 關卡資料 captiveGeneralIds 有填：打贏後依序遞補，敵方主將不被俘（落敗撤走）。
 * 沒填：維持原規則，俘虜敵方主將。
 * 「玩家已擁有／已在待處置／已在監獄」的判斷由 GameSession.capturePrisoner 負責（回傳 null 就換下一位）。
 */
export interface CaptiveEncounterShape {
    enemyGeneralId?: string;
    captiveGeneralIds?: readonly string[];
    battleKind?: string;
    /** 世界大地圖戰役（親自指揮出征） */
    worldCampaign?: boolean;
}

export type CaptureBattleKind = 'field' | 'siege' | 'defense' | 'extreme' | 'worldCampaign';

export type CaptureRules = Readonly<Record<CaptureBattleKind, boolean>>;

/** 資料讀不到時的值：與 data/capture-rules.json 相同 */
export const DEFAULT_CAPTURE_RULES: CaptureRules = Object.freeze({
    field: false, siege: false, defense: false, extreme: false, worldCampaign: true,
});

export function parseCaptureRules(raw: unknown): CaptureRules {
    const src = (raw as { enemyGeneralCapture?: Record<string, unknown> } | null | undefined)?.enemyGeneralCapture;
    const out: Record<CaptureBattleKind, boolean> = { ...DEFAULT_CAPTURE_RULES };
    for (const kind of Object.keys(out) as CaptureBattleKind[]) {
        const value = src?.[kind];
        if (typeof value === 'boolean') out[kind] = value;
    }
    return out;
}

/** 親自指揮打贏後抓到人的機率（百分比）；資料讀不到時的值與 data/capture-rules.json 相同 */
export const DEFAULT_CAPTURE_CHANCE_PERCENT = 40;

export function parseCaptureChance(raw: unknown): number {
    const value = (raw as { captureChancePercent?: unknown } | null | undefined)?.captureChancePercent;
    return typeof value === 'number' && value >= 0 && value <= 100 ? value : DEFAULT_CAPTURE_CHANCE_PERCENT;
}

/** 只看存檔編號和這一場的場次號（開戰準備時就定了）：重開、重結算同一場結果不變，不動主亂數 */
export function rollCapture(saveId: string, claimId: string, percent: number): boolean {
    return new SeededRandom(battleSeedOf(0, saveId, `capture|${claimId}`)).next() * 100 < percent;
}

/** 現有入口的戰鬥（大地圖戰役還沒有入口，不算）全部抓不到時為 true */
export function captureClosed(rules: CaptureRules): boolean {
    return !(rules.field || rules.siege || rules.defense || rules.extreme);
}

/** 這一場算哪一種戰鬥；查不到遭遇當一般野戰 */
export function captureBattleKindOf(encounter: CaptiveEncounterShape | null | undefined, extreme: boolean): CaptureBattleKind {
    if (extreme) return 'extreme';
    if (encounter?.worldCampaign) return 'worldCampaign';
    const kind = encounter?.battleKind;
    return kind === 'siege' || kind === 'defense' ? kind : 'field';
}

/** 這關打贏後可抓的武將 id，依優先順序；空陣列代表這關不出俘虜 */
export function captiveCandidateIds(encounter: CaptiveEncounterShape | null | undefined, fallbackEnemyId: string | null): string[] {
    const listed = encounter?.captiveGeneralIds;
    if (Array.isArray(listed) && listed.length > 0) {
        return Array.from(new Set(listed.filter((id): id is string => typeof id === 'string' && id.length > 0)));
    }
    // 大地圖戰役名單空＝只剩君主，君主不能抓
    if (encounter?.worldCampaign) return [];
    const enemyId = encounter?.enemyGeneralId ?? fallbackEnemyId;
    return enemyId ? [enemyId] : [];
}

/** 依序嘗試每位候選，第一個抓成功就停；回傳抓到的結果與 id */
export async function captureFirstAvailable<T>(
    ids: readonly string[],
    tryCapture: (id: string) => Promise<T | null>,
): Promise<{ id: string; result: T } | null> {
    for (const id of ids) {
        const result = await tryCapture(id);
        if (result) return { id, result };
    }
    return null;
}
