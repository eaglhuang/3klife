/**
 * AcademySaveV64FixtureRoundtrip 單元測試：v64 學府存檔（真的 v64 程式跑出來的四份）讀入新版 → 寫出 → 再讀。
 *
 * 樣本（tests/fixtures/academy-save/，由 gen-v64-academy-saves.ts 從 v64 程式產生，不手填欄位）：
 *   academy-save-v64-enrolled.json        入學當下（第 1 回合）
 *   academy-save-v64-midterm-t18.json     學期中段（第 18 回合，已有宿敵紀錄）
 *   academy-save-v64-pre-finals-t35.json  期末前（第 35 回合）
 *   academy-save-v64-graduated.json       結業後（第 36 回合行動後，graduated 為真）
 * 四份的種子為 clan-rival-01（宿敵種子，真的外出產生 ACAD_YINGCHUAN 相遇紀錄）。
 *
 * 斷言分三層：
 *   1. 往返：讀→寫→再讀，所有 v64 既有欄位值不變（版號 1→2 為唯一例外）；新版只允許新增欄位（白名單）。
 *   2. 推進：期末前那份讀入後推進一回合（休息）→ 寫 → 再讀，整份比對。
 *   3. 期末成績與獎勵：結業後那份的成績、結業鏡印、學識提示與結業紀錄。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { normalizeAcademyRecord, isAcademyRecordActive, type PersistedAcademyRecord } from '../assets/scripts/core/services/GameAcademySaveStore';
import { applyAcademyStep } from '../assets/scripts/core/systems/nurture/AcademyStepRule';
import { academyGradeOf, midtermMissRatingDeduction } from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import { ACADEMY_MIDTERM_HINT_CONFIG } from '../assets/scripts/core/systems/nurture/AcademyMidtermHint';
import { ACADEMY_TOTAL_TURNS } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const FIXTURE_DIR = path.join(__dirname, 'fixtures', 'academy-save');
const FILES = {
    enrolled: 'academy-save-v64-enrolled.json',
    midterm: 'academy-save-v64-midterm-t18.json',
    preFinals: 'academy-save-v64-pre-finals-t35.json',
    graduated: 'academy-save-v64-graduated.json',
} as const;

/** 新版允許新增的欄位（只能增加，不能改寫 v64 既有值） */
const ALLOWED_ADDED_KEYS: ReadonlySet<string> = new Set(['usedRivalIds', 'rivalRoster', 'summerCamp', 'turnTotalHistory']);
/** 版號欄位是唯一允許改值的既有欄位（1 → 2） */
const VERSION_KEY = 'schemaVersion';

/** 與鍵順序無關的 JSON 字串（讀寫後物件鍵順序可能不同，內容相同即視為一致）。 */
function canonicalJson(value: unknown): string {
    if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
    if (value && typeof value === 'object') {
        const obj = value as Record<string, unknown>;
        return `{${Object.keys(obj).sort().filter((k) => obj[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`;
    }
    return JSON.stringify(value) ?? 'null';
}

function readRaw(file: string): Record<string, unknown> {
    return JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, file), 'utf8')) as Record<string, unknown>;
}

/** 讀入：與 GameAcademySaveStore 讀檔同一條正規化路徑 */
function loadRecord(raw: unknown): PersistedAcademyRecord {
    const rec = normalizeAcademyRecord(JSON.parse(JSON.stringify(raw)), undefined);
    if (!rec) throw new Error('樣本讀入失敗（normalizeAcademyRecord 回 null）');
    return rec;
}

/** 寫出後再讀：寫出的是 JSON 字串，再以同一條路徑讀回 */
function saveAndReload(rec: PersistedAcademyRecord): PersistedAcademyRecord {
    const written = JSON.stringify(rec);
    return loadRecord(JSON.parse(written));
}

/** 比對「v64 既有欄位」與新版 committed：既有欄位值全不變（版號除外），回傳被改寫的欄位與新增的欄位 */
function diffCommitted(raw: Record<string, unknown>, next: Record<string, unknown>): { changed: string[]; added: string[] } {
    const changed: string[] = [];
    for (const key of Object.keys(raw)) {
        if (key === VERSION_KEY) continue;
        if (canonicalJson(raw[key]) !== canonicalJson(next[key])) changed.push(key);
    }
    const added = Object.keys(next).filter((k) => raw[k] === undefined && next[k] !== undefined);
    return { changed, added };
}

function rawCommitted(file: string): Record<string, unknown> {
    return readRaw(file).committed as Record<string, unknown>;
}

export function createAcademySaveV64FixtureRoundtripSuite(): TestSuite {
    const suite = new TestSuite('AcademySaveV64FixtureRoundtrip');

    suite.test('四份樣本都是真的 v64 形狀：版號 1、無新版欄位、回合與結業狀態正確、種子為 clan-rival-01', () => {
        const expect: Array<[string, number, boolean]> = [
            [FILES.enrolled, 1, false],
            [FILES.midterm, 18, false],
            [FILES.preFinals, 35, false],
            [FILES.graduated, ACADEMY_TOTAL_TURNS, true],
        ];
        for (const [file, turn, graduated] of expect) {
            const c = rawCommitted(file);
            assert.equals(1, c.schemaVersion as number, `${file} 版號應為 1`);
            assert.isTrue(c.usedRivalIds === undefined && c.rivalRoster === undefined, `${file} 不應有新版宿敵欄位`);
            assert.equals(turn, c.currentTurn as number, `${file} 回合`);
            assert.equals(graduated, c.graduated as boolean, `${file} 結業旗標`);
            assert.equals('clan-rival-01', c.clanUuid as string, `${file} 宿敵種子`);
        }
    });

    suite.test('讀→寫→再讀：v64 既有欄位值全不變，只新增白名單內的欄位（四份都驗）', () => {
        for (const file of Object.values(FILES)) {
            const raw = rawCommitted(file);
            const next = loadRecord(readRaw(file)).committed as unknown as Record<string, unknown>;
            const { changed, added } = diffCommitted(raw, next);
            assert.equals('', changed.join(','), `${file} 不應有既有欄位被改寫`);
            const illegal = added.filter((k) => !ALLOWED_ADDED_KEYS.has(k));
            assert.equals('', illegal.join(','), `${file} 新增了白名單以外的欄位`);
            assert.equals(2, next.schemaVersion as number, `${file} 版號升為 2`);
        }
    });

    suite.test('宿敵紀錄不變：ACAD_YINGCHUAN 相遇次數保留；進行中的存檔名冊＝RIVAL_YINGCHUAN（新增欄位）', () => {
        for (const file of [FILES.midterm, FILES.preFinals, FILES.graduated]) {
            const raw = rawCommitted(file);
            const next = loadRecord(readRaw(file)).committed as unknown as Record<string, unknown>;
            assert.equals(canonicalJson(raw.rivalRecords), canonicalJson(next.rivalRecords), `${file} rivalRecords 不變`);
            assert.equals(1, (raw.rivalRecords as Record<string, { meetCount: number }>).ACAD_YINGCHUAN.meetCount, `${file} 相遇一次`);
        }
        for (const file of [FILES.midterm, FILES.preFinals]) {
            const next = loadRecord(readRaw(file)).committed as unknown as Record<string, unknown>;
            assert.equals('["RIVAL_YINGCHUAN"]', JSON.stringify(next.rivalRoster), `${file} 名冊＝原宿敵`);
            assert.equals('["RIVAL_YINGCHUAN"]', JSON.stringify(next.usedRivalIds), `${file} 已遇過名單＝原宿敵`);
        }
        // 已結業的舊紀錄：遷移不補名冊（migrateAcademySnapshotToV2 對 graduated 不回填）
        const grad = loadRecord(readRaw(FILES.graduated)).committed as unknown as Record<string, unknown>;
        assert.equals('[]', JSON.stringify(grad.rivalRoster), '結業紀錄不回填名冊');
    });

    suite.test('再讀一次整份一致：讀→寫→再讀，四份的整份紀錄（含 before、action、onboarding、借用帳本）不再變', () => {
        for (const file of Object.values(FILES)) {
            const first = loadRecord(readRaw(file));
            const second = saveAndReload(first);
            assert.equals(canonicalJson(first), canonicalJson(second), `${file} 再讀整份比對`);
        }
    });

    suite.test('推進一回合：期末前（第 35 回合）讀入→休息一回合→寫→再讀，整份比對，回合進到 36', () => {
        const loaded = loadRecord(readRaw(FILES.preFinals));
        const stepped = applyAcademyStep(loaded, { action: { actionType: 'REST' } });
        assert.equals(36, stepped.record.committed.currentTurn, '休息後應進到第 36 回合');
        assert.isFalse(stepped.record.acknowledged, '推進後尚未確認結算');
        const reloaded = saveAndReload(stepped.record);
        assert.equals(canonicalJson(stepped.record), canonicalJson(reloaded), '推進後寫出再讀，整份一致');
    });

    suite.test('期末成績與獎勵（結業後）：已結業、不再進行中、結業紀錄與學識提示齊全', () => {
        const rec = loadRecord(readRaw(FILES.graduated));
        const c = rec.committed;
        assert.isTrue(c.graduated, '應為已結業');
        assert.isFalse(isAcademyRecordActive(rec), '結業後不再是進行中紀錄');
        assert.equals(ACADEMY_TOTAL_TURNS, c.currentTurn, '結業回合為第 36 回合');
        assert.isTrue(c.chronicles.some((e) => e.kind === 'GRADUATION'), '應有結業紀錄');
        const hints = c.chronicles.filter((e) => e.kind === 'MASTER_HINT' && e.turn === ACADEMY_TOTAL_TURNS).length;
        assert.equals(ACADEMY_MIDTERM_HINT_CONFIG.graduationHints, hints, '結業學識提示張數＝設定值');
        const grade = academyGradeOf(c.stats, midtermMissRatingDeduction(c.midtermMissed));
        assert.equals('B', grade, '期末成績（依五維與期中扣分，v64 實跑結果）');
    });

    return suite;
}
