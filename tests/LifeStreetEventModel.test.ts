/**
 * LifeStreetEventModel.test.ts — 市井大街每日小事件（肉鴿式三選一）純邏輯測試
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import {
    LifeStreetEventModel, canAffordStreetEffect, dayKeyOf, hashSeed, makeSeededRng, normalizeStreetEventState, validateStreetEventData,
} from '../assets/scripts/ui/life/LifeStreetEventModel';
import { resolveStreetEventSkillId } from '../assets/scripts/core/life/LifeStreetEventSkill';
import { findLifeSkillDef, DEFAULT_LIFE_SKILLS } from '../assets/scripts/core/life/LifeSkills';
import type { StreetEventData } from '../assets/scripts/ui/life/LifeStreetEventModel';

const RES = path.join(__dirname, '..', 'assets', 'resources');
const read = (p: string) => JSON.parse(fs.readFileSync(p, 'utf8'));
const data = read(path.join(RES, 'data', 'life-street-events.json')) as StreetEventData;

/** 收集 JSON 內所有 id 字串（用來核對技能 id 存在於技能目錄） */
function collectIds(node: unknown, out: Set<string>): Set<string> {
    if (Array.isArray(node)) node.forEach((n) => collectIds(n, out));
    else if (node && typeof node === 'object') {
        for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
            if (k === 'id' && typeof v === 'string') out.add(v);
            else collectIds(v, out);
        }
    }
    return out;
}

export function createLifeStreetEventModelSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetEventModel (市井大街每日小事件)');

    suite.test('資料：結構合法、15 件、每件 3 個選項', () => {
        assert.equals(0, validateStreetEventData(data).length, validateStreetEventData(data).join(';'));
        assert.equals(15, data.events.length);
        for (const ev of data.events) assert.equals(3, ev.choices.length, ev.id);
    });

    suite.test('資料：武將 pool 與技能 id 都存在於對應資料表', () => {
        const generals = collectIds(read(path.join(RES, 'data', 'life-roster.json')), new Set<string>());
        const skills = collectIds(read(path.join(RES, 'data', 'life-skill-catalog.json')), new Set<string>());
        for (const ev of data.events) {
            for (const g of ev.pool) assert.isTrue(generals.has(g), `${ev.id} 武將不在名冊：${g}`);
            for (const c of ev.choices) {
                if (c.effect.skill) assert.isTrue(skills.has(c.effect.skill.id), `${ev.id}/${c.id} 技能不存在：${c.effect.skill.id}`);
            }
        }
    });

    suite.test('資料：四語系都有每一把鍵（不缺譯）', () => {
        const keys: string[] = [];
        for (const ev of data.events) {
            keys.push(ev.lineKey);
            for (const c of ev.choices) keys.push(c.labelKey, c.replyKey);
        }
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const dict = read(path.join(RES, 'i18n', `${lang}.json`)) as Record<string, string>;
            const missing = keys.filter((k) => typeof dict[k] !== 'string' || dict[k].length === 0);
            assert.equals(0, missing.length, `${lang} 缺：${missing.slice(0, 3).join(', ')}`);
        }
    });

    suite.test('validate：擋下選項數不對、重複 id、超出上限的效果', () => {
        const bad = JSON.parse(JSON.stringify(data)) as StreetEventData;
        const ev = bad.events[0] as unknown as { choices: unknown[]; id: string };
        ev.choices = ev.choices.slice(0, 2);
        (bad.events[1] as { id: string }).id = bad.events[2].id;
        const errs = validateStreetEventData(bad);
        assert.isTrue(errs.some((e) => e.includes('exactly 3')), '應擋選項數');
        assert.isTrue(errs.some((e) => e.includes('duplicate event')), '應擋重複 id');
        const over = JSON.parse(JSON.stringify(data)) as StreetEventData;
        (over.events[0].choices[0] as { effect: { silver: number } }).effect.silver = 999;
        assert.isTrue(validateStreetEventData(over).some((e) => e.includes('silver out of range')), '應擋銀兩超限');
    });

    suite.test('種子亂數：同種子序列一致，值域在 [0,1)', () => {
        const a = makeSeededRng(12345);
        const b = makeSeededRng(12345);
        for (let i = 0; i < 50; i++) {
            const x = a();
            assert.equals(x, b());
            assert.isTrue(x >= 0 && x < 1, `越界 ${x}`);
        }
        assert.equals(hashSeed('2026-12-12'), hashSeed('2026-12-12'));
        assert.isTrue(hashSeed('2026-12-12') !== hashSeed('2026-12-13'), '不同日期應得不同種子');
    });

    suite.test('同一天：重複進入拿到同一件，不能重抽', () => {
        const m = new LifeStreetEventModel(data);
        const first = m.drawForDay('2026-12-12');
        const again = m.drawForDay('2026-12-12');
        assert.isTrue(!!first, '應抽到一件');
        assert.equals(first!.eventId, again!.eventId);
        assert.equals(first!.generalId, again!.generalId);
    });

    suite.test('同種子：兩個模型抽到一樣的事件；連續 30 天有多種事件', () => {
        const days = Array.from({ length: 30 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`);
        const pick = (days: string[]) => days.map((d) => new LifeStreetEventModel(data).drawForDay(d)!.eventId);
        assert.equals(pick(days).join(','), pick(days).join(','));
        const distinct = new Set(pick(days));
        assert.isTrue(distinct.size >= 5, `30 天只抽到 ${distinct.size} 種，分布太窄`);
    });

    suite.test('選項：選一個回傳結算結果，當天標記已處理，之後不再出現', () => {
        const m = new LifeStreetEventModel(data);
        const view = m.drawForDay('2026-12-12')!;
        const out = m.choose(view.choices[0].id);
        assert.isTrue(!!out, '應回傳結果');
        assert.equals(view.eventId, out!.eventId);
        assert.equals(view.generalId, out!.generalId);
        assert.isTrue(m.choose(view.choices[1].id) === null, '第二次選應為 null');
        assert.isTrue(m.drawForDay('2026-12-12') === null, '已處理的一天不再給事件');
    });

    suite.test('選項：不存在的選項 id 不結算、不改狀態', () => {
        const m = new LifeStreetEventModel(data);
        m.drawForDay('2026-12-12');
        assert.isTrue(m.choose('no-such-choice') === null);
        assert.isTrue(!m.state.resolved, '不應標記已處理');
    });

    suite.test('沒選就離開：下次進來仍是同一件，不能免費重抽', () => {
        const m = new LifeStreetEventModel(data);
        const first = m.drawForDay('2026-12-12')!;
        const restored = new LifeStreetEventModel(data, normalizeStreetEventState(JSON.parse(JSON.stringify(m.serialize()))));
        const again = restored.drawForDay('2026-12-12')!;
        assert.equals(first.eventId, again.eventId);
        assert.equals(first.generalId, again.generalId);
    });

    suite.test('隔天：換一天就會重新抽', () => {
        const m = new LifeStreetEventModel(data);
        m.drawForDay('2026-12-12');
        m.choose('a');
        const next = m.drawForDay('2026-12-13');
        assert.isTrue(!!next, '隔天應有新事件');
        assert.isTrue(!m.state.resolved, '新的一天應為未處理');
    });

    suite.test('存檔：序列化後讀回狀態一致；壞資料當全新', () => {
        const m = new LifeStreetEventModel(data);
        m.drawForDay('2026-12-12');
        m.choose('b');
        const saved = JSON.parse(JSON.stringify(m.serialize()));
        const reloaded = new LifeStreetEventModel(data, normalizeStreetEventState(saved));
        assert.equals(JSON.stringify(m.serialize()), JSON.stringify(reloaded.serialize()));
        assert.isTrue(reloaded.drawForDay('2026-12-12') === null);
        for (const junk of [null, 'x', 42, [], { day: 1 }, { day: '2026-12-12' }]) {
            const s = normalizeStreetEventState(junk);
            assert.equals(null, s.day, `壞資料 ${JSON.stringify(junk)} 應為全新`);
            assert.isTrue(!s.resolved);
        }
    });

    suite.test('銀兩不足的選項：canAffordStreetEffect 判斷正確，效果為正或零一律可選', () => {
        assert.isTrue(canAffordStreetEffect({ silver: -30 }, 30), '剛好夠');
        assert.isTrue(!canAffordStreetEffect({ silver: -30 }, 29), '差一文不能選');
        assert.isTrue(canAffordStreetEffect({ friendship: 5 }, 0), '沒有花費可選');
        assert.isTrue(canAffordStreetEffect({ silver: 10 }, 0), '得到銀兩可選');
    });

    suite.test('effectOf：回傳待選事件的選項效果，沒有待選事件回 null', () => {
        const m = new LifeStreetEventModel(data);
        assert.equals(null, m.effectOf('a'), '尚未抽選');
        const view = m.drawForDay('2026-12-12')!;
        const choiceId = view.choices[0].id;
        assert.isTrue(m.effectOf(choiceId) !== null, '待選事件應有效果');
        m.choose(choiceId);
        assert.equals(null, m.effectOf(choiceId), '已選之後不再提供效果');
    });

    suite.test('dayKeyOf：本地時間格式 YYYY-MM-DD（月日補零）', () => {
        assert.equals('2026-01-05', dayKeyOf(new Date(2026, 0, 5, 23, 59)));
        assert.equals('2026-12-31', dayKeyOf(new Date(2026, 11, 31, 0, 0)));
    });

    suite.test('街頭事件 effect.skill.id 全部能解析成可練技能（分類/標籤會被換成真技能）', () => {
        const bad: string[] = [];
        for (const ev of data.events) {
            for (const ch of ev.choices) {
                const id = ch.effect.skill?.id;
                if (!id) continue;
                const r = resolveStreetEventSkillId(id);
                if (!r || !findLifeSkillDef(DEFAULT_LIFE_SKILLS, r)) bad.push(`${ev.id}/${ch.id}:${id}`);
            }
        }
        assert.equals('', bad.join(','));
    });
    suite.test('解析規則：技能原樣、分類取該類第一個、未知回 undefined', () => {
        assert.equals('smithing', resolveStreetEventSkillId('smithing'));
        const food = resolveStreetEventSkillId('food');
        assert.isTrue(!!food && !!findLifeSkillDef(DEFAULT_LIFE_SKILLS, food), 'food 要變成真技能');
        assert.equals(undefined, resolveStreetEventSkillId('no_such_thing'));
    });

    return suite;
}
