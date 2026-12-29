/**
 * RivalProposalCardModel — 他國提議（求盟）→ 共用事件彈窗內容：「前往」去外交畫面回覆、「稍後再說」收起。
 * 純資料，不依賴 cc。
 */
import { nationDef } from '../../core/systems/RivalNations';
import { formatRivalProposalBody, type PendingProposal } from '../../core/systems/RivalProposals';
import type { EventModalModel, EventModalOption, EventModalTr } from './SeasonEventModalModel';

export function rivalProposalCard(pending: PendingProposal, tr: EventModalTr): EventModalModel {
    const option = (title: string): EventModalOption => ({ icon: 'time', title, cost: '', benefit: '' });
    return {
        generalId: nationDef(pending.nationId)?.leaderId ?? '',
        heading: tr('ui.rival.notice.envoy_title', '使者求盟'),
        line: formatRivalProposalBody(pending.nationId, pending.proposal, tr),
        options: [option(tr('ui.rival.notice.go', '前往')), option(tr('ui.rival.notice.later', '稍後再說'))],
        textOnly: 2,
    };
}
