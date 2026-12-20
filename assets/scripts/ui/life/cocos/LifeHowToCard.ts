/**
 * LifeHowToCard — 「怎麼玩」說明卡畫面（PROG-2-12535 a；邏輯在 ../LifeHowTo.ts）。
 *
 *  - open：全螢幕半透明遮罩（吃掉底下觸控）＋置中說明卡（標題＋多行字＋「知道了」）；點按鈕或遮罩外都關。
 *  - makeHelpButton：右上小「？」鈕，點了呼叫 onTap（呼叫端再 open 重看）。
 *  - 節點全用 newUiNode（UI_2D 層）；根節點原點在畫面中央，所以以 -w/2,-h/2 放置。
 */
import { Color, Node } from 'cc';
import { fitLabel, hexToColor, makeBox, makeLabel, newUiNode, onTapButton, placeBox } from './LifeUiKit';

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

export function openHowToCard(parent: Node, w: number, h: number, opts: HowToCardOpts): Node {
    parent.getChildByName(HOWTO_CARD_NODE)?.destroy();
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
    const cw = Math.min(w * 0.86, 760);
    const ch = Math.min(h * 0.7, 520);
    const card = makeBox(root, 'Card', hexToColor('FFF6E0', 250));
    placeBox(card, (w - cw) / 2, (h - ch) / 2, cw, ch);
    onTapButton(card, () => undefined); // 點卡片本體不關
    const [title, ...body] = opts.lines;
    const titleLb = makeLabel(card, 'Title', 36, hexToColor('7A4A1E'), 'center');
    titleLb.string = title ?? '';
    titleLb.node.setPosition(0, ch - 60, 0);
    fitLabel(titleLb, cw, 56, 16);
    const bodyLb = makeLabel(card, 'Body', 28, hexToColor('3C2814'), 'left');
    bodyLb.enableWrapText = true;
    bodyLb.string = body.join('\n\n');
    bodyLb.node.setPosition(24, 90, 0);
    fitLabel(bodyLb, cw, ch - 170, 24);
    bodyLb.node.setPosition(24, 90, 0);
    const ok = makeBox(card, 'Ok', hexToColor('B8412C'));
    placeBox(ok, cw / 2 - 90, 16, 180, 60);
    onTapButton(ok, close);
    const okLb = makeLabel(ok, 'Text', 30, new Color(255, 255, 255, 255), 'center');
    okLb.string = opts.okText;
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
