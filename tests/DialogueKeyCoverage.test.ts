/**
 * DialogueKeyCoverage.test.ts — 台詞快取鍵涵蓋所有 LLM 輸入（PROG-2-11661，doc_spec_1612 §3）
 *
 * 鎖住：
 * 1. NpcDialogueRequest 的每個欄位都在 DIALOGUE_REQUEST_FIELD_COVERAGE 登記（型別檢查＋執行期檢查）。
 * 2. 任何一個送進 LLM 的欄位改變，快取鍵就改變；只差在省略預設值或關鍵詞順序時不改變。
 * 3. 存檔 id 與記憶原文不進全球鍵：有它們時標 personal，鍵字串不含原文。
 * 4. 建構器把字數上限、年齡收成分段再送，鍵數不因 29／31 歲分裂。
 */
import { assert, TestSuite } from './TestRunner';
import {
    DIALOGUE_REQUEST_DEFAULTS, DIALOGUE_REQUEST_FIELD_COVERAGE, dialogueCacheKeyHash, dialogueCacheKeyOf, dialogueKeyPartsOf, maxCharsBucketOf,
} from '../assets/scripts/shared/dialogue/DialogueKey';
import { buildDialogueRequest, normalizeDialogueRules, type DialogueRulesConfig, type DialogueStateSource } from '../assets/scripts/core/dialogue/DialogueContextBuilder';
import type { NpcDialogueRequest } from '../assets/scripts/core/services/NpcDialogueService';

// 型別層：NpcDialogueRequest 新增欄位卻沒在分類表登記 → tsc 失敗
type Unclassified = Exclude<keyof NpcDialogueRequest, keyof typeof DIALOGUE_REQUEST_FIELD_COVERAGE>;
const ALL_CLASSIFIED: [Unclassified] extends [never] ? true : false = true;

function loadRules(): DialogueRulesConfig {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('fs') as typeof import('fs');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const path = require('path') as typeof import('path');
    const raw = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'assets', 'resources', 'data', 'dialogue-mood-rules.json'), 'utf-8')) as unknown;
    return normalizeDialogueRules(raw) as DialogueRulesConfig;
}

const RULES = loadRules();
function source(age?: number): DialogueStateSource {
    return {
        voiceOf: () => ({ gender: '男', age }),
        personalityOf: () => 'Brave',
        mindMoodOf: () => 'NORMAL',
        friendshipOf: () => 30,
        worldHolders: () => [{ id: 'wei', territories: 4 }, { id: 'player', territories: 1 }],
        playerHolderId: () => 'player',
        recentActionOf: () => null,
    };
}

const BASE: NpcDialogueRequest = {
    generalId: 'zhang-fei', contextKey: 'greeting', selectedKeywordKeys: ['wine', 'spear'],
    toneMode: 'in-character', locale: 'zh-TW', speechContextMode: 'life_chat', llmModelPreset: 'fallback_chain', maxChars: 80,
    schemaVersion: 2, personality: 'Brave', gender: 'M', age: 30, selfPronoun: '某', mood: 'calm', relationBucket: 3,
    worldPhase: 'early', scene: 'lobby', interaction: { type: 'greet', targetKind: 'general', targetId: 'guan-yu', eventId: 'e1' },
};

export function createDialogueKeyCoverageSuite(): TestSuite {
    const suite = new TestSuite('DialogueKeyCoverage (台詞快取鍵涵蓋 LLM 輸入 PROG-2-11661)');

    suite.test('NpcDialogueRequest 每個欄位都已分類（型別）', () => {
        assert.isTrue(ALL_CLASSIFIED);
    });

    suite.test('建構器產生的請求：每個頂層欄位都在分類表內', () => {
        const built = buildDialogueRequest({ generalId: 'zhang-fei', contextKey: 'greeting', keywordKeys: ['wine'], saveId: 's1', locale: 'en', eventId: 'e1' }, source(30), RULES);
        if (!built.ok) { assert.isTrue(false, `應建構成功：${JSON.stringify(built)}`); return; }
        const unknown = Object.keys(built.request).filter((k) => !(k in DIALOGUE_REQUEST_FIELD_COVERAGE));
        assert.equals('', unknown.join(','), `未分類欄位：${unknown.join(',')}`);
        assert.equals(dialogueCacheKeyOf(built.request), built.cacheKey, '建構器的鍵＝從請求推導的鍵');
    });

    suite.test('任何送進 LLM 的欄位改變，鍵就改變', () => {
        const base = dialogueCacheKeyOf(BASE);
        const variants: Array<[string, Partial<NpcDialogueRequest>]> = [
            ['generalId', { generalId: 'guan-yu' }], ['contextKey', { contextKey: 'praised' }],
            ['selectedKeywordKeys', { selectedKeywordKeys: ['wine'] }], ['toneMode', { toneMode: 'playful' }],
            ['locale', { locale: 'ja' }], ['speechContextMode', { speechContextMode: 'encounter_speech' }],
            ['llmModelPreset', { llmModelPreset: 'gemini_flash' }], ['maxChars', { maxChars: 40 }],
            ['schemaVersion', { schemaVersion: 3 }], ['personality', { personality: 'Wise' }], ['gender', { gender: 'F' }],
            ['age', { age: 65 }], ['selfPronoun', { selfPronoun: '老夫' }], ['mood', { mood: 'joy' }],
            ['relationBucket', { relationBucket: 4 }], ['worldPhase', { worldPhase: 'late' }], ['scene', { scene: 'battlefield' }],
            ['interaction.type', { interaction: { ...BASE.interaction, type: 'gift' } }],
            ['interaction.targetId', { interaction: { ...BASE.interaction, targetId: 'liu-bei' } }],
            ['interaction.eventId', { interaction: { ...BASE.interaction, eventId: 'e2' } }],
            ['interaction.targetName', { interaction: { ...BASE.interaction, targetName: '關羽' } }],
            ['interaction.keywordKeys', { interaction: { ...BASE.interaction, keywordKeys: ['horse'] } }],
            ['saveId', { saveId: 's1' }], ['memoryContext', { memoryContext: { saveId: 's1', shortTerm: '昨日同飲' } }],
        ];
        for (const [name, patch] of variants) {
            assert.notEquals(base, dialogueCacheKeyOf({ ...BASE, ...patch }), `${name} 改變但鍵沒變`);
        }
    });

    suite.test('省略預設值＝明寫預設值；關鍵詞順序不影響鍵', () => {
        const omitted: NpcDialogueRequest = { ...BASE };
        delete omitted.toneMode; delete omitted.locale; delete omitted.speechContextMode; delete omitted.llmModelPreset;
        assert.equals(DIALOGUE_REQUEST_DEFAULTS.locale, 'zh-TW');
        assert.equals(dialogueCacheKeyOf(BASE), dialogueCacheKeyOf(omitted));
        assert.equals(dialogueCacheKeyOf(BASE), dialogueCacheKeyOf({ ...BASE, selectedKeywordKeys: ['spear', 'wine'] }));
        assert.equals(64, dialogueCacheKeyHash(BASE).length);
    });

    suite.test('存檔與記憶原文不進全球鍵：標 personal、鍵字串不含原文、不同存檔分開', () => {
        assert.equals('global', dialogueKeyPartsOf(BASE).scope);
        const mem = { saveId: 'save-AAA', shortTerm: '昨日與主公同飲' };
        const a = dialogueCacheKeyOf({ ...BASE, saveId: 'save-AAA', memoryContext: mem });
        const b = dialogueCacheKeyOf({ ...BASE, saveId: 'save-BBB' });
        assert.equals('personal', dialogueKeyPartsOf({ ...BASE, saveId: 'save-AAA' }).scope);
        assert.isFalse(a.includes('save-AAA') || a.includes('同飲'), '鍵不可含存檔 id 或記憶原文');
        assert.notEquals(a, b);
    });

    suite.test('建構器：字數上限與年齡收成分段再送（鍵不因 29／31 歲分裂）', () => {
        assert.equals(80, maxCharsBucketOf(50));
        assert.equals(20, maxCharsBucketOf(10));
        assert.equals(160, maxCharsBucketOf(999));
        const y = buildDialogueRequest({ generalId: 'g1', contextKey: 'greeting' }, source(29), RULES);
        const o = buildDialogueRequest({ generalId: 'g1', contextKey: 'greeting' }, source(31), RULES);
        const e = buildDialogueRequest({ generalId: 'g1', contextKey: 'greeting', locale: 'en' }, source(31), RULES);
        if (!y.ok || !o.ok || !e.ok) { assert.isTrue(false, '應建構成功'); return; }
        assert.equals(30, y.request.age);
        assert.equals(y.cacheKey, o.cacheKey);
        assert.notEquals(o.cacheKey, e.cacheKey, '語系不同不共用');
    });

    return suite;
}
