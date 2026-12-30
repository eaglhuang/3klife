/**
 * AcademySummerEventPicker.test.ts — 夏訓隨機事件純邏輯：JSON 結構（每地點 4 則、每地點至少一則無條件）、
 * 四語系文案 key 齊全、依地點與學生狀態篩選、確定性抽取。
 */
import { assert, TestSuite } from './TestRunner';
import summerEvents from '../assets/resources/data/academy-summer-events.json';
import zhTW from '../assets/resources/i18n/parts/SUMMEREVT.zh-TW.json';
import zhCN from '../assets/resources/i18n/parts/SUMMEREVT.zh-CN.json';
import en from '../assets/resources/i18n/parts/SUMMEREVT.en.json';
import ja from '../assets/resources/i18n/parts/SUMMEREVT.ja.json';
import {
    pickAcademySummerEvent,
    summerEventCandidates,
    summerEventConditionMet,
    type AcademySummerEventData,
} from '../assets/scripts/core/systems/nurture/AcademySummerEventPicker';
import type { AcademySummerCampPolicy } from '../assets/scripts/core/systems/nurture/AcademySummerCamp';

const VENUES: readonly AcademySummerCampPolicy[] = ['WEN', 'WU', 'YOUXUE', 'BALANCED'];
const EVENTS = summerEvents.events as unknown as readonly AcademySummerEventData[];
const ROOT = 'b'.repeat(64);
const NORMAL = { mood: 60, energy: 80 };

export function createAcademySummerEventPickerSuite(): TestSuite {
    const suite = new TestSuite('AcademySummerEventPicker (夏訓隨機事件)');

    suite.test('JSON 結構：四個地點各 4 則，id 不重複，每地點至少一則無條件事件', () => {
        assert.equals(4, summerEvents.venues.length);
        for (const venue of VENUES) {
            const list = EVENTS.filter((e) => e.venue === venue);
            assert.equals(4, list.length, `${venue} 應有 4 則`);
            assert.isTrue(list.some((e) => e.when === undefined), `${venue} 應有無條件事件`);
        }
        const ids = new Set(EVENTS.map((e) => e.id));
        assert.equals(EVENTS.length, ids.size, 'id 不可重複');
    });

    suite.test('數值範圍：心情 ±15 內、精力 ±8 內、五維加成為 0 到 3 的整數', () => {
        for (const e of EVENTS) {
            assert.inRange(e.moodDelta, -15, 15, `${e.id} moodDelta`);
            assert.inRange(e.energyDelta, -8, 8, `${e.id} energyDelta`);
            for (const v of Object.values(e.statDelta)) {
                assert.isTrue(Number.isInteger(v) && v >= 0 && v <= 3, `${e.id} statDelta=${v}`);
            }
        }
    });

    suite.test('四語系文案 key 齊全，每則事件的 title 與 line 在四個語系都有非空字串', () => {
        const locales: Record<string, Record<string, string>> = { zhTW, zhCN, en, ja };
        for (const [name, dict] of Object.entries(locales)) {
            for (const e of EVENTS) {
                const t = dict[e.titleKey];
                const l = dict[e.lineKey];
                assert.isTrue(typeof t === 'string' && t.length > 0, `${name} 缺 ${e.titleKey}`);
                assert.isTrue(typeof l === 'string' && l.length > 0, `${name} 缺 ${e.lineKey}`);
            }
        }
    });

    suite.test('條件判定：moodBelow／energyBelow 嚴格小於才成立', () => {
        const low = EVENTS.find((e) => e.when?.moodBelow !== undefined)!;
        assert.isTrue(summerEventConditionMet(low, { mood: 39, energy: 80 }));
        assert.isFalse(summerEventConditionMet(low, { mood: 40, energy: 80 }));
        const tired = EVENTS.find((e) => e.when?.energyBelow !== undefined)!;
        assert.isTrue(summerEventConditionMet(tired, { mood: 60, energy: 39 }));
        assert.isFalse(summerEventConditionMet(tired, { mood: 60, energy: 40 }));
        const free = EVENTS.find((e) => e.when === undefined)!;
        assert.isTrue(summerEventConditionMet(free, { mood: 0, energy: 0 }));
    });

    suite.test('篩選：正常狀態下只剩無條件事件；心情低時多出心情條件事件', () => {
        for (const venue of VENUES) {
            const normal = summerEventCandidates(venue, NORMAL);
            assert.isTrue(normal.every((e) => e.when === undefined), `${venue} 正常狀態不應抽到有條件事件`);
            assert.isTrue(normal.length >= 1);
        }
        const lowMood = summerEventCandidates('WU', { mood: 10, energy: 80 });
        assert.isTrue(lowMood.some((e) => e.when?.moodBelow !== undefined));
        const lowEnergy = summerEventCandidates('BALANCED', { mood: 60, energy: 10 });
        assert.isTrue(lowEnergy.some((e) => e.when?.energyBelow !== undefined));
    });

    suite.test('抽到的事件一定屬於該地點，且符合學生狀態條件', () => {
        const states = [NORMAL, { mood: 10, energy: 80 }, { mood: 60, energy: 10 }, { mood: 0, energy: 0 }];
        for (const venue of VENUES) {
            for (const state of states) {
                for (let turn = 1; turn <= 8; turn++) {
                    const pick = pickAcademySummerEvent(ROOT, turn, venue, state);
                    const src = EVENTS.find((e) => e.id === pick.id)!;
                    assert.equals(venue, pick.venue);
                    assert.equals(venue, src.venue);
                    assert.isTrue(summerEventConditionMet(src, state), `${pick.id} 條件不符`);
                }
            }
        }
    });

    suite.test('確定性：同根種子同回合同地點同狀態，抽到同一則', () => {
        const a = pickAcademySummerEvent(ROOT, 3, 'YOUXUE', { mood: 30, energy: 70 });
        const b = pickAcademySummerEvent(ROOT, 3, 'YOUXUE', { mood: 30, energy: 70 });
        assert.equals(a.id, b.id);
        assert.equals(a.moodDelta, b.moodDelta);
        assert.equals(a.energyDelta, b.energyDelta);
    });

    suite.test('回傳數值與 JSON 一致（心情、精力、五維加成原樣帶出）', () => {
        const pick = pickAcademySummerEvent(ROOT, 1, 'WEN', NORMAL);
        const src = EVENTS.find((e) => e.id === pick.id)!;
        assert.equals(src.moodDelta, pick.moodDelta);
        assert.equals(src.energyDelta, pick.energyDelta);
        assert.equals(src.titleKey, pick.titleKey);
        assert.equals(src.lineKey, pick.lineKey);
        assert.equals(JSON.stringify(src.statDelta), JSON.stringify(pick.statDelta));
    });

    return suite;
}
