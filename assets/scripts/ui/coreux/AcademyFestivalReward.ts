/**
 * AcademyFestivalReward — 風華祭沒在勝利舞台上領時的統一領獎畫面（大廳佇列外的整頁流程，自建 RewardScreen）。
 * 只呈現：呼叫前獎勵已入帳存檔。close() 供修業畫面中途關閉時收掉。
 */
import type { Node } from 'cc';
import { rewardNotice, type RewardAffinity } from '../../core/reward/RewardScreenLogic';
import { RewardScreen, type RewardScreenDeps } from '../core/RewardScreen';
import { ACADEMY_FESTIVAL_GENERIC_NAME_KEY, academyFestivalNameOf } from './AcademyFestivalLayout';

export class AcademyFestivalReward {
    private _screen: RewardScreen | null = null;

    public async show(parent: Node, knowledge: number, affinity: readonly RewardAffinity[], deps: RewardScreenDeps): Promise<void> {
        const generic = deps.tr(ACADEMY_FESTIVAL_GENERIC_NAME_KEY, '教官');
        const notice = rewardNotice('festival', { knowledge }, [], 'town',
            affinity.map((entry) => ({ ...entry, name: academyFestivalNameOf(entry.generalId, generic) })));
        if (!notice) return;
        this.close();
        const screen = this._screen = new RewardScreen(parent, deps);
        await screen.show(notice);
        if (this._screen === screen) this.close();
    }

    public close(): void {
        const screen = this._screen;
        this._screen = null;
        if (screen?.node.isValid) screen.destroy();
    }
}
