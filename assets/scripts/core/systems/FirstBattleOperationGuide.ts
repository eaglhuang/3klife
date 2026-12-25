/** 首戰操作第一版：事件推進提示；不改戰鬥規則、不自行發獎。 */
export type OperationStep = 'deploy' | 'clash' | 'ultimate' | 'victory' | 'retreat' | 'stalemate' | 'tile' | 'completed';
/** 教學提示：message 是 zh-TW 後備文字；key／suffixKey 走 i18n 四語系（suffixArgs 依序代入 {0}{1}{2}）。 */
export interface OperationHint { message: string; target: string; key?: string; suffixKey?: string; suffixArgs?: string[]; portraitKey?: string; portraitMessage?: string; landscapeKey?: string; landscapeMessage?: string }
export const OPERATION_GUIDE = {
    deploy: { key: 'battle.guide.step.deploy', message: '① 部署：從左側選一張兵種卡，點我方底線中路的綠色格（第3路）即可部署，也可拖到中路格放下。糧或兵不夠、條件未達的卡派不出去，點一下會說明缺什麼。', target: 'TigerTallyRoot',
        // 手機直拿：兵種卡在下方、戰場只看得到一部分
        portraitKey: 'battle.guide.step.deploy_portrait', portraitMessage: '① 從下方選張兵卡，拖上綠格！左右拖可看整個戰場。',
        landscapeKey: 'battle.guide.step.deploy_landscape', landscapeMessage: '① 從左側選張兵卡，拖上中路綠格！' },
    clash: { key: 'battle.guide.step.clash', message: '② 看兵力：按「結束回合」推進部隊，接觸敵軍自動交鋒；留意雙方血條，兵力多的一方占上風。', target: 'EndTurnBtn' },
    ultimate: { key: 'battle.guide.step.ultimate', message: '③ 放招：擊殺敵人累積 SP，蓄滿後點「斬／奧義」選技能與目標。', target: 'UltimateBtn' },
    victory: { key: 'battle.guide.step.victory', message: '④ 勝負：擊敗敵將或摧毀敵陣地即勝，沒有奧義也能贏。', target: 'EndTurnBtn' },
    retreat: { key: 'battle.guide.step.retreat', message: '⑤ 撤退：點上方「退出」，到設定按「撤退（判定戰敗）」並確認；嫌吵按「跳過」關掉提示。', target: 'BattleHudScreen_div_12' },
    tile: { key: 'battle.guide.step.tile', message: '⑥ 格子倍數：紫為減益（÷）、綠為增益（×），如「命÷4」「攻×2」是生命或攻擊的倍數；點空格子可看說明。', target: 'BattleHudScreen_div_12' },
    stalemate: { key: 'battle.guide.step.stalemate', message: '⑤ 提示：再守幾回合敵軍就會退兵，算我方獲勝。想快點結束，可點「退出」，再於設定撤退（判定戰敗）。', target: 'BattleHudScreen_div_12' },
} as const;
export class FirstBattleOperationGuide {
    step: OperationStep = 'deploy';
    advance(event: 'deployed' | 'sp-ready' | 'ultimate-used' | 'won' | 'turn-ended' | 'turn-stalemate' | 'ended' | 'next' | 'previous' | 'skip'): boolean {
        const before = this.step;
        // skip：玩家按「跳過」，整段提示結束（PROG-2-10136）
        if (event === 'won' || event === 'ended' || event === 'skip') this.step = 'completed';
        else if ((event === 'next' || event === 'previous') && this.step !== 'completed') {
            const pages: OperationStep[] = ['deploy','clash','ultimate','victory','retreat','tile'];
            const index = this.step === 'stalemate' ? 4 : pages.indexOf(this.step);
            this.step = pages[(index + (event === 'next' ? 1 : pages.length - 1)) % pages.length];
        }
        else if (event === 'turn-stalemate' && this.step !== 'completed') this.step = 'stalemate';
        else if (this.step === 'deploy' && event === 'deployed') this.step = 'clash';
        else if (this.step === 'clash' && (event === 'sp-ready' || event === 'turn-ended')) this.step = 'ultimate';
        else if (this.step === 'ultimate' && event === 'ultimate-used') this.step = 'victory';
        return before !== this.step;
    }
    get hint(): OperationHint | null { return this.step === 'completed' ? null : OPERATION_GUIDE[this.step]; }
}
