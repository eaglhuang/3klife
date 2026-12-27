/**
 * RivalProposalCardModel — 他國提議（商隊、求盟）→ 共用事件彈窗內容：「前往」去外交畫面回覆、「稍後再說」收起。
 * 純資料，不依賴 cc。
 */
import { nationDef } from '../../core/systems/RivalNations';
import { PROPOSAL_REPLY_HINT } from '../../core/systems/RivalPlayerEvents';
import type { PendingProposal } from '../../core/systems/RivalProposals';
import type { EventModalModel, EventModalOption, EventModalTr } from './SeasonEventModalModel';

export function rivalProposalCard(notice: string, pending: PendingProposal, tr: EventModalTr): EventModalModel {
    const option = (title: string): EventModalOption => ({ icon: 'time', title, cost: '', benefit: '' });
    const trade = pending.proposal.kind === 'TRADE';
    return {
        generalId: nationDef(pending.nationId)?.leaderId ?? '',
        heading: trade ? tr('ui.rival.notice.trade_title', '商隊抵達') : tr('ui.rival.notice.envoy_title', '使者求盟'),
        line: notice.replace(PROPOSAL_REPLY_HINT, '').replace(/\s*(同意|接受) \/ 拒絕？$/, ''),
        options: [option(tr('ui.rival.notice.go', '前往')), option(tr('ui.rival.notice.later', '稍後再說'))],
        textOnly: 2,
    };
}
