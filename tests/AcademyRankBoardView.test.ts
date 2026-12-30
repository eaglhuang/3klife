/**
 * AcademyRankBoardView — 學府結業風雲榜畫面（排序、學府分頁、可否切換、列內容、語系）
 *
 * 涵蓋：屆次新到舊、同屆評級 S→A→B→C、武將 id 升冪；學府分頁計數與選取回退；
 * 點分頁只回呼有紀錄的分頁、不改紀錄；列文字與溢出提示；四語系鍵齊全，後備字與 zh-TW 一致。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_RANK_BOARD_FALLBACK_ZH_TW,
    ACADEMY_RANK_BOARD_ROW_SLOTS,
    academyRankBoardView,
    buildAcademyRankBoardModel,
    pickAcademyRankBoardTab,
} from '../assets/scripts/ui/core/AcademyRankBoardView';
import { ACADEMY_RANKING_RECORD_SCHEMA, type AcademyRankingRecord } from '../assets/scripts/core/systems/nurture/AcademyRankingRecord';
import { AcademyId } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import type { AcademyGrade } from '../assets/scripts/core/systems/nurture/AcademyGraduation';

const RES = path.resolve(__dirname, '../assets/resources');

function rec(
    generalId: string,
    year: number,
    academyId: AcademyId,
    grade: AcademyGrade,
    factorCount = 0,
): AcademyRankingRecord {
    const factors = Array.from({ length: factorCount }, (_, i) => ({ color: 'blue' as const, key: `f${i}`, stars: 3 as const }));
    return {
        schema: ACADEMY_RANKING_RECORD_SCHEMA,
        generalId,
        year,
        academyId,
        academyName: 'ui.academy.flow.name.yingchuan',
        grade,
        factors,
    };
}

function ids(entries: readonly { generalId: string }[]): string {
    return entries.map((e) => e.generalId).join(',');
}

function readDict(lang: string): Record<string, string> {
    return JSON.parse(fs.readFileSync(path.join(RES, `i18n/${lang}.json`), 'utf8')) as Record<string, string>;
}

export function createAcademyRankBoardViewSuite(): TestSuite {
    const suite = new TestSuite('AcademyRankBoardView (學府結業風雲榜畫面)');

    const Y = AcademyId.YINGCHUAN;
    const J = AcademyId.JIANGDONG;
    const sample: AcademyRankingRecord[] = [
        rec('zhao_yun', 1, Y, 'B', 1),
        rec('guan_yu', 2, Y, 'S', 3),
        rec('zhang_fei', 2, Y, 'A', 2),
        rec('ma_chao', 2, Y, 'S', 1),
        rec('sun_ce', 1, J, 'A', 0),
    ];

    suite.test('排序：屆次新到舊；同屆評級 S→A→B→C；同評級武將 id 升冪', () => {
        const m = buildAcademyRankBoardModel(sample, { selectedAcademyId: Y });
        assert.equals('guan_yu,ma_chao,zhang_fei,zhao_yun', ids(m.entries), '潁川列序');
    });

    suite.test('分頁：五所學府各一頁，筆數正確，順序同 AcademyId', () => {
        const m = buildAcademyRankBoardModel(sample);
        assert.equals(5, m.tabs.length, '五個分頁');
        assert.equals(4, m.tabs[0].count, '潁川 4 筆');
        assert.equals(1, m.tabs[2].count, '江東 1 筆');
        assert.equals(0, m.tabs[1].count, '幽州 0 筆');
        assert.equals(Y, m.tabs[0].academyId, '第一分頁是潁川');
    });

    suite.test('選取：指定有紀錄的學府就選它；指定沒紀錄的學府則回退到第一個有紀錄的學府', () => {
        assert.equals(J, buildAcademyRankBoardModel(sample, { selectedAcademyId: J }).selected, '切到江東');
        assert.equals(Y, buildAcademyRankBoardModel(sample, { selectedAcademyId: AcademyId.LUOYANG }).selected, '洛陽無紀錄回退');
        assert.equals(Y, buildAcademyRankBoardModel(sample).selected, '沒給就選第一個有紀錄的');
        const empty = buildAcademyRankBoardModel([]);
        assert.equals(AcademyId.YINGCHUAN, empty.selected, '全空時選第一分頁');
        assert.equals(0, empty.entries.length, '全空沒有列');
    });

    suite.test('不改傳入紀錄：建模與排序前後陣列順序不變', () => {
        const before = sample.map((r) => r.generalId).join(',');
        buildAcademyRankBoardModel(sample, { selectedAcademyId: Y });
        assert.equals(before, sample.map((r) => r.generalId).join(','), '原陣列順序未變');
    });

    suite.test('點分頁：只有有紀錄的分頁回呼並回傳 true；空分頁與越界索引不回呼', () => {
        const m = buildAcademyRankBoardModel(sample);
        const picked: AcademyId[] = [];
        assert.isTrue(pickAcademyRankBoardTab(m, 2, (id) => picked.push(id)), '江東有紀錄可切');
        assert.isTrue(!pickAcademyRankBoardTab(m, 1, (id) => picked.push(id)), '幽州無紀錄不可切');
        assert.isTrue(!pickAcademyRankBoardTab(m, 9, (id) => picked.push(id)), '越界不可切');
        assert.equals(1, picked.length, '只回呼一次');
        assert.equals(J, picked[0], '回呼的是江東');
    });

    suite.test('畫面：標題、分頁文字與選取標記；列文字含屆次、評級、武將名、因子數', () => {
        const dict = readDict('zh-TW');
        const lookup = (key: string) => dict[key] ?? key;
        const names: Record<string, string> = { zhao_yun: '趙雲', guan_yu: '關羽', zhang_fei: '張飛', ma_chao: '馬超' };
        const m = buildAcademyRankBoardModel(sample, { selectedAcademyId: Y });
        const v = academyRankBoardView(m, lookup, { generalNameOf: (id) => names[id] ?? id });
        assert.equals('學府結業風雲榜', v.texts.rankBoardTitle, '標題');
        assert.equals('潁川書院', v.texts.rankBoardTab0, '第一分頁名');
        assert.isTrue(v.actives.rankBoardTabSelected0 === true, '潁川分頁為選取');
        assert.isTrue(v.actives.rankBoardTabSelected1 === false, '幽州分頁未選取');
        assert.equals('第 2 屆　S 級　馬超　因子 1 顆', v.texts.rankBoardRow1, '第二列內容');
        assert.isTrue(v.actives.rankBoardRow4 === false, '第五列沒有資料');
        assert.equals('', v.texts.rankBoardRow4, '空列文字為空');
        assert.equals('', v.texts.rankBoardEmpty, '有資料時不顯示空白提示');
    });

    suite.test('畫面：空學府顯示空白提示；列數超過槽位時顯示溢出筆數', () => {
        const dict = readDict('zh-TW');
        const lookup = (key: string) => dict[key] ?? key;
        const emptyView = academyRankBoardView(buildAcademyRankBoardModel([]), lookup);
        assert.isTrue(emptyView.actives.rankBoardEmpty === true, '空提示開');
        assert.equals('這所學府還沒有結業紀錄', emptyView.texts.rankBoardEmpty, '空提示文字');

        const many: AcademyRankingRecord[] = Array.from({ length: ACADEMY_RANK_BOARD_ROW_SLOTS + 3 }, (_, i) =>
            rec(`g${String(i).padStart(2, '0')}`, 1, Y, 'C'),
        );
        const v = academyRankBoardView(buildAcademyRankBoardModel(many), lookup);
        assert.isTrue(v.actives.rankBoardMore === true, '溢出提示開');
        assert.equals('還有 3 筆未顯示', v.texts.rankBoardMore, '溢出文字');
    });

    suite.test('語系：本畫面用到的鍵四語系都有，且繁中後備字與 zh-TW 主檔一致', () => {
        const keys = Object.keys(ACADEMY_RANK_BOARD_FALLBACK_ZH_TW);
        assert.isTrue(keys.length > 0, '有後備字');
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const dict = readDict(lang);
            for (const k of keys) {
                assert.isTrue(typeof dict[k] === 'string' && dict[k].length > 0, `${lang} 缺 ${k}`);
            }
        }
        const tw = readDict('zh-TW');
        for (const k of keys) {
            assert.equals(tw[k], ACADEMY_RANK_BOARD_FALLBACK_ZH_TW[k], `後備字與 zh-TW 不同：${k}`);
        }
    });

    return suite;
}
