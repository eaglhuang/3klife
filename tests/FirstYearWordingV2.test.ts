/**
 * PROG-wording-1229b：不分年份一律換鍵（ALWAYS_KEY_ALIASES）。
 * 主翻譯檔不動，舊鍵一律改指 `_v2` 新鍵；中文後備要與申請檔 PROG-wording-1229b.json 一致。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { ALWAYS_KEY_ALIASES, firstYearAlias, setFirstYearSaveSource } from '../assets/scripts/core/systems/FirstYearText';
import { setFirstYearLineSkipSource } from '../assets/scripts/core/systems/FirstYearLineSkip';
import { I18nSystem } from '../assets/scripts/core/systems/I18nSystem';

interface RequestFile { requests: Array<{ key: string; zhTW: string }> }

export function createFirstYearWordingV2Suite(): TestSuite {
    const suite = new TestSuite('FirstYearWordingV2 (不分年份換鍵)');

    const request = JSON.parse(readFileSync(join(process.cwd(), 'i18n-requests/PROG-wording-1229b.json'), 'utf-8')) as RequestFile;
    const zhOf = new Map(request.requests.map((r) => [r.key, r.zhTW] as const));

    suite.test('換鍵表：新鍵名＝原鍵加 _v2，中文後備與申請檔一致，且每個新鍵都有申請', () => {
        const olds = Object.keys(ALWAYS_KEY_ALIASES);
        assert.equals(25, olds.length, '換鍵表筆數');
        for (const old of olds) {
            const [newKey, zh] = ALWAYS_KEY_ALIASES[old];
            assert.equals(`${old}_v2`, newKey, `${old} 的新鍵名`);
            assert.equals(zh, zhOf.get(newKey), `${newKey} 的中文後備要與申請檔相同`);
        }
    });

    suite.test('換鍵表不含賭字，也不含押注的說法', () => {
        for (const old of Object.keys(ALWAYS_KEY_ALIASES)) {
            const zh = ALWAYS_KEY_ALIASES[old][1];
            assert.isFalse(zh.includes('賭'), `${old} 仍含「賭」：${zh}`);
            assert.isFalse(zh.includes('押注'), `${old} 仍含「押注」：${zh}`);
        }
    });

    suite.test('換鍵不分年份、不分新流程存檔：一律指新鍵', () => {
        try {
            setFirstYearLineSkipSource(() => false);
            setFirstYearSaveSource(null);
            const alias = firstYearAlias('ui.academy.flow.season.SE_AUTUMN_KITE.a');
            assert.equals('ui.academy.flow.season.SE_AUTUMN_KITE.a_v2', alias?.[0] ?? '');
            assert.equals('拚一把放高風箏（六成衝天，四成斷線）', alias?.[1] ?? '');
            assert.isTrue(firstYearAlias('ui.academy.season_event.SE_GAMBLE_CRICKET_BET.opt_2') !== null);
            assert.isTrue(firstYearAlias('some.untouched.key') === null);
        } finally {
            setFirstYearLineSkipSource(null);
        }
    });

    suite.test('t 查舊鍵：主翻譯檔沒有新鍵時回中文後備，佔位符照填', () => {
        const i18n = new I18nSystem();
        assert.equals('拚一把放高風箏（六成衝天，四成斷線）', i18n.t('ui.academy.season_event.SE_AUTUMN_KITE.opt_1'));
        assert.equals('同學捲起袖子，笑嘻嘻地說：比一場腕力，贏的人先吃宵夜。', i18n.t('ui.academy.event.desc.SE_GAMBLE_DICE_SUPPER'));
        assert.equals('恭喜乙！甲是你的丙，今天這碗湯一定要喝完！', i18n.t('ui.ceremony.crowd_oath_congrats.1', '甲', '乙', '丙'));
    });

    return suite;
}
