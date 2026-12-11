/**
 * AcademySummerEventDataIntegrity.test.ts — 夏訓隨機事件資料完整性（PROG-2-11730 資料層）
 *
 * 1. 每則事件的 titleKey／lineKey 在四語系（zh-TW、zh-CN、en、ja）都有非空字串
 * 2. 數值變化落在季事件池的上下限內（心情 -6～8、五維加成 1～5 整數；季事件池無精力欄位，精力不檢查）
 * 3. 心情變化只在 -2～+2 之間（依派工規格）
 * 4. 權重（weight）若有填，必須為正數；夏訓事件目前無 weight 欄位，屬均等抽取
 * 5. 事件 id 不重複（全池與各地點內）
 */
import { assert, TestSuite } from './TestRunner';
import summerEvents from '../assets/resources/data/academy-summer-events.json';
import { ACADEMY_GROWTH_RULES } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import zhTW from '../assets/resources/i18n/parts/SUMMEREVT.zh-TW.json';
import zhCN from '../assets/resources/i18n/parts/SUMMEREVT.zh-CN.json';
import en from '../assets/resources/i18n/parts/SUMMEREVT.en.json';
import ja from '../assets/resources/i18n/parts/SUMMEREVT.ja.json';

type RawSummerEvent = {
    id: string;
    venue: string;
    titleKey: string;
    lineKey: string;
    weight?: number;
    statDelta: Record<string, number>;
    moodDelta: number;
    energyDelta: number;
};

const EVENTS = summerEvents.events as unknown as readonly RawSummerEvent[];
const LOCALES: Readonly<Record<string, Record<string, string>>> = { zhTW, zhCN, en, ja };

function seasonBounds(): { moodMin: number; moodMax: number; statMin: number; statMax: number } {
    const pool = ACADEMY_GROWTH_RULES.seasonEvent.pool;
    const moods = pool.flatMap((ev) => ev.options.map((o) => o.moodDelta));
    const stats = pool.flatMap((ev) => ev.options.flatMap((o) => Object.values(o.statDelta ?? {})));
    return {
        moodMin: Math.min(...moods),
        moodMax: Math.max(...moods),
        statMin: Math.min(...stats),
        statMax: Math.max(...stats),
    };
}

export function createAcademySummerEventDataIntegritySuite(): TestSuite {
    const suite = new TestSuite('AcademySummerEventDataIntegrity (夏訓事件資料完整性)');

    suite.test('1. 每則事件的文案 key 在四語系都有非空字串', () => {
        const missing: string[] = [];
        for (const [name, dict] of Object.entries(LOCALES)) {
            for (const e of EVENTS) {
                for (const key of [e.titleKey, e.lineKey]) {
                    const v = dict[key];
                    if (typeof v !== 'string' || v.trim().length === 0) {
                        missing.push(`${name}:${e.id}:${key}`);
                    }
                }
            }
        }
        assert.equals(0, missing.length, `缺少文案：${missing.join(', ')}`);
    });

    suite.test('2. 數值變化落在季事件池上下限內（心情、五維加成）', () => {
        const b = seasonBounds();
        for (const e of EVENTS) {
            assert.inRange(e.moodDelta, b.moodMin, b.moodMax, `${e.id} moodDelta 超出季事件池範圍`);
            for (const [stat, v] of Object.entries(e.statDelta)) {
                assert.isTrue(Number.isInteger(v), `${e.id} ${stat} 非整數`);
                assert.inRange(v, b.statMin, b.statMax, `${e.id} statDelta.${stat} 超出季事件池範圍`);
            }
        }
    });

    suite.test('3. 心情變化只在 -2 到 +2 之間', () => {
        const outOfRange = EVENTS.filter((e) => e.moodDelta < -2 || e.moodDelta > 2)
            .map((e) => `${e.id}=${e.moodDelta}`);
        assert.equals(0, outOfRange.length, `心情超出 -2～+2：${outOfRange.join(', ')}`);
    });

    suite.test('4. 權重若有填，必須為正數有限值', () => {
        for (const e of EVENTS) {
            if (e.weight === undefined) continue;
            assert.isTrue(typeof e.weight === 'number' && Number.isFinite(e.weight) && e.weight > 0, `${e.id} weight 非正數`);
        }
    });

    suite.test('5. 事件 id 不重複（全池與各地點內）', () => {
        const ids = EVENTS.map((e) => e.id);
        assert.equals(ids.length, new Set(ids).size, 'id 不可重複');
        for (const venue of summerEvents.venues) {
            const local = EVENTS.filter((e) => e.venue === venue).map((e) => e.id);
            assert.equals(local.length, new Set(local).size, `${venue} 地點內 id 重複`);
        }
    });

    return suite;
}
