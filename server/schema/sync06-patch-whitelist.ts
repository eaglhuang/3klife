// @spec-source → 同步API規格書.md §3 /sync/delta、§5 錯誤碼 E002、§7 步驟 5（JSON Pointer 路徑白名單）；SYNC-06（PROG-2-1396）
/**
 * sync06-patch-whitelist — /sync/delta 的 JSON Patch 路徑白名單（純 TS，不連資料庫）
 *
 * 規則：
 *   - op 只接受 add／remove／replace（非 RFC 6902 或其他 op 回 E002）。
 *   - path 必須是 JSON Pointer 且指向存檔的頂層欄位（不接受空字串的整份覆寫）。
 *   - 頂層欄位必須在 SYNC_PATCH_ROOT_KEYS 內；其餘一律拒絕。
 *   - 任何一段路徑是 __proto__／constructor／prototype 一律拒絕（防原型污染）。
 *
 * 暫定（規格沒寫白名單內容，可逆）：
 *   - 白名單取自客戶端存檔快照 PlayerSaveSnapshot 的頂層欄位，由 tests/ServerSchemaSync06.test.ts
 *     對照 assets/scripts/core/services/PlayerSaveService.ts 的實際定義，欄位增減時測試會失敗提醒。
 *
 * Unity 對照：像伺服器端的 Save 欄位白名單，客戶端只能改 Schema 允許的欄位，其他欄位就算送來也不寫入。
 */

import { validateEconomyNestedPatch } from './sync06-economy-nested';
import { checkKnownItemIds, KNOWN_PRODUCT_ITEM_IDS } from './sync06-known-items';

/** PlayerSaveSnapshot 的 頂層欄位（與客戶端存檔定義同步）。 */
export const SYNC_PATCH_ROOT_KEYS: readonly string[] = [
    'schemaVersion',
    'saveVersion',
    'randomState',
    'savedAt',
    'gameTime',
    'roster',
    'nurture',
    'academy',
    'deck',
    'leadGeneralId',
    'discoveryLevel',
    'discoveryExp',
    'inventory',
    'oracleCount',
    'military',
    'economy',
    'marketListings',
    'generalProductStock',
    'groceryMarket',
    'allyAid',
    'generalSeasonProductSeason',
    'lifeEncounter',
    'lifePractice',
    'streetEncounter',
    'streetEvent',
    'prison',
    'clearedStageIds',
    'favoriteGeneralIds',
    'hallAssignments',
    'dynamicRelations',
    'relationEventKeys',
    'npcPlayerId',
    'npcMemory',
    'generalMind',
    'legacyCount',
    'legendaryMentoringUsedIds',
    'firstMeetGeneralIds',
    'itemMeta',
    'rewardMeta',
    'questState',
    'collectionState',
    'storyMeta',
    'occupancy',
    'lifeSkills',
    'lifeWishClaimed',
    'seasonDigest',
    'familyState',
    'officerState',
    'sandtableMarkersPlaced',
    'sandtableMarkerTerritories',
    'governanceAssignments',
    'autoGovernance',
    'magistrateUid',
    'territories',
    'journalEntries',
    'territoryLevel',
    'cityEconomy',
    'territoryUpgradePending',
    'farewellLetters',
    'loginStreak',
    'sevenDayJourney',
    'dailySubsidy',
    'monthlyCard',
    'officerTrial',
    'paidFeatureQuota',
    'openingOffers',
    'playerLogs',
    'dailyNews',
    'morningReport',
    'generalDispatch',
    'offlineBattleSnapshots',
    'tournament',
    'wishPool',
    'offlineInteractionLog',
    'sandtableUnlockHistory',
    'startingTalisman',
    'lastBattleClaimId',
    'familySystemUnlocked',
    'matchmakerFirstVisitDone',
    'amiTutor',
    'openingPhase',
    'enrollGrantDay',
    'itemAcquisitionLog',
    'aiAdaptiveStreak',
    'clanPrestige',
    'infusionRecords',
    'salaryLedger',
    'grainDelist',
    'extremeTask',
    'pendingSceneGambit',
    'shrineOfferingDay',
    'lifeStreetDay',
    'friendshipSeason',
    'quickResolve',
    'seasonPass',
    'gachaMentorJournal',
    'hallAssignLog',
    'hallIntel',
    'hallWaitSeasons',
    'hallMissions',
    'missionSave',
    'tallyLoyalty',
    'tallyHoldings',
    'tallyCards',
    'inventoryRecords',
    'femaleSources',
    'pendingLifespanDeaths',
    'yearAgingEvents',
    'year1Goals',
    'todayThree',
    'honorWall',
    'idleProposals',
    'stable',
    'gachaPity',
    'gachaWallet',
    'resources',
    'domestic',
    'governanceEvent',
    'governanceBoosts',
    'seasonPersonality',
    'seasonChronicle',
    'seasonChronicleArchive',
    'lineageQueue',
    'factorFeedbackShownIds',
    'lineage',
    'rivals',
    'worldCities',
    'worldWars',
    'worldPacts',
    'worldLordPlans',
    'worldOfficers',
    'worldRulers',
    'pendingAcademyYearSeasons',
    'worldStage',
    'playerOriginId',
    'playerSeatId',
    'hallMapOwners',
    'worldCityOwners',
    'mercenaries',
    'swornPacts',
    'commandOutbox',
    'femaleSystem',
    'onboarding',
    'lastAcademyGraduate',
    'dojoVisits',
    'dojoVisitsSeason',
    'openingLetter',
    'bondPoints',
    'friendBorrowLedger',
    'soulFragments',
    'clanTier',
    'milestoneStage',
    'expertView',
    'clanTradition',
    'clanHall',
    'marriageProposal',
    'familySynergy',
    'pedigreeProbes',
    'hiddenLineageProbes',
    'statProbes',
    'customFactors',
    'travelCountdown',
    'countdown',
    'sortiePresets',
    'breedingBirthRecords',
    'bloodlineChildLedger',
    'findInquiries',
    'funState',
    'bloodlineGrowthEvents',
    'annualRanking',
    'friendships',
    'friendshipPairs',
    'friendshipActionLog',
    'payrollGiftLog',
    'lifeBonds',
    'lifeChildren',
    'lifeStory',
    'lifeGossip',
    'lordDict',
    'lordDeeds',
    'lordSum',
    'lifeProfile',
    'lifeThrow',
];

const ROOT_KEY_SET = new Set(SYNC_PATCH_ROOT_KEYS);
const FORBIDDEN_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype']);
const PATCH_OPS = new Set(['add', 'remove', 'replace']);

/** 解碼 JSON Pointer 的段（先 ~1 再 ~0，符合 RFC 6901）。 */
export function decodeSyncPointerSegments(path: string): string[] {
    return path.slice(1).split('/').map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'));
}

/** 回傳第一個不合規 patch 的說明；全部合規回傳 null。 */
export function validateSyncPatchPaths(
    patches: readonly unknown[],
    knownItemIds: ReadonlySet<string> | null = KNOWN_PRODUCT_ITEM_IDS,
): string | null {
    for (let index = 0; index < patches.length; index++) {
        const patch = patches[index] as { op?: unknown; path?: unknown } | null;
        if (patch === null || typeof patch !== 'object') return `Patch #${index} is not an object.`;
        if (typeof patch.op !== 'string' || !PATCH_OPS.has(patch.op)) return `Patch #${index} has unsupported op.`;
        if (typeof patch.path !== 'string' || !patch.path.startsWith('/')) {
            return `Patch #${index} path must be a JSON Pointer to a save field.`;
        }
        const segments = decodeSyncPointerSegments(patch.path);
        if (!ROOT_KEY_SET.has(segments[0])) return `Patch #${index} path is outside the save whitelist.`;
        if (segments.some((segment) => FORBIDDEN_SEGMENTS.has(segment))) {
            return `Patch #${index} path contains a forbidden segment.`;
        }
        const nestedIssue = validateEconomyNestedPatch(segments, patch.op, (patch as { value?: unknown }).value);
        if (nestedIssue !== null) return `Patch #${index} ${nestedIssue}`;
        const itemIssue = checkKnownItemIds(segments, patch.op, (patch as { value?: unknown }).value, knownItemIds);
        if (itemIssue !== null) return `Patch #${index} ${itemIssue}`;
    }
    return null;
}

/**
 * 驗證 /sync/full 的完整存檔：必須是一般物件（非陣列），
 * 頂層欄位全部在白名單內，且不含原型污染用的欄位名。
 * 回傳第一個問題的說明；全部合規回傳 null。
 */
export function validateSyncFullSaveKeys(saveData: unknown): string | null {
    if (saveData === null || typeof saveData !== 'object' || Array.isArray(saveData)) {
        return 'saveData must be an object.';
    }
    for (const key of Object.keys(saveData as Record<string, unknown>)) {
        if (FORBIDDEN_SEGMENTS.has(key)) return `saveData field "${key}" is forbidden.`;
        if (!ROOT_KEY_SET.has(key)) return `saveData field "${key}" is outside the save whitelist.`;
        const formatIssue = rootFormatIssue(key, (saveData as Record<string, unknown>)[key]) ?? rootSizeIssue(key, (saveData as Record<string, unknown>)[key]);
        if (formatIssue) return `saveData ${formatIssue}`;
    }
    return null;
}

/** 頂層欄位的值型別（取自 PlayerSaveSnapshot 的宣告；object＝一般物件，不含陣列與 null）。 */
export type SyncRootValueKind = 'array' | 'object' | 'number' | 'string' | 'boolean';

/**
 * 頂層欄位 → 值型別。delta 的 add／replace 若直接寫頂層欄位，值型別必須相符；
 * 寫入欄位內部（巢狀路徑）時，頂層欄位必須是 array 或 object。
 * 欄位增減時由 tests/ServerSchemaSync06.test.ts 對照白名單提醒同步。
 */
export const SYNC_ROOT_KEY_KINDS: Readonly<Record<string, SyncRootValueKind>> = {
    schemaVersion: 'number',
    saveVersion: 'string',
    randomState: 'object',
    savedAt: 'string',
    gameTime: 'object',
    roster: 'array',
    nurture: 'object',
    deck: 'array',
    leadGeneralId: 'string',
    discoveryLevel: 'number',
    discoveryExp: 'number',
    inventory: 'object',
    oracleCount: 'number',
    military: 'object',
    economy: 'object',
    marketListings: 'array',
    generalProductStock: 'object',
    groceryMarket: 'object',
    allyAid: 'object',
    generalSeasonProductSeason: 'number',
    lifeEncounter: 'object',
    lifePractice: 'object',
    streetEncounter: 'object',
    streetEvent: 'object',
    grainDelist: 'object',
    todayThree: 'object',
    payrollGiftLog: 'object',
    prison: 'object',
    clearedStageIds: 'array',
    favoriteGeneralIds: 'array',
    hallAssignments: 'object',
    dynamicRelations: 'array',
    relationEventKeys: 'array',
    npcPlayerId: 'string',
    npcMemory: 'object',
    generalMind: 'object',
    legacyCount: 'number',
    legendaryMentoringUsedIds: 'array',
    firstMeetGeneralIds: 'array',
    itemMeta: 'object',
    rewardMeta: 'object',
    questState: 'object',
    collectionState: 'object',
    storyMeta: 'object',
    occupancy: 'array',
    lifeSkills: 'object',
    lifeWishClaimed: 'array',
    familyState: 'object',
    officerState: 'object',
    sandtableMarkersPlaced: 'number',
    sandtableMarkerTerritories: 'array',
    governanceAssignments: 'array',
    autoGovernance: 'boolean',
    magistrateUid: 'string',
    territories: 'array',
    journalEntries: 'array',
    territoryLevel: 'number',
    cityEconomy: 'object',
    territoryUpgradePending: 'number',
    farewellLetters: 'array',
    loginStreak: 'object',
    sevenDayJourney: 'object',
    dailySubsidy: 'object',
    monthlyCard: 'object',
    officerTrial: 'object',
    paidFeatureQuota: 'object',
    openingOffers: 'object',
    playerLogs: 'array',
    dailyNews: 'object',
    morningReport: 'object',
    generalDispatch: 'object',
    offlineBattleSnapshots: 'array',
    tournament: 'object',
    wishPool: 'object',
    offlineInteractionLog: 'array',
    sandtableUnlockHistory: 'array',
    startingTalisman: 'object',
    lastBattleClaimId: 'string',
    familySystemUnlocked: 'boolean',
    matchmakerFirstVisitDone: 'boolean',
    amiTutor: 'object',
    openingPhase: 'string',
    enrollGrantDay: 'string',
    itemAcquisitionLog: 'array',
    aiAdaptiveStreak: 'object',
    clanPrestige: 'number',
    infusionRecords: 'array',
    salaryLedger: 'object',
    extremeTask: 'object',
    pendingSceneGambit: 'object',
    shrineOfferingDay: 'string',
    lifeStreetDay: 'object',
    friendshipSeason: 'object',
    idleProposals: 'object',
    stable: 'object',
    quickResolve: 'object',
    seasonPass: 'object',
    academy: 'object',
    gachaMentorJournal: 'array',
    hallAssignLog: 'array',
    hallIntel: 'object',
    hallWaitSeasons: 'object',
    hallMissions: 'object',
    missionSave: 'object',
    tallyLoyalty: 'object',
    tallyHoldings: 'object',
    tallyCards: 'object',
    inventoryRecords: 'array',
    femaleSources: 'object',
    pendingLifespanDeaths: 'array',
    yearAgingEvents: 'array',
    gachaPity: 'object',
    gachaWallet: 'object',
    resources: 'object',
    domestic: 'object',
    governanceEvent: 'object',
    governanceBoosts: 'array',
    seasonPersonality: 'object',
    seasonChronicle: 'object',
    seasonChronicleArchive: 'array',
    lineageQueue: 'array',
    factorFeedbackShownIds: 'array',
    lineage: 'object',
    rivals: 'object',
    worldCities: 'object',
    worldWars: 'array',
    worldPacts: 'array',
    worldLordPlans: 'object',
    worldOfficers: 'object',
    worldRulers: 'object',
    pendingAcademyYearSeasons: 'number',
    worldStage: 'object',
    playerOriginId: 'string',
    playerSeatId: 'string',
    hallMapOwners: 'object',
    worldCityOwners: 'string',
    mercenaries: 'object',
    femaleSystem: 'object',
    onboarding: 'object',
    lastAcademyGraduate: 'object',
    dojoVisits: 'object',
    dojoVisitsSeason: 'number',
    year1Goals: 'object',
    openingLetter: 'object',
    bondPoints: 'number',
    friendBorrowLedger: 'object',
    soulFragments: 'object',
    clanTier: 'number',
    milestoneStage: 'number',
    expertView: 'boolean',
    marriageProposal: 'object',
    seasonDigest: 'array',
    familySynergy: 'object',
    pedigreeProbes: 'array',
    hiddenLineageProbes: 'array',
    statProbes: 'array',
    clanTradition: 'object',
    clanHall: 'string',
    customFactors: 'array',
    travelCountdown: 'object',
    countdown: 'object',
    sortiePresets: 'object',
    breedingBirthRecords: 'array',
    bloodlineChildLedger: 'object',
    findInquiries: 'object',
    funState: 'object',
    swornPacts: 'object',
    commandOutbox: 'object',
    bloodlineGrowthEvents: 'object',
    annualRanking: 'object',
    honorWall: 'object',
    friendships: 'object',
    friendshipPairs: 'object',
    friendshipActionLog: 'object',
    lifeBonds: 'array',
    lifeChildren: 'array',
    lifeStory: 'object',
    lifeGossip: 'object',
    lordDict: 'string',
    lordDeeds: 'object',
    lordSum: 'object',
    lifeProfile: 'object',
    lifeThrow: 'object',
};

/**
 * 頂層欄位的大小上限（位元組，JSON）（PROG-2-12721）：超過就擋。
 * lifeThrow：4KB（與客戶端 LIFE_THROW_SAVE_MAX_BYTES 相同）。
 */
export const SYNC_ROOT_BYTE_LIMITS: Readonly<Record<string, number>> = {
    lifeThrow: 4096,
};

function rootSizeIssue(key: string, value: unknown): string | null {
    const limit = SYNC_ROOT_BYTE_LIMITS[key];
    if (limit === undefined || value === null || value === undefined) return null;
    return new TextEncoder().encode(JSON.stringify(value)).length > limit ? `field "${key}" is larger than ${limit} bytes.` : null;
}

/**
 * 頂層字串欄位的格式（PROG-2-12719）：不合格式就擋。
 * worldCityOwners：版本碼 "W1:" 加 1～256 字元（每座城一字元），不得含控制字元。
 * 以大地圖組 WorldCityOwnerCode 為準（總PM 12/28 13:00）：城只會往後加，短字串尾端照開局表，所以不鎖死城數。
 */
const ROOT_STRING_FORMATS: Readonly<Record<string, (value: string) => boolean>> = {
    worldCityOwners: (v) => v.startsWith('W1:') && v.length > 3 && v.length <= 3 + 256 && !/[\u0000-\u001f\u007f]/.test(v),
};

function rootFormatIssue(key: string, value: unknown): string | null {
    const check = ROOT_STRING_FORMATS[key];
    if (!check || value === null) return null;
    return typeof value === 'string' && check(value) ? null : `field "${key}" has an invalid format.`;
}

/** 宣告為必填的頂層欄位：不得被設成 null（其餘選填欄位允許 null＝清空）。 */
const REQUIRED_ROOT_KEYS = new Set(['schemaVersion', 'savedAt', 'gameTime', 'roster', 'deck', 'discoveryLevel']);

const MAX_PATCH_VALUE_DEPTH = 32;

function valueKindOf(value: unknown): SyncRootValueKind | 'null' | 'other' {
    if (value === null) return 'null';
    if (Array.isArray(value)) return 'array';
    switch (typeof value) {
        case 'object': return 'object';
        case 'number': return Number.isFinite(value) ? 'number' : 'other';
        case 'string': return 'string';
        case 'boolean': return 'boolean';
        default: return 'other';
    }
}

/** 值內任何一層出現原型污染用的鍵、過深、或非 JSON 型別（undefined／函式／NaN）就回傳說明。 */
function findUnsafeValue(value: unknown, depth: number): string | null {
    if (depth > MAX_PATCH_VALUE_DEPTH) return 'value is nested too deeply.';
    const kind = valueKindOf(value);
    if (kind === 'other') return 'value contains a non-JSON type.';
    if (kind === 'array') {
        for (const item of value as unknown[]) {
            const issue = findUnsafeValue(item, depth + 1);
            if (issue !== null) return issue;
        }
    } else if (kind === 'object') {
        for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
            if (FORBIDDEN_SEGMENTS.has(key)) return `value contains forbidden field "${key}".`;
            const issue = findUnsafeValue(child, depth + 1);
            if (issue !== null) return issue;
        }
    }
    return null;
}

/**
 * 驗證 /sync/delta 每個 patch 的值（路徑本身先由 validateSyncPatchPaths 檢查）：
 *   - add／replace 必須帶 value，且值是純 JSON（無原型污染鍵、不過深）。
 *   - 直接寫頂層欄位時，值型別必須符合 SYNC_ROOT_KEY_KINDS（選填欄位可為 null＝清空，必填欄位不可）。
 *   - 寫入欄位內部時，頂層欄位必須是 array 或 object；array 的下一段必須是索引或 '-'。
 *   - remove 不看值。
 * 回傳第一個問題的說明；全部合規回傳 null。
 */
export function validateSyncPatchValues(patches: readonly unknown[]): string | null {
    for (let index = 0; index < patches.length; index++) {
        const patch = patches[index] as { op?: unknown; path?: unknown; value?: unknown } | null;
        if (patch === null || typeof patch !== 'object' || typeof patch.path !== 'string' || !patch.path.startsWith('/')) {
            return `Patch #${index} is malformed.`;
        }
        const segments = decodeSyncPointerSegments(patch.path);
        const rootKind = SYNC_ROOT_KEY_KINDS[segments[0]];
        if (rootKind === undefined) return `Patch #${index} path is outside the save whitelist.`;

        if (segments.length > 1) {
            if (rootKind !== 'array' && rootKind !== 'object') {
                return `Patch #${index} path goes inside "${segments[0]}", which is not a container.`;
            }
            if (rootKind === 'array' && segments[1] !== '-' && !/^(0|[1-9][0-9]*)$/.test(segments[1])) {
                return `Patch #${index} path has an invalid array index.`;
            }
        }
        if (patch.op === 'remove') continue;

        if (patch.value === undefined) return `Patch #${index} is missing value.`;
        const unsafe = findUnsafeValue(patch.value, 0);
        if (unsafe !== null) return `Patch #${index} ${unsafe}`;
        if (segments.length === 1) {
            const kind = valueKindOf(patch.value);
            if (kind === 'null') {
                if (REQUIRED_ROOT_KEYS.has(segments[0])) return `Patch #${index} cannot clear required field "${segments[0]}".`;
            } else if (kind !== rootKind) {
                return `Patch #${index} value for "${segments[0]}" must be ${rootKind}.`;
            }
            const formatIssue = rootFormatIssue(segments[0], patch.value) ?? rootSizeIssue(segments[0], patch.value);
            if (formatIssue) return `Patch #${index} ${formatIssue}`;
        }
    }
    return null;
}
