/**
 * SaveRoundTrip1210 — 12/09～12/10 新合併模組的存讀往返、舊檔缺欄位補預設、型別錯誤防呆（只測試，不改模組）
 *
 * 涵蓋（有存讀函式者）：
 * - BeautyContest（#3715）：toBeautyContestSave／readBeautyContestSave
 * - AllyAidDecision（#3695、#3724）：normalizeAllyAidSave（冷卻 generalCooldowns、請援次數 nationAskCount、來請 incomingAsks、紀錄 history）
 *
 * 未涵蓋（模組沒有存讀函式，見回報）：RoyalExpedition（#3713）、AllyDilemma（#3691）、AllyGiftBoost（#3706）、監獄（#3718 尚未合併）。
 */
import { TestSuite, assert } from './TestRunner';
import {
    toBeautyContestSave,
    readBeautyContestSave,
    type BeautyContestResult,
    type BeautyContestSave,
    type NetworkEntry,
} from '../assets/scripts/core/systems/BeautyContest';
import {
    normalizeAllyAidSave,
    createDefaultAllyAidSave,
    type AllyAidSave,
} from '../assets/scripts/core/systems/AllyAidDecision';

/** 經 JSON 來回一次，模擬存檔落地後再讀回。 */
function roundTrip<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}

/** 以鍵名排序後序列化，比對語意全等而非鍵序。 */
function canonical(value: unknown): string {
    return JSON.stringify(value, (_k, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v)
        ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, (v as Record<string, unknown>)[k]]))
        : v));
}

// ─── BeautyContest ─────────────────────────────────────────────

function sampleNetwork(): NetworkEntry[] {
    return [
        { id: 'gen_a', name: '甲', origin: 'noble', factionId: 'wei', factionName: '魏', potential: 3, jade: true, rank: 1, season: 14 },
        { id: 'gen_b', name: '乙', origin: undefined, factionId: undefined, factionName: undefined, potential: 1, jade: false, rank: 2, season: 14 },
    ];
}

/** 只填存檔會用到的欄位；其餘以型別轉換補齊（測試不驗證比賽過程）。 */
function sampleContestResult(): BeautyContestResult {
    return {
        season: 14,
        seed: 'seed-1210-abc',
        stageRecords: [],
        finalOrder: [],
        podium: ['gen_a'],
        topEight: ['gen_a', 'gen_b'],
        revived: [],
        guaranteeSwaps: [],
        smallMoveOutcomes: [],
        rewards: [],
        network: sampleNetwork(),
        factionFavorDeltas: [],
    } as unknown as BeautyContestResult;
}

// ─── AllyAidDecision ───────────────────────────────────────────

const HISTORY_LIMIT = 5;

function sampleAidSave(): AllyAidSave {
    return {
        version: 1,
        generalCooldowns: {
            gen_a: { nationId: 'wu', lastAidSeason: 12, count: 2 },
        },
        nationAskCount: {
            wu: { season: 13, asks: 2, refusals: 1 },
        },
        incomingAsks: {
            wei: { lastAskSeason: 11, declines: 1 },
        },
        history: [
            { battleId: 'b1', nationId: 'wu', generalId: 'gen_a', season: 12, outcome: 'win' },
        ],
    };
}

export function createSaveRoundTrip1210Suite(): TestSuite {
    const suite = new TestSuite('SaveRoundTrip1210 (12/09～12/10 新模組存讀往返)');

    // 1. 存了再讀回，內容全等

    suite.test('BeautyContest：toBeautyContestSave 存檔經 JSON 讀回後全等', () => {
        const save = toBeautyContestSave(sampleContestResult());
        const loaded = readBeautyContestSave(roundTrip(save));
        assert.isTrue(loaded !== null, '讀回不應為 null');
        assert.equals(canonical(loaded), canonical(save), '讀回內容與存入不全等');
        assert.equals(loaded!.seed, 'seed-1210-abc');
        assert.equals(loaded!.season, 14);
        assert.equals(loaded!.topEight.length, 2);
    });

    suite.test('AllyAidDecision：存檔經 JSON 讀回後正規化結果全等（冷卻、請援、來請、紀錄）', () => {
        const save = sampleAidSave();
        const { save: loaded, warnings } = normalizeAllyAidSave(roundTrip(save), HISTORY_LIMIT);
        assert.lengthEquals(0, warnings, `合法存檔不應有警告：${warnings.join('；')}`);
        assert.equals(canonical(loaded), canonical(save), '讀回內容與存入不全等');
    });

    // 2. 舊存檔缺欄位時補預設值

    suite.test('BeautyContest：舊存檔缺 version 或缺 topEight，讀回 null（不補假資料）', () => {
        // 目前規格沒有「預設比賽結果」，缺欄位時應回 null，由呼叫端視為無存檔
        const missingVersion = { season: 14, seed: 's', topEight: [] };
        const missingTop = { version: 1, season: 14, seed: 's' };
        assert.isTrue(readBeautyContestSave(missingVersion) === null, '缺 version 應回 null');
        assert.isTrue(readBeautyContestSave(missingTop) === null, '缺 topEight 應回 null');
        assert.isTrue(readBeautyContestSave(undefined) === null, 'undefined 應回 null');
    });

    suite.test('AllyAidDecision：舊存檔缺 allyAid 時補預設空結構，且不出警告', () => {
        const { save, warnings } = normalizeAllyAidSave(undefined, HISTORY_LIMIT);
        assert.equals(canonical(save), canonical(createDefaultAllyAidSave()), '缺整段應補預設');
        assert.lengthEquals(0, warnings, '缺整段不應出警告');
    });

    suite.test('AllyAidDecision：舊存檔只缺部分欄位（例如沒有 history、沒有冷卻），缺的補空、既有資料保留', () => {
        const partial = {
            version: 1,
            nationAskCount: { wu: { season: 3, asks: 1, refusals: 0 } },
        };
        const { save, warnings } = normalizeAllyAidSave(partial, HISTORY_LIMIT);
        assert.equals(canonical(save.generalCooldowns), '{}', '缺冷卻應補空物件');
        assert.lengthEquals(0, save.history, '缺 history 應補空陣列');
        assert.equals(save.nationAskCount.wu.asks, 1, '既有請援次數不應遺失');
        assert.lengthEquals(0, warnings, '缺欄位不應出警告');
    });

    // 3. 欄位型別錯誤時補預設值並警告

    suite.test('AllyAidDecision：整段 allyAid 型別錯誤（非物件），補預設並警告', () => {
        const { save, warnings } = normalizeAllyAidSave('壞掉的字串', HISTORY_LIMIT);
        assert.equals(canonical(save), canonical(createDefaultAllyAidSave()), '應補預設');
        assert.isTrue(warnings.length === 1, `應有 1 則警告，實際 ${warnings.length}`);
    });

    suite.test('AllyAidDecision：冷卻、請援次數、來請、紀錄各自型別錯誤，皆補空並警告', () => {
        const bad = {
            version: 1,
            generalCooldowns: 'x',
            nationAskCount: 42,
            incomingAsks: [],
            history: 'y',
        };
        const { save, warnings } = normalizeAllyAidSave(bad, HISTORY_LIMIT);
        assert.equals(canonical(save), canonical(createDefaultAllyAidSave()), '四個欄位皆應補空');
        assert.isTrue(warnings.some((w) => w.includes('generalCooldowns')), '缺冷卻型別警告');
        assert.isTrue(warnings.some((w) => w.includes('nationAskCount')), '缺請援型別警告');
        assert.isTrue(warnings.some((w) => w.includes('incomingAsks')), '缺來請型別警告');
        assert.isTrue(warnings.some((w) => w.includes('history')), '缺紀錄型別警告');
    });

    suite.test('AllyAidDecision：單筆壞紀錄丟棄並警告，其餘好紀錄保留', () => {
        const mixed = {
            version: 1,
            generalCooldowns: {
                gen_ok: { nationId: 'wu', lastAidSeason: 9, count: 1 },
                gen_bad: { nationId: 'wu', lastAidSeason: 'not-a-number', count: 1 },
            },
        };
        const { save, warnings } = normalizeAllyAidSave(mixed, HISTORY_LIMIT);
        assert.isTrue('gen_ok' in save.generalCooldowns, '好紀錄應保留');
        assert.isTrue(!('gen_bad' in save.generalCooldowns), '壞紀錄應丟棄');
        assert.isTrue(warnings.some((w) => w.includes('gen_bad')), '應對壞紀錄警告');
    });

    suite.test('AllyAidDecision：history 超過上限時只保留最新的 historyLimit 筆', () => {
        const history = Array.from({ length: 8 }, (_, i) => ({
            battleId: `b${i}`, nationId: 'wu', generalId: 'gen_a', season: i, outcome: 'win',
        }));
        const { save } = normalizeAllyAidSave({ version: 1, history }, HISTORY_LIMIT);
        assert.equals(save.history.length, HISTORY_LIMIT, '應截到上限');
        assert.equals(save.history[save.history.length - 1].battleId, 'b7', '應保留最新一筆');
    });

    suite.test('BeautyContest：topEight 型別錯誤（非陣列）讀回 null，不拋例外', () => {
        const bad = { version: 1, season: 14, seed: 's', topEight: 'oops' };
        let result: BeautyContestSave | null = null;
        assert.doesNotThrow(() => { result = readBeautyContestSave(bad); }, '讀檔不應拋例外');
        assert.isTrue(result === null, 'topEight 非陣列應回 null');
    });

    suite.test('BeautyContest：topEight 內單筆缺 name 或 rank 型別錯誤，整份回 null', () => {
        const bad = {
            version: 1, season: 14, seed: 's',
            topEight: [{ id: 'gen_a', name: '甲', rank: '1' }],
        };
        assert.isTrue(readBeautyContestSave(bad) === null, '單筆型別錯誤應整份回 null');
    });

    return suite;
}
