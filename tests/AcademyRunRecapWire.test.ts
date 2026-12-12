/**
 * 結業回顧卡接線：快照 → 回顧卡輸入 → 畫面文字
 */
import { assert, TestSuite } from './TestRunner';
import { academyRunRecapInputOf, buildAcademyRunRecapText } from '../assets/scripts/core/systems/nurture/AcademyRunRecapWire';
import type { AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

function snap(over: Record<string, unknown> = {}): Readonly<AcademyStateSnapshot> {
    return {
        academyId: 'ACAD_YINGCHUAN', chronicles: [], midtermMissed: false, rainbowTotalCount: 0,
        courseResidentBonds: { a: 120, b: 80 }, stats: { str: 50, lea: 70, int: 90, pol: 60, cha: 40 }, outingUsedSeasons: [], ...over,
    } as unknown as AcademyStateSnapshot;
}

export function createAcademyRunRecapWireSuite(): TestSuite {
    const suite = new TestSuite('AcademyRunRecapWire (結業回顧卡接線)');

    suite.test('輸入：最高屬性、師恩、勁敵勝負、沒外出都取自快照', () => {
        const input = academyRunRecapInputOf(snap({ rivalWinTurns: [18] }), 'A', ['ach.academy.first_graduation'], { rivalName: '陳留少年' });
        assert.equals('int', input.topStat.key);
        assert.equals(90, input.topStat.value);
        assert.equals(120, input.mentorGratitude);
        assert.equals('win', input.rival!.result);
        assert.isTrue(input.neverOuting === true);
        assert.isTrue(academyRunRecapInputOf(snap(), 'A', []).rival === null);
        assert.equals('lose', academyRunRecapInputOf(snap(), 'A', [], { rivalName: 'X' }).rival!.result);
    });

    suite.test('文字：五行重點加總評，同一局結果固定；四語系都有內容', () => {
        const s = snap({ rivalWinTurns: [18] });
        for (const lang of ['zh-TW', 'zh-CN', 'ja', 'en'] as const) {
            const text = buildAcademyRunRecapText(s, 'S', [], lang, { rivalName: 'X' });
            assert.equals(7, text.split('\n').length);
            assert.isTrue(text.split('\n').every((l, i) => i === 5 || l.length > 0));
            assert.equals(text, buildAcademyRunRecapText(s, 'S', [], lang, { rivalName: 'X' }));
        }
    });

    return suite;
}
