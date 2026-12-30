import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
    computeKidQuoteChance,
    normalizeKidQuoteTriggerConfig,
    rollKidQuoteTrigger,
    type AcademyKidQuoteTriggerConfig,
    type KidQuoteCandidate,
    type KidQuoteRoundInput,
} from '../assets/scripts/core/systems/nurture/AcademyKidQuoteTrigger';
import { buildAcademyWhimsyCollectionDef, type WhimsyUnlockWrite } from '../assets/scripts/shared/collection/AcademyWhimsyCollection';
import { EMPTY_COLLECTION_STATE, type CollectionStateV1 } from '../assets/scripts/shared/collection/CollectionRules';
import { TestSuite } from './TestRunner';

const DATA_DIR = path.join(__dirname, '..', 'assets', 'resources', 'data');
const WHIMSY_CONFIG = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'academy-whimsy-config.json'), 'utf8')) as {
    collectionId: string;
    entries: { id: string; category: string }[];
};
const TRIGGER_RAW = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'academy-kid-quote-trigger.json'), 'utf8')) as unknown;

const CFG_JSON = normalizeKidQuoteTriggerConfig(TRIGGER_RAW);
const CANDIDATES: KidQuoteCandidate[] = WHIMSY_CONFIG.entries.map((e) => ({ id: e.id, category: e.category }));
const DEF = buildAcademyWhimsyCollectionDef(WHIMSY_CONFIG.collectionId, WHIMSY_CONFIG.entries);
const OWNERS = ['parent-1', 'teacher-a'];

/** 一定會擲中的設定（機率 1）；分類權重只留 math，方便斷言選句 */
function alwaysCfg(categoryWeight: AcademyKidQuoteTriggerConfig['categoryWeight']): AcademyKidQuoteTriggerConfig {
    return {
        schemaVersion: 1,
        pMin: 0,
        pMax: 1,
        baseChance: { trainingFail: 1, outing: 1, exam: 1 },
        personalityMultiplier: { Loyal: 1, Brave: 1, Wise: 1, Playful: 1 },
        categoryWeight,
    };
}
const ALL_WEIGHTS: AcademyKidQuoteTriggerConfig['categoryWeight'] = {
    Loyal: { object: 1, ambition: 1, math: 1 },
    Brave: { object: 1, ambition: 1, math: 1 },
    Wise: { object: 1, ambition: 1, math: 1 },
    Playful: { object: 1, ambition: 1, math: 1 },
};

function input(overrides: Partial<KidQuoteRoundInput> = {}): KidQuoteRoundInput {
    return {
        event: 'exam',
        personality: 'Wise',
        worldSeed: 'kid-quote-test-world',
        childId: 'child-1',
        incarnation: 1,
        round: 7,
        owners: OWNERS,
        ...overrides,
    };
}

function stateWith(unlocked: Record<string, string[]>): CollectionStateV1 {
    return { unlocked, claimed: {} };
}

export function createAcademyKidQuoteTriggerSuite(): TestSuite {
    const suite = new TestSuite('AcademyKidQuoteTrigger');

    suite.test('設定檔：正式 JSON 可通過 fail-fast 檢查，三種事件與四種個性都有機率', () => {
        assert.equal(CFG_JSON.baseChance.trainingFail, 0.1);
        assert.equal(CFG_JSON.baseChance.outing, 0.08);
        assert.equal(CFG_JSON.baseChance.exam, 0.12);
        assert.equal(CFG_JSON.personalityMultiplier.Playful, 1.5);
        assert.ok(CFG_JSON.pMin <= CFG_JSON.pMax);
    });

    suite.test('設定檔：機率超出 0～1 或缺個性時丟錯，不退回預設', () => {
        const bad = JSON.parse(JSON.stringify(TRIGGER_RAW)) as Record<string, unknown>;
        (bad.baseChance as Record<string, number>).exam = 1.5;
        assert.throws(() => normalizeKidQuoteTriggerConfig(bad), /baseChance\.exam/);
        const noPersonality = JSON.parse(JSON.stringify(TRIGGER_RAW)) as Record<string, unknown>;
        delete (noPersonality.personalityMultiplier as Record<string, number>).Brave;
        assert.throws(() => normalizeKidQuoteTriggerConfig(noPersonality), /personalityMultiplier\.Brave/);
    });

    suite.test('computeKidQuoteChance：沒有事件為 0；事件×個性後夾在 pMin～pMax', () => {
        assert.equal(computeKidQuoteChance(null, 'Playful', CFG_JSON), 0);
        assert.ok(Math.abs(computeKidQuoteChance('trainingFail', 'Playful', CFG_JSON) - 0.15) < 1e-9);
        assert.ok(Math.abs(computeKidQuoteChance('exam', 'Playful', { ...CFG_JSON, pMax: 0.1 }) - 0.1) < 1e-9);
        assert.ok(Math.abs(computeKidQuoteChance('outing', 'Wise', { ...CFG_JSON, pMin: 0.05 }) - 0.072) < 1e-9);
        assert.equal(computeKidQuoteChance('outing', 'Wise', { ...CFG_JSON, baseChance: { ...CFG_JSON.baseChance, outing: 0 }, pMin: 0.05 }), 0.05);
    });

    suite.test('沒有事件（null）不觸發、不產生寫入', () => {
        const r = rollKidQuoteTrigger(input({ event: null }), EMPTY_COLLECTION_STATE, DEF, CANDIDATES, alwaysCfg(ALL_WEIGHTS));
        assert.equal(r.triggered, false);
        assert.equal(r.entryId, null);
        assert.deepEqual(r.writes, []);
    });

    suite.test('同一組輸入（同種子、同回合）永遠得到同一結果，讀檔不重抽', () => {
        const cfg = CFG_JSON;
        const a = rollKidQuoteTrigger(input({ round: 11, event: 'trainingFail', personality: 'Playful' }), EMPTY_COLLECTION_STATE, DEF, CANDIDATES, cfg);
        const b = rollKidQuoteTrigger(input({ round: 11, event: 'trainingFail', personality: 'Playful' }), EMPTY_COLLECTION_STATE, DEF, CANDIDATES, cfg);
        assert.deepEqual(a, b);
    });

    suite.test('擲中時：選出一句，寫入每位擁有者一筆解鎖，並逐筆呼叫 collect', () => {
        const collected: WhimsyUnlockWrite[] = [];
        const r = rollKidQuoteTrigger(input(), EMPTY_COLLECTION_STATE, DEF, CANDIDATES, alwaysCfg(ALL_WEIGHTS), (w) => collected.push(w));
        assert.equal(r.triggered, true);
        assert.ok(r.entryId !== null && CANDIDATES.some((c) => c.id === r.entryId));
        assert.equal(r.writes.length, OWNERS.length);
        assert.deepEqual(r.writes.map((w) => w.subject), OWNERS);
        assert.deepEqual(collected, r.writes);
        assert.ok(r.writes.every((w) => w.collectionId === WHIMSY_CONFIG.collectionId && w.entryId === r.entryId));
    });

    suite.test('同一句不重複收錄：所有擁有者都已收錄的條目不會再被選中，池子全收錄時不觸發', () => {
        const only = CANDIDATES.slice(0, 1);
        const full = stateWith({
            [`${WHIMSY_CONFIG.collectionId}@parent-1`]: [only[0].id],
            [`${WHIMSY_CONFIG.collectionId}@teacher-a`]: [only[0].id],
        });
        const r = rollKidQuoteTrigger(input(), full, DEF, only, alwaysCfg(ALL_WEIGHTS));
        assert.equal(r.triggered, false);
        assert.deepEqual(r.writes, []);
    });

    suite.test('部分擁有者已收錄：只寫給還沒收錄的那位（冪等）', () => {
        const only = CANDIDATES.slice(0, 1);
        const partial = stateWith({ [`${WHIMSY_CONFIG.collectionId}@parent-1`]: [only[0].id] });
        const r = rollKidQuoteTrigger(input(), partial, DEF, only, alwaysCfg(ALL_WEIGHTS));
        assert.equal(r.triggered, true);
        assert.deepEqual(r.writes.map((w) => w.subject), ['teacher-a']);
    });

    suite.test('選句依個性分類權重：權重為 0 的分類不會被選中', () => {
        const mathOnly = alwaysCfg({
            ...ALL_WEIGHTS,
            Wise: { object: 0, ambition: 0, math: 1 },
        });
        for (let round = 1; round <= 40; round++) {
            const r = rollKidQuoteTrigger(input({ round, personality: 'Wise' }), EMPTY_COLLECTION_STATE, DEF, CANDIDATES, mathOnly);
            assert.equal(r.triggered, true);
            const cat = CANDIDATES.find((c) => c.id === r.entryId)?.category;
            assert.equal(cat, 'math', `第 ${round} 回合選到非 math 分類 ${cat}`);
        }
    });

    suite.test('機率為 0 時不觸發（即使有事件、有候選）', () => {
        const zero = alwaysCfg(ALL_WEIGHTS);
        zero.baseChance.exam = 0;
        zero.pMin = 0;
        const r = rollKidQuoteTrigger(input(), EMPTY_COLLECTION_STATE, DEF, CANDIDATES, zero);
        assert.equal(r.p, 0);
        assert.equal(r.triggered, false);
    });

    suite.test('正式 JSON：長跑多回合會擲中、選出的句子都在圖鑑內', () => {
        const state = EMPTY_COLLECTION_STATE;
        let hits = 0;
        for (let round = 1; round <= 60; round++) {
            const r = rollKidQuoteTrigger(input({ round, event: 'exam', personality: 'Playful' }), state, DEF, CANDIDATES, CFG_JSON);
            if (r.triggered) {
                hits++;
                assert.ok(CANDIDATES.some((c) => c.id === r.entryId));
            }
        }
        assert.ok(hits > 0, '60 回合都沒擲中，機率或種子有問題');
        assert.ok(hits < 60, '60 回合全部擲中，機率上限沒生效');
    });

    return suite;
}
