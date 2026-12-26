// @spec-source → NPC人性化規格書.md (doc_spec_0176)；PROG-2-1429 依建檔紀錄補標出處
import { UCUFLogger, LogCategory } from '../utils/UCUFLogger';
import { readNpcBrainEnv, resolveNpcBrainBaseUrl } from './NpcBrainEndpoint';
import { DIALOGUE_REQUEST_DEFAULTS } from '../../shared/dialogue/DialogueKey';

export interface NpcKeywordOption {
    keywordKey: string;
    label: string;
    fullLabel?: string | null;
    uiLabelMaxChars?: number | null;
    confidence: number;
    sourceRefs?: string[];
}

export interface NpcKeywordOptionsResponse {
    generalId: string;
    keywordVersion: string;
    categories: Record<string, NpcKeywordOption[]>;
}

export interface NpcContextOption {
    contextKey: string;
    label: string;
    sourceType: string;
    confidence: number;
    evidenceRefs: string[];
}

export interface NpcContextOptionsResponse {
    generalId: string;
    options: NpcContextOption[];
}

export interface NpcInteractionEventPayload {
    saveId: string;
    generalId: string;
    eventType: string;
    summary: string;
    keywords?: string[];
    playerAction?: string | null;
    generalReaction?: string | null;
    isMilestone?: boolean;
}

export interface NpcInteractionEventResponse {
    ok: boolean;
    eventId: string;
}

export interface NpcGeneralMemory {
    saveId: string;
    generalId: string;
    schemaVersion: number;
    shortTerm: string;
    longTerm: string;
    playerProfile: string;
    promises: string;
    lastCompressedIdx: number;
    uncompressedCount: number;
    lastCompressedAt?: string | null;
}

export interface NpcGeneralMemoryContext {
    saveId: string;
    shortTerm?: string | null;
    longTerm?: string | null;
    playerProfile?: string | null;
    promises?: string | null;
}

export interface NpcMemoryCompressRequest {
    saveId: string;
    generalId: string;
    force?: boolean;
}

export interface NpcMemoryWriteResponse {
    ok: boolean;
}

export type NpcDialogueLocale = 'zh-TW' | 'en' | 'ja';
export type NpcDialogueSpeechContextMode = 'life_chat' | 'encounter_speech' | 'inner_monologue' | 'meeting_statement';
export type NpcDialogueModelPreset = 'fallback_chain' | 'gemini_pro' | 'gemini_flash' | 'gemini_flash_lite' | 'qwen2_5_7b' | 'qwen2_5_3b' | 'deepseek_r1_7b' | 'local_llama_env';

export interface NpcDialogueRequest {
    generalId: string;
    contextKey?: string;
    selectedKeywordKeys: string[];
    toneMode?: string;
    locale?: NpcDialogueLocale;
    speechContextMode?: NpcDialogueSpeechContextMode;
    llmModelPreset?: NpcDialogueModelPreset;
    maxChars?: number;
    saveId?: string;
    memoryContext?: NpcGeneralMemoryContext | null;
    /** v2（中台台詞庫）：schemaVersion=2 時以下欄位必須全部填齊，缺了中台回 422；由 DialogueContextBuilder 產生 */
    schemaVersion?: number;
    personality?: string;
    /** 說話者性別 'M'／'F'、年齡、自稱（SpeakerVoice 算出）：中台 prompt 要求台詞用此自稱，快取鍵也含自稱 */
    gender?: 'M' | 'F';
    age?: number;
    selfPronoun?: string;
    mood?: string;
    relationBucket?: number;
    worldPhase?: string;
    scene?: string;
    interaction?: Record<string, unknown>;
}

export interface NpcDialogueResponse {
    generalId: string;
    contextKey?: string | null;
    locale?: NpcDialogueLocale;
    speechContextMode?: NpcDialogueSpeechContextMode;
    llmModelPreset?: NpcDialogueModelPreset;
    text: string;
    evidenceRefs: string[];
    usedEvidenceRefs?: string[];
    unresolvedEvidenceRefs?: string[];
    resolutionTrace?: string[];
    usedKeywords: Array<{
        keywordKey: string;
        category: string;
        label: string;
        sourceRefs: string[];
    }>;
    rejectedKeywordKeys: string[];
    fallbackUsed: boolean;
    generationMode: string;
    /** 暫定（中台未實作）：這組參數全世界第一次產生且通過檢查 */
    firstEver?: boolean;
    /** 暫定（中台未實作）：中台快取命中（不是現場產生） */
    cacheHit?: boolean;
    provider?: string | null;
    model?: string | null;
    providerTrace?: string[];
    qualityWarnings?: string[];
    repairUsed?: boolean;
}

export interface NpcDialogueKeywordSelection extends NpcKeywordOption {
    category: string;
}

/** 離線退避設定：連線失敗後等待時間逐次加倍，上限 maxMs；成功一次就歸零。 */
export interface NpcOfflineBackoffConfig { baseMs: number; factor: number; maxMs: number }
export const DEFAULT_NPC_OFFLINE_BACKOFF: Readonly<NpcOfflineBackoffConfig> = { baseMs: 1000, factor: 2, maxMs: 5 * 60 * 1000 };
/** 單次請求預設逾時（毫秒），可用 setRequestTimeoutMs 改 */
export const DEFAULT_NPC_REQUEST_TIMEOUT_MS = 6000;

/**
 * 離線退避（純邏輯）：連續失敗 n 次後，要等 baseMs × factor^(n-1)（不超過 maxMs）才准再送。
 * 等待期間 canSend 回 false，呼叫端不送網路請求；第一次失敗才算「新離線」（讓呼叫端只警告一次）。
 */
export class NpcOfflineBackoff {
    private _failures = 0;
    private _nextAllowedMs = 0;
    private _warned = false;

    constructor(private _config: NpcOfflineBackoffConfig = { ...DEFAULT_NPC_OFFLINE_BACKOFF }) {}

    public configure(config: Partial<NpcOfflineBackoffConfig>): void {
        this._config = { ...this._config, ...config };
    }

    public get failures(): number { return this._failures; }

    /** 現在可不可以送請求（從沒失敗過，或退避期已滿） */
    public canSend(nowMs: number): boolean {
        return this._failures === 0 || nowMs >= this._nextAllowedMs;
    }

    /** 目前是否處於「離線且還在等」的狀態 */
    public isOffline(nowMs: number): boolean {
        return !this.canSend(nowMs);
    }

    /** 記一次失敗；回傳 true 代表這是離線後第一次警告（之後都回 false，直到成功復線） */
    public recordFailure(nowMs: number): boolean {
        this._failures += 1;
        const wait = Math.min(this._config.maxMs, this._config.baseMs * Math.pow(this._config.factor, this._failures - 1));
        this._nextAllowedMs = nowMs + wait;
        const first = !this._warned;
        this._warned = true;
        return first;
    }

    public recordSuccess(): void {
        this._failures = 0;
        this._nextAllowedMs = 0;
        this._warned = false;
    }
}

export class NpcDialogueService {
    private readonly _backoff = new NpcOfflineBackoff();
    private _nowMs: () => number = () => Date.now();
    private _timeoutMs = DEFAULT_NPC_REQUEST_TIMEOUT_MS;
    /** 空字串＝未設定中台（公開試玩版）：不發任何請求，呼叫端走本地後備。 */
    private _baseUrl = resolveNpcBrainBaseUrl(readNpcBrainEnv());

    /** 是否有可用的中台位址；false 時所有請求直接失敗、不送網路。 */
    public isConfigured(): boolean {
        return this._baseUrl.length > 0;
    }

    /** 中台目前是否連不上、還在退避等待中（true 時不會送請求；呼叫端該走本機台詞） */
    public isOffline(): boolean {
        return this._backoff.isOffline(this._nowMs());
    }

    /** 設定單次請求逾時（毫秒，至少 500） */
    public setRequestTimeoutMs(ms: number): void {
        this._timeoutMs = Math.max(500, Math.floor(ms));
    }

    public setOfflineBackoff(config: Partial<NpcOfflineBackoffConfig>): void {
        this._backoff.configure(config);
    }

    /** 測試用：換掉時鐘 */
    public setClock(nowMs: () => number): void {
        this._nowMs = nowMs;
    }

    public setBaseUrl(baseUrl: string): void {
        const normalized = baseUrl.trim().replace(/\/$/, '');
        if (!normalized) {
            throw new Error('[NpcDialogueService] baseUrl 不可為空');
        }
        this._baseUrl = normalized;
    }

    public async getKeywordOptions(
        generalId: string,
        categories: string[] = ['person', 'item', 'event'],
        limitPerCategory = 8,
    ): Promise<NpcKeywordOptionsResponse> {
        const query = this._buildQuery({
            generalId,
            categories: categories.join(','),
            limitPerCategory: String(limitPerCategory),
        });
        return this._requestJson<NpcKeywordOptionsResponse>('GET', `/v1/npc/keyword-options?${query}`);
    }


    public async getContextOptions(generalId: string, limit?: number): Promise<NpcContextOptionsResponse> {
        const query = this._buildQuery({
            generalId,
            ...(limit === undefined ? {} : { limit: String(limit) }),
        });
        return this._requestJson<NpcContextOptionsResponse>('GET', `/v1/npc/context-options?${query}`);
    }
    public flattenKeywordOptions(response: NpcKeywordOptionsResponse): NpcDialogueKeywordSelection[] {
        const result: NpcDialogueKeywordSelection[] = [];
        for (const [category, options] of Object.entries(response.categories ?? {})) {
            for (const option of options) {
                result.push({ ...option, category });
            }
        }
        return result;
    }

    public flattenContextOptions(response: NpcContextOptionsResponse): NpcContextOption[] {
        return [...(response.options ?? [])];
    }

    public async requestDialogue(request: NpcDialogueRequest): Promise<NpcDialogueResponse> {
        const payload = {
            generalId: request.generalId,
            contextKey: request.contextKey,
            selectedKeywordKeys: request.selectedKeywordKeys,
            // 預設值與台詞快取鍵共用（shared/dialogue/DialogueKey，PROG-2-11661）
            toneMode: request.toneMode ?? DIALOGUE_REQUEST_DEFAULTS.toneMode,
            locale: request.locale ?? DIALOGUE_REQUEST_DEFAULTS.locale,
            speechContextMode: request.speechContextMode ?? DIALOGUE_REQUEST_DEFAULTS.speechContextMode,
            llmModelPreset: request.llmModelPreset ?? DIALOGUE_REQUEST_DEFAULTS.llmModelPreset,
            maxChars: request.maxChars ?? DIALOGUE_REQUEST_DEFAULTS.maxChars,
            saveId: request.saveId,
            memoryContext: request.memoryContext ?? undefined,
            ...(request.schemaVersion && request.schemaVersion >= 2 ? {
                schemaVersion: request.schemaVersion,
                personality: request.personality,
                gender: request.gender,
                age: request.age,
                selfPronoun: request.selfPronoun,
                mood: request.mood,
                relationBucket: request.relationBucket,
                worldPhase: request.worldPhase,
                scene: request.scene,
                interaction: request.interaction,
            } : {}),
        };
        UCUFLogger.info(LogCategory.DATA, '[NpcDialogueService] requestDialogue', payload);
        const response = await this._requestJson<NpcDialogueResponse>('POST', '/v1/npc/dialogue', payload);
        UCUFLogger.info(LogCategory.DATA, '[NpcDialogueService] requestDialogue response', {
            generalId: response.generalId,
            locale: response.locale ?? null,
            speechContextMode: response.speechContextMode ?? null,
            llmModelPreset: response.llmModelPreset ?? null,
            provider: response.provider ?? null,
            model: response.model ?? null,
            providerTrace: response.providerTrace ?? [],
            qualityWarnings: response.qualityWarnings ?? [],
            repairUsed: response.repairUsed ?? false,
            usedEvidenceRefs: response.usedEvidenceRefs ?? [],
            textPreview: response.text.slice(0, 64),
        });
        return response;
    }

    public async recordInteractionEvent(request: NpcInteractionEventPayload): Promise<NpcInteractionEventResponse> {
        const payload = {
            saveId: request.saveId,
            generalId: request.generalId,
            eventType: request.eventType,
            summary: request.summary,
            keywords: request.keywords ?? [],
            playerAction: request.playerAction ?? null,
            generalReaction: request.generalReaction ?? null,
            isMilestone: request.isMilestone ?? false,
        };
        UCUFLogger.info(LogCategory.DATA, '[NpcDialogueService] recordInteractionEvent', payload);
        return this._requestJson<NpcInteractionEventResponse>('POST', '/v1/npc/interaction-events', payload);
    }

    public async getGeneralMemory(saveId: string, generalId: string): Promise<NpcGeneralMemory> {
        const query = this._buildQuery({ saveId, generalId });
        return this._requestJson<NpcGeneralMemory>('GET', `/v1/npc/general-memory?${query}`);
    }

    public async saveGeneralMemory(memory: NpcGeneralMemory): Promise<NpcMemoryWriteResponse> {
        UCUFLogger.info(LogCategory.DATA, '[NpcDialogueService] saveGeneralMemory', {
            saveId: memory.saveId,
            generalId: memory.generalId,
            schemaVersion: memory.schemaVersion,
            lastCompressedIdx: memory.lastCompressedIdx,
            uncompressedCount: memory.uncompressedCount,
        });
        return this._requestJson<NpcMemoryWriteResponse>('POST', '/v1/npc/general-memory', memory);
    }

    public async compressGeneralMemory(request: NpcMemoryCompressRequest): Promise<NpcGeneralMemory> {
        UCUFLogger.info(LogCategory.DATA, '[NpcDialogueService] compressGeneralMemory', request);
        return this._requestJson<NpcGeneralMemory>('POST', '/v1/npc/memory/compress', request);
    }

    private _buildQuery(params: Record<string, string>): string {
        return Object.entries(params)
            .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
            .join('&');
    }

    private _requestJson<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
        if (!this._baseUrl) {
            return Promise.reject(new Error('[NpcDialogueService] 未設定中台位址，略過請求'));
        }
        if (!this._backoff.canSend(this._nowMs())) {
            return Promise.reject(new Error('[NpcDialogueService] 中台離線退避中，略過請求'));
        }
        const url = `${this._baseUrl}${path}`;
        return new Promise<T>((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.open(method, url, true);
            xhr.timeout = this._timeoutMs;
            xhr.setRequestHeader('Accept', 'application/json');
            if (body !== undefined) {
                xhr.setRequestHeader('Content-Type', 'application/json');
            }
            xhr.onload = () => {
                if (xhr.status >= 500 || xhr.status === 0) {
                    this._noteNetworkFailure(method, path, `HTTP ${xhr.status}`);
                } else {
                    this._backoff.recordSuccess();
                }
                if (xhr.status < 200 || xhr.status >= 300) {
                    reject(new Error(`[NpcDialogueService] HTTP ${xhr.status}: ${xhr.responseText}`));
                    return;
                }
                try {
                    resolve(JSON.parse(xhr.responseText) as T);
                } catch (error) {
                    reject(error);
                }
            };
            xhr.onerror = () => { this._noteNetworkFailure(method, path, 'network'); reject(new Error(`[NpcDialogueService] request failed: ${url}`)); };
            xhr.ontimeout = () => { this._noteNetworkFailure(method, path, 'timeout'); reject(new Error(`[NpcDialogueService] request timeout: ${url}`)); };
            xhr.send(body === undefined ? undefined : JSON.stringify(body));
        });
    }

    /** 連線層失敗：進退避；只在剛轉成離線時警告一次，之後安靜 */
    private _noteNetworkFailure(method: string, path: string, reason: string): void {
        if (this._backoff.recordFailure(this._nowMs())) {
            UCUFLogger.warn(LogCategory.DATA, '[NpcDialogueService] 中台連不上，改走本機台詞並逐步拉長重試間隔', { method, path, reason });
        }
    }
}
