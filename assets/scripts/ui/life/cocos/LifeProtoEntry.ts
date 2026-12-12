// @spec-source → 武將生活系統；PROG-2-10214
/**
 * LifeProtoEntry — 從大廳進入生活層的入口
 *
 * - 大廳左下「生活」鈕（PROG-2-10472）：僅網址帶 ?lifeProto 開發旗標時顯示，正式玩家看不到；文字走 life.entry.enter。
 * - 網址旗標（開發用）：?lifeProto=open（進大廳後自動打開生活層）；?lifeProto=street（自動打開市井大街雛形，PROG-2-10258）。
 * 生活層是蓋在大廳上的全螢幕疊層，返回鈕回大廳就銷毀疊層，大廳本身一個節點都不動。
 */
import { _decorator, Color, Component, Layers, Node } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { LifeProtoScene } from './LifeProtoScene';
import { StreetQHeadProto } from './StreetQHeadProto';
import { currentStreetEntryState } from './LifeStreetEntry';
import { fitLabel, makeBox, makeLabel, placeBox } from './LifeUiKit';
import { LifeSkillPracticePanel } from './LifeSkillPracticePanel';
import { findSkillPlay } from '../../../core/life/skillplay/SkillPlayRegistry';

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

    public bind(btn: Node): void {
        this.btn = btn;
    }

    public update(): void {
        const btn = this.btn;
        if (!btn || !btn.isValid) return;
        const hall = this.node.getChildByName(HALL_NODE);
        const visible = !!hall && hall.active && !this.node.getChildByName(LAYER_NODE);
        if (btn.active !== visible) btn.active = visible;
        if (!visible) return;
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
        const w = 190;
        const h = 56;
        placeBox(btn, 0, 0, w, h);
        const label = makeLabel(btn, 'Text', 22, new Color(255, 255, 255, 255));
        fitLabel(label, w, h, 6);
        label.string = t('life.entry.enter');
        // 左下角：以 Canvas 實際尺寸換算（錨點 0,0 的方塊座標以 Canvas 中心為原點）
        const ui = canvas.getComponent('cc.UITransform') as unknown as { contentSize: { width: number; height: number } } | null;
        const cw = ui?.contentSize.width ?? 1920;
        const ch = ui?.contentSize.height ?? 1080;
        btn.setPosition(-cw / 2 + 12, -ch / 2 + 84, 0);
        btn.on(Node.EventType.TOUCH_END, () => LifeProtoEntry.onEntryTap(canvas));
        // 層級守護：大廳之後才加的面板不會把入口鈕蓋住
        let keeper = canvas.getComponent(LifeProtoEntryKeeper);
        if (!keeper) keeper = canvas.addComponent(LifeProtoEntryKeeper);
        keeper.bind(btn);
        if (flag === 'open') {
            LifeProtoEntry.open(canvas);
            LifeProtoEntry.openSkillPlayFromQuery(canvas);
        }
        if (flag === 'street') LifeProtoEntry.openStreet(canvas);
    }

    /**
     * 開發旗標：?lifeProto=open&skillPlay=<skillId>，進大廳後直接打開該技能的練習面板並開始專屬玩法。
     * 只在帶 ?lifeProto 時才會走到這裡；技能沒有登錄專屬玩法或名冊空就略過。
     */
    private static openSkillPlayFromQuery(canvas: Node): void {
        let skillId: string | null = null;
        try {
            skillId = new URLSearchParams(typeof location !== 'undefined' ? location.search : '').get('skillPlay');
        } catch {
            // 沒有 location（原生平台）就略過
        }
        const entry = findSkillPlay(skillId);
        const generalId = services().session.roster[0]?.id;
        const layer = canvas.getChildByName(LAYER_NODE);
        if (!skillId || !entry || !generalId || !layer) return;
        LifeSkillPracticePanel.open(layer, (k, ...a) => services().i18n.t(k, ...a), () => undefined, { generalId, game: entry.def.expGame, skillId });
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
