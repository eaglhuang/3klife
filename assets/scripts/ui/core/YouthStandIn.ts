// @spec-source → issue 5478（開場少年取不到 Q 版時畫寫名字的暫代像；配色與版面同 r62 季末事件 EventModalView 的暫代像）
/**
 * YouthStandIn — 少年的寫名字暫代像（cc 端）。
 * 用在：(a) 開場亮相框（280×380，等比、置中、不裁字）與小頭；(b) 帶 youth 旗標的冒泡小頭。
 * 規則：Q 版有圖就畫圖；沒有就畫圓底＋武將名。絕不退回成年立繪。
 * 節點：掛上前先清掉同名舊節點（不重複）；clearYouthStandIn 負責銷毀（關頁／換人時呼叫）。
 */
import { Color, Graphics, Label, Node, Sprite, UITransform } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { YOUTH_FRAME_HEIGHT, YOUTH_FRAME_WIDTH, youthFrameFit, youthNameFrom, youthStandInFontPx } from '../../core/systems/YouthPortraitArt';
import { borrowYouthOpeningPortrait } from './YouthPortraitLoader';

export const YOUTH_STANDIN_NODE = 'YouthStandIn';
const ART_NODE = 'YouthArt';
const NAME_DESIRED_PX = 20;
const PLATE = new Color(224, 184, 112, 255);
const PLATE_EDGE = new Color(110, 72, 30, 255);
const INK = new Color(48, 34, 20, 255);

/**
 * 武將名：先查 roster（同 AvatarTalkBubble），沒有再查名將資料 data/generals（開場六位還不在 roster 時靠這個）。
 * 都沒有回空字串（只畫圓底）；絕不回 id。
 */
export async function resolveYouthName(id: string): Promise<string> {
    const roster = services().session.roster;
    const data = await services().resource.loadJson<Array<{ id: string; name?: string }>>('data/generals', { tags: ['LobbyScene'] }).catch(() => []);
    return youthNameFrom(id, roster, data ?? []);
}

/** 銷毀寫名字暫代像（沒有就什麼都不做） */
export function clearYouthStandIn(parent: Node | null | undefined): void {
    if (!parent?.isValid) return;
    const old = parent.getChildByName(YOUTH_STANDIN_NODE);
    if (!old) return;
    old.removeFromParent();
    old.destroy();
}

/** 在 parent 內掛一張圓底（橢圓，不用圓角方底，過 B1 守門）寫名字的暫代像（置中，填滿 w×h）。先清掉舊的，不會重複。 */
export function mountYouthStandIn(parent: Node, w: number, h: number, name: string): Node {
    clearYouthStandIn(parent);
    const node = new Node(YOUTH_STANDIN_NODE);
    node.layer = parent.layer;
    node.addComponent(UITransform).setContentSize(w, h);
    const g = node.addComponent(Graphics);
    g.fillColor = PLATE;
    g.strokeColor = PLATE_EDGE;
    g.lineWidth = 4;
    g.ellipse(0, 0, w / 2, h / 2);
    g.fill();
    g.stroke();

    const labelNode = new Node('Name');
    labelNode.layer = parent.layer;
    labelNode.addComponent(UITransform).setContentSize(w, h);
    const label = labelNode.addComponent(Label);
    label.color = INK;
    label.isBold = true;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.overflow = Label.Overflow.CLAMP;
    label.enableWrapText = true;
    const px = youthStandInFontPx(name, w, NAME_DESIRED_PX);
    label.fontSize = px;
    label.lineHeight = px + 4;
    label.string = name;
    node.addChild(labelNode);

    parent.addChild(node);
    return node;
}

/** 亮相框：有少年 Q 版就等比置中放進框（280×380）；沒有就掛寫名字的暫代像。回傳的 release 銷毀節點、還圖。 */
export async function mountYouthShowcaseArt(holder: Node, id: string, name: string): Promise<{ release(): void }> {
    holder.getChildByName(ART_NODE)?.destroy();
    clearYouthStandIn(holder);
    const art = await borrowYouthOpeningPortrait(id).catch(() => null);
    if (!holder.isValid) { art?.release(); return { release: () => undefined }; }
    if (!art) {
        mountYouthStandIn(holder, YOUTH_FRAME_WIDTH, YOUTH_FRAME_HEIGHT, name);
        return { release: () => clearYouthStandIn(holder) };
    }
    const node = new Node(ART_NODE);
    node.layer = holder.layer;
    const src = art.frame.originalSize;
    const fit = youthFrameFit(src.width, src.height);
    node.addComponent(UITransform).setContentSize(fit.width, fit.height);
    node.setPosition(fit.x, fit.y, 0);
    const sprite = node.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.spriteFrame = art.frame;
    holder.addChild(node);
    return {
        release: () => {
            node.removeFromParent();
            node.destroy();
            art.release();
        },
    };
}
