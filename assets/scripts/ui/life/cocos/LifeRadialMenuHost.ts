/**
 * LifeRadialMenuHost — 大街點人物的互動選單（白瓷按鈕）。
 *
 * 顏色讀共用色票（LifeLayerUi）。文字一律翻譯鍵（缺譯用下面的中文後備），切語言當場重畫。
 * 好感走既有友誼行為表；送禮走既有 GameSession.giftLifeWork（和說話頁同一支），不新增存檔欄位或價格。
 */
import { EventTouch, Graphics, Label, Node, UITransform } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { GIFT_TAGS, type GiftTag } from '../../../core/dialogue/GiftReactionService';
import { GiftPickPanel } from '../../components/character-ds3/GiftPickPanel';
import { MaterialPlate } from '../../components/MaterialPlate';
import { workDisplayName } from '../../../core/life/LifeWorks';
import { radialLayout, RADIAL_FRIENDSHIP_ID, RADIAL_MENU_MAX_SEC } from '../LifeRadialMenuModel';
import type { RadialAction, RadialLayoutInput } from '../LifeRadialMenuModel';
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
    say: (lifeId: string, text: string) => void;
}

/** 按鈕上的現成手繪圖示（城市地圖表情圖） */
const ICONS: Readonly<Record<Exclude<RadialAction, 'cancel'>, CityEmote>> = { chat: 'exclaim', gift: 'heart', eat: 'hungry', spar: 'fire', file: 'scroll' };

export class LifeRadialMenuHost {
    private root: Node | null = null;
    private gift: GiftPickPanel | null = null;
    private readonly labels: Array<{ key: string; label: Label }> = [];
    private unsubLocale: (() => void) | null = null;
    private left = 0;
    private size = '';
    public targetId: string | null = null;

    public constructor(private readonly o: LifeRadialMenuDeps) {}

    public get isOpen(): boolean { return this.targetId !== null; }

    public open(lifeId: string, at: RadialLayoutInput): void {
        this.close();
        this.targetId = lifeId;
        this.left = RADIAL_MENU_MAX_SEC;
        this.size = `${at.w}x${at.h}`;
        const root = this.root = newUiNode('LifeRadialMenu', this.o.parent);
        // 透明底板：點空白關閉，事件不往下傳（不點到人、不拖街景）
        const scrim = newUiNode('Scrim', root);
        const ui = scrim.getComponent(UITransform)!;
        ui.setAnchorPoint(0.5, 0.5);
        ui.setContentSize(at.w, at.h);
        const stop = (e?: EventTouch): void => { if (e) e.propagationStopped = true; };
        scrim.on(Node.EventType.TOUCH_START, stop);
        scrim.on(Node.EventType.TOUCH_MOVE, stop);
        scrim.on(Node.EventType.TOUCH_END, (e: EventTouch) => { stop(e); this.close(); });
        const layout = radialLayout(at);
        for (const b of layout.buttons) if (b.id !== 'file' || this.o.onFile) this.addButton(root, b.id, b.x, b.y, layout.d);
        this.unsubLocale = services().i18n.onLocaleChanged(() => this.relabel());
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
        if (this.gift?.isOpen) this.showGiftRows();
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
        if (id === 'gift') { this.openGift(); return; }
        this.close();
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
        if (!root) return;
        for (const c of root.children.slice()) if (c.name.indexOf('Radial_') === 0) c.active = false;
        this.gift = new GiftPickPanel(root, (uid) => { void this.give(uid); }, () => this.close());
        this.showGiftRows();
    }

    private showGiftRows(): void {
        const rows = services().session.lifeWorks.allWorks()
            .filter((w) => !w.heirloom)
            .map((w) => ({ uid: w.uid, label: workDisplayName(w) }));
        this.gift?.show(rows, { title: this.o.t('ui.gift.panel.title'), empty: this.o.t('ui.gift.panel.empty'), close: this.o.t('ui.gift.panel.close') });
    }

    private async give(uid: string): Promise<void> {
        const lifeId = this.targetId;
        if (lifeId === null) return;
        this.close();
        const realId = this.o.realIdOf(lifeId);
        const res = await services().session.giftLifeWork(realId, uid);
        let line = this.o.t('ui.gift.failed');
        if (res) {
            line = this.o.t('ui.gift.result', String(res.delta));
            if (res.reactionTag && (GIFT_TAGS as readonly string[]).includes(res.reactionTag)) {
                const tag = res.reactionTag as GiftTag;
                const source = services().dialogue.giftReactionSource(() => services().i18n.currentLocale);
                await source.ensureTag(tag);
                line = source.pick(realId, tag, res.level)?.text ?? line;
            }
        }
        this.o.say(lifeId, line);
    }

    public close(): void {
        this.targetId = null;
        this.unsubLocale?.();
        this.unsubLocale = null;
        this.gift?.hide();
        this.gift = null;
        this.labels.length = 0;
        if (this.root?.isValid) this.root.destroy();
        this.root = null;
    }
}
