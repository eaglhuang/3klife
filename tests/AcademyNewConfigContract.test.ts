/**
 * AcademyNewConfigContract 契約測試：學府新增設定 JSON 的資料形狀（只驗欄位存在與型別範圍，不驗數值合理性）。
 * 資料有問題只回報、不在此修改資料。「PM 暫定 12/07」為 PM 裁定標記，要求寫在 _note 內。
 */
import { assert, TestSuite } from './TestRunner';
import quickLearnJson from '../assets/resources/data/academy-quicklearn-config.json';
import talentAwakenJson from '../assets/resources/data/academy-talent-awaken-config.json';
import opportunitySkillJson from '../assets/resources/data/academy-opportunity-skill-config.json';
import skillPointsJson from '../assets/resources/data/academy-skill-points.json';

type Dict = Record<string, unknown>;

const PM_NOTE_MARK = 'PM 暫定 12/07';

function asDict(value: unknown): Dict {
    return value && typeof value === 'object' ? (value as Dict) : {};
}

function isPositiveInt(v: unknown): boolean {
    return typeof v === 'number' && Number.isInteger(v) && v > 0;
}

function isPositiveNumber(v: unknown): boolean {
    return typeof v === 'number' && Number.isFinite(v) && v > 0;
}

function isPct(v: unknown): boolean {
    return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100;
}

function noteOf(d: Dict): string {
    return typeof d._note === 'string' ? d._note : '';
}

export function createAcademyNewConfigContractSuite(): TestSuite {
    const suite = new TestSuite('AcademyNewConfigContract');

    const quickLearn = asDict(quickLearnJson);
    const talentAwaken = asDict(talentAwakenJson);
    const opportunitySkill = asDict(opportunitySkillJson);
    const skillPoints = asDict(skillPointsJson);

    suite.test('academy-quicklearn-config.json：quickThreshold／sharpThreshold／requireHintLevelAtLeast 形狀正確，_note 含 PM 暫定 12/07', () => {
        assert.isTrue(isPositiveInt(quickLearn.quickThreshold), 'quickThreshold 必須為正整數');
        assert.isTrue(isPositiveInt(quickLearn.sharpThreshold), 'sharpThreshold 必須為正整數');
        assert.isTrue(
            (quickLearn.sharpThreshold as number) > (quickLearn.quickThreshold as number),
            'sharpThreshold 必須大於 quickThreshold'
        );
        assert.isTrue(
            typeof quickLearn.requireHintLevelAtLeast === 'number' &&
                Number.isInteger(quickLearn.requireHintLevelAtLeast) &&
                quickLearn.requireHintLevelAtLeast >= 1,
            'requireHintLevelAtLeast 必須為整數且 >= 1'
        );
        assert.isTrue(noteOf(quickLearn).includes(PM_NOTE_MARK), '_note 必須含「PM 暫定 12/07」');
    });

    suite.test('academy-talent-awaken-config.json：baseChancePct／perTrainingTurnBonusPct／capPct 為 0～100、capPct >= baseChancePct、maxAwakenings 為正整數，_note 含 PM 暫定 12/07', () => {
        assert.isTrue(isPct(talentAwaken.baseChancePct), 'baseChancePct 必須為 0～100 的數字');
        assert.isTrue(isPct(talentAwaken.perTrainingTurnBonusPct), 'perTrainingTurnBonusPct 必須為 0～100 的數字');
        assert.isTrue(isPct(talentAwaken.capPct), 'capPct 必須為 0～100 的數字');
        assert.isTrue(
            (talentAwaken.capPct as number) >= (talentAwaken.baseChancePct as number),
            'capPct 必須 >= baseChancePct'
        );
        assert.isTrue(isPositiveInt(talentAwaken.maxAwakenings), 'maxAwakenings 必須為正整數');
        assert.isTrue(noteOf(talentAwaken).includes(PM_NOTE_MARK), '_note 必須含「PM 暫定 12/07」');
    });

    suite.test('academy-opportunity-skill-config.json：maxPerSeason 為正整數、candidateWeight 含正數的 common／rare／epic，_note 含 PM 暫定 12/07', () => {
        assert.isTrue(isPositiveInt(opportunitySkill.maxPerSeason), 'maxPerSeason 必須為正整數');
        const weight = asDict(opportunitySkill.candidateWeight);
        assert.isTrue(isPositiveNumber(weight.common), 'candidateWeight.common 必須為正數');
        assert.isTrue(isPositiveNumber(weight.rare), 'candidateWeight.rare 必須為正數');
        assert.isTrue(isPositiveNumber(weight.epic), 'candidateWeight.epic 必須為正數');
        assert.isTrue(noteOf(opportunitySkill).includes(PM_NOTE_MARK), '_note 必須含「PM 暫定 12/07」');
    });

    suite.test('academy-skill-points.json：cumulativeStepPct 與 perSeasonSpendCap 為正數', () => {
        assert.isTrue(isPositiveNumber(skillPoints.cumulativeStepPct), 'cumulativeStepPct 必須為正數');
        assert.isTrue(isPositiveNumber(skillPoints.perSeasonSpendCap), 'perSeasonSpendCap 必須為正數');
    });

    suite.test('四個設定檔的 _note 都不是空字串', () => {
        const files: Array<[string, Dict]> = [
            ['academy-quicklearn-config.json', quickLearn],
            ['academy-talent-awaken-config.json', talentAwaken],
            ['academy-opportunity-skill-config.json', opportunitySkill],
            ['academy-skill-points.json', skillPoints],
        ];
        for (const [name, d] of files) {
            assert.isTrue(noteOf(d).trim().length > 0, `${name} 的 _note 不可為空字串`);
        }
    });

    return suite;
}
