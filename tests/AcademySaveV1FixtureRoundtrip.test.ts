/**
 * AcademySaveV1FixtureRoundtrip 單元測試：學府存檔樣本（檔案）讀入 → v1→v2 轉換 → 寫出 → 再讀，
 * 確認原有勁敵、rivalWinTurns、分數（turnTotalHistory、rivalRecords）與其他欄位都還在。
 *
 * 樣本：tests/fixtures/academy-save/academy-save-v1-turn20-synthetic.json
 * 注意：這不是真的 v64 版本產生的存檔。它是用現行引擎跑到第 20 回合的快照，再改成 v1 形狀
 * （schemaVersion 1、拿掉 usedRivalIds／rivalRoster，並手動補 rivalWinTurns: [18]，與第 18 回合期中 1109 勝 1009 一致）。
 * 樣本不含真人個資（childId／clanUuid 為 child-sim-3／clan-sim-3）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    isValidAcademySnapshot,
    normalizeAcademySnapshotP2,
    ACADEMY_SNAPSHOT_SCHEMA_VERSION,
} from '../assets/scripts/core/services/GameAcademySaveStore';
import { getAcademyRival } from '../assets/scripts/core/systems/nurture/AcademyRival';
import type { AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const FIXTURE = path.join(__dirname, 'fixtures', 'academy-save', 'academy-save-v1-turn20-synthetic.json');

/** 與鍵順序無關的 JSON 字串（讀寫後物件鍵順序可能不同，內容相同即視為一致）。 */
function canonicalJson(value: unknown): string {
    if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
    if (value && typeof value === 'object') {
        const obj = value as Record<string, unknown>;
        return `{${Object.keys(obj).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`;
    }
    return JSON.stringify(value) ?? 'null';
}

function readFixture(): Record<string, unknown> {
    return JSON.parse(fs.readFileSync(FIXTURE, 'utf8')) as Record<string, unknown>;
}

/** 完整往返：讀入 → 轉換 → 寫出字串 → 再讀。 */
function roundtrip(raw: Record<string, unknown>): { first: AcademyStateSnapshot; written: string; second: AcademyStateSnapshot } {
    const first = normalizeAcademySnapshotP2(JSON.parse(JSON.stringify(raw)) as AcademyStateSnapshot);
    const written = JSON.stringify(first);
    const second = normalizeAcademySnapshotP2(JSON.parse(written) as AcademyStateSnapshot);
    return { first, written, second };
}

export function createAcademySaveV1FixtureRoundtripSuite(): TestSuite {
    const suite = new TestSuite('AcademySaveV1FixtureRoundtrip');

    suite.test('樣本本身是合法的 v1 進行中存檔（版號 1、沒有 v2 宿敵欄位）', () => {
        const raw = readFixture();
        assert.equals(1, raw.schemaVersion as number, '樣本版號應為 1');
        assert.isTrue(raw.usedRivalIds === undefined, '樣本不應有 usedRivalIds');
        assert.isTrue(raw.rivalRoster === undefined, '樣本不應有 rivalRoster');
        assert.isTrue(isValidAcademySnapshot(raw), '樣本應通過快照驗證（版號 1 合格）');
        assert.equals(ACADEMY_SNAPSHOT_SCHEMA_VERSION, 2, '現行版號應為 2');
    });

    suite.test('讀入→轉換→寫出→再讀：版號升為 2，並保留原本那位勁敵（名冊與已遇過名單）', () => {
        const raw = readFixture();
        const rival = getAcademyRival(raw.academyId as string);
        assert.isTrue(rival !== null, '樣本學府應有勁敵');
        const { second } = roundtrip(raw);
        assert.equals(2, second.schemaVersion as number, '往返後版號應為 2');
        assert.equals(canonicalJson([rival!.id]), canonicalJson((second as unknown as Record<string, unknown>).rivalRoster), '名冊＝原勁敵');
        assert.isTrue(((second as unknown as Record<string, unknown>).usedRivalIds as string[]).indexOf(rival!.id) >= 0, 'usedRivalIds 應含原勁敵');
    });

    suite.test('往返後 rivalWinTurns、分數（turnTotalHistory）、勁敵紀錄與能力值完全不變', () => {
        const raw = readFixture();
        const { second } = roundtrip(raw);
        assert.equals(canonicalJson([18]), canonicalJson(second.rivalWinTurns), 'rivalWinTurns 應為 [18]');
        assert.equals(canonicalJson(raw.turnTotalHistory), canonicalJson(second.turnTotalHistory), '分數歷史不變');
        assert.equals(canonicalJson(raw.rivalRecords), canonicalJson(second.rivalRecords), '勁敵紀錄不變');
        assert.equals(canonicalJson(raw.stats), canonicalJson(second.stats), '能力值不變');
        assert.equals(raw.currentTurn as number, second.currentTurn, '回合不變');
        assert.equals(raw.prngSeedHex as string, second.prngSeedHex, '種子不變');
    });

    suite.test('往返後其餘欄位（除版號與兩個宿敵欄位外）原值保留，沒有被換掉或丟掉', () => {
        const raw = readFixture();
        const { second } = roundtrip(raw);
        const skip = new Set(['schemaVersion', 'usedRivalIds', 'rivalRoster']);
        const changed: string[] = [];
        for (const key of Object.keys(raw)) {
            if (skip.has(key)) continue;
            if (canonicalJson(raw[key]) !== canonicalJson((second as unknown as Record<string, unknown>)[key])) changed.push(key);
        }
        assert.equals('', changed.join(','), '不應有欄位被改寫');
    });

    suite.test('往返結果穩定：第二次讀寫與第一次一致，且是合法 v2 快照', () => {
        const raw = readFixture();
        const { first, written, second } = roundtrip(raw);
        assert.isTrue(isValidAcademySnapshot(second), '往返後應為合法快照');
        assert.equals(canonicalJson(first), canonicalJson(second), '再讀一次不應再變');
        assert.equals(written, JSON.stringify(normalizeAcademySnapshotP2(JSON.parse(written) as AcademyStateSnapshot)), '寫出字串穩定');
    });

    return suite;
}
