// @spec-source → 戰鬥勝利結算畫面規格書.md (doc_spec_1605) §2.3 版面資料、§4 獎勵四區、實作卡 PROG-2-11486
/**
 * VictoryResultComposite — 勝利結算窗（獎勵置中、戰報折疊於下）。
 *
 * 版面：ui-spec/screens/result-popup-victory-screen.json（layout result-popup-victory）。
 * 只負責「把 VictoryResultPresentation 寫進節點」：節點全部預建重用，演出（彩帶、星星彈出、經驗條動畫）
 * 與戰利品圖示、獲得面板由後續實作卡處理。畫面不做數值運算，數值全來自 buildVictoryResultPresentation。
 *
 * 目前未接進 ResultPopupComposite（勝利分支切換屬實作卡 9）；本元件可獨立 show() 測試。
 */
import { _decorator, Button, Label, Node, Sprite, SpriteFrame, UITransform } from 'cc';
import { CompositePanel } from '../core/CompositePanel';
import type { UITemplateBinder } from '../core/UITemplateBinder';
import { loadGeneralAvatar } from '../core/GeneralAvatarLoader';
import type { VictoryResultPresentation } from './VictoryResultPresenter';
import { VICTORY_EXP_VISIBLE_MAX } from './VictoryResultPresenter';

const { ccclass } = _decorator;

/** 結算窗 screen id（對應 ui-spec/screens/result-popup-victory-screen.json） */
export const VICTORY_RESULT_SCREEN_ID = 'result-popup-victory-screen';

/** 版面中戰利品格數（與 battle-victory-result.json loot.maxVisibleSlots 一致；多出的格不掛載） */
const LOOT_SLOT_COUNT = 8;

export interface VictoryResultHandlers {
    onHome?: () => void;
    onAgain?: () => void;
}

@ccclass('VictoryResultComposite')
export class VictoryResultComposite extends CompositePanel {
    private _mounting: Promise<void> | null = null;
    private _binder: UITemplateBinder | null = null;
    private _handlers: VictoryResultHandlers = {};
    /** 頭像載入序號：舊的非同步載入回來時不覆蓋新結果 */
    private _avatarSeq = 0;
    /** 經驗區標題原文（掛載時的 i18n 結果）；「另有 N 位」附加在它後面，不累加 */
    private _expTitle = '';

    /** 掛載（只掛一次）並寫入本場結算。 */
    async show(view: VictoryResultPresentation, handlers: VictoryResultHandlers = {}): Promise<void> {
        this._handlers = handlers;
        if (!this._mounting) {
            this._mounting = this.mount(VICTORY_RESULT_SCREEN_ID);
        }
        await this._mounting;
        this.apply(view);
    }

    /** 把結算資料寫進已預建的節點；不增減節點。 */
    apply(view: VictoryResultPresentation): void {
        const binder = this._binder;
        if (!binder) return;
        const seq = ++this._avatarSeq;

        const expSection = view.expMoreText ? ` ${view.expMoreText}` : '';
        binder.setTexts({
            titleLabel: view.title,
            heroName: view.heroName ?? '',
            sectionExp: `${this._expTitle}${expSection}`,
            prestigeFame: view.prestige.fameText ?? '',
            prestigeRankUp: view.prestige.rankUpText ?? '',
            prestigeCity: view.prestige.cityText ?? '',
            prestigeFaction: view.prestige.factionText ?? '',
            prestigeWorld: view.prestige.worldText ?? '',
            lootEmpty: view.lootEmptyText ?? '',
        });
        this._setButtonText('star0', view.starsFilled[0] ? '★' : '☆');
        this._setButtonText('star1', view.starsFilled[1] ? '★' : '☆');
        this._setButtonText('star2', view.starsFilled[2] ? '★' : '☆');
        this._setButtonText('lootMore', view.lootAllText ?? '');

        binder.setActives({
            prestigeFame: view.prestige.fameText !== null,
            prestigeRankUp: view.prestige.rankUpText !== null,
            prestigeCity: view.prestige.cityText !== null,
            prestigeFaction: view.prestige.factionText !== null,
            prestigeWorld: view.prestige.worldText !== null,
            lootEmpty: view.lootEmptyText !== null,
            lootMore: view.lootAllText !== null,
        });

        this._setAvatar('heroAvatar', view.heroGeneralId, seq);

        for (let i = 0; i < VICTORY_EXP_VISIBLE_MAX; i++) {
            const cell = view.exp[i];
            this._setActive(`expCell${i}`, cell !== undefined);
            if (!cell) continue;
            binder.setTexts({
                [`expName${i}`]: `${cell.name} ${cell.levelText}`,
                [`expGain${i}`]: cell.gainText,
                [`expNote${i}`]: cell.levelUpText ?? cell.nearText ?? cell.mvpText ?? '',
            });
            this._setActive(`expNote${i}`, cell.levelUpText !== null || cell.nearText !== null || cell.mvpText !== null);
            this._setFillRatio(`expBarFill${i}`, `expBarTrack${i}`, cell.barRatio);
            this._setAvatar(`expAvatar${i}`, cell.generalId, seq);
        }

        for (let i = 0; i < LOOT_SLOT_COUNT; i++) {
            const drop = view.loot[i];
            this._setActive(`lootSlot${i}`, drop !== undefined);
            if (!drop) continue;
            binder.setTexts({
                [`lootName${i}`]: drop.name,
                [`lootQty${i}`]: drop.qtyText,
            });
        }
    }

    /** 不可重打（例如年終守城）時藏起「再來一場」 */
    setReplayAllowed(allowed: boolean): void {
        this._setActive('btnAgain', allowed);
    }

    protected override _onAfterBuildReady(binder: UITemplateBinder): void {
        this._binder = binder;
        this._expTitle = binder.getLabel('sectionExp')?.string ?? '';
        this._bindClick('btnHome', () => this._handlers.onHome?.());
        this._bindClick('btnAgain', () => this._handlers.onAgain?.());
        this._bindClick('btnReportToggle', () => {
            const body = binder.getNode('reportBody');
            if (body) body.active = !body.active;
        });
    }

    private _bindClick(id: string, fn: () => void): void {
        const button: Button | null = this._binder?.getButton(id) ?? null;
        button?.node.on(Button.EventType.CLICK, fn, this);
    }

    private _setButtonText(id: string, text: string): void {
        const label = this._binder?.getNode(id)?.getComponentInChildren(Label) ?? null;
        if (label && label.string !== text) label.string = text;
    }

    private _setActive(id: string, active: boolean): void {
        const node: Node | null = this._binder?.getNode(id) ?? null;
        if (node && node.active !== active) node.active = active;
    }

    /** 經驗條：填充寬度 = 軌道寬度 × 比例 */
    private _setFillRatio(fillId: string, trackId: string, ratio: number): void {
        const track = this._binder?.getNode(trackId)?.getComponent(UITransform);
        const fill = this._binder?.getNode(fillId)?.getComponent(UITransform);
        if (!track || !fill) return;
        fill.setContentSize(track.width * Math.min(1, Math.max(0, ratio)), fill.height);
    }

    private _setAvatar(imageId: string, generalId: string | null, seq: number): void {
        const sprite: Sprite | null = this._binder?.getSprite(imageId) ?? null;
        if (!sprite) return;
        if (!generalId) {
            sprite.spriteFrame = null;
            return;
        }
        loadGeneralAvatar(generalId)
            .then((frame: SpriteFrame | null) => {
                if (seq === this._avatarSeq && sprite.isValid && frame) sprite.spriteFrame = frame;
            })
            .catch(() => undefined);
    }
}
