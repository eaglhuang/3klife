// @spec-source → docs/ui-ux/spec-1226f-resonance.md 重大共鳴彈窗
/**
 * AcademyResonanceReward — 修業中的重大共鳴，用共用領獎畫面呈現。
 * 只呈現、不發任何東西；收起後由呼叫端照原流程結算打斷點。
 */
import type { Node } from 'cc';
import { RewardScreen, type RewardScreenDeps } from '../core/RewardScreen';

export interface AcademyResonanceInput {
    studentArtId: string;
    /** 名師；這次共鳴沒有代表名師時為 null，只放學員頭像 */
    mentorId: string | null;
    /** 加成數值，由 0 跳到這個值 */
    amount: number;
    /** true：訓練加成百分比；false：本回合能力增加量 */
    percent: boolean;
}

export class AcademyResonanceReward {
    private _screen: RewardScreen | null = null;

    /** true＝玩家收起；false＝畫面被系統關掉（離開修業、切場景） */
    public async show(parent: Node, input: AcademyResonanceInput, deps: RewardScreenDeps): Promise<boolean> {
        this.close();
        const screen = this._screen = new RewardScreen(parent, deps);
        await screen.show({
            sources: ['practice'], amounts: {},
            art: { kind: 'group', generalIds: [input.studentArtId, ...(input.mentorId ? [input.mentorId] : [])] },
            spotlight: {
                title: { key: 'ui.academy.flow.int.kind.RESONANCE', zhTW: '重大共鳴' },
                line: { key: 'ui.academy.int.resonance.body', zhTW: '武將與您心意相通，請見證這一刻' },
                button: { key: 'ui.academy.festivalpage.continue', zhTW: '繼續' },
                amount: input.amount, suffix: input.percent ? '%' : '',
            },
        });
        const dismissed = this._screen === screen && screen.alive();
        if (this._screen === screen) this.close();
        return dismissed;
    }

    public close(): void {
        const screen = this._screen;
        this._screen = null;
        if (screen?.node.isValid) screen.destroy();
    }
}
