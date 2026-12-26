// @spec-source → 主戰場UI規格書.md (doc_ui_0001) §戰報控制列 ⚙ 按鈕；面板內容由使用者 2026-11-06 授權自行設計（PROG-2-1890）
/**
 * BattleSettingsComposite — 戰場設定面板（音樂、音效、命中頓格、減少動態、自動代打暫停、撤退、繼續戰鬥）
 *
 * 以 `battle-settings-screen` 三層 spec 建構；全畫面半透明遮罩擋住棋盤點擊。
 * 撤退需在同次開啟內按兩次，確認後發出 RetreatRequested，由戰場橋接層判定戰敗。
 *
 * Unity 對照：Overlay Canvas 上的 OptionsMenu Panel，按鈕 onClick 直接改 AudioMixer 參數。
 */
import { _decorator, BlockInputEvents, Button, Label, Node, Tween, tween, UIOpacity, UITransform, view, Vec3 } from 'cc';
import { CompositePanel } from '../core/CompositePanel';
import { BattleButtonStyle } from './BattleButtonStyle';
import { styleBattleDialogButton } from './BattleDialogStyle';
import { UITemplateBinder } from '../core/UITemplateBinder';
import { EVENT_NAMES } from '../../core/config/Constants';
import { services } from '../../core/managers/ServiceLoader';
import { PINCH_ZOOM_ENABLED } from '../../battle/shared/BattlePinchZoom';
import { audioToggleText, autoPauseToggleKey, loadBattleControlPrefs, toggleWholeBoardPref, wholeBoardToggleKey, computeSettingsPanelLayout, loadAutoPausePref, toggleAutoPausePref, hitStopToggleKey, loadJuicePrefs, loadReduceMotionPref, reduceMotionToggleKey, retreatButtonText, retreatClick, saveJuicePrefs, toggleHitStopPref, toggleReduceMotionPref } from '../../core/systems/BattleSettingsView';
import { applyJuicePrefs, parseBattleJuice, setBattleJuice } from '../../battle/shared/BattleJuice';
import { currentRealPerDesign, readablePanelScale } from '../core/BattleReadableScale';

const { ccclass } = _decorator;

/** 設定卡片：窄螢幕字級下限（實際約 11px 以上） */
const SETTINGS_READABLE_TARGET = 0.6;
/** 與 battle-settings-main.json 的 Body 版面一致：上下留白 20、標題列 52 */
const SETTINGS_BODY_PAD = 20;
const SETTINGS_HEADER_HEIGHT = 52;
const SETTINGS_BTN_NAMES = ['BtnBgm', 'BtnSfx', 'BtnHitStop', 'BtnReduceMotion', 'BtnAutoPause', 'BtnWholeBoard', 'BtnRetreat', 'BtnResume'];

@ccclass('BattleSettingsComposite')
export class BattleSettingsComposite extends CompositePanel {
    private _isMounted = false;
    private _bgmLabel: Label | null = null;
    private _sfxLabel: Label | null = null;
    private _hitStopLabel: Label | null = null;
    private _reduceMotionLabel: Label | null = null;
    private _autoPauseLabel: Label | null = null;
    private _wholeBoardLabel: Label | null = null;
    private _retreatLabel: Label | null = null;
    private _retreatArmedAt: number | null = null;
    /** 開關型按鈕的外觀（開＝金邊亮起）；單元測試的假節點沒有尺寸時為 null */
    private _bgmStyle: BattleButtonStyle | null = null;
    private _sfxStyle: BattleButtonStyle | null = null;
    private _hitStopStyle: BattleButtonStyle | null = null;
    private _reduceMotionStyle: BattleButtonStyle | null = null;
    private _autoPauseStyle: BattleButtonStyle | null = null;
    private _wholeBoardStyle: BattleButtonStyle | null = null;
    private _unsubLocale: (() => void) | null = null;
    private _cardNode: Node | null = null;
    private _btnNodes: Node[] = [];

    protected onDestroy(): void {
        const opacity = this.node.getComponent(UIOpacity);
        if (opacity?.isValid) Tween.stopAllByTarget(opacity);
        this._unsubLocale?.();
        this._unsubLocale = null;
        this.unmount();
        this._isMounted = false;
    }

    public async show(): Promise<void> {
        if (!this._isMounted) {
            await this.mount('battle-settings-screen');
            this._isMounted = true;
        }
        this._retreatArmedAt = null;
        this._applyReadableScale();
        this._render();
        if (this.node.parent) this.node.setSiblingIndex(this.node.parent.children.length - 1);

        this.node.active = true;
        const opacity = this.node.getComponent(UIOpacity) ?? this.node.addComponent(UIOpacity);
        Tween.stopAllByTarget(opacity);
        opacity.opacity = 0;
        tween(opacity).to(0.15, { opacity: 255 }).start();
    }

    public hide(): void {
        this._retreatArmedAt = null;
        const opacity = this.node.getComponent(UIOpacity) ?? this.node.addComponent(UIOpacity);
        Tween.stopAllByTarget(opacity);
        tween(opacity)
            .to(0.12, { opacity: 0 })
            .call(() => { this.node.active = false; })
            .start();
    }

    protected override _onAfterBuildReady(binder: UITemplateBinder): void {
        if (!this.node.getComponent(BlockInputEvents)) this.node.addComponent(BlockInputEvents);
        this._cardNode = binder.getNode('Card');
        // 雙指縮放關閉時整個「看整盤」鈕不顯示也不排版
        if (!PINCH_ZOOM_ENABLED) { const wb = binder.getNode('BtnWholeBoard'); if (wb) wb.active = false; }
        this._btnNodes = SETTINGS_BTN_NAMES.filter(name => PINCH_ZOOM_ENABLED || name !== 'BtnWholeBoard').map(name => binder.getNode(name)).filter((n): n is Node => !!n);
        this._applyReadableScale();
        this._bgmLabel = binder.getNode('BtnBgm')?.getChildByName('Label')?.getComponent(Label) ?? null;
        this._sfxLabel = binder.getNode('BtnSfx')?.getChildByName('Label')?.getComponent(Label) ?? null;
        this._hitStopLabel = binder.getNode('BtnHitStop')?.getChildByName('Label')?.getComponent(Label) ?? null;
        this._reduceMotionLabel = binder.getNode('BtnReduceMotion')?.getChildByName('Label')?.getComponent(Label) ?? null;
        this._autoPauseLabel = binder.getNode('BtnAutoPause')?.getChildByName('Label')?.getComponent(Label) ?? null;
        this._wholeBoardLabel = binder.getNode('BtnWholeBoard')?.getChildByName('Label')?.getComponent(Label) ?? null;
        this._retreatLabel = binder.getNode('BtnRetreat')?.getChildByName('Label')?.getComponent(Label) ?? null;
        // 按鈕換成戰場統一的深漆銅邊外觀：音樂／音效／頓格是開關（開＝金邊），撤退偏紅邊，繼續戰鬥用金漆主按鈕
        this._bgmStyle = styleBattleDialogButton(binder.getNode('BtnBgm'), { variant: 'secondary' });
        this._sfxStyle = styleBattleDialogButton(binder.getNode('BtnSfx'), { variant: 'secondary' });
        this._hitStopStyle = styleBattleDialogButton(binder.getNode('BtnHitStop'), { variant: 'secondary' });
        this._reduceMotionStyle = styleBattleDialogButton(binder.getNode('BtnReduceMotion'), { variant: 'secondary' });
        this._autoPauseStyle = styleBattleDialogButton(binder.getNode('BtnAutoPause'), { variant: 'secondary' });
        this._wholeBoardStyle = styleBattleDialogButton(binder.getNode('BtnWholeBoard'), { variant: 'secondary' });
        styleBattleDialogButton(binder.getNode('BtnRetreat'), { variant: 'danger' });
        styleBattleDialogButton(binder.getNode('BtnResume'), { variant: 'gold', captionKey: 'battle.settings.resume' });
        this._unsubLocale?.();
        this._unsubLocale = services().i18n.onLocaleChanged(() => this._render());
        binder.getNode('BtnBgm')?.on(Button.EventType.CLICK, this._onBgmClick, this);
        binder.getNode('BtnSfx')?.on(Button.EventType.CLICK, this._onSfxClick, this);
        binder.getNode('BtnHitStop')?.on(Button.EventType.CLICK, this._onHitStopClick, this);
        binder.getNode('BtnReduceMotion')?.on(Button.EventType.CLICK, this._onReduceMotionClick, this);
        binder.getNode('BtnAutoPause')?.on(Button.EventType.CLICK, this._onAutoPauseClick, this);
        binder.getNode('BtnWholeBoard')?.on(Button.EventType.CLICK, this._onWholeBoardClick, this);
        binder.getNode('BtnRetreat')?.on(Button.EventType.CLICK, this._onRetreatClick, this);
        binder.getNode('BtnResume')?.on(Button.EventType.CLICK, this.hide, this);
    }

    /**
     * 窄螢幕時卡片等比放大 k；按鈕實際螢幕高度 ≥ 48 CSS px（反推局部高，1920 維持設計值 52），
     * 單欄放不進螢幕高度 92% 時改兩欄。位置全由相對卡片中心算出，不寫死像素。
     */
    private _applyReadableScale(): void {
        const card = this._cardNode;
        const cardTf = card?.getComponent(UITransform);
        const body = card?.getChildByName('Body') ?? null;
        if (!card || !cardTf || this._btnNodes.length === 0) return;
        const s = currentRealPerDesign();
        const k = readablePanelScale(SETTINGS_READABLE_TARGET);
        card.setScale(k, k, 1);
        const lay = computeSettingsPanelLayout({
            realPerDesign: s, k, buttonCount: this._btnNodes.length, screenRealHeight: view?.getFrameSize?.()?.height,
        });
        cardTf.setContentSize(lay.cardWidth, lay.cardHeight);
        const bodyH = lay.cardHeight - SETTINGS_HEADER_HEIGHT;
        body?.getComponent(UITransform)?.setContentSize(lay.cardWidth, bodyH);
        // 版面由這裡接手，關掉 Body 上的 Layout 避免覆寫位置
        const bodyLayout = body?.getComponent('cc.Layout') as { enabled: boolean } | null | undefined;
        if (bodyLayout) bodyLayout.enabled = false;
        const topY = bodyH / 2 - SETTINGS_BODY_PAD - lay.buttonHeight / 2;
        const n = this._btnNodes.length;
        this._btnNodes.forEach((btn, i) => {
            const row = Math.floor(i / lay.columns);
            const col = i % lay.columns;
            const alone = lay.columns === 2 && i === n - 1 && col === 0; // 奇數顆時最後一顆橫跨兩欄
            const w = alone ? lay.buttonWidth * 2 + lay.gap : lay.buttonWidth;
            btn.getComponent(UITransform)?.setContentSize(w, lay.buttonHeight);
            const x = lay.columns === 1 || alone ? 0 : (col === 0 ? -1 : 1) * (lay.buttonWidth + lay.gap) / 2;
            btn.setPosition(new Vec3(x, topY - row * (lay.buttonHeight + lay.gap), 0));
        });
    }

    private _render(): void {
        const audio = services().audio;
        const t = (key: string): string => services().i18n.t(key);
        const hitStop = loadJuicePrefs().hitStop;
        const reduceMotion = loadReduceMotionPref();
        if (this._bgmLabel) this._bgmLabel.string = audioToggleText('bgm', audio.isBgmMuted(), t);
        if (this._sfxLabel) this._sfxLabel.string = audioToggleText('sfx', audio.isSfxMuted(), t);
        if (this._hitStopLabel) this._hitStopLabel.string = t(hitStopToggleKey(hitStop));
        if (this._reduceMotionLabel) this._reduceMotionLabel.string = t(reduceMotionToggleKey(reduceMotion));
        const autoPause = loadAutoPausePref();
        if (this._autoPauseLabel) this._autoPauseLabel.string = t(autoPauseToggleKey(autoPause));
        const wholeBoard = loadBattleControlPrefs().wholeBoard;
        if (this._wholeBoardLabel) {
            const txt = t(wholeBoardToggleKey(wholeBoard));
            // 翻譯還沒進來時退回中文字
            this._wholeBoardLabel.string = txt === wholeBoardToggleKey(wholeBoard) ? (wholeBoard ? '看整盤：開' : '看整盤：關') : txt;
        }
        if (this._retreatLabel) this._retreatLabel.string = retreatButtonText(this._retreatArmedAt !== null, t);
        this._bgmStyle?.setActive(!audio.isBgmMuted());
        this._sfxStyle?.setActive(!audio.isSfxMuted());
        this._hitStopStyle?.setActive(hitStop);
        this._reduceMotionStyle?.setActive(reduceMotion);
        this._autoPauseStyle?.setActive(autoPause);
        this._wholeBoardStyle?.setActive(wholeBoard);
    }

    private _onBgmClick(): void {
        const audio = services().audio;
        audio.setBgmMuted(!audio.isBgmMuted());
        this._render();
    }

    private _onSfxClick(): void {
        const audio = services().audio;
        audio.setSfxMuted(!audio.isSfxMuted());
        this._render();
    }

    /** 命中頓格開關：存偏好並立刻套到目前戰鬥（重讀 battle-juice.json 疊上偏好；讀不到沿用預設）。 */
    private _onHitStopClick(): void {
        const prefs = toggleHitStopPref(loadJuicePrefs());
        saveJuicePrefs(prefs);
        void services().resource.loadJson<unknown>('data/battle-juice', { tags: ['battle'] })
            .catch(() => null)
            .then((raw) => setBattleJuice(applyJuicePrefs(parseBattleJuice(raw), prefs)));
        this._render();
    }

    /** 減少動態開關：存偏好並即時通知監聽者（擊殺 SP 飛入等下次演出就讀到新值）。 */
    private _onReduceMotionClick(): void {
        toggleReduceMotionPref();
        this._render();
    }

    /** 自動代打關鍵時刻暫停開關：下一次檢查就讀到新值。 */
    private _onAutoPauseClick(): void {
        toggleAutoPausePref();
        this._render();
    }

    /** 看整盤開關：存偏好並即時通知戰場鏡頭 */
    private _onWholeBoardClick(): void {
        toggleWholeBoardPref();
        this._render();
    }

    private _onRetreatClick(): void {
        const next = retreatClick(this._retreatArmedAt, Date.now());
        this._retreatArmedAt = next.armedAt;
        this._render();
        if (!next.confirmed) return;
        this.hide();
        services().event.emit(EVENT_NAMES.RetreatRequested);
    }
}
