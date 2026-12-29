import { TestSuite } from './TestRunner';
import { officerDisplayOf } from '../assets/scripts/core/systems/OfficerDisplay';
import type { OfficerState } from '../assets/scripts/core/systems/OfficerState';
import { formatRivalProposal, formatRivalProposalBody } from '../assets/scripts/core/systems/RivalProposals';
import { formatJournalSeason } from '../assets/scripts/ui/core/GeneralJournalController';
import { hallTimeLabelText } from '../assets/scripts/ui/core/SeasonTexts';
import { zhTrOf, type ZhTr } from '../assets/scripts/shared/ZhTr';

/** 主檔沒收鍵時的查表：回傳鍵名本身 */
const missing = (key: string): string => key;
/** 假裝每個鍵都翻好了：回傳「鍵(參數)」，用來確認畫面真的走鍵 */
const keyed: ZhTr = (key, _zh, ...args) => `${key}(${args.join('|')})`;

export function createHardcodedZhKeysSuite(): TestSuite {
    const suite = new TestSuite('寫死中文改走鍵');
    const state = { currentTier: 3, officerExp: 312 } as unknown as OfficerState;
    const trade = { kind: 'TRADE', giveGold: 300, askFood: 600 } as const;
    const alliance = { kind: 'ALLIANCE' } as const;

    suite.test('鍵還沒進主檔時，繁中逐字不變且不露鍵名', () => {
        const tr = zhTrOf(missing);
        const officer = officerDisplayOf(state, null, tr);
        const got = [officer.sectionTitle, officer.rankName, officer.expLabel,
            hallTimeLabelText(missing, { currentYear: 1, currentSeason: 1 }, false), formatJournalSeason('0184-01-01T00:00:00', tr),
            formatRivalProposal('shu', trade, tr), formatRivalProposal('lvbu', alliance, tr)];
        const plain = officerDisplayOf(state);
        const want = ['官職', '郡守', plain.expLabel, '第 1 年 1 季 · 晝', '184年春',
            '蜀 商隊抵達：願以 300 黃金 換取 600 糧草。同意 / 拒絕？', '呂布軍 派遣使者求盟。接受 / 拒絕？'];
        got.forEach((line, i) => { if (line !== want[i]) throw new Error(`第 ${i} 句：「${line}」≠「${want[i]}」`); });
        if (!/^官職經驗：312\/\d+$/.test(plain.expLabel)) throw new Error(plain.expLabel);
    });
    suite.test('鍵有翻譯時各句改用譯文', () => {
        const officer = officerDisplayOf(state, null, keyed);
        if (officer.rankName !== 'ui.officer.tier_3.title()' || !officer.expLabel.startsWith('ui.officer.exp_line(312|')) throw new Error(officer.rankName + officer.expLabel);
        if (formatRivalProposalBody('shu', trade, keyed) !== 'ui.rival.proposal.trade(蜀|300|600)') throw new Error('商隊沒走鍵');
        if (formatJournalSeason('0184-01-01T00:00:00', keyed) !== 'ui.journal.season_stamp(184|battle.env.season.1())') throw new Error('年季沒走鍵');
    });
    return suite;
}
