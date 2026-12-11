/**
 * AcademyOpportunitySkill.test.ts — 機遇習得單元測試：每季一次、奧義／已學排除、無候選、權重方向、同種子同結果、未知稀有度丟錯、讀檔壞值。
 */
import { assert, TestSuite } from './TestRunner';
import { deriveRngSeed } from '../assets/scripts/shared/foundation/DeterministicRng';
import {
    createOpportunityState,
    pickOpportunitySkill,
    readOpportunityState,
    type AcademyOpportunityCandidate,
    type AcademyOpportunitySkillState,
} from '../assets/scripts/core/systems/nurture/AcademyOpportunitySkill';

export function createAcademyOpportunitySkillSuite(): TestSuite {
    const suite = new TestSuite('AcademyOpportunitySkill');

    /** 測試用種子：由固定世界種子與序號推導，保證為 64 字元小寫 hex。 */
    function seedOf(i: number): string {
        return deriveRngSeed('test-opportunity-world', 'opportunity', i);
    }

    const normal: AcademyOpportunityCandidate[] = [
        { id: 'SK_A', rarity: 'common', learned: false, secret: false },
        { id: 'SK_B', rarity: 'rare', learned: false, secret: false },
    ];

    suite.test('初始狀態為空；第一次在本季可習得，並把本季序號記入 grantedSeasons', () => {
        const init = createOpportunityState();
        assert.lengthEquals(0, init.grantedSeasons, '初始無紀錄');
        const result = pickOpportunitySkill(init, { seasonIndex: 3, candidates: normal, seed: seedOf(1) });
        assert.equals('GRANTED', result.reason, '第一次應習得');
        assert.isTrue(result.granted === 'SK_A' || result.granted === 'SK_B', '習得的必須是候選之一');
        assert.lengthEquals(1, result.state.grantedSeasons, '紀錄一筆');
        assert.equals(3, result.state.grantedSeasons[0], '紀錄季序號');
    });

    suite.test('每季一次：同季第二次回 SEASON_LIMIT_REACHED；下一季又可再習得', () => {
        const first = pickOpportunitySkill(createOpportunityState(), { seasonIndex: 0, candidates: normal, seed: seedOf(2) });
        const second = pickOpportunitySkill(first.state, { seasonIndex: 0, candidates: normal, seed: seedOf(3) });
        assert.equals(null, second.granted, '同季不再給');
        assert.equals('SEASON_LIMIT_REACHED', second.reason, '原因為本季已用');
        assert.equals(first.state, second.state, '未習得時狀態不變');
        const nextSeason = pickOpportunitySkill(first.state, { seasonIndex: 1, candidates: normal, seed: seedOf(4) });
        assert.equals('GRANTED', nextSeason.reason, '下一季可再習得');
        assert.lengthEquals(2, nextSeason.state.grantedSeasons, '兩季各一筆');
    });

    suite.test('奧義排除：候選中的 secret 永遠不會被抽到', () => {
        const mixed: AcademyOpportunityCandidate[] = [
            { id: 'SECRET_X', rarity: 'common', learned: false, secret: true },
            { id: 'NORMAL_Y', rarity: 'epic', learned: false, secret: false },
        ];
        for (let i = 0; i < 50; i++) {
            const result = pickOpportunitySkill(createOpportunityState(), { seasonIndex: 0, candidates: mixed, seed: seedOf(100 + i) });
            assert.equals('NORMAL_Y', result.granted, `第 ${i} 組種子不得抽到奧義`);
        }
    });

    suite.test('已學排除：learned 的候選不會被抽到；全部已學則 NO_CANDIDATE', () => {
        const partial: AcademyOpportunityCandidate[] = [
            { id: 'LEARNED_Z', rarity: 'common', learned: true, secret: false },
            { id: 'NEW_W', rarity: 'rare', learned: false, secret: false },
        ];
        for (let i = 0; i < 50; i++) {
            const result = pickOpportunitySkill(createOpportunityState(), { seasonIndex: 0, candidates: partial, seed: seedOf(200 + i) });
            assert.equals('NEW_W', result.granted, `第 ${i} 組種子不得抽到已學技能`);
        }
        const allLearned = pickOpportunitySkill(createOpportunityState(), {
            seasonIndex: 0,
            candidates: [{ id: 'LEARNED_Z', rarity: 'common', learned: true, secret: false }],
            seed: seedOf(300),
        });
        assert.equals('NO_CANDIDATE', allLearned.reason, '全部已學');
        assert.equals(null, allLearned.granted, '全部已學不給');
    });

    suite.test('無候選：空陣列回 NO_CANDIDATE，且不消耗本季額度', () => {
        const result = pickOpportunitySkill(createOpportunityState(), { seasonIndex: 2, candidates: [], seed: seedOf(400) });
        assert.equals(null, result.granted, '無候選不給');
        assert.equals('NO_CANDIDATE', result.reason, '原因為無候選');
        assert.lengthEquals(0, result.state.grantedSeasons, '未記入本季');
    });

    suite.test('權重偏向：common（5）多於 epic（1），多組種子統計方向正確', () => {
        const pool: AcademyOpportunityCandidate[] = [
            { id: 'COMMON_C', rarity: 'common', learned: false, secret: false },
            { id: 'EPIC_E', rarity: 'epic', learned: false, secret: false },
        ];
        let commonCount = 0;
        let epicCount = 0;
        for (let i = 0; i < 200; i++) {
            const result = pickOpportunitySkill(createOpportunityState(), { seasonIndex: 0, candidates: pool, seed: seedOf(500 + i) });
            if (result.granted === 'COMMON_C') commonCount++;
            else if (result.granted === 'EPIC_E') epicCount++;
        }
        assert.equals(200, commonCount + epicCount, '每次都應習得其中一個');
        assert.isTrue(commonCount > epicCount * 2, `common 應明顯多於 epic（common=${commonCount}, epic=${epicCount}）`);
    });

    suite.test('同 seed 同結果：相同輸入得到相同 granted 與 state', () => {
        const a = pickOpportunitySkill(createOpportunityState(), { seasonIndex: 5, candidates: normal, seed: seedOf(600) });
        const b = pickOpportunitySkill(createOpportunityState(), { seasonIndex: 5, candidates: normal, seed: seedOf(600) });
        assert.equals(a.granted, b.granted, '同 seed 應同結果');
        assert.equals(a.reason, b.reason, '同 seed 應同原因');
        assert.equals(JSON.stringify(a.state), JSON.stringify(b.state), '同 seed 應同狀態');
    });

    suite.test('未知稀有度丟錯，不靜默給 0 權重', () => {
        const bad: AcademyOpportunityCandidate[] = [
            { id: 'SK_BAD', rarity: 'legendary', learned: false, secret: false },
        ];
        assert.throws(
            () => pickOpportunitySkill(createOpportunityState(), { seasonIndex: 0, candidates: bad, seed: seedOf(700) }),
            '稀有度不在權重表內應丟錯',
        );
        // 即使該候選已學會（會被篩掉），壞稀有度仍要丟錯，不讓壞資料潛伏
        const badLearned: AcademyOpportunityCandidate[] = [
            { id: 'SK_BAD', rarity: 'legendary', learned: true, secret: false },
        ];
        assert.throws(
            () => pickOpportunitySkill(createOpportunityState(), { seasonIndex: 0, candidates: badLearned, seed: seedOf(701) }),
            '被篩掉的候選稀有度壞也要丟錯',
        );
    });

    suite.test('不改動傳入的 state', () => {
        const before: AcademyOpportunitySkillState = { grantedSeasons: [1] };
        pickOpportunitySkill(before, { seasonIndex: 2, candidates: normal, seed: seedOf(800) });
        assert.lengthEquals(1, before.grantedSeasons, '原陣列長度不變');
        assert.equals(1, before.grantedSeasons[0], '原陣列內容不變');
    });

    suite.test('readOpportunityState：null／非物件／欄位非陣列 回初始狀態', () => {
        assert.lengthEquals(0, readOpportunityState(null).grantedSeasons, 'null');
        assert.lengthEquals(0, readOpportunityState(undefined).grantedSeasons, 'undefined');
        assert.lengthEquals(0, readOpportunityState('bad').grantedSeasons, '字串');
        assert.lengthEquals(0, readOpportunityState([0, 1]).grantedSeasons, '陣列本身');
        assert.lengthEquals(0, readOpportunityState({ grantedSeasons: 'x' }).grantedSeasons, 'grantedSeasons 非陣列');
    });

    suite.test('readOpportunityState：陣列內的壞項目略過，合法季序號保留；讀回後可接續判定', () => {
        const restored = readOpportunityState({ grantedSeasons: [0, 2, 'a', -1, 1.5] });
        assert.lengthEquals(2, restored.grantedSeasons, '只留合法的非負整數');
        assert.equals(0, restored.grantedSeasons[0], '保留季 0');
        assert.equals(2, restored.grantedSeasons[1], '保留季 2');
        const blocked = pickOpportunitySkill(restored, { seasonIndex: 0, candidates: normal, seed: seedOf(900) });
        assert.equals('SEASON_LIMIT_REACHED', blocked.reason, '讀回的季紀錄仍生效');
        const replay = readOpportunityState(JSON.parse(JSON.stringify(blocked.state)));
        assert.equals(JSON.stringify(restored), JSON.stringify(replay), '存讀往返一致');
    });

    return suite;
}
