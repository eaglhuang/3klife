/**
 * AcademyOutingEvents.test.ts — 學府出遊事件與療養台詞的資料驗證：
 * 四季各 12 則（12/12 outing2 每季 +2，共 48 則）、key 完整（四語系皆有）、數值在出遊既有範圍內、文案不出現禁用字。
 * 另驗：至少 2 則事件與勁敵（rivalSchoolId）或連鎖段（triggersChainSegmentId）互動，引用的 id 真實存在且季節相符。
 */
import { assert, TestSuite } from './TestRunner';
import { ACADEMY_OUTING_RECUPERATE_RULES } from '../assets/scripts/core/systems/nurture/AcademyOutingRecuperate';
import { ACADEMY_RIVAL_RULES } from '../assets/scripts/core/systems/nurture/AcademyRival';
import { findAcademyChainSegment } from '../assets/scripts/core/systems/nurture/AcademyEventChain';
import outingEvents from '../assets/resources/data/academy-outing-events.json';
import zhTW from '../assets/resources/i18n/zh-TW.json';
import zhCN from '../assets/resources/i18n/zh-CN.json';
import ja from '../assets/resources/i18n/ja.json';
import en from '../assets/resources/i18n/en.json';
import outingZhTW from '../assets/resources/i18n/parts/OUTINGEV.zh-TW.json';
import outingZhCN from '../assets/resources/i18n/parts/OUTINGEV.zh-CN.json';
import outingJa from '../assets/resources/i18n/parts/OUTINGEV.ja.json';
import outingEn from '../assets/resources/i18n/parts/OUTINGEV.en.json';

// 12/12 新增的外出事件文案放在 parts/OUTINGEV.<語系>.json（總檔不動，合併後檢查）
const I18N: Record<string, Record<string, string>> = {
    'zh-TW': { ...(zhTW as Record<string, string>), ...(outingZhTW as Record<string, string>) },
    'zh-CN': { ...(zhCN as Record<string, string>), ...(outingZhCN as Record<string, string>) },
    ja: { ...(ja as Record<string, string>), ...(outingJa as Record<string, string>) },
    en: { ...(en as Record<string, string>), ...(outingEn as Record<string, string>) },
};
const BANNED = ['AI', '系統'];

export function createAcademyOutingEventsSuite(): TestSuite {
    const suite = new TestSuite('AcademyOutingEvents (學府出遊事件與療養台詞資料)');
    const events = outingEvents.outingEvents;
    const outing = ACADEMY_OUTING_RECUPERATE_RULES.outing;

    suite.test('四季各 12 則出遊事件，季節皆在 seasons 內，id 不重複', () => {
        assert.equals(4, outingEvents.seasons.length, '四季');
        assert.equals(48, events.length, '共 48 則');
        const ids = new Set<string>();
        for (const season of outingEvents.seasons) {
            const n = events.filter((e) => e.season === season).length;
            assert.equals(12, n, `${season} 應有 12 則`);
        }
        for (const e of events) {
            assert.isTrue(outingEvents.seasons.includes(e.season), `${e.id} 季節合法`);
            assert.isFalse(ids.has(e.id), `${e.id} id 不重複`);
            ids.add(e.id);
        }
    });

    suite.test('每則事件的地點、標題、台詞 key 在四語系都有非空字串', () => {
        for (const e of events) {
            for (const key of [e.placeKey, e.titleKey, e.lineKey]) {
                assert.isTrue(key.startsWith('ui.academy.outing.'), `${key} 前綴`);
                for (const [lang, dict] of Object.entries(I18N)) {
                    const text = dict[key];
                    assert.isTrue(typeof text === 'string' && text.length > 0, `${lang} 缺 ${key}`);
                }
            }
        }
    });

    suite.test('效果數值沿用出遊既有範圍（心情接近基準、精力落在範圍內）', () => {
        for (const e of events) {
            assert.inRange(e.moodDelta, outing.moodDelta - 2, outing.moodDelta + 2, `${e.id} moodDelta`);
            assert.isTrue(e.energyGain.min <= e.energyGain.max, `${e.id} energyGain 下限不超過上限`);
            assert.isTrue(e.energyGain.min >= outing.energyGain.min, `${e.id} energyGain.min 不低於既有下限`);
            assert.isTrue(e.energyGain.max <= outing.energyGain.max, `${e.id} energyGain.max 不超過既有上限`);
        }
    });

    suite.test('療養完成台詞 4 則，key 完整且四語系有字', () => {
        assert.equals(4, outingEvents.recuperateLines.length, '療養台詞 4 則');
        const ids = new Set(outingEvents.recuperateLines.map((r) => r.id));
        assert.equals(4, ids.size, '療養台詞 id 不重複');
        for (const r of outingEvents.recuperateLines) {
            assert.isTrue(r.lineKey.startsWith('ui.academy.outing.'), `${r.lineKey} 前綴`);
            for (const [lang, dict] of Object.entries(I18N)) {
                assert.isTrue(typeof dict[r.lineKey] === 'string' && dict[r.lineKey].length > 0, `${lang} 缺 ${r.lineKey}`);
            }
        }
    });

    suite.test('文案不含禁用字（AI、系統），zh-TW 台詞彼此不重複', () => {
        const keys = [...events.flatMap((e) => [e.titleKey, e.lineKey]), ...outingEvents.recuperateLines.map((r) => r.lineKey)];
        for (const [lang, dict] of Object.entries(I18N)) {
            for (const key of keys) {
                for (const word of BANNED) {
                    assert.isFalse(dict[key].includes(word), `${lang} ${key} 不可含「${word}」`);
                }
            }
        }
        const lines = events.map((e) => I18N['zh-TW'][e.lineKey]);
        assert.equals(lines.length, new Set(lines).size, 'zh-TW 出遊台詞不重複');
    });

    suite.test('至少 2 則事件與勁敵或連鎖互動；引用的勁敵與連鎖段真實存在、季節相符', () => {
        const seasonIndexOf: Record<string, number> = { spring: 0, summer: 1, autumn: 2, winter: 3 };
        let interactive = 0;
        for (const e of events) {
            const link = e as { rivalSchoolId?: string; triggersChainSegmentId?: string };
            if (link.rivalSchoolId !== undefined) {
                interactive += 1;
                assert.isTrue(
                    Object.prototype.hasOwnProperty.call(ACADEMY_RIVAL_RULES.rivals, link.rivalSchoolId),
                    `${e.id} 的勁敵 ${link.rivalSchoolId} 須存在於 academy-rivals.json`,
                );
            }
            if (link.triggersChainSegmentId !== undefined) {
                interactive += 1;
                const seg = findAcademyChainSegment(link.triggersChainSegmentId);
                assert.isTrue(seg !== null, `${e.id} 的連鎖段 ${link.triggersChainSegmentId} 須存在於 academy-event-chains.json`);
                assert.equals(seasonIndexOf[e.season], seg!.season, `${e.id} 季節須與連鎖段 ${link.triggersChainSegmentId} 相符`);
            }
        }
        assert.isTrue(interactive >= 2, `勁敵或連鎖互動事件至少 2 則，目前 ${interactive} 則`);
    });

    return suite;
}
