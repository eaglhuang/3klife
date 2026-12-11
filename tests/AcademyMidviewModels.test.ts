/**
 * AcademyMidviewModels 測試：季初機遇三選一卡（上限、效果預覽、奧義欄滿格提醒、空卡、壞值丟錯）、
 * 天賦覺醒條件進度（機率、算式、一生次數、用滿）與覺醒結果一行；四語系新增鍵齊全。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    buildAcademyOpportunityCard,
    ACADEMY_OPPORTUNITY_CARD_MAX_CHOICES,
    type AcademyOpportunityCardOption,
} from '../assets/scripts/ui/core/AcademyOpportunityCardView';
import { buildTalentAwakenProgress, buildTalentAwakenResultLine } from '../assets/scripts/ui/core/AcademyTalentAwakenView';
import {
    ACADEMY_TALENT_AWAKEN_RULES,
    createTalentAwakenState,
    type TalentAwakenEffect,
    type TalentAwakenRollResult,
} from '../assets/scripts/core/systems/nurture/AcademyTalentAwaken';
import type { AcademyFlowTextLookup } from '../assets/scripts/ui/core/AcademyFlowView';

const ROOT = path.resolve(__dirname, '..');
const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'];
const NEW_KEY_PREFIXES = ['ui.academy.oppview.', 'ui.academy.awakenview.'];

function loadLang(lang: string): Record<string, string> {
    return JSON.parse(fs.readFileSync(path.join(ROOT, `assets/resources/i18n/${lang}.json`), 'utf8')) as Record<string, string>;
}

const ZH_TW = loadLang('zh-TW');
const lookup: AcademyFlowTextLookup = (key) => ZH_TW[key] ?? key;

const SKILL_OPT: AcademyOpportunityCardOption = { id: 'opt-skill', effect: { kind: 'SKILL', skillName: '長槍突刺' } };
const POINTS_OPT: AcademyOpportunityCardOption = { id: 'opt-points', effect: { kind: 'SKILL_POINTS', amount: 3 } };
const STAT_OPT: AcademyOpportunityCardOption = { id: 'opt-stat', effect: { kind: 'STAT', stat: 'lea', delta: 2 } };

function awakenResult(partial: Partial<TalentAwakenRollResult> & Pick<TalentAwakenRollResult, 'awakened'>): TalentAwakenRollResult {
    return { chancePct: 15, state: createTalentAwakenState(), ...partial };
}

export function createAcademyMidviewModelsSuite(): TestSuite {
    const suite = new TestSuite('AcademyMidviewModels');

    suite.test('季初機遇三選一：最多取前三張，序號從 1 起算', () => {
        const card = buildAcademyOpportunityCard({
            options: [SKILL_OPT, POINTS_OPT, STAT_OPT, { id: 'extra', effect: { kind: 'SKILL_POINTS', amount: 1 } }],
            lookup,
        });
        assert.equals(ACADEMY_OPPORTUNITY_CARD_MAX_CHOICES, card.rows.length);
        assert.equals('1,2,3', card.rows.map((r) => r.index).join(','));
        assert.equals(null, card.emptyText);
        assert.equals('季初機遇', card.title);
        assert.equals('收下', card.confirmText);
    });

    suite.test('季初機遇：技能卡顯示技能名與不花學識點的效果預覽，欄位未滿無警示', () => {
        const card = buildAcademyOpportunityCard({ options: [SKILL_OPT], lookup, skillSlots: { used: 2, cap: 3 } });
        assert.equals('長槍突刺', card.rows[0].title);
        assert.equals('習得後不花學識點，上陣時可用', card.rows[0].preview);
        assert.equals(null, card.rows[0].warning);
    });

    suite.test('季初機遇：奧義欄已滿時，技能卡帶滿格提醒（含用量與上限）；非技能卡不提醒', () => {
        const card = buildAcademyOpportunityCard({
            options: [SKILL_OPT, POINTS_OPT],
            lookup,
            skillSlots: { used: 3, cap: 3 },
        });
        assert.equals('奧義欄已滿（3／3）：之後想換新的，要先挑一個捨棄', card.rows[0].warning ?? '');
        assert.equals(null, card.rows[1].warning);
    });

    suite.test('季初機遇：學識點與屬性卡的標題與預覽；屬性名走統率等標籤', () => {
        const card = buildAcademyOpportunityCard({ options: [POINTS_OPT, STAT_OPT], lookup });
        assert.equals('學識點 +3', card.rows[0].title);
        assert.equals('一次性加入學識點', card.rows[0].preview);
        assert.equals('統率 +2', card.rows[1].title);
        assert.equals('屬性一次性提升', card.rows[1].preview);
    });

    suite.test('季初機遇：技能名查無時以「一門奧義」代替，不外露內部 id', () => {
        const card = buildAcademyOpportunityCard({
            options: [{ id: 'skill-secret-x', effect: { kind: 'SKILL', skillName: null } }],
            lookup,
        });
        assert.equals('一門奧義', card.rows[0].title);
        assert.notContains(card.rows[0].title, 'skill-secret-x');
    });

    suite.test('季初機遇：沒有可挑項目時回空卡提示', () => {
        const card = buildAcademyOpportunityCard({ options: [], lookup });
        assert.equals(0, card.rows.length);
        assert.equals('這一季沒有可挑的機遇', card.emptyText ?? '');
    });

    suite.test('季初機遇：學識點或屬性增量不是正整數時丟錯', () => {
        let threw = false;
        try {
            buildAcademyOpportunityCard({ options: [{ id: 'bad', effect: { kind: 'SKILL_POINTS', amount: 0 } }], lookup });
        } catch {
            threw = true;
        }
        assert.isTrue(threw);
    });

    suite.test('天賦覺醒進度：未覺醒、零回合時機率為基礎值，進度條為機率÷上限', () => {
        const rules = ACADEMY_TALENT_AWAKEN_RULES;
        const view = buildTalentAwakenProgress(createTalentAwakenState(), 0, lookup);
        assert.equals(`覺醒機率 ${rules.baseChancePct}%`, view.chanceText);
        assert.equals(`基礎 ${rules.baseChancePct}%＋本季訓練 0 回合 × ${rules.perTrainingTurnBonusPct}%，上限 ${rules.capPct}%`, view.formulaText);
        assert.equals('一生可覺醒 0／1 次', view.timesText);
        assert.equals('天賦等級 Lv1／Lv2', view.levelText);
        assert.isFalse(view.exhausted);
        assert.equals(rules.baseChancePct / rules.capPct, view.fill);
    });

    suite.test('天賦覺醒進度：訓練回合增加機率，超過上限時進度條夾在 1', () => {
        const view = buildTalentAwakenProgress(createTalentAwakenState(), 999, lookup);
        assert.equals(`覺醒機率 ${ACADEMY_TALENT_AWAKEN_RULES.capPct}%`, view.chanceText);
        assert.equals(1, view.fill);
    });

    suite.test('天賦覺醒進度：一生次數用滿時顯示用滿提示、進度條為 0', () => {
        const used = { awakened: true, awakenings: ACADEMY_TALENT_AWAKEN_RULES.maxAwakenings, level: 2 };
        const view = buildTalentAwakenProgress(used, 5, lookup);
        assert.isTrue(view.exhausted);
        assert.equals('已覺醒過，一生只能一次', view.chanceText);
        assert.equals(0, view.fill);
    });

    suite.test('天賦覺醒結果一行：覺醒成功帶主修屬性、學識點與訓練收益', () => {
        const effect: TalentAwakenEffect = { turn: 1, stat: 'lea', statDelta: 2, skillPoints: 5, trainGainPct: 105 };
        const line = buildTalentAwakenResultLine(awakenResult({ awakened: true }), effect, lookup);
        assert.equals('天賦覺醒！主修統率，學識點 +5，之後訓練收益提高 5%', line);
    });

    suite.test('天賦覺醒結果一行：收益不加成時省略收益句；無效果資料只寫覺醒', () => {
        const noGain: TalentAwakenEffect = { turn: 1, stat: 'str', statDelta: 2, skillPoints: 5, trainGainPct: 100 };
        assert.equals('天賦覺醒！主修武力，學識點 +5', buildTalentAwakenResultLine(awakenResult({ awakened: true }), noGain, lookup));
        assert.equals('天賦覺醒！', buildTalentAwakenResultLine(awakenResult({ awakened: true }), null, lookup));
    });

    suite.test('天賦覺醒結果一行：未覺醒顯示本季機率；一生用滿顯示只能一次', () => {
        assert.equals('本季未覺醒（機率 15%）', buildTalentAwakenResultLine(awakenResult({ awakened: false }), null, lookup));
        const full = awakenResult({
            awakened: false,
            chancePct: 0,
            state: { awakened: true, awakenings: ACADEMY_TALENT_AWAKEN_RULES.maxAwakenings, level: 2 },
        });
        assert.equals('已覺醒過，一生只能一次', buildTalentAwakenResultLine(full, null, lookup));
    });

    suite.test('四語系新增鍵齊全；zh-TW 白話文案不出現「AI」「系統」', () => {
        const keys = Object.keys(ZH_TW).filter((k) => NEW_KEY_PREFIXES.some((p) => k.startsWith(p)));
        assert.isTrue(keys.length >= 20);
        for (const lang of LANGS) {
            const dict = loadLang(lang);
            for (const key of keys) {
                assert.isTrue(typeof dict[key] === 'string' && dict[key].length > 0, `${lang} 缺少 ${key}`);
            }
        }
        for (const key of keys) {
            assert.notContains(ZH_TW[key], 'AI');
            assert.notContains(ZH_TW[key], '系統');
        }
    });

    return suite;
}
