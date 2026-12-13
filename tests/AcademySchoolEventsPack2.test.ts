/**
 * AcademySchoolEventsPack2 — 學府隨機事件第二批 20 則（school_rnd_13～32）資料檢查。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { parseSchoolRandomEvents } from '../assets/scripts/core/systems/nurture/AcademySchoolEventEngine';
import eventsJson from '../assets/resources/data/life-school-random-events.json';

const STAT_KEYS = ['martial', 'command', 'intellect', 'politics', 'charm'];
const MENTORS = ['zhao_yun', 'zhu_rong', 'wu_qi'];
const REQ_PATH = path.resolve(__dirname, '../i18n-requests/PROG-2-12266.json');

type Raw = {
    id: string;
    trigger: { season: string; requiresEventDone?: string };
    title: Record<string, string>;
    description: Record<string, string>;
    options: { id: string; label: Record<string, string>; mentorBondDelta: Record<string, number>; statDelta: Record<string, number> }[];
};

export function createAcademySchoolEventsPack2Suite(): TestSuite {
    const suite = new TestSuite('AcademySchoolEventsPack2 (學府隨機事件第二批資料)');
    const all = (eventsJson as unknown as { events: Raw[] }).events;
    const pack = all.filter((e) => {
        const n = Number(e.id.replace('school_rnd_', ''));
        return n >= 13 && n <= 32;
    });

    suite.test('新增 20 則、全部通過解析且 id 不重複', () => {
        assert.equals(20, pack.length);
        const parsed = parseSchoolRandomEvents(eventsJson);
        assert.equals(0, parsed.errors.length, parsed.errors.join('；'));
        assert.equals(32, new Set(all.map((e) => e.id)).size, 'id 不可重複');
    });

    suite.test('每則 2～3 個選項、選項 id 不重複、有文字', () => {
        for (const e of pack) {
            assert.isTrue(e.options.length >= 2 && e.options.length <= 3, `${e.id} 選項數 ${e.options.length}`);
            assert.equals(e.options.length, new Set(e.options.map((o) => o.id)).size, `${e.id} 選項 id 重複`);
            assert.isTrue(!!e.title['zh-TW'] && !!e.description['zh-TW'], `${e.id} 缺標題或描述`);
            for (const o of e.options) assert.isTrue(!!o.label['zh-TW'], `${e.id}/${o.id} 缺選項文字`);
        }
    });

    suite.test('後果欄位完整、鍵名合法、數值小幅度', () => {
        for (const e of pack) {
            for (const o of e.options) {
                const where = `${e.id}/${o.id}`;
                const bonds = Object.keys(o.mentorBondDelta);
                const stats = Object.keys(o.statDelta);
                assert.isTrue(bonds.length > 0 && stats.length > 0, `${where} 後果欄位為空`);
                for (const m of bonds) {
                    assert.isTrue(MENTORS.indexOf(m) >= 0, `${where} 未知教官 ${m}`);
                    assert.isTrue(o.mentorBondDelta[m] >= 3 && o.mentorBondDelta[m] <= 8, `${where} 羈絆 ${o.mentorBondDelta[m]} 超出 3～8`);
                }
                for (const s of stats) {
                    assert.isTrue(STAT_KEYS.indexOf(s) >= 0, `${where} 未知屬性 ${s}`);
                    assert.isTrue(o.statDelta[s] >= -1 && o.statDelta[s] <= 3, `${where} 屬性 ${o.statDelta[s]} 超出 -1～3`);
                }
                const sum = stats.reduce((a, s) => a + o.statDelta[s], 0);
                assert.isTrue(sum >= 1 && sum <= 4, `${where} 屬性淨增 ${sum} 超出 1～4`);
            }
        }
    });

    suite.test('季別與情境分散：四季都有、血統條件與前置事件有效', () => {
        const seasons = new Set(pack.map((e) => e.trigger.season));
        for (const s of ['spring', 'summer', 'autumn', 'winter']) assert.isTrue(seasons.has(s), `缺 ${s}`);
        for (const s of ['spring', 'summer', 'autumn', 'winter']) {
            const n = pack.filter((e) => e.trigger.season === s).length;
            assert.isTrue(n >= 4 && n <= 6, `${s} 有 ${n} 則，應 4～6`);
        }
        const ids = new Set(all.map((e) => e.id));
        for (const e of pack) {
            if (e.trigger.requiresEventDone) assert.isTrue(ids.has(e.trigger.requiresEventDone), `${e.id} 前置事件不存在`);
        }
        assert.equals(20, new Set(pack.map((e) => e.title['zh-TW'])).size, '標題不可重複');
    });

    suite.test('畫面文字不出現 AI／系統字樣', () => {
        for (const e of pack) {
            const texts = [e.title['zh-TW'], e.description['zh-TW'], ...e.options.map((o) => o.label['zh-TW'])];
            for (const t of texts) assert.isTrue(!/\bAI\b|系統/.test(t), `${e.id} 含禁用字樣：${t}`);
        }
    });

    suite.test('i18n 申請檔：鍵名不重複且與資料一致', () => {
        const req = JSON.parse(fs.readFileSync(REQ_PATH, 'utf8')) as { requests: { key: string; zhTW: string; screen: string; maxWidth: number; note: string }[] };
        const keys = req.requests.map((r) => r.key);
        assert.equals(keys.length, new Set(keys).size, '鍵名重複');
        const byKey = new Map(req.requests.map((r) => [r.key, r]));
        let expected = 0;
        for (const e of pack) {
            const base = `ui.academy.school_event.${e.id}`;
            assert.equals(e.title['zh-TW'], byKey.get(`${base}.title`)?.zhTW, `${e.id} 標題申請不符`);
            assert.equals(e.description['zh-TW'], byKey.get(`${base}.desc`)?.zhTW, `${e.id} 描述申請不符`);
            expected += 2;
            for (const o of e.options) {
                assert.equals(o.label['zh-TW'], byKey.get(`${base}.opt.${o.id}`)?.zhTW, `${e.id}/${o.id} 選項申請不符`);
                expected += 1;
            }
        }
        assert.equals(expected, keys.length, '申請檔多出未對應的鍵');
        for (const r of req.requests) assert.isTrue(!!r.screen && r.maxWidth > 0 && !!r.note, `${r.key} 欄位不完整`);
    });

    return suite;
}
