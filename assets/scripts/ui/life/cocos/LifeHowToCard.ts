/**
 * LifeHowToCard — 「怎麼玩」說明卡畫面（PROG-2-12535 a；邏輯在 ../LifeHowTo.ts）。
 *
 *  - open：全螢幕半透明遮罩（吃掉底下觸控）＋置中說明卡（標題＋多行字＋「知道了」）；點按鈕或遮罩外都關。
 *  - makeHelpButton：右上小「？」鈕，點了呼叫 onTap（呼叫端再 open 重看）。
 *  - 節點全用 newUiNode（UI_2D 層）；根節點原點在畫面中央，所以以 -w/2,-h/2 放置。
 */
import { Color, Node, UITransform } from 'cc';
import { fitLabel, hexToColor, makeBox, makeLabel, newUiNode, onTapButton, placeBox } from './LifeUiKit';
import { uxFitText } from '../../coreux/UxDraw';
import { nextFrameOnce } from '../../core/NextFrameOnce';

export const HOWTO_CARD_NODE = 'LifeHowToCard';

/** 說明卡文字的中文退回字（缺譯時用；key 同 ../LifeHowTo.ts 的 HOWTO_KEYS） */
export const HOWTO_FALLBACK: Readonly<Record<string, string>> = {
    'life.howto.title': '怎麼玩',
    'life.howto.op': '怎麼操作：照畫面提示點按或拖曳，不用急，慢慢來。',
    'life.howto.win': '怎麼算成功：完成目標就會結算，成績越好，獎勵越多。',
    'life.howto.ok': '知道了',
    'life.howto.help': '？',
};

/** 把 i18n 查表（key, 退回字）包成只傳 key 的查表，退回字取自 HOWTO_FALLBACK */
export function howToTr(tr: (key: string, fallback: string) => string): (key: string) => string {
    return (key) => tr(key, HOWTO_FALLBACK[key] ?? key);
}

export interface HowToCardOpts {
    lines: readonly string[];
    okText: string;
    onClose?: () => void;
    /** parent 原點在畫面中央（預設）；parent 原點在左下角時填 false */
    centered?: boolean;
}

/** 每張說明卡的關閉函式（返回鈕用，同卡片自己的關閉流程） */
const cardClosers = new WeakMap<Node, () => void>();

/** 每個父節點目前掛著的尺寸監聽；關卡片或重開時拆掉 */
const resizeDetachers = new WeakMap<Node, () => void>();

export function openHowToCard(parent: Node, w: number, h: number, opts: HowToCardOpts): Node {
    resizeDetachers.get(parent)?.();
    parent.getChildByName(HOWTO_CARD_NODE)?.destroy();
    const detach = (): void => { later.cancel(); parent.off(Node.EventType.SIZE_CHANGED, onResize); };
    const onClose = opts.onClose;
    opts = { ...opts, onClose: () => { detach(); onClose?.(); } };
    let cur = buildHowToCard(parent, w, h, opts);
    let W = w;
    let H = h;
    // 卡片開著時轉向：依父節點新尺寸重建（卡片只有文字，重建不影響局面，也不呼叫 onClose）
    const later = nextFrameOnce(() => {
        if (!cur.isValid) { parent.off(Node.EventType.SIZE_CHANGED, onResize); return; }
        const pui = parent.getComponent(UITransform);
        if (!pui || (pui.width === W && pui.height === H)) return;
        W = pui.width;
        H = pui.height;
        cur.destroy();
        cur = buildHowToCard(parent, W, H, opts);
    });
    const onResize = (): void => later.request();
    parent.on(Node.EventType.SIZE_CHANGED, onResize);
    resizeDetachers.set(parent, detach);
    return cur;
}

function buildHowToCard(parent: Node, w: number, h: number, opts: HowToCardOpts): Node {
    const root = newUiNode(HOWTO_CARD_NODE, parent);
    placeBox(root, opts.centered === false ? 0 : -w / 2, opts.centered === false ? 0 : -h / 2, w, h);
    const dim = makeBox(root, 'Dim', new Color(0, 0, 0, 170));
    placeBox(dim, 0, 0, w, h);
    const close = (): void => {
        if (!root.isValid) return;
        root.destroy();
        opts.onClose?.();
    };
    onTapButton(dim, close);
    cardClosers.set(root, close);
    const cw = Math.min(w * 0.86, 760);
    const ch = Math.min(h * 0.7, 520);
    const card = makeBox(root, 'Card', hexToColor('FFF6E0', 250));
    placeBox(card, (w - cw) / 2, (h - ch) / 2, cw, ch);
    onTapButton(card, () => undefined); // 點卡片本體不關
    const [title, ...body] = opts.lines;
    // 字級：不小於 12 CSS px（CSS px = 畫布短邊 ÷ 390）；放不下就縮字，不出框
    const unit = Math.max(1, Math.min(w, h)) / 390;
    const minFont = 12 * unit;
    const titleLb = makeLabel(card, 'Title', 36, hexToColor('7A4A1E'), 'center');
    titleLb.string = title ?? '';
    const titleFit = uxFitText(titleLb.string, cw - 32, 56, Math.max(36, minFont), minFont);
    titleLb.fontSize = Math.round(titleFit.size);
    titleLb.lineHeight = Math.round(titleFit.size * 1.2);
    fitLabel(titleLb, cw, 56, 16);
    titleLb.node.setPosition(16, ch - 68, 0); // fitLabel 會把位置歸零，位置要最後設
    const bodyLb = makeLabel(card, 'Body', 28, hexToColor('3C2814'), 'left');
    bodyLb.enableWrapText = true;
    bodyLb.string = body.join('\n\n');
    const bodyFit = uxFitText(bodyLb.string, cw - 48, ch - 170, Math.max(28, minFont), minFont);
    bodyLb.fontSize = Math.round(bodyFit.size);
    bodyLb.lineHeight = Math.round(bodyFit.size * 1.45);
    fitLabel(bodyLb, cw, ch - 170, 24);
    bodyLb.node.setPosition(24, 90, 0);
    const ok = makeBox(card, 'Ok', hexToColor('B8412C'));
    placeBox(ok, cw / 2 - 90, 16, 180, 60);
    onTapButton(ok, close);
    const okLb = makeLabel(ok, 'Text', 30, new Color(255, 255, 255, 255), 'center');
    okLb.string = opts.okText;
    okLb.fontSize = Math.round(uxFitText(okLb.string, 164, 44, Math.max(30, minFont), minFont).size);
    fitLabel(okLb, 180, 60);
    return root;
}

/** 右上「？」小鈕：呼叫端決定放哪（x,y 為左下角，預設 56x56） */
export function makeHowToHelpButton(parent: Node, x: number, y: number, label: string, onTap: () => void, size = 56): Node {
    const btn = makeBox(parent, 'HowToHelp', hexToColor('3E5C8A', 235));
    placeBox(btn, x, y, size, size);
    onTapButton(btn, onTap);
    const lb = makeLabel(btn, 'Text', Math.round(size * 0.6), new Color(255, 255, 255, 255), 'center');
    lb.string = label;
    fitLabel(lb, size, size);
    return btn;
}

function findOpenHowTo(node: Node): Node | null {
    if (node.name === HOWTO_CARD_NODE && node.isValid && node.activeInHierarchy) return node;
    for (const c of node.children) {
        const hit = findOpenHowTo(c);
        if (hit) return hit;
    }
    return null;
}

/** 返回鈕：關掉子樹裡開著的說明卡（走卡片自己的 close，會呼叫 onClose）；沒有就回 false */
export function closeOpenHowToCards(root: Node): boolean {
    const card = findOpenHowTo(root);
    const close = card ? cardClosers.get(card) : undefined;
    if (!close) return false;
    close();
    return true;
}
