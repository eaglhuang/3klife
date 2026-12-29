/**
 * LifeRadialMenuHost — 大街點人物的互動選單（白瓷按鈕）。
 *
 * 顏色讀共用色票（LifeLayerUi）。文字一律翻譯鍵（缺譯用下面的中文後備），切語言當場重畫。
 * 好感走既有友誼行為表；送禮走共用送禮窗 LifeGiftWindow（和說話頁同一個），不新增存檔欄位或價格。
 */
import { EventTouch, Graphics, Label, Node, UITransform } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { MaterialPlate } from '../../components/MaterialPlate';
import { radialLayout, RADIAL_FRIENDSHIP_ID, RADIAL_MENU_MAX_SEC } from '../LifeRadialMenuModel';
import type { RadialAction, RadialLayout, RadialLayoutInput } from '../LifeRadialMenuModel';
import { openLifeGiftWindow, type LifeGiftWindow } from './LifeGiftWindow';
import { paintCityEmote } from './LifeCityEmoteArt';
import type { CityEmote } from '../LifeCityQHeadModel';
import { lifeColor, plateText, roundPlate } from './LifeLayerUi';
import { fitLabel, makeLabel, newUiNode } from './LifeUiKit';

export const RADIAL_ZH: Readonly<Record<string, string>> = {
    'life.radial.chat': '聊天',
    'life.radial.gift': '送禮',
    'life.radial.eat': '一起吃飯',
    'life.radial.spar': '切磋',
    'life.radial.file': '人生檔案',
    'life.radial.cancel': '取消',
    'life.radial.eat_done': '這頓飯吃得開心！好感 +{0}',
    'life.radial.spar_done': '打得痛快！好感 +{0}',
    'life.radial.capped': '這季已經做過很多次了',
};

export interface LifeRadialMenuDeps {
    parent: Node;
    /** 翻譯（缺譯回中文後備） */
    t: (key: string, ...args: string[]) => string;
    realIdOf: (lifeId: string) => string;
    onChat: (lifeId: string) => void;
    /** 沒給就不放「人生檔案」鈕 */
    onFile?: (lifeId: string) => void;
    /** 一起吃飯／切磋的動作演出 */
    perform: (lifeId: string, act: 'eat' | 'spar') => void;
    /** 有給且回 true＝切磋改走單挑流程（?qduel=1）；回 false（無法開）就退回原本的好感＋動畫 */
    onDuelSpar?: (lifeId: string) => boolean;
    say: (lifeId: string, text: string) => void;
    /** 點到選單以外：自己處理掉回 true（例如直接換人）；沒給或回 false 就只關選單 */
    onOutside?: (e: EventTouch) => boolean;
    /** 首訪找人中為 true：不放送禮鈕、點不開送禮窗（非找人時不給或回 false，行為不變） */
    giftHidden?: () => boolean;
}

/** 按鈕上的現成手繪圖示（城市地圖表情圖） */
const ICONS: Readonly<Record<Exclude<RadialAction, 'cancel'>, CityEmote>> = { chat: 'exclaim', gift: 'heart', eat: 'hungry', spar: 'fire', file: 'scroll' };

export class LifeRadialMenuHost {
    private root: Node | null = null;
    private gift: LifeGiftWindow | null = null;
    private readonly labels: Array<{ key: string; label: Label }> = [];
    private unsubLocale: (() => void) | null = null;
    private left = 0;
    private size = '';
    private view = { w: 0, h: 0 };
    public targetId: string | null = null;

    public constructor(private readonly o: LifeRadialMenuDeps) {}

    public get isOpen(): boolean { return this.targetId !== null; }

    public open(lifeId: string, at: RadialLayoutInput, fixed?: RadialLayout): void {
        this.close();
        this.targetId = lifeId;
        this.left = RADIAL_MENU_MAX_SEC;
        this.size = `${at.w}x${at.h}`;
        this.view = { w: at.w, h: at.h };
        const root = this.root = newUiNode('LifeRadialMenu', this.o.parent);
        // 透明底板：點空白關閉，事件不往下傳（不點到人、不拖街景）
        const scrim = newUiNode('Scrim', root);
        const ui = scrim.getComponent(UITransform)!;
        ui.setAnchorPoint(0.5, 0.5);
        ui.setContentSize(at.w, at.h);
        const stop = (e?: EventTouch): void => { if (e) e.propagationStopped = true; };
        scrim.on(Node.EventType.TOUCH_START, stop);
        scrim.on(Node.EventType.TOUCH_MOVE, stop);
        scrim.on(Node.EventType.TOUCH_END, (e: EventTouch) => { stop(e); this.onScrimEnd(e); });
        const layout = fixed ?? radialLayout(at);
        const giftOff = this.o.giftHidden?.() === true;
        for (const b of layout.buttons) if ((b.id !== 'file' || this.o.onFile) && !(b.id === 'gift' && giftOff)) this.addButton(root, b.id, b.x, b.y, layout.d);
        this.unsubLocale = services().i18n.onLocaleChanged(() => this.relabel());
    }

    private onScrimEnd(e: EventTouch): void {
        if (!this.gift && this.o.onOutside?.(e)) return;
        this.close();
    }

    private addButton(root: Node, id: RadialAction, x: number, y: number, d: number): void {
        const btn = newUiNode(`Radial_${id}`, root);
        const ui = btn.getComponent(UITransform)!;
        ui.setAnchorPoint(0.5, 0.5);
        ui.setContentSize(d, d);
        btn.setPosition(x, y, 0);
        const cancel = id === 'cancel';
        roundPlate(btn, 'Plate', d, d, cancel ? 'lifeBlue' : 'lifeWhite', 'lifeMist');
        if (cancel) plateText(btn, '↩', Math.round(d * 0.36), 'lifeWhite', 0, d * 0.14, d, d * 0.44);
        else {
            const icon = newUiNode('Icon', btn);
            icon.setPosition(0, d * 0.14, 0);
            paintCityEmote(icon.addComponent(Graphics), ICONS[id], d * 0.17);
        }
        const key = `life.radial.${id}`;
        const lb = makeLabel(btn, 'Text', Math.round(d * 0.2), lifeColor(cancel ? 'lifeWhite' : 'lifeInk'));
        fitLabel(lb, d - 4, d * 0.34, 4);
        lb.node.setPosition(-d / 2 + 2, -d / 2 + d * 0.06, 0);
        lb.string = this.o.t(key);
        // 扁平白瓷（圖載入前先顯示上面的素色牌）
        MaterialPlate.attach(btn, { material: 'porcelain', kind: cancel ? 'main' : 'square', keep: ['Icon'] });
        this.labels.push({ key, label: lb });
        btn.on(Node.EventType.TOUCH_START, (e: EventTouch) => { if (e) e.propagationStopped = true; });
        btn.on(Node.EventType.TOUCH_END, (e: EventTouch) => { if (e) e.propagationStopped = true; this.pick(id); });
    }

    /** 提到最上層（後開的需求條會蓋住下排按鈕） */
    public raise(): void {
        if (this.root?.isValid && this.root.parent) this.root.setSiblingIndex(this.root.parent.children.length - 1);
    }

    private relabel(): void {
        for (const it of this.labels) if (it.label.node.isValid) it.label.string = this.o.t(it.key);
    }

    /** 每幀：被打斷（劇情、換場景）、畫面尺寸變了、或開太久就收掉 */
    public tick(dt: number, blocked: boolean, w: number, h: number): void {
        if (!this.isOpen) return;
        if (!this.gift) this.left -= dt;
        if (blocked || this.left <= 0 || this.size !== `${w}x${h}`) this.close();
    }

    public pick(id: RadialAction): void {
        const lifeId = this.targetId;
        if (lifeId === null) return;
        if (id === 'gift') { if (this.o.giftHidden?.() !== true) this.openGift(); return; }
        this.close();
        if (id === 'spar' && this.o.onDuelSpar?.(lifeId)) return;
        if (id === 'chat') this.o.onChat(lifeId);
        else if (id === 'file') this.o.onFile?.(lifeId);
        else if (id === 'eat' || id === 'spar') this.doPair(lifeId, id);
    }

    private doPair(lifeId: string, act: 'eat' | 'spar'): void {
        const s = services().session;
        this.o.perform(lifeId, act);
        const r = s.applyFriendshipAction(RADIAL_FRIENDSHIP_ID[act], this.o.realIdOf(lifeId));
        if (!r.applied) { this.o.say(lifeId, this.o.t('life.radial.capped')); return; }
        if (s.hasSaveService) void s.save().catch(() => undefined);
        this.o.say(lifeId, this.o.t(`life.radial.${act}_done`, String(r.delta)));
    }

    private openGift(): void {
        const root = this.root;
        const lifeId = this.targetId;
        if (!root || lifeId === null || this.gift) return;
        for (const c of root.children.slice()) if (c.name.indexOf('Radial_') === 0) c.active = false;
        const ui = root.getComponent(UITransform)!; // 窗子貼齊父節點
        ui.setAnchorPoint(0.5, 0.5);
        ui.setContentSize(this.view.w, this.view.h);
        this.gift = openLifeGiftWindow(root, {
            generalId: this.o.realIdOf(lifeId),
            t: this.o.t,
            onBack: () => this.close(),
            onSent: () => this.close(),
            onResult: ({ line }) => this.o.say(lifeId, line),
        });
    }

    public close(): void {
        this.targetId = null;
        this.unsubLocale?.();
        this.unsubLocale = null;
        this.gift?.close();
        this.gift = null;
        this.labels.length = 0;
        if (this.root?.isValid) this.root.destroy();
        this.root = null;
    }
}
