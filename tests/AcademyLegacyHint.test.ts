/**
 * AcademyLegacyHint 單元測試：傳承提示（父母已學戰法 → 孩子入學起手提示）。
 * 規格：學府培育機制拆解_賽馬娘對照.md §2「傳承提示：傳承師遺留」。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_LEGACY_HINT_CONFIG,
    legacyHintCounts,
    legacyHintTacticIds,
} from '../assets/scripts/core/systems/nurture/AcademyLegacyHint';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { hintLevelFor } from '../assets/scripts/core/systems/nurture/AcademyHintSource';
import { ACADEMY_TACTIC_TIER_TABLE } from '../assets/scripts/core/systems/nurture/AcademyGraduationPurchase';
import { AcademyId } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const ADMISSION = {
    worldSeed: 'world-alpha',
    clanUuid: 'clan-001',
    childId: 'child-zhao',
    academyId: AcademyId.YINGCHUAN,
    admissionTurn: 48,
    initialStats: { str: 30, lea: 40, int: 50, pol: 45, cha: 35 },
};

export function createAcademyLegacyHintSuite(): TestSuite {
    const suite = new TestSuite('AcademyLegacyHint');
    const secret = ACADEMY_TACTIC_TIER_TABLE.secretTacticIds[0];
    const max = ACADEMY_LEGACY_HINT_CONFIG.maxLegacyHints;

    suite.test('挑選固定：同輸入同結果，數量不超過上限，且都來自父母戰法', () => {
        const parents = ['t1', 't2', 't3', 't4', 't5'];
        const a = legacyHintTacticIds(parents, 'kid-1');
        const b = legacyHintTacticIds(parents, 'kid-1');
        assert.equals(JSON.stringify(a), JSON.stringify(b), '同輸入結果相同');
        assert.equals(max, a.length, '剛好取到上限');
        assert.isTrue(a.every((id) => parents.includes(id)), '都來自父母戰法');
    });

    suite.test('奧義不傳、重複與空值略過、父母沒戰法回空', () => {
        const r = legacyHintTacticIds([secret, 't1', 't1', '', '  '], 'kid-1', { max: 5 });
        assert.equals(JSON.stringify(['t1']), JSON.stringify(r), '只剩 t1');
        assert.equals(0, legacyHintTacticIds([], 'kid-1').length, '空輸入回空');
        assert.equals(0, legacyHintTacticIds(['t1'], 'kid-1', { max: 0 }).length, '上限 0 回空');
    });

    suite.test('入學快照：傳承提示併入候選並有起手提示級數，不影響原有支援卡提示', () => {
        const snap = createAcademySnapshot({ ...ADMISSION, hintTacticIds: ['card-a'], legacyHintTacticIds: ['leg-1', 'card-a'] });
        assert.isTrue((snap.academyHintCandidates ?? []).includes('leg-1'), '傳承戰法進候選');
        assert.equals(2, (snap.academyHintCandidates ?? []).length, '候選去重');
        assert.isTrue(hintLevelFor(snap.academyHintCounts ?? {}, 'leg-1') >= 1, '傳承戰法起手有提示級數');
        assert.equals(0, hintLevelFor(snap.academyHintCounts ?? {}, 'unknown'), '其他戰法沒有提示');
        const counts = legacyHintCounts(['leg-1']);
        assert.equals(ACADEMY_LEGACY_HINT_CONFIG.startHintCount, counts['leg-1'], '次數表依設定');
    });

    suite.test('舊行為：不帶傳承提示時候選與次數與舊版相同', () => {
        const snap = createAcademySnapshot({ ...ADMISSION, hintTacticIds: ['card-a'] });
        assert.equals(JSON.stringify(['card-a']), JSON.stringify(snap.academyHintCandidates), '候選只有支援卡提示');
        assert.equals('{}', JSON.stringify(snap.academyHintCounts), '次數表為空');
    });

    return suite;
}
