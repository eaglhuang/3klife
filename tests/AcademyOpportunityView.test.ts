/**
 * AcademyOpportunityView.test.ts — 季初機遇結果檢視模型：學到戰法／戰法格已滿／未觸發 三種彈窗與紀事一行；
 * 戰法名稱走查表、查無不外露 id；四語系都有新增鍵；白話文案不出現「AI」「系統」。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { buildAcademyOpportunityView } from '../assets/scripts/ui/core/AcademyOpportunityView';
import {
    ACADEMY_OPPORTUNITY_JOURNAL,
    triggerSeasonOpportunity,
    type AcademyOpportunityTriggerResult,
} from '../assets/scripts/core/systems/nurture/AcademyOpportunityTrigger';
import { createOpportunityState } from '../assets/scripts/core/systems/nurture/AcademyOpportunitySkill';
import type { AcademyFlowTextLookup } from '../assets/scripts/ui/core/AcademyFlowView';

const ROOT = path.resolve(__dirname, '..');
const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'];
const PREFIX = 'ui.academy.opportunity.';
const NEW_KEYS = [
    'title', 'granted.body', 'slotFull.body', 'seasonLimit.body', 'noCandidate.body', 'confirm', 'tactic_unknown',
    'journal.granted', 'journal.slotFull', 'journal.seasonLimit', 'journal.noCandidate',
];

function loadLang(lang: string): Record<string, string> {
    return JSON.parse(fs.readFileSync(path.join(ROOT, `assets/resources/i18n/${lang}.json`), 'utf8')) as Record<string, string>;
}

/** 以繁中字典當查表；查無的 key 原樣回傳（與正式 i18n 行為一致） */
const ZH_TW = loadLang('zh-TW');
const lookup: AcademyFlowTextLookup = (key) => ZH_TW[key] ?? key;

function result(partial: Partial<AcademyOpportunityTriggerResult> & Pick<AcademyOpportunityTriggerResult, 'outcome'>): AcademyOpportunityTriggerResult {
    return {
        tacticId: null,
        pendingReplace: null,
        learnedTactics: [],
        state: createOpportunityState(),
        journalKey: '',
        ...partial,
    };
}

export function createAcademyOpportunityViewSuite(): TestSuite {
    const suite = new TestSuite('AcademyOpportunityView');

    suite.test('學到戰法：彈窗顯示戰法名，紀事鍵與結果一致', () => {
        const r = result({ outcome: 'GRANTED', tacticId: 'tactic-spear-phalanx', learnedTactics: ['tactic-spear-phalanx'], journalKey: ACADEMY_OPPORTUNITY_JOURNAL.GRANTED });
        const view = buildAcademyOpportunityView({ result: r, lookup, tacticName: (id) => (id === 'tactic-spear-phalanx' ? '長槍方陣' : undefined) });
        assert.equals('GRANTED', view.popup.kind);
        assert.equals('季初機遇', view.popup.title);
        assert.equals('本季機緣到了，學會了戰法「長槍方陣」。', view.popup.body);
        assert.equals('知道了', view.popup.confirmText);
        assert.equals(ACADEMY_OPPORTUNITY_JOURNAL.GRANTED, view.journal.key);
        assert.equals('季初機遇：學會戰法「長槍方陣」', view.journal.text);
    });

    suite.test('戰法名查無時不外露內部 id，改用「一門戰法」', () => {
        const r = result({ outcome: 'GRANTED', tacticId: 'tactic-secret-x', learnedTactics: ['tactic-secret-x'], journalKey: ACADEMY_OPPORTUNITY_JOURNAL.GRANTED });
        const view = buildAcademyOpportunityView({ result: r, lookup });
        assert.notContains(view.popup.body, 'tactic-secret-x');
        assert.notContains(view.journal.text, 'tactic-secret-x');
        assert.contains(view.popup.body, '一門戰法');
    });

    suite.test('戰法格已滿：彈窗顯示已學數與上限，紀事一行，不含學到字樣', () => {
        const r = result({ outcome: 'SLOT_FULL', learnedTactics: ['a', 'b', 'c'], journalKey: ACADEMY_OPPORTUNITY_JOURNAL.SLOT_FULL });
        const view = buildAcademyOpportunityView({ result: r, lookup });
        assert.equals('SLOT_FULL', view.popup.kind);
        assert.equals('戰法格已滿（3/3），這次機緣沒能學到新戰法，本季機會保留。', view.popup.body);
        assert.equals(ACADEMY_OPPORTUNITY_JOURNAL.SLOT_FULL, view.journal.key);
        assert.equals('季初機遇：戰法格已滿，未能學到新戰法', view.journal.text);
    });

    suite.test('戰法格上限可由呼叫端覆寫', () => {
        const r = result({ outcome: 'SLOT_FULL', learnedTactics: ['a', 'b'], journalKey: ACADEMY_OPPORTUNITY_JOURNAL.SLOT_FULL });
        const view = buildAcademyOpportunityView({ result: r, lookup, slotCap: 2 });
        assert.contains(view.popup.body, '（2/2）');
    });

    suite.test('未觸發（本季已用過／沒候選）：彈窗為未觸發種類，各自紀事一行', () => {
        const limit = buildAcademyOpportunityView({
            result: result({ outcome: 'SEASON_LIMIT_REACHED', journalKey: ACADEMY_OPPORTUNITY_JOURNAL.SEASON_LIMIT }),
            lookup,
        });
        assert.equals('NOT_TRIGGERED', limit.popup.kind);
        assert.equals('這一季的機遇已經用過了。', limit.popup.body);
        assert.equals(ACADEMY_OPPORTUNITY_JOURNAL.SEASON_LIMIT, limit.journal.key);
        assert.equals('季初機遇：本季機遇已用過', limit.journal.text);

        const none = buildAcademyOpportunityView({
            result: result({ outcome: 'NO_CANDIDATE', journalKey: ACADEMY_OPPORTUNITY_JOURNAL.NO_CANDIDATE }),
            lookup,
        });
        assert.equals('NOT_TRIGGERED', none.popup.kind);
        assert.equals(ACADEMY_OPPORTUNITY_JOURNAL.NO_CANDIDATE, none.journal.key);
        assert.equals('季初機遇：本季沒有可學的戰法', none.journal.text);
    });

    suite.test('接真實觸發器：戰法滿格得 SLOT_FULL，檢視模型紀事鍵與觸發器一致', () => {
        const real = triggerSeasonOpportunity({
            state: createOpportunityState(), seasonIndex: 0, learnedTactics: ['a', 'b', 'c'], rootSeedHex: 'view-test-root',
        });
        const view = buildAcademyOpportunityView({ result: real, lookup });
        assert.equals(real.journalKey, view.journal.key);
        assert.equals('SLOT_FULL', view.popup.kind);
    });

    suite.test('四語系都有新增鍵（ui.academy.opportunity.*）且非空', () => {
        for (const lang of LANGS) {
            const dict = loadLang(lang);
            for (const key of NEW_KEYS) {
                const full = PREFIX + key;
                assert.isTrue(typeof dict[full] === 'string' && dict[full].length > 0, `${lang} 缺少或空白：${full}`);
            }
        }
    });

    suite.test('繁中文案白話：不出現「AI」「系統」字樣', () => {
        const dict = loadLang('zh-TW');
        for (const key of NEW_KEYS) {
            const text = dict[PREFIX + key];
            assert.isFalse(/AI|系統/.test(text), `含禁用字樣：${PREFIX + key} = ${text}`);
        }
    });

    return suite;
}
