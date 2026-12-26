/**
 * LifeGeneralShift — 武將打工表：資料格式、誰在哪上班、未成年、在外、季末自動工錢的算法
 */
import { assert, TestSuite } from './TestRunner';
import {
    GENERAL_WORK, parseGeneralWork, seasonWorkLineOf, shiftOf, shiftsAt, type ShiftContext,
} from '../assets/scripts/core/life/work/GeneralShift';
import dataJson from '../assets/resources/data/life-general-work.json';
import scenesJson from '../assets/resources/data/life-scenes.json';
import catalogJson from '../assets/resources/data/life-skill-catalog.json';
import generalsJson from '../assets/resources/data/generals.json';
import requestJson from '../i18n-requests/life-general-work-1225.json';
import translationsJson from '../i18n-requests/life-general-work-1225.translations.json';

const ctx = (over: Partial<ShiftContext> = {}): ShiftContext => ({
    seasonIndex: 3, dayKey: 1, slot: 2, awayOf: () => 'none', moodOf: () => 10, ageOf: () => 30, ...over,
});
/** 找一天：這人那天的狀態符合條件 */
function dayWhere(id: string, pick: (s: NonNullable<ReturnType<typeof shiftOf>>) => boolean, over: Partial<ShiftContext> = {}) {
    for (let dayKey = 0; dayKey < 60; dayKey++) {
        const s = shiftOf(id, ctx({ ...over, dayKey }));
        if (s && pick(s)) return { dayKey, shift: s };
    }
    throw new Error(`60 天內找不到 ${id}`);
}

export function createLifeGeneralShiftSuite(): TestSuite {
    const suite = new TestSuite('LifeGeneralShift (武將打工表)');

    suite.test('資料格式：名冊每人都有正職副業、場景與技能存在、時段在營業時段內', () => {
        assert.isTrue(parseGeneralWork(dataJson) !== null);
        const raw = generalsJson as unknown as { generals?: { id: string }[]; data?: { id: string }[] } | { id: string }[];
        const roster = Array.isArray(raw) ? raw : (raw.generals ?? raw.data)!;
        for (const g of roster) assert.isTrue(!!GENERAL_WORK.assignments[g.id], `沒有分配 ${g.id}`);
        const open = new Map((scenesJson as unknown as { scenes: { id: string; openSlots: number[] }[] }).scenes.map((s) => [s.id, s.openSlots]));
        const catalog = JSON.stringify(catalogJson);
        for (const [id, job] of Object.entries(GENERAL_WORK.jobs)) {
            assert.isTrue(open.has(job.sceneId), `${id} 沒有場景 ${job.sceneId}`);
            for (const slot of job.slots) assert.isTrue(open.get(job.sceneId)!.indexOf(slot) >= 0, `${id} 時段 ${slot} 沒開門`);
            for (const skill of job.skillIds) assert.isTrue(catalog.indexOf(`"${skill}"`) >= 0, `沒有技能 ${skill}`);
        }
        assert.equals(null, parseGeneralWork({ ...dataJson, assignments: { x: ['nope', 'smithing', 'copy', 'painting'] } }));
        assert.equals(null, parseGeneralWork({ ...dataJson, wages: undefined }));
    });

    suite.test('文字鍵都有申請，四語齊全', () => {
        const keys = new Set((requestJson.requests as { key: string }[]).map((r) => r.key));
        const tr = translationsJson.translations as unknown as Record<string, Record<string, string>>;
        for (const id of Object.keys(GENERAL_WORK.assignments)) {
            for (let dayKey = 0; dayKey < 6; dayKey++) {
                const s = shiftOf(id, ctx({ dayKey }))!;
                assert.isTrue(keys.has(s.textKey), `缺 ${s.textKey}`);
                for (const lang of ['zh-CN', 'en', 'ja']) assert.isTrue(!!tr[lang][s.textKey], `${lang} 缺 ${s.textKey}`);
            }
        }
    });

    suite.test('私下興趣句子：每種工作各寫一句、四語不重複、不用舊樣板、長度不超標', () => {
        const zh = (requestJson.requests as { key: string; zhTW: string }[]).filter((r) => /\.private\..*\.(working|off)$/.test(r.key));
        const tr = translationsJson.translations as unknown as Record<string, Record<string, string>>;
        const sets: Record<string, string[]> = { 'zh-TW': zh.map((r) => r.zhTW) };
        for (const lang of ['zh-CN', 'en', 'ja']) sets[lang] = zh.map((r) => tr[lang][r.key]);
        for (const [lang, texts] of Object.entries(sets)) {
            assert.equals(texts.length, new Set(texts).size, `${lang} 重複`);
            for (const t of texts) {
                assert.isFalse(/自得其樂|興趣：|自得其乐|兴趣：|hobby:/i.test(t), t);
                assert.isTrue(t.length <= (lang === 'en' ? 20 : 10), t);
            }
        }
        for (const id of GENERAL_WORK.privateHobby.lords) {
            assert.isTrue(zh.some((r) => r.key === `life.job.private.${GENERAL_WORK.assignments[id][2]}.working`), id);
        }
    });

    suite.test('正職與副業輪班、上班時段與下班；名冊沒有的人回 null', () => {
        const main = dayWhere('zhang-fei', (s) => s.kind === 'main' && s.state !== 'rest').shift;
        assert.equals('guard', main.jobId);
        assert.equals('mil_city', main.sceneId);
        assert.equals('working', main.state);
        assert.equals('archery', main.skillId);
        assert.equals('life-skill/archery', main.iconKey);
        assert.equals('life.job.guard.working', main.textKey);
        const side = dayWhere('zhang-fei', (s) => s.kind === 'side' && s.state !== 'rest');
        assert.equals('kitchen', side.shift.jobId);
        assert.equals('off', shiftOf('zhang-fei', ctx({ dayKey: side.dayKey, slot: 7 }))!.state);
        assert.equals(null, shiftOf('nobody', ctx()));
    });

    suite.test('君主副業是自家的私下興趣，不到店裡當夥計', () => {
        const s = dayWhere('dong-zhuo', (x) => x.kind === 'side' && x.state !== 'rest', { slot: 3 }).shift;
        assert.equals('tavern', s.jobId);
        assert.equals('home_lord', s.sceneId);
        assert.equals('kitchen', s.privatePlace);
        assert.equals(null, s.act);
        assert.equals(`life.job.private.tavern.${s.state}`, s.textKey);
    });

    suite.test('休假、請假、出征、學府上課', () => {
        assert.equals('rest', dayWhere('zhao-yun', (s) => s.state === 'rest').shift.state);
        assert.equals('leave', dayWhere('zhao-yun', (s) => s.state === 'leave', { moodOf: () => -1 }).shift.state);
        for (let d = 0; d < 30; d++) assert.isFalse(shiftOf('zhao-yun', ctx({ dayKey: d }))!.state === 'leave');
        assert.equals('away', shiftOf('zhao-yun', ctx({ awayOf: () => 'away' }))!.state);
        const campus = shiftOf('zhao-yun', ctx({ awayOf: () => 'academy' }))!;
        assert.equals('campus', campus.kind);
        assert.equals('edu_academy', campus.sceneId);
    });

    suite.test('未滿 18 不進酒樓、客棧、賭坊', () => {
        const banned = new Set(['mkt_tavern', 'mkt_inn', 'mkt_gamble']);
        for (const id of Object.keys(GENERAL_WORK.assignments)) {
            for (let dayKey = 0; dayKey < 3; dayKey++) {
                const s = shiftOf(id, ctx({ ageOf: () => 15, dayKey }))!;
                assert.isFalse(banned.has(s.sceneId), `${id} 未成年在 ${s.sceneId}`);
            }
        }
    });

    suite.test('shiftsAt 只回這個場景正在上班的人', () => {
        const ids = Object.keys(GENERAL_WORK.assignments);
        const here = shiftsAt('mil_city', ids, ctx({ slot: 1 }));
        assert.isTrue(here.length > 0);
        for (const s of here) assert.equals('mil_city working', `${s.sceneId} ${s.state}`);
        assert.equals(0, shiftsAt('mil_city', ids, ctx({ slot: 7 })).length);
    });

    suite.test('季末工錢：正職 12＋副業 4、經驗 2＋1；吵架 75 折；在外 0；學府 6 金 2 經驗', () => {
        const full = seasonWorkLineOf('zhang-fei', { away: 'none', quarrel: false, age: 30 })!;
        assert.equals(16, full.gold);
        assert.equals(2, full.exp.archery);
        assert.equals(1, full.exp.cooking_brew);
        assert.equals('full', full.note);
        assert.equals(12, seasonWorkLineOf('zhang-fei', { away: 'none', quarrel: true, age: 30 })!.gold);
        const away = seasonWorkLineOf('zhang-fei', { away: 'away', quarrel: false, age: 30 })!;
        assert.equals(0, away.gold);
        assert.equals(0, Object.keys(away.exp).length);
        const campus = seasonWorkLineOf('zhang-fei', { away: 'academy', quarrel: false, age: 16 })!;
        assert.equals(6, campus.gold);
        assert.equals('campus', campus.note);
        assert.equals(2, Object.values(campus.exp)[0]);
        assert.equals(null, seasonWorkLineOf('nobody', { away: 'none', quarrel: false, age: 30 }));
    });

    return suite;
}
