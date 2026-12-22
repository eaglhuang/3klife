// @spec-source → 大廳系統.md (doc_spec_0002) 平時大廳即時風雲榜；PROG-2-11194、PROG-2-11238
/**
 * LobbyRankingBoardEntry — 大廳「風雲榜」小入口鈕（View，只負責放鈕與顯示時機）。
 *
 * 放在大廳左下角、貼著畫面邊緣的小鈕，不壓在底欄與主要按鈕上；
 * 大廳殿內隱藏、或有任何彈窗（吃點擊的宿主）開著時自動收起，避免疊在彈窗上。
 * 榜單內容與切換由 LobbyRankingBoardController 負責，這裡只在點下去時呼叫 onOpen。
 * Unity 對照：一顆掛在 HUD 角落的 Button，由 HUD Manager 決定何時顯示。
 */
import { BlockInputEvents, Color, Component, Graphics, Label, Layers, Node, UITransform, _decorator } from 'cc';
import { peekOrientation } from './OrientationManager';

const { ccclass } = _decorator;

const ENTRY_NODE = 'LobbyRankingEntryButton';
const HALL_NODE = 'LobbyHallHost';
const CITY_HUB_NODE = 'CityHubHost';
const SUB_MENU_NODE = 'SubMenu';

/** 城池底欄的子選單（出征／武將…展開）開著時，風雲榜鈕要讓開，免得蓋住最左邊的子按鈕（例如戰場） */
function findSubMenu(canvas: Node): Node | null {
    const hub = canvas.getChildByName(CITY_HUB_NODE);
    if (!hub) return null;
    const stack: Node[] = [hub];
    while (stack.length > 0) {
        const n = stack.pop()!;
        if (n.name === SUB_MENU_NODE) return n;
        for (const c of n.children) stack.push(c);
    }
    return null;
}

/** 版面（畫面中心為原點的偏移）：貼左緣，放在許願祭壇（下緣離底 148）下方、底欄（左緣 440）左邊的空位 */
export const LOBBY_RANKING_ENTRY_LAYOUT = {
    width: 150,
    height: 52,
    marginLeft: 24,
    marginBottom: 84,
    fontSize: 22,
} as const;

const FILL = new Color(40, 32, 24, 230);
const BORDER = new Color(214, 178, 96, 255);
const TEXT = new Color(250, 240, 214, 255);

@ccclass('LobbyRankingEntryKeeper')
class LobbyRankingEntryKeeper extends Component {
    private _btn: Node | null = null;
    private _subMenu: Node | null = null;

    public bind(btn: Node): void {
        this._btn = btn;
    }

    private _subMenuOpen(): boolean {
        if (!this._subMenu || !this._subMenu.isValid) this._subMenu = findSubMenu(this.node);
        return !!this._subMenu && this._subMenu.activeInHierarchy;
    }

    public update(): void {
        const btn = this._btn;
        if (!btn || !btn.isValid) return;
        const hall = this.node.getChildByName(HALL_NODE);
        const blocked = this.node.children.some((c) => c !== btn && c.active && !!c.getComponent(BlockInputEvents));
        // 直屏的風雲榜收在 ☰ 選單裡，角落再放一顆會壓到「推進一季」
        const visible = peekOrientation() !== 'portrait' && !!hall && hall.active && !blocked && !this._subMenuOpen();
        if (btn.active !== visible) btn.active = visible;
        if (!visible) return;
        const want = Math.min(this.node.children.length - 1, hall!.getSiblingIndex() + 1);
        if (btn.getSiblingIndex() !== want) btn.setSiblingIndex(want);
    }
}

export class LobbyRankingBoardEntry {
    /** 大廳就緒後呼叫一次；已放過不重放 */
    public static install(canvas: Node, label: string, onOpen: () => void): Node | null {
        if (!canvas?.isValid) return null;
        const existing = canvas.getChildByName(ENTRY_NODE);
        if (existing) return existing;
        const { width, height, marginLeft, marginBottom, fontSize } = LOBBY_RANKING_ENTRY_LAYOUT;
        const btn = new Node(ENTRY_NODE);
        btn.layer = Layers.Enum.UI_2D;
        const ui = btn.addComponent(UITransform);
        ui.setContentSize(width, height);
        const g = btn.addComponent(Graphics);
        g.fillColor = FILL;
        g.roundRect(-width / 2, -height / 2, width, height, 10);
        g.fill();
        g.strokeColor = BORDER;
        g.lineWidth = 2;
        g.roundRect(-width / 2, -height / 2, width, height, 10);
        g.stroke();
        const textNode = new Node('Text');
        textNode.layer = Layers.Enum.UI_2D;
        textNode.addComponent(UITransform).setContentSize(width - 12, height);
        const text = textNode.addComponent(Label);
        text.string = label;
        text.fontSize = fontSize;
        text.lineHeight = Math.round(fontSize * 1.3);
        text.color = TEXT;
        text.horizontalAlign = Label.HorizontalAlign.CENTER;
        text.verticalAlign = Label.VerticalAlign.CENTER;
        btn.addChild(textNode);
        canvas.addChild(btn);
        const canvasUi = canvas.getComponent(UITransform);
        const cw = canvasUi?.width ?? 1920;
        const ch = canvasUi?.height ?? 1080;
        btn.setPosition(-cw / 2 + marginLeft + width / 2, -ch / 2 + marginBottom + height / 2, 0);
        btn.on(Node.EventType.TOUCH_END, onOpen);
        const keeper = canvas.getComponent(LobbyRankingEntryKeeper) ?? canvas.addComponent(LobbyRankingEntryKeeper);
        keeper.bind(btn);
        return btn;
    }
}
