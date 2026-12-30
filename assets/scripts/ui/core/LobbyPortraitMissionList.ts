// @spec-source → 直式大廳 B 版（總 PM 12/16 裁決）：「任務」合併清單
/**
 * LobbyPortraitMissionList — 直式大廳底欄「任務」開出的合併清單（軍務／內政 8 件一頁看完）。
 *
 *  - 只在直屏大廳用；節點掛在 Canvas，名稱 PortraitMissionHost 列入 LOBBY_POPUP_HOST_ORDER，
 *    會壓在首年目標條之上（開清單時目標條蓋在下面）；
 *  - 一列一件：任務名、副行（量級）、難度標籤（同難度同色）、單顆「接取」；點列或點接取都開該任務詳情；
 *  - 右上角圓形 ✕ 關閉；點暗幕也關。
 */
import { Color, Node, UITransform, Widget, BlockInputEvents } from 'cc';
import { difficultyTagColor, type PortraitMissionSection } from './LobbyPortraitMissionListData';
import { portraitMenuText } from './LobbyPortraitMenuData';
import { hexToColor, makeBox, makeLabel, newUiNode, placeBox } from '../life/cocos/LifeUiKit';

export const PORTRAIT_MISSION_HOST_NAME = 'PortraitMissionHost';

export interface LobbyPortraitMissionListDeps {
    readonly canvas: Node;
    readonly t: (key: string) => string;
    /** 每次開啟時取最新的任務段落 */
    readonly sections: () => readonly PortraitMissionSection[];
    readonly onPick: (taskId: string) => void;
    readonly onOpen?: () => void;
    readonly onClose?: () => void;
}

const GOLD = hexToColor('E8C879');
const GOLD_DIM = hexToColor('8A7B58');
const BODY = new Color(40, 27, 20, 248);
const ROW = new Color(58, 40, 28, 255);
const WHITE = hexToColor('FFFFFF');
const ACCEPT = hexToColor('8E3B2A');
const SCRIM = new Color(0, 0, 0, 170);

const SIDE = 20;
const PAD = 22;
const ROW_H = 124;
const ROW_GAP = 10;
const HEAD_H = 64;

export class LobbyPortraitMissionList {
    private _host: Node | null = null;

    constructor(private readonly _deps: LobbyPortraitMissionListDeps) {}

    isOpen(): boolean { return !!this._host?.isValid && this._host.active; }

    open(): void {
        this.close(false);
        const canvas = this._deps.canvas;
        const ct = canvas.getComponent(UITransform)!;
        const W = ct.width;
        const H = ct.height;
        const t = this._deps.t;
        const sections = this._deps.sections();

        const host = newUiNode(PORTRAIT_MISSION_HOST_NAME, canvas);
        host.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
        host.getComponent(UITransform)!.setContentSize(W, H);
        const wd = host.addComponent(Widget);
        wd.isAlignTop = wd.isAlignBottom = wd.isAlignLeft = wd.isAlignRight = true;
        wd.top = wd.bottom = wd.left = wd.right = 0;
        wd.alignMode = Widget.AlignMode.ALWAYS;
        host.addComponent(BlockInputEvents);
        host.setSiblingIndex(canvas.children.length - 1);
        const content = newUiNode('Content', host);
        content.setPosition(-W / 2, -H / 2, 0);
        const scrim = makeBox(content, 'Scrim', SCRIM);
        placeBox(scrim, 0, 0, W, H);
        scrim.on(Node.EventType.TOUCH_END, () => this.close());

        const rowCount = sections.reduce((n, s) => n + s.rows.length, 0);
        const sheetW = W - SIDE * 2;
        const titleH = 110;
        const bodyH = sections.length * (HEAD_H + 6) + rowCount * (ROW_H + ROW_GAP) + (rowCount === 0 ? 120 : 0);
        const sheetH = Math.min(H - 280, titleH + bodyH + PAD);
        const sheetY = Math.round((H - sheetH) / 2) + 40;
        const sheet = makeBox(content, 'Sheet', GOLD_DIM);
        placeBox(sheet, SIDE, sheetY, sheetW, sheetH);
        sheet.addComponent(BlockInputEvents);
        const inner = makeBox(sheet, 'Inner', BODY);
        placeBox(inner, 3, 3, sheetW - 6, sheetH - 3);

        const title = makeLabel(sheet, 'Title', 46, GOLD);
        placeBox(title.node, 0, sheetH - 100, sheetW, 90);
        title.string = portraitMenuText(t, 'ui.portrait.missions.title', '任務');
        this._drawClose(sheet, sheetW - 100, sheetH - 100);

        let y = sheetH - titleH;
        for (const section of sections) {
            const head = makeLabel(sheet, 'Head', 32, GOLD_DIM, 'left');
            y -= HEAD_H;
            placeBox(head.node, PAD, y, sheetW - PAD * 2 - 140, HEAD_H);
            head.string = portraitMenuText(t, section.titleKey, section.titleZh);
            const count = makeLabel(sheet, 'Count', 32, GOLD_DIM, 'right');
            placeBox(count.node, sheetW - PAD - 140, y, 140, HEAD_H);
            count.string = `${section.rows.length} ${portraitMenuText(t, 'ui.portrait.missions.unit', '件')}`;
            y -= 6;
            for (const r of section.rows) {
                y -= ROW_H + ROW_GAP;
                const row = makeBox(sheet, `Row_${r.taskId}`, ROW);
                placeBox(row, PAD, y + ROW_GAP, sheetW - PAD * 2, ROW_H);
                const rowW = sheetW - PAD * 2;
                const name = makeLabel(row, 'Name', 40, WHITE, 'left');
                placeBox(name.node, 22, ROW_H / 2 + 2, rowW - 22 - 330, 56);
                name.string = r.title;
                const sub = makeLabel(row, 'Sub', 28, GOLD_DIM, 'left');
                placeBox(sub.node, 22, 10, rowW - 22 - 330, 46);
                // 情報不足時獎勵只知種類（「武將經驗？」）：直屏清單寫清楚是數量未知，不像缺字
                sub.string = /[？?]$/.test(r.subText)
                    ? portraitMenuText(t, 'ui.portrait.missions.rewardUnknown', '獎勵：{0}（數量未知）').replace('{0}', r.subText.slice(0, -1))
                    : r.subText;
                // 難度標籤（同難度同色）
                const tag = makeBox(row, 'Tag', hexToColor(difficultyTagColor(r.difficultyText)));
                placeBox(tag, rowW - 300, ROW_H / 2 - 24, 100, 48);
                const tl = makeLabel(tag, 'TagLabel', 28, WHITE);
                placeBox(tl.node, 0, 0, 100, 48);
                tl.string = r.difficultyText;
                // 接取
                const btn = makeBox(row, 'Accept', ACCEPT);
                placeBox(btn, rowW - 186, ROW_H / 2 - 38, 166, 76);
                const bl = makeLabel(btn, 'AcceptLabel', 38, hexToColor('FFE9B0'));
                placeBox(bl.node, 0, 0, 166, 76);
                bl.string = portraitMenuText(t, 'ui.portrait.missions.accept', '接取');
                const pick = (): void => { this.close(); this._deps.onPick(r.taskId); };
                row.on(Node.EventType.TOUCH_END, pick);
                btn.on(Node.EventType.TOUCH_END, pick);
            }
        }
        if (rowCount === 0) {
            const empty = makeLabel(sheet, 'Empty', 34, GOLD_DIM);
            placeBox(empty.node, PAD, sheetH / 2 - 120, sheetW - PAD * 2, 80);
            empty.string = portraitMenuText(t, 'ui.portrait.missions.empty', '目前沒有可接的任務');
        }
        this._host = host;
        this._deps.onOpen?.();
    }

    /** 右上角圓形 ✕：外圈金邊、內圈深色，兩條斜線不靠字型 */
    private _drawClose(parent: Node, x: number, y: number): void {
        const size = 88;
        const ring = makeBox(parent, 'Close', GOLD_DIM);
        placeBox(ring, x, y, size, size);
        const face = makeBox(ring, 'Face', BODY);
        placeBox(face, 4, 4, size - 8, size - 8);
        for (const deg of [45, -45]) {
            const bar = makeBox(ring, 'XBar', GOLD);
            placeBox(bar, size / 2 - 24, size / 2 - 3, 48, 6);
            bar.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
            bar.setPosition(size / 2, size / 2, 0);
            bar.setRotationFromEuler(0, 0, deg);
        }
        ring.on(Node.EventType.TOUCH_END, () => this.close());
    }

    close(notify = true): void {
        const had = !!this._host?.isValid;
        if (this._host?.isValid) this._host.destroy();
        this._host = null;
        if (had && notify) this._deps.onClose?.();
    }

    destroy(): void { this.close(); }
}
