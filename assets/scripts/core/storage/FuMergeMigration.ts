/**
 * FuMergeMigration — 傅肜（fu-shou）併入傅彤（fu-tong），讀檔時轉換（純邏輯，不依賴 cc）。
 *
 * 總開關預設關。開啟前還有沒處理的儲存（見 FU_MERGE_BLOCKERS），清空之前不可開。
 * 不升版號、不加欄位、重跑結果不變。
 * 原則：只改「這是哪位武將」的欄位（整個字串等於舊 id，或 | # __ 分隔的一段等於舊 id）；
 * tally-death-…、mentor-…、child-… 這類複合代號是物件自己的編號，不改。
 */

export let FU_MERGE_ENABLED = false;

/** 只給測試用 */
export function setFuMergeForTest(on: boolean): void { FU_MERGE_ENABLED = on; }

/** 開啟前必須處理完的儲存 */
export const FU_MERGE_BLOCKERS: readonly string[] = [
    '索引編碼的欄位（主公事蹟與其字典、人物小傳）：要解碼重編',
    '快照外：mentor_cards（教官卡）、spirit_cards、generals_archive_l5、compact_ancestors、pending_delete_queue',
    '快照外：generals_active、generals_active_ids',
];

const FROM = 'fu-shou';
const TO = 'fu-tong';
const VALUE_MAP: Readonly<Record<string, string>> = {
    [FROM]: TO,
    GEN_SHU_FU_SHOU: 'GEN_SHU_FU_TONG',
    BL_SHU_FU_SHOU: 'BL_SHU_FU_TONG',
};
/** 只改清單上的根欄位；沒列的（含有自己編碼的欄位、待上傳命令原文）原樣保留 */
const ID_ROOTS = new Set(`leadGeneralId favoriteGeneralIds legendaryMentoringUsedIds firstMeetGeneralIds hallAssignments magistrateUid governanceAssignments
economy marketListings groceryMarket generalProductStock prison dynamicRelations relationEventKeys friendships friendshipPairs friendshipActionLog
payrollGiftLog salaryLedger swornPacts marriageProposal familySynergy pedigreeProbes hiddenLineageProbes statProbes generalMind lifeSkills
idleProposals lifeWishClaimed findInquiries lifeBonds lifeChildren lifeStory lifeGossip streetEvent tallyLoyalty tallyHoldings tallyCards
inventoryRecords infusionRecords soulFragments familyState breedingBirthRecords bloodlineChildLedger bloodlineGrowthEvents funState lineage
lineageQueue factorFeedbackShownIds pendingLifespanDeaths yearAgingEvents academy lastAcademyGraduate friendBorrowLedger occupancy questState
hallAssignLog hallMissions missionSave generalDispatch allyAid tournament offlineInteractionLog sortiePresets nurture gachaMentorJournal
rewardMeta itemMeta collectionState storyMeta journalEntries farewellLetters mercenaries femaleSystem femaleSources annualRanking honorWall
worldStage worldOfficers worldRulers rivals npcMemory lifeEncounter lifePractice streetEncounter`.split(/\s+/));
/** 兩邊都有時相加；其餘數字取較高 */
const SUM_ROOTS = new Set(['soulFragments', 'generalProductStock', 'economy', 'salaryLedger']);

const SHOU_BASE: Readonly<Record<string, number>> = { str: 72, int: 48, lea: 62, pol: 40, cha: 63, luk: 45, hp: 1352, ep: 59 };
const TONG_BASE: Readonly<Record<string, number>> = { str: 74, int: 50, lea: 65, pol: 42, cha: 60, luk: 48, hp: 1368, ep: 61 };
/** 天生戰法照傅彤（兵器跟著武將 id，不用另外改） */
const INBORN: Readonly<Record<string, string>> = {
    'tactic-tpl-tally-hundred-steps': 'tactic-insp-lance-thrust',
    'tactic-tpl-you-qi-counter': 'tactic-insp-haste',
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);

function renameText(text: string): string {
    if (Object.prototype.hasOwnProperty.call(VALUE_MAP, text)) return VALUE_MAP[text];
    if (!text.includes(FROM)) return text;
    return text.split(/(\||#|__)/).map((part) => (part === FROM ? TO : part)).join('');
}

/** 兩份同一把鍵的資料合起來：傅彤優先，數字取高（或相加），陣列聯集，缺的補上 */
function merge(tong: unknown, shou: unknown, sum: boolean): unknown {
    if (tong === undefined || tong === null) return shou;
    if (typeof tong === 'number' && typeof shou === 'number') return sum ? tong + shou : Math.max(tong, shou);
    if (typeof tong === 'boolean' && typeof shou === 'boolean') return tong || shou;
    if (Array.isArray(tong) && Array.isArray(shou)) return union(tong, shou);
    if (isObj(tong) && isObj(shou)) {
        const out: Obj = { ...tong };
        for (const [key, value] of Object.entries(shou)) out[key] = merge(out[key], value, sum);
        return out;
    }
    return tong;
}

function union(a: unknown[], b: unknown[]): unknown[] {
    const seen = new Set(a.map((v) => JSON.stringify(v)));
    return a.concat(b.filter((v) => !seen.has(JSON.stringify(v))));
}

function rewrite(value: unknown, sum: boolean): unknown {
    if (typeof value === 'string') return renameText(value);
    if (Array.isArray(value)) {
        const out = value.map((v) => rewrite(v, sum));
        // 只有「id 清單」改名後需要去重；物件列（紀錄、道具）一筆都不能併掉
        const ids = value.includes(FROM) && value.includes(TO);
        return ids ? out.filter((v, i) => v !== TO || out.indexOf(TO) === i) : out;
    }
    if (!isObj(value)) return value;
    const out: Obj = {};
    // 傅彤的鍵先放，傅肜的併進去
    const keys = Object.keys(value).sort((a, b) => Number(renameText(a) !== a) - Number(renameText(b) !== b));
    for (const key of keys) {
        const next = renameText(key);
        const item = rewrite(value[key], sum);
        out[next] = Object.prototype.hasOwnProperty.call(out, next) ? merge(out[next], item, sum) : item;
    }
    return out;
}

/** 傅肜那筆改成傅彤：數值保留成長量、天生戰法換成傅彤的、原本的戰法收進已學 */
function asTong(entry: Obj): Obj {
    const out = rewrite(entry, false) as Obj;
    const retext = (v: unknown): unknown => {
        if (typeof v === 'string') return v.split('傅肜').join('傅彤');
        if (Array.isArray(v)) return v.map(retext);
        if (!isObj(v)) return v;
        return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, retext(x)]));
    };
    const named = retext(out) as Obj;
    const shift = (target: Obj): void => {
        for (const key of Object.keys(SHOU_BASE)) {
            if (typeof target[key] === 'number') target[key] = (target[key] as number) + TONG_BASE[key] - SHOU_BASE[key];
        }
    };
    shift(named);
    if (typeof named.currentHp === 'number') named.currentHp = (named.currentHp as number) + TONG_BASE.hp - SHOU_BASE.hp;
    if (isObj(named.stats)) { const stats = { ...named.stats }; shift(stats); named.stats = stats; }
    if (named.epRating === 'B') named.epRating = 'B+';
    if (Array.isArray(named.tacticSlots)) {
        const kept: string[] = [];
        named.tacticSlots = named.tacticSlots.map((slot) => {
            const id = isObj(slot) ? slot.tacticId : undefined;
            if (!isObj(slot) || typeof id !== 'string' || !INBORN[id]) return slot;
            kept.push(id);
            return { ...slot, tacticId: INBORN[id] };
        });
        if (kept.length) named.learnedTactics = union(Array.isArray(named.learnedTactics) ? named.learnedTactics : [], kept);
    }
    return named;
}

function mergeRoster(roster: unknown[]): unknown[] {
    const shou = roster.filter((g): g is Obj => isObj(g) && g.id === FROM).map(asTong);
    const rest = roster.filter((g) => !(isObj(g) && g.id === FROM)).map((g) => rewrite(g, false));
    if (!shou.length) return rest;
    const at = rest.findIndex((g) => isObj(g) && g.id === TO);
    if (at < 0) return rest.concat(shou);
    const tong = rest[at] as Obj;
    let merged = tong;
    for (const other of shou) {
        const slots = merged.tacticSlots;
        const next = merge(merged, other, false) as Obj;
        // 出戰戰法格照傅彤；傅肜格子裡多出來的收進已學
        if (Array.isArray(slots)) {
            next.tacticSlots = slots;
            const have = new Set(slots.map((s) => (isObj(s) ? s.tacticId : undefined)));
            const extra = (Array.isArray(other.tacticSlots) ? other.tacticSlots : [])
                .map((s) => (isObj(s) ? s.tacticId : undefined))
                .filter((id): id is string => typeof id === 'string' && !have.has(id));
            if (extra.length) next.learnedTactics = union(Array.isArray(next.learnedTactics) ? next.learnedTactics : [], extra);
        }
        merged = next;
    }
    return rest.map((g, i) => (i === at ? merged : g));
}

/** 兩人同一裝備欄都有東西：傅彤的不動，傅肜那件卸回倉庫（不刪） */
function unequipClashes(records: unknown[]): unknown[] {
    const slotOf = (r: Obj): string => `${String(r.Item_Type)}|${String(r.slotId ?? r.Slot_Type)}`;
    const taken = new Set(records.filter((r): r is Obj => isObj(r) && r.equippedBy === TO).map(slotOf));
    return records.map((r) => (isObj(r) && r.equippedBy === FROM && taken.has(slotOf(r)) ? { ...r, equippedBy: null } : r));
}

export function migrateFuMerge(raw: Record<string, unknown>): Record<string, unknown> {
    if (!FU_MERGE_ENABLED) return raw;
    const text = JSON.stringify(raw);
    if (!text.includes(FROM) && !text.includes('FU_SHOU')) return raw;
    const out: Record<string, unknown> = {};
    for (const [root, value] of Object.entries(raw)) {
        if (root === 'roster' && Array.isArray(value)) out[root] = mergeRoster(value);
        else if (!ID_ROOTS.has(root)) out[root] = value;
        else if (root === 'inventoryRecords' && Array.isArray(value)) out[root] = rewrite(unequipClashes(value), false);
        else out[root] = rewrite(value, SUM_ROOTS.has(root));
    }
    return out;
}
