/**
 * AcademyFlowWiring — 學府修業流程的宿主依賴組裝（純邏輯，不依賴 cc）。
 *
 * 把「支援編組輸入」與「童言收錄」兩組依賴從大廳拉出來，讓大廳只負責餵資料（名冊、收藏狀態、設定檔），
 * 組裝規則集中在這裡好測：
 * - 支援編組：自有候選由控制器帶入（目前挑得到的教官卡），借用候選來自好友快照（沒有好友時為空清單，編組畫面只排自有格）。
 * - 童言收錄：解鎖對象＝孩子的父母加兩位傳承師；收錄寫入走 collection.unlock，狀態讀自收藏權威狀態。
 *
 * Unity 對照：像一個 Installer／Factory，把場景裡散落的依賴組成一個設定物件交給 Presenter。
 */
import type { AcademyBorrowGroupRules } from '../../core/systems/nurture/AcademyBorrowCandidates';
import { borrowedCardKeyOf, commitBorrow, createEmptyAcademyBorrowLedger, normalizeAcademyBorrowLedger, type AcademyBorrowLedger, type AcademyBorrowRules, type BorrowableGeneralSnapshot } from '../../core/systems/nurture/AcademyBorrowedSupport';
import type { NpcFriendMentor } from '../../core/systems/NpcFriendMentor';
import type { AcademyKidQuoteTriggerConfig, KidQuoteCandidate } from '../../core/systems/nurture/AcademyKidQuoteTrigger';
import { whimsyCollectionOwners } from '../../core/systems/nurture/AcademyWhimsy';
import type { CollectionDefV1, CollectionStateV1 } from '../../shared/collection/CollectionRules';
import type { WhimsyUnlockWrite } from '../../shared/collection/AcademyWhimsyCollection';
import type { AcademySupportFormationInput, AcademySupportFormationState, AcademySupportOwnCandidate } from './AcademySupportFormationView';
import { ACADEMY_ENERGY_MAX, ACADEMY_STAT_CAP, ACADEMY_STAT_KEYS, type AcademyStateSnapshot } from '../../core/systems/nurture/AcademyTypes';
import { clampMood } from '../../core/systems/nurture/AcademyGrowthRules';
import type { AcademySummerEventPick } from '../../core/systems/nurture/AcademySummerEventPicker';
import type { AcademyFlowKidQuoteDeps } from './AcademyFlowController';

/**
 * 把夏訓事件的數值套到快照（回傳新快照，不改傳入的）：
 * 五維夾在 0～ACADEMY_STAT_CAP，心情走 clampMood，精力夾在 0～快照的 energyMax（缺值 ACADEMY_ENERGY_MAX；review12 #4）。
 */
export function applyAcademySummerEvent(state: Readonly<AcademyStateSnapshot>, pick: Readonly<AcademySummerEventPick>): AcademyStateSnapshot {
    const stats = { ...state.stats };
    for (const key of ACADEMY_STAT_KEYS) {
        const delta = pick.statDelta[key];
        if (typeof delta === 'number' && Number.isFinite(delta)) stats[key] = Math.max(0, Math.min(ACADEMY_STAT_CAP, Math.floor(stats[key] + delta)));
    }
    const energy = Math.max(0, Math.min(state.energyMax ?? ACADEMY_ENERGY_MAX, Math.floor(state.energy + pick.energyDelta)));
    return { ...state, stats, energy, mood: clampMood((state.mood ?? clampMood(undefined)) + pick.moodDelta) };
}

/** 傳承師取幾位（童言收錄的擁有者＝父母＋這幾位） */
export const KID_QUOTE_TEACHER_COUNT = 2;

export interface SupportFormationWiringOptions {
    rules: AcademyBorrowRules;
    groupRules: AcademyBorrowGroupRules;
    ledger(): AcademyBorrowLedger;
    /** 好友與他玩家可借的武將快照；沒有好友系統時回空陣列 */
    snapshots(): readonly BorrowableGeneralSnapshot[];
    /** 借用人（玩家）id */
    borrowerId(): string;
    /** 目前回合（入學前為 1） */
    turn(): number;
}

/** 組出控制器要的 supportFormationInput：自有候選由控制器帶入，沒有自有候選的子嗣不走編組（回 null） */
export function createSupportFormationInput(opts: SupportFormationWiringOptions): (childId: string, own: readonly AcademySupportOwnCandidate[]) => AcademySupportFormationInput | null {
    return (_childId, own) => {
        if (own.length === 0) return null;
        return {
            ownCandidates: own,
            snapshots: opts.snapshots(),
            ledger: opts.ledger(),
            rules: opts.rules,
            groupRules: opts.groupRules,
            borrowerId: opts.borrowerId(),
            turn: opts.turn(),
        };
    };
}

/** 好友教官轉成可借快照：原主＝好友 id、借的是他的支援卡武將；羈絆用星等（借用時再依 bondCap 夾限） */
export function npcFriendSnapshots(friends: readonly NpcFriendMentor[]): BorrowableGeneralSnapshot[] {
    return friends.map((f) => ({ ownerId: f.friendId, generalId: f.supportTemplateId, displayName: f.displayName, bond: f.star }));
}

/**
 * 借用紀錄：編組確定時把借用格記進帳本（同一學年次數與同卡冷卻由 commitBorrow 把關）。
 * 帳本由宿主存檔：initial 帶入讀檔後的帳本，每次記帳成功呼叫 onChange 讓宿主寫回學府存檔（PROG-2-11766）；
 * 借不成（規則擋下）時不記。
 */
export function createBorrowRecorder(opts: Pick<SupportFormationWiringOptions, 'rules' | 'snapshots' | 'borrowerId' | 'turn'> & { initial?: AcademyBorrowLedger; onChange?(ledger: AcademyBorrowLedger): void }): { ledger(): AcademyBorrowLedger; onConfirm(state: Readonly<AcademySupportFormationState>): boolean } {
    let ledger = opts.initial ? normalizeAcademyBorrowLedger(opts.initial) : createEmptyAcademyBorrowLedger();
    return {
        ledger: () => ledger,
        onConfirm: (state) => {
            // 沒借人視為成功；找不到快照或被規則擋下回 false，讓控制器提示玩家（review14 #3）
            if (!state.borrowedCardKey) return true;
            const snapshot = opts.snapshots().find((s) => borrowedCardKeyOf(s.ownerId, s.generalId) === state.borrowedCardKey);
            if (!snapshot) return false;
            const outcome = commitBorrow(ledger, opts.rules, { borrowerId: opts.borrowerId(), snapshot, turn: opts.turn() });
            if (!outcome) return false;
            ledger = outcome.ledger;
            opts.onChange?.(ledger);
            return true;
        },
    };
}

export interface KidQuoteWiringOptions {
    state(): CollectionStateV1;
    def: CollectionDefV1;
    entries: readonly KidQuoteCandidate[];
    config: AcademyKidQuoteTriggerConfig;
    /** 孩子的父母 id（查不到的略過） */
    parentIdsOf(childId: string): readonly (string | undefined)[];
    incarnation?(): number;
    /** 寫入收藏（接 collection.unlock） */
    unlock(write: WhimsyUnlockWrite): void | Promise<void>;
}

/** 組出控制器要的 kidQuote 依賴 */
export function createKidQuoteDeps(opts: KidQuoteWiringOptions): AcademyFlowKidQuoteDeps {
    return {
        state: opts.state,
        def: () => opts.def,
        candidates: () => opts.entries,
        config: () => opts.config,
        owners: (childId, teacherIds) => whimsyCollectionOwners(
            opts.parentIdsOf(childId).filter((id): id is string => typeof id === 'string' && id !== ''),
            teacherIds.slice(0, KID_QUOTE_TEACHER_COUNT),
        ),
        incarnation: opts.incarnation,
        collect: opts.unlock,
    };
}
