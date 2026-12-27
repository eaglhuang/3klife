/** 戰果結算超過時限還沒回來：蓋一層沒有按鈕的提示擋住畫面，只能重開遊戲（暫存留著可接回） */
import type { Node } from 'cc';
import { battleTr } from '../../core/managers/BattleTr';
import { battleResumeEnabled } from '../../core/config/BattleResumeSwitch';
import { showConfirmModal } from './ConfirmModal';
import { confirmModalNodeName } from './ConfirmModalLogic';

export const BATTLE_STUCK_MS = 20000;
const KEY = 'battle.settle-stuck';

export function watchBattleSettlement(settling: Promise<unknown>, host: () => Node | null, ms: number = BATTLE_STUCK_MS, show: typeof showConfirmModal = showConfirmModal): void {
    if (!battleResumeEnabled()) return;
    let shown: Node | null = null;
    const timer = setTimeout(() => {
        const parent = host();
        if (!parent?.isValid) return;
        show(parent, {
            touch: true,
            key: KEY,
            title: battleTr('ui.save', '儲存'),
            body: battleTr('ui.battle_resume.stuck', '戰果還沒記好，請重新開啟遊戲，這一場可以接著打。'),
            buttons: [],
        });
        shown = parent;
    }, ms);
    // 後來回來了：收掉提示，照常繼續
    const done = (): void => { clearTimeout(timer); shown?.getChildByName(confirmModalNodeName(KEY))?.destroy(); };
    void settling.then(done, done);
}
