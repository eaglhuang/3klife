/**
 * ScoutGapOwners — 戰前偵查「推薦檢核」缺口標籤對應到「我方哪些武將擁有該戰法」（純邏輯，不依賴 cc）
 *
 * - 擁有來源：名冊武將的 learnedTactics（規格 id）加 tacticSlots（戰法庫 id）；通用計謀不計。
 * - 標籤比對沿用 LoadoutCheck.loadoutTagsOf（與戰場端、推薦檢核同一張對照表）。
 * - 占用判定沿用 BattleRoster.checkDeployable 的結果（呼叫端傳入 DeployCheck），本模組不重新定義占用規則。
 * - 文案不在這裡：只回傳結構化結果，由 ScoutPanelController 以 i18n 組字。
 */
import type { DeployBlockReason, DeployCheck } from './BattleRoster';
import { loadoutTagsOf, type TacticCounterTagTable } from './LoadoutCheck';

export type GapOwnerStatus = 'available' | 'busy' | 'unavailable';

/** 面板最多直接列出的武將數，其餘以「等 N 人」帶過 */
export const GAP_OWNER_SHOWN_LIMIT = 3;

/** 忙碌類原因：出大廳任務、被占用矩陣擋、培育中；都只是「現在不方便」，不是永久不能出戰 */
const BUSY_REASONS: readonly DeployBlockReason[] = ['on-hall-mission', 'occupied', 'in-nurture'];

export interface GapOwnerSource {
    id: string;
    name: string;
    /** 已學戰法（規格 id）與戰法槽上的戰法（戰法庫 id）合併後的清單；可含重複 */
    tacticIds: readonly string[];
    deploy: DeployCheck;
}

export interface GapOwnerEntry {
    generalId: string;
    name: string;
    /** 該武將在此標籤下擁有的戰法名（去重、依來源順序） */
    tacticNames: string[];
    status: GapOwnerStatus;
}

export interface GapOwnerGroup {
    /** 對策標籤，例如「破城」 */
    tag: string;
    /** 擁有者：可出征在前，其次忙碌，最後暫不可出征；同狀態保持名冊順序 */
    owners: GapOwnerEntry[];
}

/** 出征狀態：所有阻擋原因都屬忙碌類才算忙碌；任一硬性原因（死亡、被俘、退役、未畢業、體力不足）即暫不可出征 */
export function gapOwnerStatusOf(deploy: DeployCheck): GapOwnerStatus {
    if (deploy.eligible) return 'available';
    return deploy.reasons.every((reason) => BUSY_REASONS.includes(reason)) ? 'busy' : 'unavailable';
}

const STATUS_RANK: Readonly<Record<GapOwnerStatus, number>> = { available: 0, busy: 1, unavailable: 2 };

/**
 * 每個缺口標籤列出擁有該標籤戰法的我方武將。
 * 沒有任何人擁有時 owners 為空陣列（呼叫端據此顯示「目前無人擁有」）。
 */
export function buildGapOwnerGroups(
    gaps: readonly string[],
    sources: readonly GapOwnerSource[],
    tagTable: TacticCounterTagTable,
    nameOf: (tacticId: string) => string,
): GapOwnerGroup[] {
    const tagIndex = sources.map((source) => {
        const byTag = new Map<string, string[]>();
        for (const tacticId of new Set(source.tacticIds)) {
            if (!tacticId) continue;
            const name = nameOf(tacticId);
            for (const tag of loadoutTagsOf([tacticId], tagTable)) {
                const names = byTag.get(tag) ?? [];
                if (!names.includes(name)) names.push(name);
                byTag.set(tag, names);
            }
        }
        return { source, byTag };
    });

    return gaps.map((tag) => {
        const owners: GapOwnerEntry[] = [];
        for (const { source, byTag } of tagIndex) {
            const tacticNames = byTag.get(tag);
            if (!tacticNames) continue;
            owners.push({ generalId: source.id, name: source.name, tacticNames: [...tacticNames], status: gapOwnerStatusOf(source.deploy) });
        }
        owners.sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status]);
        return { tag, owners };
    });
}

/**
 * 名冊 learnedTactics 有兩種寫法：規格 id（TAC_*、tactic-*）直接沿用；中文顯示名（如「兵不厭詐」）
 * 依戰法庫 displayName 反查 id。查無對應的名稱不猜、不自創對照，放進 unresolved 供回報。
 */
export function resolveOwnedTacticIds(
    entries: readonly string[],
    libraryNameToId: ReadonlyMap<string, string>,
): { ids: string[]; unresolved: string[] } {
    const ids: string[] = [];
    const unresolved: string[] = [];
    for (const entry of entries) {
        if (!entry) continue;
        if (entry.startsWith('TAC_') || entry.startsWith('tactic-')) {
            ids.push(entry);
            continue;
        }
        const id = libraryNameToId.get(entry);
        if (id) ids.push(id);
        else unresolved.push(entry);
    }
    return { ids, unresolved };
}
