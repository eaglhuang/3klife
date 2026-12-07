// @spec-source → 主戰場UI規格書.md (doc_ui_0001) §戰報控制列 ⚙ 按鈕；面板內容由使用者 2026-11-06 授權自行設計（PROG-2-1890）
/**
 * BattleSettingsComposite — 戰場設定面板（音樂、音效、命中頓格、減少動態、撤退、繼續戰鬥）
 *
 * 以 `battle-settings-screen` 三層 spec 建構；全畫面半透明遮罩擋住棋盤點擊。
 * 撤退需在同次開啟內按兩次，確認後發出 RetreatRequested，由戰場橋接層判定戰敗。
 *
 * Unity 對照：Overlay Canvas 上的 OptionsMenu Panel，按鈕 onClick 直接改 AudioMixer 參數。
 */
import { _decorator, BlockInputEvents, Button, Label, Node, tween, UIOpacity, UITransform } from 'cc';
import { CompositePanel } from '../core/CompositePanel';
import { BattleButtonStyle } from './BattleButtonStyle';
import { styleBattleDialogButton } from './BattleDialogStyle';
import { UITemplateBinder } from '../core/UITemplateBinder';
import { EVENT_NAMES } from '../../core/config/Constants';
import { services } from '../../core/managers/ServiceLoader';
import { audioToggleText, hitStopToggleKey, loadJuicePrefs, loadReduceMotionPref, reduceMotionToggleKey, retreatButtonText, retreatClick, saveJuicePrefs, toggleHitStopPref, toggleReduceMotionPref } from '../../core/systems/BattleSettingsView';
import { applyJuicePrefs, parseBattleJuice, setBattleJuice } from '../../battle/shared/BattleJuice';
import { readablePanelScale, touchLocalSize } from '../core/BattleReadableScale';

const { ccclass } = _decorator;

/** 設定卡片：窄螢幕字級下限（實際約 11px 以上） */
const SETTINGS_READABLE_TARGET = 0.6;
/** 設定卡片與按鈕的設計尺寸（1920 時維持原值） */
const SETTINGS_CARD_BASE_HEIGHT = 480;
const SETTINGS_BTN_BASE_HEIGHT = 52;
/** 與 battle-settings-main.json 的 Body 版面一致：上下留白 20、按鈕間距 14、標題列 52 */
const SETTINGS_BODY_PAD = 20;
const SETTINGS_HEADER_HEIGHT = 52;
const SETTINGS_BTN_GAP = 14;
const SETTINGS_BTN_NAMES = ['BtnBgm', 'BtnSfx', 'BtnHitStop', 'BtnReduceMotion', 'BtnRetreat', 'BtnResume'];

@ccclass('BattleSettingsComposite')
export class BattleSettingsComposite extends CompositePanel {
    private _isMounted = false;
    private _bgmLabel: Label | null = null;
    private _sfxLabel: Label | null = null;
    private _hitStopLabel: Label | null = null;
    private _reduceMotionLabel: Label | null = null;
    private _retreatLabel: Label | null = null;
    private _retreatArmedAt: number | null = null;
    /** 開關型按鈕的外觀（開＝金邊亮起）；單元測試的假節點沒有尺寸時為 null */
    private _bgmStyle: BattleButtonStyle | null = null;
    private _sfxStyle: BattleButtonStyle | null = null;
    private _hitStopStyle: BattleButtonStyle | null = null;
    private _reduceMotionStyle: BattleButtonStyle | null = null;
    private _unsubLocale: (() => void) | null = null;
    private _cardNode: Node | null = null;
    private _btnNodes: Node[] = [];

    protected onDestroy(): void {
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
        opacity.opacity = 0;
        tween(opacity).to(0.15, { opacity: 255 }).start();
    }

    public hide(): void {
        this._retreatArmedAt = null;
        const opacity = this.node.getComponent(UIOpacity) ?? this.node.addComponent(UIOpacity);
        tween(opacity)
            .to(0.12, { opacity: 0 })
            .call(() => { this.node.active = false; })
            .start();
    }

    protected override _onAfterBuildReady(binder: UITemplateBinder): void {
        if (!this.node.getComponent(BlockInputEvents)) this.node.addComponent(BlockInputEvents);
        this._cardNode = binder.getNode('Card');
        this._btnNodes = SETTINGS_BTN_NAMES.map(name => binder.getNode(name)).filter((n): n is Node => !!n);
        this._applyReadableScale();
        this._bgmLabel = binder.getNode('BtnBgm')?.getChildByName('Label')?.getComponent(Label) ?? null;
        this._sfxLabel = binder.getNode('BtnSfx')?.getChildByName('Label')?.getComponent(Label) ?? null;
        this._hitStopLabel = binder.getNode('BtnHitStop')?.getChildByName('Label')?.getComponent(Label) ?? null;
        this._reduceMotionLabel = binder.getNode('BtnReduceMotion')?.getChildByName('Label')?.getComponent(Label) ?? null;
        this._retreatLabel = binder.getNode('BtnRetreat')?.getChildByName('Label')?.getComponent(Label) ?? null;
        // 按鈕換成戰場統一的深漆銅邊外觀：音樂／音效／頓格是開關（開＝金邊），撤退偏紅邊，繼續戰鬥用金漆主按鈕
        this._bgmStyle = styleBattleDialogButton(binder.getNode('BtnBgm'), { variant: 'secondary' });
        this._sfxStyle = styleBattleDialogButton(binder.getNode('BtnSfx'), { variant: 'secondary' });
        this._hitStopStyle = styleBattleDialogButton(binder.getNode('BtnHitStop'), { variant: 'secondary' });
        this._reduceMotionStyle = styleBattleDialogButton(binder.getNode('BtnReduceMotion'), { variant: 'secondary' });
        styleBattleDialogButton(binder.getNode('BtnRetreat'), { variant: 'danger' });
        styleBattleDialogButton(binder.getNode('BtnResume'), { variant: 'gold', captionKey: 'battle.settings.resume' });
        this._unsubLocale?.();
        this._unsubLocale = services().i18n.onLocaleChanged(() => this._render());
        binder.getNode('BtnBgm')?.on(Button.EventType.CLICK, this._onBgmClick, this);
        binder.getNode('BtnSfx')?.on(Button.EventType.CLICK, this._onSfxClick, this);
        binder.getNode('BtnHitStop')?.on(Button.EventType.CLICK, this._onHitStopClick, this);
        binder.getNode('BtnReduceMotion')?.on(Button.EventType.CLICK, this._onReduceMotionClick, this);
        binder.getNode('BtnRetreat')?.on(Button.EventType.CLICK, this._onRetreatClick, this);
        binder.getNode('BtnResume')?.on(Button.EventType.CLICK, this.hide, this);
    }

    /**
     * 窄螢幕時卡片等比放大，五顆按鈕加高到觸控下限（實際 40px），卡片高度跟著加長；1920x1080 時倍數為 1，外觀不變。
     */
    private _applyReadableScale(): void {
        const k = readablePanelScale(SETTINGS_READABLE_TARGET);
        if (this._cardNode) this._cardNode.setScale(k, k, 1);
        const btnH = touchLocalSize(k, SETTINGS_BTN_BASE_HEIGHT);
        for (const btn of this._btnNodes) {
            btn.getComponent(UITransform)?.setContentSize(btn.getComponent(UITransform)?.width ?? 384, btnH);
        }
        const n = this._btnNodes.length;
        const bodyH = SETTINGS_BODY_PAD * 2 + n * btnH + Math.max(0, n - 1) * SETTINGS_BTN_GAP;
        const cardH = Math.max(SETTINGS_CARD_BASE_HEIGHT, SETTINGS_HEADER_HEIGHT + bodyH);
        const cardTf = this._cardNode?.getComponent(UITransform);
        if (cardTf) cardTf.setContentSize(cardTf.width, cardH);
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
        if (this._retreatLabel) this._retreatLabel.string = retreatButtonText(this._retreatArmedAt !== null, t);
        this._bgmStyle?.setActive(!audio.isBgmMuted());
        this._sfxStyle?.setActive(!audio.isSfxMuted());
        this._hitStopStyle?.setActive(hitStop);
        this._reduceMotionStyle?.setActive(reduceMotion);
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

    private _onRetreatClick(): void {
        const next = retreatClick(this._retreatArmedAt, Date.now());
        this._retreatArmedAt = next.armedAt;
        this._render();
        if (!next.confirmed) return;
        this.hide();
        services().event.emit(EVENT_NAMES.RetreatRequested);
    }
}
