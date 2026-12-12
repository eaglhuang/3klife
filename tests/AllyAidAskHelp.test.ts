import { TestSuite, assert } from './TestRunner';
import { nationDef } from '../assets/scripts/core/systems/RivalNations';
import {
    ASK_HELP_KEYS,
    ASK_HELP_TUNING,
    answerAskHelp,
    askHelpChance,
    askHelpProposalFor,
    askHelpRejectPenalty,
    formatAskHelpText,
    type AskHelpProposal,
} from '../assets/scripts/core/systems/AllyAidAskHelp';
import zhTWAllyAid from '../assets/resources/i18n/parts/ALLYAID.zh-TW.json';
import zhCNAllyAid from '../assets/resources/i18n/parts/ALLYAID.zh-CN.json';
import enAllyAid from '../assets/resources/i18n/parts/ALLYAID.en.json';
import jaAllyAid from '../assets/resources/i18n/parts/ALLYAID.ja.json';

const PROPOSAL: AskHelpProposal = { kind: 'ASK_HELP', enemyId: 'wei', honor: 95, caution: 55 };
const nameOf = (id: string): string => nationDef(id)?.name ?? id;

export function createAllyAidAskHelpSuite(): TestSuite {
    const suite = new TestSuite('AllyAidAskHelp');

    suite.test('請援機率：好戰者多求援、謹慎者少求援，落在 chanceMin～chanceMax 內', () => {
        assert.isTrue(Math.abs(askHelpChance(50, 50) - ASK_HELP_TUNING.baseChance) < 1e-9);
        assert.isTrue(askHelpChance(100, 0) > askHelpChance(50, 50));
        assert.isTrue(askHelpChance(0, 100) < askHelpChance(50, 50));
        assert.isTrue(askHelpChance(0, 100) >= ASK_HELP_TUNING.chanceMin);
        assert.isTrue(askHelpChance(100, 0) <= ASK_HELP_TUNING.chanceMax);
    });

    suite.test('婉拒扣分：重信最重、一般居中、好戰但不重信或謹慎者最輕，連續第 2 次起加重', () => {
        assert.equals(-10, askHelpRejectPenalty(95, 55, 0));
        assert.equals(-6, askHelpRejectPenalty(50, 40, 0));
        assert.equals(-3, askHelpRejectPenalty(20, 40, 0));
        assert.equals(-3, askHelpRejectPenalty(50, 80, 0));
        assert.equals(-14, askHelpRejectPenalty(95, 55, 1));
    });

    suite.test('答應：邦交加、扣少量糧草、連續婉拒歸零，只做天下層結算', () => {
        const result = answerAskHelp({ proposal: PROPOSAL, relation: 60, declines: 1, accept: true, playerFood: 500, lordName: '蜀' });
        assert.isTrue(result.ok);
        assert.equals(ASK_HELP_TUNING.acceptFoodCost, result.foodSpent);
        assert.equals(60 + ASK_HELP_TUNING.acceptRelationGain, result.relation);
        assert.equals(0, result.declines);
    });

    suite.test('答應但糧草不足：失敗，邦交與婉拒次數都不變', () => {
        const result = answerAskHelp({ proposal: PROPOSAL, relation: 60, declines: 1, accept: true, playerFood: ASK_HELP_TUNING.acceptFoodCost - 1, lordName: '蜀' });
        assert.isFalse(result.ok);
        assert.equals(60, result.relation);
        assert.equals(1, result.declines);
        assert.equals(0, result.foodSpent);
    });

    suite.test('婉拒：依個性扣邦交，連續婉拒第 2 次加重，糧草不動', () => {
        const first = answerAskHelp({ proposal: PROPOSAL, relation: 60, declines: 0, accept: false, playerFood: 500, lordName: '蜀' });
        assert.equals(50, first.relation);
        assert.equals(1, first.declines);
        assert.equals(0, first.foodSpent);
        assert.isTrue(first.message.includes('已婉拒'));
        const second = answerAskHelp({ proposal: PROPOSAL, relation: 60, declines: 1, accept: false, playerFood: 500, lordName: '蜀' });
        assert.equals(46, second.relation);
        assert.equals(2, second.declines);
    });

    suite.test('請援觸發條件：需已結盟、未滅亡、邦交達門檻、有敵方、敵方不是自己，且擲中', () => {
        const ally = { id: 'shu', allied: true, relation: 60 };
        const war = { shu: 'wei' };
        assert.equals('wei', askHelpProposalFor(ally, war, () => 0)?.enemyId ?? '');
        assert.isTrue(askHelpProposalFor(ally, {}, () => 0) === null);
        assert.isTrue(askHelpProposalFor({ ...ally, allied: false }, war, () => 0) === null);
        assert.isTrue(askHelpProposalFor({ ...ally, relation: 30 }, war, () => 0) === null);
        assert.isTrue(askHelpProposalFor({ ...ally, fallen: true }, war, () => 0) === null);
        assert.isTrue(askHelpProposalFor(ally, { shu: 'shu' }, () => 0) === null);
        assert.isTrue(askHelpProposalFor(ally, war, () => 0.99) === null);
    });

    suite.test('請援文案：有查詢用查到的句子，查不到或空白退回繁中；四語系鍵一致', () => {
        const fallback = formatAskHelpText(nameOf('shu'), nameOf('wei'));
        assert.isTrue(fallback.startsWith(nameOf('shu')));
        assert.isTrue(fallback.includes(`${nameOf('wei')}打過來了`));
        const localized = formatAskHelpText(nameOf('shu'), nameOf('wei'), (key) => (key === ASK_HELP_KEYS.ask ? '{lord}：{enemy}來襲' : undefined));
        assert.equals(`${nameOf('shu')}：${nameOf('wei')}來襲`, localized);
        assert.equals(fallback, formatAskHelpText(nameOf('shu'), nameOf('wei'), () => '   '));
        const keys = Object.keys(zhTWAllyAid).sort().join();
        assert.equals(keys, Object.keys(zhCNAllyAid).sort().join());
        assert.equals(keys, Object.keys(enAllyAid).sort().join());
        assert.equals(keys, Object.keys(jaAllyAid).sort().join());
        assert.isTrue(Object.values(ASK_HELP_KEYS).every((key) => Object.prototype.hasOwnProperty.call(zhTWAllyAid, key)));
    });

    return suite;
}
