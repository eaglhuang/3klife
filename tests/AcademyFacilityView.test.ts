/**
 * AcademyFacilityView 單元測試：學堂加成與期末加點畫面的文字與顯示狀態（PROG-2-11045）。
 * 1. 學堂等級 → 目前加成與例句（沿用 AcademyFacilityBonus 計算）
 * 2. 等級夾回合法範圍（顯示用，不丟錯）
 * 3. 期末加點列依序輸出、最多 FACILITY_SEASON_ROWS 列，超出以「另有 N 項」提示
 * 4. 奧義／已學會／點數不足等狀態文字正確，且畫面沒有可購買按鈕（只有返回可按）
 * 5. 文案缺語系 key 時退回 zh-TW 預設；玩家可見文字不含「AI」「系統」
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_VIEW_FALLBACK_ZH_TW,
    FACILITY_SEASON_ROWS,
    academyFacilityView,
    clampFacilityLevel,
    type FacilityViewModel,
} from '../assets/scripts/ui/core/AcademyFacilityView';
import { buildSeasonEndViewModel, type SeasonEndCandidate } from '../assets/scripts/core/systems/nurture/AcademySeasonEndViewModel';
import { createLedger } from '../assets/scripts/core/systems/nurture/AcademySkillPointLedger';
import { FACILITY_MAX_LEVEL } from '../assets/scripts/core/systems/nurture/AcademyFacilityLevel';

const NO_LOOKUP = (key: string): string => key;

function seasonOf(candidates: SeasonEndCandidate[], balance = 1000, secretIds: string[] = [], learnedIds: string[] = []) {
    return buildSeasonEndViewModel({
        ledger: createLedger(balance),
        purchasesThisSeason: 0,
        spentThisSeason: 0,
        candidates,
        secretIds,
        learnedIds,
    });
}

export function createAcademyFacilityViewSuite(): TestSuite {
    const suite = new TestSuite('AcademyFacilityView');

    suite.test('學堂等級：目前加成與例句沿用 AcademyFacilityBonus 計算', () => {
        const vm: FacilityViewModel = { facilityLevel: 3, season: null };
        const view = academyFacilityView(vm, NO_LOOKUP);
        // 每級 3%，3 級 = 9%；基準 10 點加成後 10 × 1.09 = 10.9 → 11
        assert.equals('目前加成：訓練收益 +9%', view.texts.acFacBonusNow, '退回 zh-TW 預設並代入加成');
        assert.contains(view.texts.acFacExample, '實得 11 點', '例句用整數四捨五入後的實得點數');
        assert.equals('學堂等級 3 / ' + FACILITY_MAX_LEVEL, view.texts.acFacLevel, '等級列');
    });

    suite.test('等級夾回合法範圍：負數、超上限、非有限數都不丟錯', () => {
        assert.equals(0, clampFacilityLevel(-2), '負數夾到 0');
        assert.equals(FACILITY_MAX_LEVEL, clampFacilityLevel(99), '超上限夾到滿級');
        assert.equals(0, clampFacilityLevel(Number.NaN), 'NaN 視為 0');
        assert.equals(2, clampFacilityLevel(2.4), '小數四捨五入');
        const view = academyFacilityView({ facilityLevel: 99, season: null }, NO_LOOKUP);
        assert.equals('學堂已達滿級', view.texts.acFacLevelHint, '滿級提示文字');
    });

    suite.test('等級 0：顯示尚未升級的提示', () => {
        const view = academyFacilityView({ facilityLevel: 0, season: null }, NO_LOOKUP);
        assert.equals('學堂尚未升級，升級後才會有加成', view.texts.acFacLevelHint, '0 級提示');
        assert.equals('目前加成：訓練收益 +0%', view.texts.acFacBonusNow, '0 級加成為 0%');
    });

    suite.test('期末加點列：依序輸出，超過上限以「另有 N 項」提示', () => {
        const candidates: SeasonEndCandidate[] = Array.from({ length: FACILITY_SEASON_ROWS + 2 }, (_, i) => ({
            id: `tactic-${i}`, tier: 'small', hintLevel: 0,
        }));
        const view = academyFacilityView({ facilityLevel: 1, season: seasonOf(candidates), tacticName: (id) => `名-${id}` }, NO_LOOKUP);
        for (let i = 0; i < FACILITY_SEASON_ROWS; i++) {
            assert.isTrue(view.actives[`acFacRow${i}`] === true, `第 ${i} 列顯示`);
            assert.contains(view.texts[`acFacRow${i}`], `名-tactic-${i}`, `第 ${i} 列用戰法名`);
        }
        assert.isTrue(view.actives.acFacMore === true, '超出時顯示更多提示');
        assert.equals('另有 2 項未顯示', view.texts.acFacMore, '更多提示的剩餘列數');
        assert.isFalse(view.actives.acFacSeasonEmpty === true, '有資料時不顯示空列表');
    });

    suite.test('期末加點：沒有候選或沒有資料時顯示空列表，列隱藏', () => {
        const view = academyFacilityView({ facilityLevel: 0, season: seasonOf([]) }, NO_LOOKUP);
        assert.isTrue(view.actives.acFacSeasonEmpty === true, '空列表顯示');
        assert.isFalse(view.actives.acFacRow0 === true, '空列表時第一列隱藏');
        assert.equals('', view.texts.acFacRow0, '空列文字為空');
        const nullSeason = academyFacilityView({ facilityLevel: 0, season: null }, NO_LOOKUP);
        assert.isTrue(nullSeason.actives.acFacSeasonEmpty === true, '沒有 season 資料時同樣顯示空列表');
        assert.equals('', nullSeason.texts.acFacBalance, '沒有資料時餘額為空');
    });

    suite.test('狀態文字：奧義、已學會、點數不足各自正確', () => {
        const candidates: SeasonEndCandidate[] = [
            { id: 'tactic-secret', tier: 'large', hintLevel: 0 },
            { id: 'tactic-learned', tier: 'small', hintLevel: 0 },
            { id: 'tactic-poor', tier: 'small', hintLevel: 0 },
            { id: 'tactic-cap', tier: 'large', hintLevel: 0 },
        ];
        const season = seasonOf(candidates, 0, ['tactic-secret'], ['tactic-learned']);
        const view = academyFacilityView({ facilityLevel: 0, season }, NO_LOOKUP);
        assert.contains(view.texts.acFacRow0, '奧義不可用學識點購買', '奧義列');
        assert.contains(view.texts.acFacRow1, '已學會', '已學會列');
        assert.contains(view.texts.acFacRow2, '點數不足', '點數不足列');
        assert.contains(view.texts.acFacRow3, '超過本季上限', '大型學費超過單季上限');
        assert.contains(view.texts.acFacBalance, '學識點 0', '餘額');
    });

    suite.test('畫面沒有購買動作：只有返回可按', () => {
        const season = seasonOf([{ id: 'tactic-a', tier: 'small', hintLevel: 0 }]);
        const view = academyFacilityView({ facilityLevel: 2, season }, NO_LOOKUP);
        assert.equals(1, Object.keys(view.enabled).length, '只有一個可控按鈕');
        assert.isTrue(view.enabled.btnAcFacBack === true, '返回可按');
    });

    suite.test('語系缺 key 時退回 zh-TW 預設，lookup 有值時採用語系', () => {
        const fallback = academyFacilityView({ facilityLevel: 0, season: null }, NO_LOOKUP);
        assert.equals(ACADEMY_VIEW_FALLBACK_ZH_TW['academy.view.facility.title'], fallback.texts.acFacTitle, '標題退回預設');
        const localized = academyFacilityView(
            { facilityLevel: 0, season: null },
            (key) => (key === 'academy.view.facility.title' ? 'Academy Bonus' : key),
        );
        assert.equals('Academy Bonus', localized.texts.acFacTitle, '語系有值時採用語系');
    });

    suite.test('玩家可見文字不含「AI」「系統」', () => {
        const season = seasonOf([{ id: 'tactic-a', tier: 'medium', hintLevel: 0 }]);
        const view = academyFacilityView({ facilityLevel: 5, season, notice: '' }, NO_LOOKUP);
        for (const [key, text] of Object.entries(view.texts)) {
            assert.notContains(text, 'AI', `${key} 不得含 AI`);
            assert.notContains(text, '系統', `${key} 不得含系統`);
        }
        for (const [key, text] of Object.entries(ACADEMY_VIEW_FALLBACK_ZH_TW)) {
            assert.notContains(text, 'AI', `${key} 預設不得含 AI`);
            assert.notContains(text, '系統', `${key} 預設不得含系統`);
        }
    });

    return suite;
}
