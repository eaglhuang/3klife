/**
 * DialogueGateway：Worker 台詞閘道（SRV-04 doc_spec_1612 第 5 章；SRV-06 doc_spec_1614 第 5.9、6 章）。PROG-2-11674
 *
 * 一次 lookup 的路徑：伺服器重算鍵（E773）→ 全球庫（D1 索引＋KV 句子）命中就回，不碰 NPC Brain
 * → 沒命中時扣玩家每日配額（E771）與全域每日預算（E772）→ 同一個鍵只登記一次「生成中」才呼叫 NPC Brain。
 * 生成的句子先只給生成者用（private），審核與公開入庫是後續卡（SRV-04 第 6 章）。
 *
 * Unity 對照：像 Addressables 的遠端快取，先查本地／CDN，沒有才請建置機產出，而且同一個資源只排一次建置。
 */
import { API_ERRORS } from '../../../assets/scripts/shared/api/ApiErrors';
import { DIALOGUE_LOOKUP_MAX, type DialogueLookupKey } from '../../../assets/scripts/shared/api/ServerProtocol';
import { DIALOGUE_REQUEST_FIELD_COVERAGE, dialogueCacheKeyHash, dialogueKeyPartsOf, type DialogueCacheKeyParts, type DialogueKeySource } from '../../../assets/scripts/shared/dialogue/DialogueKey';

export interface DialoguePolicy {
    /** 每位玩家每日可觸發的生成次數（Q-SRV-41 已定案 2026-12-15：30） */
    playerDaily: number;
    /** 全域每日生成上限（Q-SRV-41 已定案 2026-12-15：由 2000 調為 500） */
    globalDaily: number;
    /** 一次生成最多收幾句（SRV-04 第 4 章第 5 點） */
    linesPerGeneration: number;
    /** 每句最多字數，超過截掉 */
    maxCharsPerLine: number;
}

export const DEFAULT_DIALOGUE_POLICY: Readonly<DialoguePolicy> = Object.freeze({
    playerDaily: 30,
    globalDaily: 500,
    linesPerGeneration: 5,
    maxCharsPerLine: 160,
});

/** NPC Brain（Render）只負責生成；Worker 帶 NPC_BRAIN_TOKEN 呼叫（SRV-06 第 6 章） */
export interface NpcBrainClient {
    generate(keyHash: string, parts: DialogueCacheKeyParts): Promise<string[]>;
}

export function dialogueLinesKvKey(keyHash: string): string {
    return `dl:${keyHash}`;
}

export function utcDay(now: number): string {
    return new Date(now).toISOString().slice(0, 10);
}

export interface VerifiedKey { keyHash: string; parts: DialogueCacheKeyParts; }

export type VerifyResult = { ok: true; keys: VerifiedKey[] } | { ok: false; code: string; message: string };

/** 只收鍵定義裡的欄位；個人內容（存檔、記憶原文）不得進全球庫，一律拒絕 */
const KEY_FIELDS = new Set(Object.entries(DIALOGUE_REQUEST_FIELD_COVERAGE).filter(([, kind]) => kind === 'key').map(([field]) => field));

export function verifyLookupKeys(raw: unknown): VerifyResult {
    if (!Array.isArray(raw) || raw.length > DIALOGUE_LOOKUP_MAX) return { ok: false, code: API_ERRORS.INVALID_SCHEMA.code, message: `keys 需為最多 ${DIALOGUE_LOOKUP_MAX} 個的陣列` };
    const keys: VerifiedKey[] = [];
    for (const item of raw) {
        if (!item || typeof item !== 'object') return { ok: false, code: API_ERRORS.INVALID_SCHEMA.code, message: '鍵格式錯誤' };
        const k = item as Partial<DialogueLookupKey>;
        if (typeof k.generalId !== 'string' || !k.generalId || typeof k.scene !== 'string' || typeof k.keyHash !== 'string' || !k.vars || typeof k.vars !== 'object' || Array.isArray(k.vars)) {
            return { ok: false, code: API_ERRORS.INVALID_SCHEMA.code, message: '鍵格式錯誤' };
        }
        for (const field of Object.keys(k.vars)) {
            if (!KEY_FIELDS.has(field) || field === 'generalId' || field === 'scene') {
                return { ok: false, code: API_ERRORS.DIALOGUE_KEY_INVALID.code, message: `vars 含不允許的欄位 ${field}` };
            }
        }
        const source = { ...(k.vars as Record<string, unknown>), generalId: k.generalId, scene: k.scene } as DialogueKeySource;
        const parts = dialogueKeyPartsOf(source);
        if (parts.scope !== 'global') return { ok: false, code: API_ERRORS.DIALOGUE_KEY_INVALID.code, message: '個人內容不可查全球庫' };
        const keyHash = dialogueCacheKeyHash(source);
        if (keyHash !== k.keyHash) return { ok: false, code: API_ERRORS.DIALOGUE_KEY_INVALID.code, message: 'keyHash 與伺服器重算不符' };
        keys.push({ keyHash, parts });
    }
    return { ok: true, keys };
}

/** NPC Brain 回的句子只收字串、去空白、限句數與字數 */
export function sanitizeLines(lines: unknown, policy: DialoguePolicy): string[] {
    if (!Array.isArray(lines)) return [];
    return lines
        .filter((l): l is string => typeof l === 'string')
        .map(l => l.trim().slice(0, policy.maxCharsPerLine))
        .filter(l => l.length > 0)
        .slice(0, policy.linesPerGeneration);
}

/** 正式環境的 NPC Brain 用戶端；沒設定網址或權杖就不生成（只回快取與本機台詞） */
export function httpNpcBrain(url: string | undefined, token: string | undefined): NpcBrainClient | undefined {
    const base = (url ?? '').trim().replace(/\/+$/, '');
    if (!base.startsWith('https://') || !token) return undefined;
    return {
        async generate(keyHash, parts) {
            const res = await fetch(`${base}/v1/dialogue/generate`, {
                method: 'POST',
                headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
                body: JSON.stringify({ keyHash, key: parts }),
            });
            if (!res.ok) throw new Error(`npc-brain ${res.status}`);
            const body = (await res.json()) as { lines?: unknown };
            return Array.isArray(body.lines) ? (body.lines as string[]) : [];
        },
    };
}
