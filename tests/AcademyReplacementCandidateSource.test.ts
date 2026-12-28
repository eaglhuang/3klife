/**
 * 學府先生空位告示人選來源測試（AcademyReplacementCandidateSource）。
 * 涵蓋：人選排除被俘／出征／借調／已任教、陣亡與查無來源武將、無人選時只給先請代課（經 Teacher 純函式）、
 * 只收轉蛋與退役兩種來源、名冊 block 代碼的判定。純邏輯，不依賴 cc。
 */
import { assert, TestSuite } from './TestRunner';
import {
    buildAcademyReplacementCandidates,
    replacementFactOfBlocks,
    type ReplacementCardFact,
    type ReplacementGeneralFact,
} from '../assets/scripts/core/systems/nurture/AcademyReplacementCandidateSource';
import {
    pickAcademyReplacementTeachers,
    type ReplacementCandidateInput,
} from '../assets/scripts/core/systems/nurture/AcademyReplacementTeacher';

const FREE: ReplacementGeneralFact = { dead: false, unavailable: false };

function gachaCard(uid: string, sourceGeneralId = `gen-${uid}`): ReplacementCardFact {
    return { uid, sourceGeneralId, source: 'Gacha', retiredAge: 0, specialty: '' };
}

function retiredCard(uid: string, sourceGeneralId: string, retiredAge: number, specialty = '文'): ReplacementCardFact {
    return { uid, sourceGeneralId, source: 'Retire', retiredAge, specialty };
}

/** 名冊查詢：沒列出的 id 視為不在名冊 */
function rosterOf(map: Record<string, ReplacementGeneralFact>): (id: string) => ReplacementGeneralFact | undefined {
    return (id) => map[id];
}

function build(
    cards: ReplacementCardFact[],
    opts: { seats?: unknown; locked?: string[]; roster?: Record<string, ReplacementGeneralFact> } = {},
): ReplacementCandidateInput[] {
    return buildAcademyReplacementCandidates({
        cards,
        seats: opts.seats ?? [],
        lockedUids: opts.locked ?? [],
        generalFactOf: rosterOf(opts.roster ?? {}),
    });
}

function ids(list: readonly ReplacementCandidateInput[]): string[] {
    return list.map((c) => c.id);
}

export function createAcademyReplacementCandidateSourceSuite(): TestSuite {
    const suite = new TestSuite('AcademyReplacementCandidateSource 學府先生人選來源');

    suite.test('轉蛋教官卡與退役教官都可列入，退役教官帶年紀與專長', () => {
        const list = build([gachaCard('ICARD_A'), retiredCard('mentor-R1', 'R1', 58, '武')], {
            roster: { R1: FREE },
        });
        assert.equals(2, list.length);
        const gacha = list.find((c) => c.id === 'ICARD_A')!;
        assert.equals('gacha_card', gacha.kind);
        const retired = list.find((c) => c.id === 'mentor-R1')!;
        assert.equals('retired_general', retired.kind);
        assert.equals(58, (retired as { age: number }).age);
        assert.equals('武', (retired as { specialty: string }).specialty);
    });

    suite.test('被俘的人選不列入（來源武將 captive）', () => {
        const list = build([gachaCard('ICARD_A', 'G-CAP')], {
            roster: { 'G-CAP': replacementFactOfBlocks(['captive']) },
        });
        assert.equals(0, list.length, '被俘者不應列入');
    });

    suite.test('出征中的人選不列入（on-sortie、趕路、任務中）', () => {
        const list = build(
            [retiredCard('mentor-R1', 'R1', 50), retiredCard('mentor-R2', 'R2', 50), retiredCard('mentor-R3', 'R3', 50)],
            {
                roster: {
                    R1: replacementFactOfBlocks(['on-sortie']),
                    R2: replacementFactOfBlocks(['traveling']),
                    R3: replacementFactOfBlocks(['on-mission']),
                },
            },
        );
        assert.equals(0, list.length, '出征、趕路、任務中都不應列入');
    });

    suite.test('借調中的教官卡不列入（lockedUids）', () => {
        const list = build([gachaCard('ICARD_A'), gachaCard('ICARD_B')], { locked: ['ICARD_A'] });
        assert.equals('ICARD_B', list[0].id);
        assert.equals(1, list.length, '借調中的卡不應列入');
    });

    suite.test('已任教的人選不列入：座位 generalId 或 uid 對得上卡或來源武將', () => {
        const seats = [
            { generalId: 'G-ACTIVE', uid: 'mentor-G-ACTIVE' },
            { generalId: 'R-TEACH', uid: 'mentor-R-TEACH' },
            { generalId: 'SOMEONE', uid: 'mentor-supcard-ICARD_C', cardId: 'ICARD_C' },
        ];
        const list = build(
            [
                gachaCard('ICARD_C'),
                gachaCard('ICARD_FREE'),
                retiredCard('mentor-R-TEACH', 'R-TEACH', 60),
                retiredCard('mentor-R-OPEN', 'R-OPEN', 60),
            ],
            { seats, roster: { 'R-TEACH': FREE, 'R-OPEN': FREE } },
        );
        assert.equals('ICARD_FREE,mentor-R-OPEN', ids(list).sort().join(','), '已任教的卡與武將都不應列入');
    });

    suite.test('陣亡與查無來源武將的退役教官不列入；轉蛋卡來源查無仍可列入', () => {
        const list = build(
            [retiredCard('mentor-DEAD', 'DEAD', 60), retiredCard('mentor-GONE', 'GONE', 60), gachaCard('ICARD_X', 'NOT-IN-ROSTER')],
            { roster: { DEAD: replacementFactOfBlocks(['dead']) } },
        );
        assert.equals('ICARD_X', ids(list).join(','));
    });

    suite.test('只收轉蛋與退役兩種來源，其他來源不列入', () => {
        const list = build([
            { uid: 'mentor-cap', sourceGeneralId: 'CAP', source: 'Capture', retiredAge: 40, specialty: '武' },
            { uid: 'mentor-merc', sourceGeneralId: 'MERC', source: 'Mercenary', retiredAge: 40, specialty: '武' },
            { uid: 'mentor-kid', sourceGeneralId: 'KID', source: 'Offspring', retiredAge: 0, specialty: '' },
            { uid: 'mentor-old', sourceGeneralId: 'OLD', retiredAge: 40, specialty: '' },
        ], { roster: { CAP: FREE, MERC: FREE, KID: FREE, OLD: FREE } });
        assert.equals(0, list.length);
    });

    suite.test('無人選時只給先請代課：Teacher 回 NO_CANDIDATE', () => {
        const list = build([gachaCard('ICARD_A', 'G-CAP')], {
            roster: { 'G-CAP': replacementFactOfBlocks(['captive']) },
        });
        const picked = pickAcademyReplacementTeachers({ candidates: list, departedTeacherId: 'D' });
        assert.equals('NO_CANDIDATE', picked.reason);
        assert.equals(0, picked.teachers.length);
    });

    suite.test('有人選時交給 Teacher 排序，離任者本人不列入', () => {
        const list = build([gachaCard('ICARD_B'), gachaCard('ICARD_A'), retiredCard('mentor-D', 'D', 40)], {
            roster: { D: FREE },
        });
        const picked = pickAcademyReplacementTeachers({ candidates: list, departedTeacherId: 'mentor-D' });
        assert.equals('OK', picked.reason);
        assert.equals('ICARD_A,ICARD_B', picked.teachers.map((t) => t.id).join(','));
    });

    suite.test('名冊 block 判定：不可請來的代碼擋下，退役與受傷等不擋', () => {
        const retiredOnly = replacementFactOfBlocks(['retired']);
        assert.equals(false, retiredOnly.unavailable, '退役本身不擋（退役教官就是來源）');
        assert.equals(false, retiredOnly.dead);
        assert.equals(false, replacementFactOfBlocks(['injured', 'low-energy', 'not-graduated']).unavailable);
        assert.equals(true, replacementFactOfBlocks(['occupied']).unavailable);
        assert.equals(true, replacementFactOfBlocks(['working']).unavailable);
        const dead = replacementFactOfBlocks(['dead']);
        assert.equals(true, dead.dead);
    });

    suite.test('座位名單非陣列或缺欄位時不擋任何人', () => {
        const list = build([gachaCard('ICARD_A')], { seats: 'bad' });
        assert.equals(1, list.length);
        const list2 = build([gachaCard('ICARD_A')], { seats: [null, 3, {}] });
        assert.equals(1, list2.length);
    });

    return suite;
}
