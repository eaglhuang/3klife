/**
 * FirstYearMeetLines.test.ts — 第一年初見新句接線（旗標 firstYearMeetLines，預設關）。
 * 旗標關＝舊路徑；開且有鍵＝新句；開但沒譯文＝回 null（呼叫端退回通用句，不出現鍵名或空白）。
 */
import { TestSuite, assert } from './TestRunner';
import {
    FIRST_YEAR_ONLY_MEET_IDS, FIRST_YEAR_OVERRIDE_MEET_IDS, firstYearOnlyMeetLineText, firstYearOnlyMeetKey, meetLookupFrom,
    youthMeetLineKey, youthMeetLineText, type MeetTextLookup,
} from '../assets/scripts/core/dialogue/FirstYearMeetLines';
import { configureFirstYearFlow, firstYearFlowConfig } from '../assets/scripts/core/systems/FirstYearFlow';

const fs = require('fs') as typeof import('fs');
const path = require('path') as typeof import('path');
const read = (p: string): string => fs.readFileSync(path.join(__dirname, '../assets', p), 'utf8');

function withFlag<T>(on: boolean | undefined, fn: () => T): T {
    configureFirstYearFlow({ firstYearMeetLines: on });
    try { return fn(); } finally { configureFirstYearFlow(null); }
}

/** 假譯文表：只有表內的鍵有譯文 */
function table(entries: Record<string, string>): MeetTextLookup {
    return (key) => (Object.prototype.hasOwnProperty.call(entries, key) ? entries[key] : null);
}

const YOUTH = 'zhao-yun';
const SECOND_YEAR_ID = 'guo-jia';
const ONE_OF_14 = 'xun-yu';
const FU_TONG = 'fu-tong';

export function createFirstYearMeetLinesSuite(): TestSuite {
    const suite = new TestSuite('FirstYearMeetLines (第一年初見新句接線)');

    suite.test('旗標預設關：data 檔布林為 false，預設讀到的也是關', () => {
        const shipped = JSON.parse(read('resources/data/first-year-flow.json')) as { firstYearMeetLines?: unknown };
        assert.equals(false, shipped.firstYearMeetLines);
        assert.isFalse(firstYearFlowConfig().firstYearMeetLines === true);
    });

    suite.test('旗標關：六少年與 14 位都回 null，即使譯文齊全（舊路徑不變）', () => {
        const lookup = table({
            [youthMeetLineKey(YOUTH, 1)]: '新句甲。',
            [youthMeetLineKey(YOUTH, 2)]: '新句乙。',
            [firstYearOnlyMeetKey(ONE_OF_14)]: '專用句。',
        });
        withFlag(false, () => {
            assert.equals(null, youthMeetLineText(YOUTH, lookup, () => 0));
            assert.equals(null, firstYearOnlyMeetLineText(ONE_OF_14, false, true, lookup));
        });
        withFlag(undefined, () => {
            assert.equals(null, youthMeetLineText(YOUTH, lookup, () => 0));
        });
    });

    suite.test('旗標開且有鍵：六少年取 line.<id>.1／.2，隨機擇一', () => {
        const lookup = table({ [youthMeetLineKey(YOUTH, 1)]: '新句甲。', [youthMeetLineKey(YOUTH, 2)]: '新句乙。' });
        withFlag(true, () => {
            assert.equals('新句甲。', youthMeetLineText(YOUTH, lookup, () => 0));
            assert.equals('新句乙。', youthMeetLineText(YOUTH, lookup, () => 0.99));
        });
    });

    suite.test('旗標開：六少年只有一句有譯文，抽到沒譯文那句時改用另一句', () => {
        const onlyTwo = table({ [youthMeetLineKey(YOUTH, 2)]: '新句乙。' });
        withFlag(true, () => {
            assert.equals('新句乙。', youthMeetLineText(YOUTH, onlyTwo, () => 0));
            assert.equals('新句乙。', youthMeetLineText(YOUTH, onlyTwo, () => 0.99));
        });
    });

    suite.test('旗標開但沒譯文：六少年回 null，不出現鍵名', () => {
        withFlag(true, () => {
            const got = youthMeetLineText(YOUTH, table({}), () => 0);
            assert.equals(null, got);
        });
    });

    suite.test('旗標開：14 位在第一年新流程、原句全略過、有鍵 → 用專用句', () => {
        const lookup = table({ [firstYearOnlyMeetKey(ONE_OF_14)]: '專用句。' });
        withFlag(true, () => {
            assert.equals('專用句。', firstYearOnlyMeetLineText(ONE_OF_14, false, true, lookup));
        });
    });

    suite.test('14 位專用句只在條件全成立時出現：原句還在、非第一年、非名單內、旗標關都不用', () => {
        const lookup = table({ [firstYearOnlyMeetKey(ONE_OF_14)]: '專用句。', [firstYearOnlyMeetKey(SECOND_YEAR_ID)]: '不該出現。' });
        withFlag(true, () => {
            assert.equals(null, firstYearOnlyMeetLineText(ONE_OF_14, true, true, lookup), '原句取得到就不換');
            assert.equals(null, firstYearOnlyMeetLineText(ONE_OF_14, false, false, lookup), '不是第一年新流程');
            assert.equals(null, firstYearOnlyMeetLineText(SECOND_YEAR_ID, false, true, lookup), '不在 14 位名單內');
        });
        withFlag(false, () => {
            assert.equals(null, firstYearOnlyMeetLineText(ONE_OF_14, false, true, lookup));
        });
    });

    suite.test('傅彤（fu-tong）：原句還有一句沒被略過，旗標開時仍用專用句；其他人原句取得到就不換', () => {
        const lookup = table({ [firstYearOnlyMeetKey(FU_TONG)]: '在下傅彤，要人斷後，算我一個。', [firstYearOnlyMeetKey(ONE_OF_14)]: '專用句。' });
        withFlag(true, () => {
            assert.equals('在下傅彤，要人斷後，算我一個。', firstYearOnlyMeetLineText(FU_TONG, true, true, lookup), '覆寫名單：原句取得到也換');
            assert.equals('在下傅彤，要人斷後，算我一個。', firstYearOnlyMeetLineText(FU_TONG, false, true, lookup));
            assert.equals(null, firstYearOnlyMeetLineText(ONE_OF_14, true, true, lookup), '不在覆寫名單的人照舊');
            assert.equals(null, firstYearOnlyMeetLineText(FU_TONG, true, false, lookup), '不是第一年新流程');
        });
        withFlag(false, () => {
            assert.equals(null, firstYearOnlyMeetLineText(FU_TONG, true, true, lookup), '旗標關著不換');
        });
        withFlag(true, () => {
            assert.equals(null, firstYearOnlyMeetLineText(FU_TONG, true, true, table({})), '沒有譯文回 null，退回原句');
        });
    });

    suite.test('名單換人：傅肜（fu-shou）不再有專用句；傅彤（fu-tong）在名單內且只有覆寫一人', () => {
        assert.isFalse(FIRST_YEAR_ONLY_MEET_IDS.indexOf('fu-shou') >= 0);
        assert.isTrue(FIRST_YEAR_ONLY_MEET_IDS.indexOf(FU_TONG) >= 0);
        assert.equals(FU_TONG, FIRST_YEAR_OVERRIDE_MEET_IDS.join(','));
        const lookup = table({ [firstYearOnlyMeetKey('fu-shou')]: '不該出現。' });
        withFlag(true, () => {
            assert.equals(null, firstYearOnlyMeetLineText('fu-shou', false, true, lookup));
            assert.equals(null, firstYearOnlyMeetLineText('fu-shou', true, true, lookup));
        });
    });

    suite.test('旗標開但沒譯文：14 位回 null（呼叫端退回通用句，不出現鍵名）', () => {
        withFlag(true, () => {
            assert.equals(null, firstYearOnlyMeetLineText(ONE_OF_14, false, true, table({})));
        });
    });

    suite.test('名單正好 14 位，與 FirstYearLineSkip 的六少年不重疊', () => {
        assert.equals(14, FIRST_YEAR_ONLY_MEET_IDS.length);
        const youths = firstYearFlowConfig().youthIds;
        assert.isTrue(FIRST_YEAR_ONLY_MEET_IDS.every((id) => youths.indexOf(id) < 0));
    });

    suite.test('meetLookupFrom：鍵名原樣回傳或空白＝沒有譯文', () => {
        const echo = meetLookupFrom((k) => k);
        const blank = meetLookupFrom(() => '   ');
        const real = meetLookupFrom(() => ' 有譯文 ');
        assert.equals(null, echo('story.first_year_meet.line.x.1'));
        assert.equals(null, blank('story.first_year_meet.line.x.1'));
        assert.equals('有譯文', real('story.first_year_meet.line.x.1'));
    });

    suite.test('接線：三個出口都掛上新句查詢，且保留舊的 pick 與通用句', () => {
        const page = read('scripts/ui/coreux/FirstYearMeetPage.ts');
        assert.isTrue(page.includes('youthMeetLineText(generalId, meetLookupFrom('));
        assert.isTrue(page.includes("?? pick?.text ?? tr('story.first_year_meet.fallback'"));

        const lobby = read('scripts/core/dialogue/FirstMeetLobby.ts');
        assert.isTrue(lobby.includes('firstYearOnlyMeetLineText(generalId, pick !== null, skipActive, deps.lookup)'));
        assert.isTrue(lobby.includes("const text = firstYear ?? pick?.text ?? (skipActive ? deps.fallback?.() : undefined);"));

        const scene = read('scripts/ui/scenes/LobbyScene.ts');
        assert.equals(2, scene.split('lookup: meetLookupFrom(').length - 1);

        const life = read('scripts/ui/life/cocos/LifeProtoScene.ts');
        assert.isTrue(life.includes('firstYearOnlyMeetLineText(generalId, pick !== null, skipActive, lookup) ?? pick?.text'));
    });

    suite.test('取到的新句仍過未成年 gate（isLineBlockedFor）', () => {
        const lines = read('scripts/core/dialogue/FirstYearMeetLines.ts');
        assert.isTrue(lines.includes("import { isLineBlockedFor } from '../systems/AdultGate';"));
        assert.isTrue(lines.includes('!isLineBlockedFor(generalId, text)'));
    });

    return suite;
}
