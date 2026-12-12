// @spec-source → NPC 台詞中台全球快取鍵與配額規格書 (doc_spec_1612) §1、§3；PROG-2-11661
/**
 * DialogueKey — 台詞快取鍵（零依賴，不 import cc；客戶端與伺服器共用）。
 *
 * 原則：快取鍵＝所有會影響台詞的變因。鍵**直接從送往中台的請求本體推導**，
 * 所以請求多了任何會送進 LLM 的欄位，鍵就跟著變；分類表沒登記的欄位由契約測試擋下。
 *
 * 個人內容（存檔 id、記憶原文）不進全球鍵：請求帶了它們就標成 personal scope，
 * 本機快取以存檔區隔，伺服器全球庫不可收（SRV-04 第 1、7 章）。
 *
 * Unity 對照：像 Addressables 的 bundle hash——任何會改變輸出的輸入沒算進 hash，就會讀到舊快取。
 */
import { sha256, toHex, utf8Encode } from '../foundation/Sha256';

/** 中台請求欄位省略時的預設值；客戶端送出前與快取鍵共用同一份，避免「省略」與「明寫預設」分成兩把鍵 */
export const DIALOGUE_REQUEST_DEFAULTS = {
    toneMode: 'in-character',
    locale: 'zh-TW',
    speechContextMode: 'life_chat',
    llmModelPreset: 'fallback_chain',
    maxChars: 90,
} as const;

/** 字數上限分段：請求的 maxChars 先收進這些值再送，控制鍵數 */
export const DIALOGUE_MAX_CHARS_BUCKETS: readonly number[] = [20, 40, 80, 160];

export function maxCharsBucketOf(maxChars: number | undefined): number {
    const n = maxChars ?? DIALOGUE_REQUEST_DEFAULTS.maxChars;
    for (const b of DIALOGUE_MAX_CHARS_BUCKETS) if (n <= b) return b;
    return DIALOGUE_MAX_CHARS_BUCKETS[DIALOGUE_MAX_CHARS_BUCKETS.length - 1];
}

/** 送往中台的請求在本檔看得到的形狀（結構型別，對齊 core/services/NpcDialogueService 的 NpcDialogueRequest） */
export interface DialogueKeySource {
    generalId: string;
    contextKey?: string;
    selectedKeywordKeys?: readonly string[];
    toneMode?: string;
    locale?: string;
    speechContextMode?: string;
    llmModelPreset?: string;
    maxChars?: number;
    saveId?: string;
    memoryContext?: unknown;
    schemaVersion?: number;
    personality?: string;
    gender?: string;
    age?: number;
    selfPronoun?: string;
    mood?: string;
    relationBucket?: number;
    worldPhase?: string;
    scene?: string;
    interaction?: Record<string, unknown>;
}

/**
 * 每個頂層請求欄位怎麼進鍵：
 * - key：原值（或預設值）進鍵
 * - personal：個人內容；有值時鍵標 personal scope（只用雜湊區隔存檔，不放原文）
 * 新增請求欄位必須在這裡登記，否則 DialogueKeyCoverage 測試失敗。
 */
export const DIALOGUE_REQUEST_FIELD_COVERAGE: Readonly<Record<keyof DialogueKeySource, 'key' | 'personal'>> = {
    generalId: 'key',
    contextKey: 'key',
    selectedKeywordKeys: 'key',
    toneMode: 'key',
    locale: 'key',
    speechContextMode: 'key',
    llmModelPreset: 'key',
    maxChars: 'key',
    saveId: 'personal',
    memoryContext: 'personal',
    schemaVersion: 'key',
    personality: 'key',
    gender: 'key',
    age: 'key',
    selfPronoun: 'key',
    mood: 'key',
    relationBucket: 'key',
    worldPhase: 'key',
    scene: 'key',
    interaction: 'key',
};

/** SRV-04 第 3 章的鍵欄位（名稱對齊規格；額外加 locale、gender、age、contextKey、interaction 全欄位） */
export interface DialogueCacheKeyParts {
    promptVer: string;
    locale: string;
    modelPreset: string;
    toneMode: string;
    speechContextMode: string;
    maxCharsBucket: number;
    generalId: string;
    personality: string;
    gender: string;
    age: number | null;
    selfPronounBucket: string;
    mood: string;
    relationBucket: number | null;
    worldPhase: string;
    scene: string;
    contextTag: string;
    /** interaction 的全部欄位（type、targetKind、targetId、eventId…），依鍵名排序後入鍵 */
    interaction: Record<string, unknown>;
    /** 玩家選的關鍵詞（selectedKeywordKeys 與 interaction.keywordKeys 的聯集），排序後入鍵 */
    keywordKeys: string[];
    /** 封閉記憶標籤；記憶原文改標籤之前一律為空（SRV-04 第 4 章第 2 點，後續卡） */
    memoryTags: string[];
    /** global：可進全球庫；personal：帶存檔或記憶原文，只能留在本機／玩家 DO */
    scope: 'global' | 'personal';
    /** personal 時用來區隔存檔的雜湊（不含原文） */
    personalRef?: string;
}

function stable(value: unknown): string {
    if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
    if (Array.isArray(value)) return `[${value.map((v) => stable(v)).join(',')}]`;
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).filter((k) => obj[k] !== undefined).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${stable(obj[k])}`).join(',')}}`;
}

function sha256Hex(text: string): string {
    return toHex(sha256(utf8Encode(text)));
}

function sortedUnique(values: readonly unknown[]): string[] {
    return Array.from(new Set(values.filter((v): v is string => typeof v === 'string'))).sort();
}

/** 由請求本體推導快取鍵欄位 */
export function dialogueKeyPartsOf(req: Readonly<DialogueKeySource>): DialogueCacheKeyParts {
    const d = DIALOGUE_REQUEST_DEFAULTS;
    const interaction: Record<string, unknown> = { ...(req.interaction ?? {}) };
    const interactionKeywords = Array.isArray(interaction.keywordKeys) ? (interaction.keywordKeys as unknown[]) : [];
    delete interaction.keywordKeys;
    const memoryTags = Array.isArray(interaction.memoryTags) ? sortedUnique(interaction.memoryTags as unknown[]) : [];
    delete interaction.memoryTags;
    const hasMemory = req.memoryContext !== undefined && req.memoryContext !== null;
    const personal = Boolean(req.saveId) || hasMemory;
    const parts: DialogueCacheKeyParts = {
        promptVer: `v${req.schemaVersion ?? 1}`,
        locale: req.locale ?? d.locale,
        modelPreset: req.llmModelPreset ?? d.llmModelPreset,
        toneMode: req.toneMode ?? d.toneMode,
        speechContextMode: req.speechContextMode ?? d.speechContextMode,
        maxCharsBucket: req.maxChars ?? d.maxChars,
        generalId: req.generalId,
        personality: req.personality ?? '',
        gender: req.gender ?? '',
        age: req.age ?? null,
        selfPronounBucket: req.selfPronoun ?? '',
        mood: req.mood ?? '',
        relationBucket: req.relationBucket ?? null,
        worldPhase: req.worldPhase ?? '',
        scene: req.scene ?? '',
        contextTag: req.contextKey ?? '',
        interaction,
        keywordKeys: sortedUnique([...(req.selectedKeywordKeys ?? []), ...interactionKeywords]),
        memoryTags,
        scope: personal ? 'personal' : 'global',
    };
    if (personal) parts.personalRef = sha256Hex(stable({ saveId: req.saveId ?? '', memory: hasMemory ? req.memoryContext : null })).slice(0, 16);
    return parts;
}

/** 快取鍵字串（穩定序列化，人看得懂；本機 Map 鍵用它） */
export function dialogueCacheKeyOf(req: Readonly<DialogueKeySource>): string {
    return `dk2:${stable(dialogueKeyPartsOf(req))}`;
}

/** 快取鍵雜湊（伺服器全球庫的主鍵；客戶端與伺服器同一份函式） */
export function dialogueCacheKeyHash(req: Readonly<DialogueKeySource>): string {
    return sha256Hex(dialogueCacheKeyOf(req));
}
