// @spec-source → 戰場底排／兵種卡提示（PROG-2-10812，我方全滅的規劃階段常駐提示）
/**
 * NeedDeployHintComposite — 「尚未部署部隊，請先部署再結束回合」常駐提示
 *
 * 以 `need-deploy-hint-screen` 三層 spec 建構；setVisible(true) 顯示、setVisible(false) 收起。
 * 版面為錨點＋設計像素（靠近兵種卡列右側，不蓋頂列與軍勢列）；文字走 i18n，由程式在掛載後填入。
 * 不擋點擊，只提示；部署一隊後由 TurnFlowManager 收起。
 */
import { _decorator } from 'cc';
import { CompositePanel } from '../core/CompositePanel';
import { UITemplateBinder } from '../core/UITemplateBinder';
import { services } from '../../core/managers/ServiceLoader';

const { ccclass } = _decorator;

/** 提示文字的 i18n 鍵（四語系；與結束回合被擋下的 toast 同一句） */
export const NEED_DEPLOY_HINT_KEY = 'ui.battle.end_turn.need_deploy';

@ccclass('NeedDeployHintComposite')
export class NeedDeployHintComposite extends CompositePanel {
    private _isMounted = false;
    private _mounting: Promise<void> | null = null;
    private _visible = false;

    protected onDestroy(): void {
        this.unmount();
        this._isMounted = false;
    }

    public async setVisible(visible: boolean): Promise<void> {
        this._visible = visible;
        if (!visible) {
            if (this.node.isValid) this.node.active = false;
            return;
        }
        if (!this._isMounted) {
            this._mounting ??= this.mount('need-deploy-hint-screen').then(() => { this._isMounted = true; });
            await this._mounting;
            // 掛載等待期間可能已收到隱藏要求
            if (!this._visible) {
                this.node.active = false;
                return;
            }
        }
        if (this.node.parent) this.node.setSiblingIndex(this.node.parent.children.length - 1);
        this.node.active = true;
    }

    protected override _onAfterBuildReady(binder: UITemplateBinder): void {
        const label = binder.getLabel('NeedDeployText');
        if (label) label.string = services().i18n.t(NEED_DEPLOY_HINT_KEY);
    }
}
