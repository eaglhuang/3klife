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

    suite.test('父母戰法順序不影響結果；不足上限時全部入選；起手次數表空輸入為空', () => {
        const a = legacyHintTacticIds(['t1', 't2', 't3', 't4'], 'kid-9');
        const b = legacyHintTacticIds(['t4', 't3', 't2', 't1'], 'kid-9');
        assert.equals(JSON.stringify(a), JSON.stringify(b), '順序不同結果相同');
        assert.equals(1, legacyHintTacticIds(['only'], 'kid-9').length, '只有一個就一個');
        assert.equals(0, Object.keys(legacyHintCounts([])).length, '空輸入空表');
        assert.equals(0, legacyHintTacticIds(['t1'], 'kid-9', { max: -3 }).length, '負上限視為 0');
        assert.equals(1, legacyHintTacticIds(['t1', 't2', 't3'], 'kid-9', { max: 1 }).length, 'max 參數可調');
    });

    suite.test('呼叫端額外傳入的奧義 id 也排除；傳入的陣列不被修改', () => {
        const parents = ['t1', 'x-secret', 't2'];
        const frozen = JSON.stringify(parents);
        const r = legacyHintTacticIds(parents, 'kid-1', { secretIds: ['x-secret'], max: 5 });
        assert.isFalse(r.includes('x-secret'), '額外奧義被排除');
        assert.equals(2, r.length, '其餘入選');
        assert.equals(frozen, JSON.stringify(parents), '輸入不變');
    });

    suite.test('傳承提示經存檔往返：候選與次數表仍在', () => {
        const snap = createAcademySnapshot({ ...ADMISSION, legacyHintTacticIds: ['leg-1', 'leg-2'] });
        const back = JSON.parse(JSON.stringify(snap));
        assert.equals(2, back.academyHintCandidates.length, '候選保留');
        assert.equals(ACADEMY_LEGACY_HINT_CONFIG.startHintCount, back.academyHintCounts['leg-2'], '次數保留');
    });

    return suite;
}
