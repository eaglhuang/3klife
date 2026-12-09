/**
 * SaveReadDefense1209 — 讀檔防呆（只改正規化，不改存檔格式）
 *
 * 鎖住：
 * 1. 未知頂層欄位（新版存檔被舊版讀到、伺服器多回欄位）一律丟棄，不讓讀檔失敗。
 * 2. 選填欄位型別錯誤（陣列變 null、字串、物件變陣列等）→ 改用預設值（該欄不寫出或空值）並記一筆警告。
 * 3. 根層欄位（版本、savedAt、roster）壞掉仍拒收，避免壞檔被當成新遊戲覆蓋。
 *
 * 壞資料 10 種：見下方 cases。
 */
import { TestSuite, assert } from './TestRunner';
import { createPlayerSaveSnapshot, validatePlayerSaveSnapshot } from '../assets/scripts/core/services/PlayerSaveService';
import { createInitialGameTimeState } from '../assets/scripts/core/systems/GameClock';

type RawSave = Record<string, unknown>;

function validBase(): RawSave {
    const snap = createPlayerSaveSnapshot(createInitialGameTimeState(), []);
    return JSON.parse(JSON.stringify(snap)) as RawSave;
}

/** 執行 fn 並收集 console.warn 次數；不讓警告汙染測試輸出。 */
function collectWarnings<T>(fn: () => T): { value: T; warnings: string[] } {
    const warnings: string[] = [];
    const original = console.warn;
    console.warn = (...args: unknown[]) => { warnings.push(args.map(String).join(' ')); };
    try {
        return { value: fn(), warnings };
    } finally {
        console.warn = original;
    }
}

export function createSaveReadDefense1209Suite(): TestSuite {
    const suite = new TestSuite('SaveReadDefense1209 (讀檔防呆：未知欄位與型別錯誤)');

    suite.test('壞資料 1：未知頂層欄位（新版存檔）被丟棄，讀檔不失敗', () => {
        const raw = { ...validBase(), futureFeatureX: { anything: 1 }, serverExtra: [1, 2, 3] };
        const { value, warnings } = collectWarnings(() => validatePlayerSaveSnapshot(raw));
        assert.isFalse('futureFeatureX' in value, '未知欄位應被丟棄');
        assert.isFalse('serverExtra' in value, '未知欄位應被丟棄');
        assert.equals(warnings.length, 0, '未知欄位不屬型別錯誤，不應記警告');
    });

    suite.test('壞資料 2：clearedStageIds 為字串 → 空陣列並警告', () => {
        const { value, warnings } = collectWarnings(() => validatePlayerSaveSnapshot({ ...validBase(), clearedStageIds: 'encounter-001' }));
        assert.equals(0, value.clearedStageIds?.length ?? 0, '應補空陣列');
        assert.equals(warnings.length, 1, '應記一筆警告');
    });

    suite.test('壞資料 3：clearedStageIds 為 null（陣列變 null）→ 空陣列並警告', () => {
        const { value, warnings } = collectWarnings(() => validatePlayerSaveSnapshot({ ...validBase(), clearedStageIds: null }));
        assert.equals(0, value.clearedStageIds?.length ?? 0, '應補空陣列');
        assert.equals(warnings.length, 1, '應記一筆警告');
    });

    suite.test('壞資料 4：deck 為物件（非陣列）→ 預設 deck 並警告', () => {
        const { value, warnings } = collectWarnings(() => validatePlayerSaveSnapshot({ ...validBase(), deck: { a: 1 } }));
        assert.isTrue(Array.isArray(value.deck), 'deck 應為陣列');
        assert.equals(warnings.length, 1, '應記一筆警告');
    });

    suite.test('壞資料 5：tallyLoyalty 為陣列（應為物件）→ 空物件並警告', () => {
        const { value, warnings } = collectWarnings(() => validatePlayerSaveSnapshot({ ...validBase(), tallyLoyalty: [1, 2] }));
        assert.equals(Object.keys(value.tallyLoyalty ?? {}).length, 0, '應補空物件');
        assert.equals(warnings.length, 1, '應記一筆警告');
    });

    suite.test('壞資料 6：marketListings 為字串 → 不寫出並警告', () => {
        const { value, warnings } = collectWarnings(() => validatePlayerSaveSnapshot({ ...validBase(), marketListings: 'oops' }));
        assert.isTrue(value.marketListings === undefined, '應不寫出該欄');
        assert.equals(warnings.length, 1, '應記一筆警告');
    });

    suite.test('壞資料 7：generalProductStock 為 null → 不寫出並警告', () => {
        const { value, warnings } = collectWarnings(() => validatePlayerSaveSnapshot({ ...validBase(), generalProductStock: null }));
        assert.isTrue(value.generalProductStock === undefined, '應不寫出該欄');
        assert.equals(warnings.length, 1, '應記一筆警告');
    });

    suite.test('壞資料 8：generalSeasonProductSeason 為負數 → 不寫出並警告', () => {
        const { value, warnings } = collectWarnings(() => validatePlayerSaveSnapshot({ ...validBase(), generalSeasonProductSeason: -1 }));
        assert.isTrue(value.generalSeasonProductSeason === undefined, '應不寫出該欄');
        assert.equals(warnings.length, 1, '應記一筆警告');
    });

    suite.test('壞資料 9：nurture 缺 sessions 陣列 → 不寫出並警告', () => {
        const { value, warnings } = collectWarnings(() => validatePlayerSaveSnapshot({ ...validBase(), nurture: { foo: 1 } }));
        assert.isTrue(value.nurture === undefined, '應不寫出該欄');
        assert.equals(warnings.length, 1, '應記一筆警告');
    });

    suite.test('壞資料 10：leadGeneralId 為數字 → 不寫出並警告', () => {
        const { value, warnings } = collectWarnings(() => validatePlayerSaveSnapshot({ ...validBase(), leadGeneralId: 42 }));
        assert.isTrue(value.leadGeneralId === undefined, '應不寫出該欄');
        assert.equals(warnings.length, 1, '應記一筆警告');
    });

    suite.test('根層壞掉（roster 為 null）仍拒收，不會被當成新遊戲', () => {
        assert.throws(() => validatePlayerSaveSnapshot({ ...validBase(), roster: null }));
    });

    return suite;
}
