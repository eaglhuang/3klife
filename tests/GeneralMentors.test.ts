/**
 * GeneralMentors 純資料測試：師承表的武將與老師都要存在、等級只能三種、每人最多 2 筆、理由鍵有申請。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

function readJson(rel: string): any {
    return JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8'));
}

export function createGeneralMentorsSuite(): TestSuite {
    const suite = new TestSuite('GeneralMentors');
    const data = readJson('assets/resources/data/general-mentors.json');
    const generals = readJson('assets/resources/data/generals.json');
    const genIds = new Set<string>(generals.map((g: any) => g.id));
    const npcIds = new Set<string>((data.npcMentors || []).map((n: any) => n.id));
    const entries: any[] = data.entries || [];

    suite.test('有資料且 schemaVersion 為 1', () => {
        assert.equals(1, data.schemaVersion);
        assert.isTrue(entries.length >= 50, '至少 50 筆');
    });
    suite.test('generalId 都在武將總表', () => {
        for (const e of entries) assert.isTrue(genIds.has(e.generalId), 'generalId 不存在：' + e.generalId);
    });
    suite.test('mentorId 在武將總表或 npcMentors', () => {
        for (const e of entries) assert.isTrue(genIds.has(e.mentorId) || npcIds.has(e.mentorId), 'mentorId 不存在：' + e.mentorId);
    });
    suite.test('npcMentors 的 id 不與武將總表重複', () => {
        for (const id of npcIds) assert.isTrue(!genIds.has(id), 'npc id 與武將重複：' + id);
    });
    suite.test('grade 只能三種；folk 才有 folkKind', () => {
        for (const e of entries) {
            assert.isTrue(['history', 'romance', 'folk'].includes(e.grade), 'grade 不合法：' + e.generalId);
            if (e.grade === 'folk') assert.isTrue(['legend', 'fiction'].includes(e.folkKind), 'folkKind 不合法：' + e.generalId);
            else assert.isTrue(e.folkKind === undefined, '非 folk 不可有 folkKind：' + e.generalId);
            assert.isTrue(typeof e.sourceNote === 'string' && e.sourceNote.length > 0, '缺 sourceNote：' + e.generalId);
        }
    });
    suite.test('同一位武將最多 2 筆，且不自己當自己老師', () => {
        const cnt = new Map<string, number>();
        for (const e of entries) {
            cnt.set(e.generalId, (cnt.get(e.generalId) || 0) + 1);
            assert.isTrue(e.generalId !== e.mentorId, '自己當老師：' + e.generalId);
        }
        for (const [id, n] of cnt) assert.isTrue(n <= 2, '超過 2 筆：' + id);
    });
    suite.test('reasonKey 與 npc nameKey 都有 i18n 申請或已存在於語系檔', () => {
        const req = readJson('i18n-requests/PROG-2-12198.json');
        const keys = new Set<string>(req.requests.map((r: any) => r.key));
        const zh = readJson('assets/resources/i18n/zh-TW.json');
        for (const e of entries) assert.isTrue(keys.has(e.reasonKey), '缺申請：' + e.reasonKey);
        for (const n of data.npcMentors) assert.isTrue(keys.has(n.nameKey) || zh[n.nameKey] !== undefined, '缺名稱鍵：' + n.nameKey);
    });
    return suite;
}
