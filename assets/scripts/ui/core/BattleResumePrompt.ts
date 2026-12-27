/** 戰鬥中途暫存的彈窗（共用彈窗元件）；流程在 BattleResumePort */
import { Node } from 'cc';
import { mountUiPopup, uiConfirm } from '../kit/UiPopup';
import { uiString } from '../kit/UiKitNodes';
import type { BattleResumeRejectReason, BattleResumeView } from './BattleResumePort';

const REASON: Record<BattleResumeRejectReason, { key: string; zhTW: string }> = {
    version: { key: 'ui.battle_resume.reject_version', zhTW: '遊戲已更新，舊的戰鬥暫存不能用了。' },
    corrupt: { key: 'ui.battle_resume.reject_corrupt', zhTW: '戰鬥暫存讀不出來。' },
    expired: { key: 'ui.battle_resume.reject_expired', zhTW: '暫存已超過 24 小時。' },
    'save-changed': { key: 'ui.battle_resume.reject_save', zhTW: '存檔進度已經不同，這一場對不上了。' },
    mismatch: { key: 'ui.battle_resume.reject_mismatch', zhTW: '重播的戰況和中斷時不同，無法接續。' },
};

export function battleResumeView(parent: Node): BattleResumeView {
    return {
        ask: async (turn) => {
            const answer = await uiConfirm(parent, {
                key: 'battle-resume', title: { key: 'ui.battle_resume.ask_title', zhTW: '未打完的戰鬥' },
                body: { key: 'ui.battle_resume.ask_body', zhTW: '上一場還沒打完，要接著打嗎？（停在第 {0} 回合）', args: [String(turn)] },
                confirm: { key: 'ui.battle_resume.resume', zhTW: '接著打' }, cancel: { key: 'ui.battle_resume.abandon', zhTW: '放棄' },
            });
            return answer === 'confirm' ? 'resume' : answer === 'cancel' ? 'abandon' : 'dismissed';
        },
        confirmAbandon: async () => {
            const answer = await uiConfirm(parent, {
                key: 'battle-resume-abandon', title: { key: 'ui.battle_resume.abandon_title', zhTW: '放棄這一場？' },
                body: { key: 'ui.battle_resume.abandon_body', zhTW: '放棄會照撤退結算，出征的損失照算，不能再接著打。' },
                confirm: { key: 'ui.battle_resume.abandon', zhTW: '放棄' }, cancel: { key: 'ui.battle_resume.back', zhTW: '返回' }, tone: 'danger',
            });
            return answer === 'confirm' ? 'abandon' : answer === 'cancel' ? 'back' : 'dismissed';
        },
        waiting: () => {
            const popup = mountUiPopup(parent, {
                key: 'battle-resume-waiting', size: 'small', close: { corner: false, mask: false }, back: false,
                title: { key: 'ui.battle_resume.waiting', zhTW: '正在回到戰場…' },
            }, () => undefined);
            return () => popup.destroy();
        },
        rejected: async (reason: BattleResumeRejectReason) => {
            const lines = [uiString(REASON[reason]), uiString({ key: 'ui.battle_resume.no_charge', zhTW: '出征的兵與糧沒有扣，不必退還。' }),
                uiString({ key: 'ui.battle_resume.siege_lifespan', zhTW: '若是攻城戰，主將出征時扣的壽命不會退回。' })];
            await uiConfirm(parent, {
                key: 'battle-resume-rejected', title: { key: 'ui.battle_resume.reject_title', zhTW: '這一場接不回來' },
                body: { literal: lines.join('\n') }, confirm: { key: 'ui.battle_resume.ok', zhTW: '知道了' },
            });
        },
        failed: async () => {
            await uiConfirm(parent, {
                key: 'battle-resume-failed', title: { key: 'ui.battle_resume.ask_title', zhTW: '未打完的戰鬥' },
                body: { key: 'ui.battle_resume.failed', zhTW: '剛才沒有成功，請再試一次。' }, confirm: { key: 'ui.battle_resume.ok', zhTW: '知道了' },
            });
        },
    };
}
