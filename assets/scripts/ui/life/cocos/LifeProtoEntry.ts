// @spec-source → 武將生活系統；PROG-2-10214
/**
 * LifeProtoEntry — 從大廳進入生活層的入口
 *
 * - 大廳左下「生活」鈕（PROG-2-10472）：僅網址帶 ?lifeProto 開發旗標時顯示，正式玩家看不到；文字走 life.entry.enter。
 * - 網址旗標（開發用）：?lifeProto=open（進大廳後自動打開生活層）；?lifeProto=street（自動打開市井大街雛形，PROG-2-10258）。
 * 生活層是蓋在大廳上的全螢幕疊層，返回鈕回大廳就銷毀疊層，大廳本身一個節點都不動。
 */
import { _decorator, Color, Component, Layers, Node, UITransform } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { LifeProtoScene } from './LifeProtoScene';
import { StreetQHeadProto } from './StreetQHeadProto';
import { currentStreetEntryState } from './LifeStreetEntry';
import { fitLabel, makeBox, makeLabel, placeBox } from './LifeUiKit';
import { startLifeDevOpen } from './LifeDevOpen';
import { LIFE_ENTRY_SIZE, lifeEntryAnchor } from '../../core/LobbyEntryLayout';

const { ccclass } = _decorator;

const ENTRY_NODE = 'LifeProtoEntryButton';
const LAYER_NODE = 'LifeProtoLayer';
const STREET_NODE = 'StreetQHeadLayer';
const HALL_NODE = 'LobbyHallHost';

function queryFlag(): string | null {
    try {
        const search = typeof location !== 'undefined' ? location.search : '';
        const v = new URLSearchParams(search).get('lifeProto');
        if (v) return v;
    } catch {
        // 沒有 location（原生平台）就略過
    }
    return null;
}

/**
 * 掛在大廳 Canvas 上（Canvas 常駐、不會被隱藏）：每幀把入口鈕維持在大廳層之上，
 * 大廳隱藏或生活層開啟時收起入口鈕，回大廳再顯示。
 */
@ccclass('LifeProtoEntryKeeper')
class LifeProtoEntryKeeper extends Component {
    private btn: Node | null = null;
    private portraitNow: boolean | null = null;

    public bind(btn: Node): void {
        this.btn = btn;
        this.portraitNow = null;
    }

    /** 直橫轉向時重新定位（直屏與橫屏的避讓位置不同） */
    private place(btn: Node): void {
        const ui = this.node.getComponent(UITransform);
        const cw = ui?.width ?? 1920;
        const ch = ui?.height ?? 1080;
        const portrait = ch > cw;
        if (portrait === this.portraitNow) return;
        this.portraitNow = portrait;
        const a = lifeEntryAnchor(portrait);
        btn.setPosition(-cw / 2 + a.left + LIFE_ENTRY_SIZE.width / 2, -ch / 2 + a.bottom + LIFE_ENTRY_SIZE.height / 2, 0);
    }

    public update(): void {
        const btn = this.btn;
        if (!btn || !btn.isValid) return;
        const hall = this.node.getChildByName(HALL_NODE);
        const visible = !!hall && hall.active && !this.node.getChildByName(LAYER_NODE);
        if (btn.active !== visible) btn.active = visible;
        if (!visible) return;
        this.place(btn);
        const want = Math.min(this.node.children.length - 1, hall!.getSiblingIndex() + 1);
        if (btn.getSiblingIndex() !== want) btn.setSiblingIndex(want);
    }
}

export class LifeProtoEntry {
    public static isEnabled(): boolean {
        return queryFlag() !== null;
    }

    /** 大廳就緒後呼叫一次：放入口鈕（已存在就不重放）；旗標只控制自動打開。
     * 沒有開發旗標（?lifeProto）時不放鈕，正式玩家看不到原型入口。 */
    public static install(canvas: Node): void {
        const flag = queryFlag();
        if (flag === null) return;
        if (canvas.getChildByName(ENTRY_NODE)) return;
        const t = (k: string): string => services().i18n.t(k);
        const btn = makeBox(canvas, ENTRY_NODE, new Color(70, 110, 170, 235));
        btn.layer = Layers.Enum.UI_2D;
        const w = LIFE_ENTRY_SIZE.width;
        const h = LIFE_ENTRY_SIZE.height;
        placeBox(btn, 0, 0, w, h);
        const label = makeLabel(btn, 'Text', 22, new Color(255, 255, 255, 255));
        fitLabel(label, w, h, 6);
        label.string = t('life.entry.enter');
        btn.on(Node.EventType.TOUCH_END, () => LifeProtoEntry.onEntryTap(canvas));
        // 層級守護：大廳之後才加的面板不會把入口鈕蓋住
        let keeper = canvas.getComponent(LifeProtoEntryKeeper);
        if (!keeper) keeper = canvas.addComponent(LifeProtoEntryKeeper);
        keeper.bind(btn);
        // 開發旗標：?lifeProto=street&open=<面板> 要開的是生活層裡的面板，所以走生活層；skillPlay／open 由 LifeDevOpen 每幀重試
        const devOpen = flag === 'street' && /[?&]open=/.test(typeof location !== 'undefined' ? location.search : '');
        if (flag === 'open') LifeProtoEntry.open(canvas);
        if (flag === 'street') { if (devOpen) LifeProtoEntry.open(canvas); else LifeProtoEntry.openStreet(canvas); }
        startLifeDevOpen(canvas);
    }

    /** 市井大街 Q 頭生活雛形：全螢幕疊層，離開就銷毀 */
    public static openStreet(canvas: Node): void {
        if (canvas.getChildByName(STREET_NODE)) return;
        const layer = new Node(STREET_NODE);
        layer.layer = Layers.Enum.UI_2D;
        canvas.addChild(layer);
        const scene = layer.addComponent(StreetQHeadProto);
        scene.init(
            (k, ...a) => services().i18n.t(k, ...a),
            () => { if (layer.isValid) layer.destroy(); },
        );
    }

    /** 「生活」鈕點擊：大街未開放時給白話提示，不開空的生活層 */
    public static onEntryTap(canvas: Node): void {
        const state = currentStreetEntryState();
        const s = services();
        if (!state.open) {
            if (state.lockedHintKey) s.event.emit('SHOW_TOAST', { message: s.i18n.t(state.lockedHintKey, ...state.lockedHintArgs), duration: 3 });
            return;
        }
        LifeProtoEntry.open(canvas);
    }

    public static open(canvas: Node): void {
        if (canvas.getChildByName(LAYER_NODE)) return;
        const layer = new Node(LAYER_NODE);
        layer.layer = Layers.Enum.UI_2D;
        canvas.addChild(layer);
        const scene = layer.addComponent(LifeProtoScene);
        scene.init(
            (k, ...a) => services().i18n.t(k, ...a),
            () => { if (layer.isValid) layer.destroy(); },
        );
    }
}
