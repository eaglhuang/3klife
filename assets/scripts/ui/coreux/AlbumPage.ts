// @spec-source → 教官卡圖鑑（PROG-2-12645）
/**
 * AlbumPage — 教官卡圖鑑全螢幕頁（唯讀）；流程在 AlbumFlow，這裡只負責開關、滾輪／拖曳捲動與重畫。
 * 入口旗標 INSTRUCTOR_ALBUM_ON 預設關；網址 ?instructorAlbum=1 可臨時打開供截圖驗收。
 * 不寫任何存檔，不影響玩家資料。
 */
import { previewOnlySearch } from '../../core/systems/PreviewUrl';
import { EventTouch, Node, UITransform } from 'cc';
import type { AlbumData, InstructorAlbumSource } from '../../core/gacha/InstructorAlbumModel';
import { AlbumDragScroll } from './AlbumDrag';
import { AlbumFlow } from './AlbumFlow';
import { UxPage } from './UxPage';
import type { UxLookup } from './UxText';

/** 總開關：預設關，截圖驗收後再開 */
export const INSTRUCTOR_ALBUM_ON = false;

export function instructorAlbumEnabled(search?: string, isPreview = false): boolean {
    return INSTRUCTOR_ALBUM_ON || /[?&]instructorAlbum=1(&|$)/.test(search ?? '') || instructorAlbumDemoEnabled(search, isPreview);
}

/** 測試資料網址旗標：?instructorAlbumDemo=1 才用假資料（有的彩色、沒有的變暗、有星等），畫面標明測試資料，不碰存檔；只有預覽版有效 */
export function instructorAlbumDemoEnabled(search?: string, isPreview = false): boolean {
    return /[?&]instructorAlbumDemo=1(&|$)/.test(previewOnlySearch(isPreview, search));
}

export interface AlbumPageHost {
    demo?: boolean;
    data: AlbumData;
    source: InstructorAlbumSource;
    lookup?: UxLookup;
    bringToFront?: (node: Node) => void;
    onClosed?: () => void;
    /** 「支援卡」鈕：疊開原本的持有清單（圖鑑留在底下，清單關掉就回到圖鑑） */
    onSupportList?: () => void;
}

export class AlbumPage {
    public readonly node: Node;
    private readonly _page: UxPage;
    private readonly _flow: AlbumFlow;
    private readonly _drag = new AlbumDragScroll();
    /** 上一次觸控是拖曳過的：放手後那個 Button 點擊要擋掉，下一次按下時才解除 */
    private _clickBlocked = false;

    constructor(parent: Node, private readonly _host: AlbumPageHost) {
        this._flow = new AlbumFlow(_host);
        this._page = new UxPage(parent, 'InstructorAlbumPage', ({ width, height, insets }) => this._flow.draw(width, height, insets), (action) => {
            if (!this._clickBlocked) this.act(action);
        });
        this.node = this._page.node;
        // 滾輪捲動：一格滾輪＝一列
        this.node.on('mouse-wheel', (event: { getScrollY(): number }) => {
            const dy = event.getScrollY();
            if (dy !== 0 && this._flow.act(`scroll:${dy < 0 ? 1 : -1}`) === 'render') this._page.render();
        });
        // 拖曳捲動（手指或滑鼠）：用捕捉階段聽，卡片本身是按鈕會吃掉觸控事件（同 RivalListDrag）
        this.node.on(Node.EventType.TOUCH_START, (e: EventTouch) => {
            this._clickBlocked = false;
            if (this._flow.overlayKind) return;
            const at = this._frameAt(e);
            if (at && this._inGrid(at.x, at.y)) this._drag.begin(at.y, this._flow.scrollRow);
        }, this, true);
        this.node.on(Node.EventType.TOUCH_MOVE, (e: EventTouch) => {
            if (!this._drag.active) return;
            const at = this._frameAt(e);
            if (!at) return;
            const g = this._flow.geom();
            const next = this._drag.move(at.y, g.card.h + g.gap, this._flow.maxScrollRow());
            if (next !== null && this._flow.scrollTo(next) === 'render') this._page.render();
        }, this, true);
        const release = (): void => {
            this._clickBlocked = this._drag.dragged;
            this._drag.end();
        };
        this.node.on(Node.EventType.TOUCH_END, release, this, true);
        this.node.on(Node.EventType.TOUCH_CANCEL, release, this, true);
    }

    public get isOpen(): boolean { return this.node.active; }

    public open(): void {
        this._page.show();
        this._host.bringToFront?.(this.node);
        this._page.render();
    }

    public close(): void {
        if (!this.isOpen) return;
        this._page.hide();
        this._host.onClosed?.();
    }

    public act(action: string): void {
        const next = this._flow.act(action);
        if (next === 'close') { this.close(); return; }
        if (next === 'support') { this._host.onSupportList?.(); return; }
        if (next === 'render' && this.node.isValid && this.isOpen) this._page.render();
    }

    /** 觸控位置換成畫面座標（左上為原點，與版面相同）；UI 座標原點在左下 */
    private _frameAt(e: EventTouch): { x: number; y: number } | null {
        const ui = this.node.getComponent(UITransform);
        if (!ui) return null;
        const loc = e.getUILocation();
        return { x: loc.x, y: ui.height - loc.y };
    }

    private _inGrid(x: number, y: number): boolean {
        const { grid } = this._flow.geom();
        return x >= grid.x && x <= grid.x + grid.w && y >= grid.y && y <= grid.y + grid.h;
    }
}
