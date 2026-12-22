/**
 * AcademyMoodEvents.test.ts — 學府心情事件池（PROG-2-12602）
 *
 * 1. 資料完整性：9 則、宴會／聽戲／外出各 3 則；id 不重複；每則單一效果（stageDelta=1）；statDelta 只用五維、整數、非零、-1～5；moodDelta 0～5。
 * 2. 文案 key 格式正確，每個 key 在 i18n-requests/PROG-2-12602.json 有 zhTW 非空請求，且不得已存在於 zh-TW 語系檔。
 * 3. 旗標關閉時不抽出任何事件；開啟時抽得出來；測試結束還原旗標。
 * 4. 決定性：同種子同結果；種子遍歷可涵蓋整池。
 * 5. 套用：段位加減＋moodDelta 夾在 0～100；statDelta 加到五維；不改原物件。
 */
import { assert, TestSuite } from './TestRunner';
import moodEvents from '../assets/resources/data/academy-mood-events.json';
import zhTWLocale from '../assets/resources/i18n/zh-TW.json';
import requestFile from '../i18n-requests/PROG-2-12602.json';
import { ACADEMY_MOOD_STAGES, AcademyMoodActivity } from '../assets/scripts/core/systems/nurture/AcademyMood';
import {
    ACADEMY_MOOD_EVENTS,
    AcademyMoodEvent,
    applyAcademyMoodEvent,
    moodEventsFor,
    pickAcademyMoodEvent,
} from '../assets/scripts/core/systems/nurture/AcademyMoodEvents';
import { ACADEMY_STAT_KEYS, AcademyStatKey } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const ACTIVITIES: AcademyMoodActivity[] = ['BANQUET', 'LISTEN_OPERA', 'OUTING'];
const VALID_STATS: readonly string[] = ACADEMY_STAT_KEYS;

function withFlag(enabled: boolean, body: () => void): void {
    const prev = ACADEMY_MOOD_STAGES.enabled;
    ACADEMY_MOOD_STAGES.enabled = enabled;
    try {
        body();
    } finally {
        ACADEMY_MOOD_STAGES.enabled = prev;
    }
}

export function createAcademyMoodEventsSuite(): TestSuite {
    const suite = new TestSuite('AcademyMoodEvents');
    const events = moodEvents.events as unknown as AcademyMoodEvent[];

    suite.test('資料：9 則，宴會／聽戲／外出各 3 則，id 不重複', () => {
        assert.equals(9, events.length, '總數');
        const ids = events.map((e) => e.id);
        assert.equals(ids.length, new Set(ids).size, 'id 不重複');
        for (const act of ACTIVITIES) assert.equals(3, moodEventsFor(act).length, `${act} 3 則`);
        assert.equals(9, ACADEMY_MOOD_EVENTS.length, '模組讀入同樣 9 則');
    });

    suite.test('資料：單一情境＋單一效果，數值合法', () => {
        for (const e of events) {
            assert.equals(1, e.stageDelta, `${e.id} 心情段 +1`);
            assert.isTrue(e.moodDelta >= 0 && e.moodDelta <= 5 && Number.isInteger(e.moodDelta), `${e.id} moodDelta 0～5 整數`);
            const statKeys = Object.keys(e.statDelta);
            assert.isTrue(statKeys.length <= 1, `${e.id} 最多一個五維效果`);
            for (const k of statKeys) {
                const v = (e.statDelta as Record<string, number>)[k];
                assert.isTrue(VALID_STATS.includes(k), `${e.id} 五維 key ${k} 合法`);
                assert.isTrue(Number.isInteger(v) && v !== 0 && v >= -1 && v <= 5, `${e.id} ${k} 為 -1～5 非零整數`);
            }
            assert.isTrue(e.moodDelta !== 0 || statKeys.length > 0 || e.id === 'MOOD_OPERA_SPOILER', `${e.id} 有實際效果`);
        }
    });

    suite.test('文案：每則 lineKey 格式正確，且在 PROG-2-12602 請求檔有 zhTW 非空', () => {
        const requested = new Map<string, string>();
        for (const r of requestFile.requests) requested.set(r.key, r.zhTW);
        for (const e of events) {
            const expected = `ui.academy.mood_event.${e.id}.line`;
            assert.equals(expected, e.lineKey, `${e.id} lineKey`);
            assert.isTrue(requested.has(expected), `${e.id} 有請求`);
            assert.isTrue((requested.get(expected) ?? '').length > 0, `${e.id} zhTW 非空`);
        }
    });

    suite.test('文案：請求鍵若已收錄於 zh-TW 語系檔，內容需與申請一致（避免覆蓋既有文字）', () => {
        const table = zhTWLocale as unknown as Record<string, string>;
        const requested = new Map(requestFile.requests.map((r) => [r.key, r.zhTW] as const));
        for (const e of events) {
            if (e.lineKey in table) assert.equals(requested.get(e.lineKey), table[e.lineKey], `${e.lineKey} zh-TW 與申請一致`);
        }
    });

    suite.test('旗標關閉：任何活動、任何種子都抽不出事件', () => {
        withFlag(false, () => {
            for (const act of ACTIVITIES) {
                for (let seed = 0; seed < 12; seed++) assert.equals(null, pickAcademyMoodEvent(act, seed), `${act} seed ${seed}`);
            }
        });
    });

    suite.test('旗標開啟：抽得出該活動的事件，且不會跨活動', () => {
        withFlag(true, () => {
            for (const act of ACTIVITIES) {
                const picked = pickAcademyMoodEvent(act, 0);
                assert.isTrue(picked !== null, `${act} 抽得出`);
                assert.equals(act, picked?.activity, `${act} 不跨活動`);
            }
        });
    });

    suite.test('決定性：同種子同結果；種子遍歷涵蓋整池', () => {
        withFlag(true, () => {
            for (const act of ACTIVITIES) {
                const pool = moodEventsFor(act);
                assert.equals(pickAcademyMoodEvent(act, 7)?.id, pickAcademyMoodEvent(act, 7)?.id, `${act} 同種子同結果`);
                const seen = new Set<string>();
                for (let seed = 0; seed < pool.length; seed++) seen.add(pickAcademyMoodEvent(act, seed)?.id ?? '');
                assert.equals(pool.length, seen.size, `${act} 池內每則都抽得到`);
                assert.equals(pickAcademyMoodEvent(act, 1)?.id, pickAcademyMoodEvent(act, 1 + pool.length)?.id, `${act} 種子取模`);
            }
        });
    });

    suite.test('套用：段位加減後加 moodDelta，夾在 0～100；statDelta 加到五維', () => {
        const stats = { str: 10, lea: 10, int: 10, pol: 10, cha: 10 } as Record<AcademyStatKey, number>;
        const banquetToast = events.find((e) => e.id === 'MOOD_BANQUET_TOAST') as AcademyMoodEvent;
        const r1 = applyAcademyMoodEvent({ mood: 20, stats }, banquetToast);
        assert.equals(45, r1.mood, '20（差）+1 段 → 普通錨點 45');
        assert.equals(12, r1.stats.cha, '魅 +2');
        assert.equals(10, r1.stats.str, '其他五維不變');

        const osmanthus = events.find((e) => e.id === 'MOOD_BANQUET_OSMANTHUS') as AcademyMoodEvent;
        assert.equals(48, applyAcademyMoodEvent({ mood: 20, stats }, osmanthus).mood, '+1 段後再 +3 點');

        const riverside = events.find((e) => e.id === 'MOOD_OUTING_RIVERSIDE') as AcademyMoodEvent;
        assert.equals(100, applyAcademyMoodEvent({ mood: 98, stats }, riverside).mood, '極好頂段＋3 夾在 100');
    });

    suite.test('套用：不改原物件', () => {
        const stats = { str: 1, lea: 1, int: 1, pol: 1, cha: 1 } as Record<AcademyStatKey, number>;
        const target = { mood: 20, stats };
        const ev = events.find((e) => e.id === 'MOOD_OPERA_SPIRITED') as AcademyMoodEvent;
        applyAcademyMoodEvent(target, ev);
        assert.equals(20, target.mood, '心情原值不變');
        assert.equals(1, stats.str, '五維原值不變');
    });

    return suite;
}
