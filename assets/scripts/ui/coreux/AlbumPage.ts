// @spec-source → 教官卡圖鑑（PROG-2-12645）
/**
 * AlbumPage — 教官卡圖鑑全螢幕頁（唯讀）；流程在 AlbumFlow，這裡只負責開關、滾輪捲動與重畫。
 * 入口旗標 INSTRUCTOR_ALBUM_ON 預設關；網址 ?instructorAlbum=1 可臨時打開供截圖驗收。
 * 不寫任何存檔，不影響玩家資料。
 */
import { Node } from 'cc';
import type { AlbumData, InstructorAlbumSource } from '../../core/gacha/InstructorAlbumModel';
import { AlbumFlow } from './AlbumFlow';
import { UxPage } from './UxPage';
import type { UxLookup } from './UxText';

/** 總開關：預設關，截圖驗收後再開 */
export const INSTRUCTOR_ALBUM_ON = false;

export function instructorAlbumEnabled(search?: string): boolean {
    return INSTRUCTOR_ALBUM_ON || /[?&]instructorAlbum=1(&|$)/.test(search ?? '') || instructorAlbumDemoEnabled(search);
}

/** 測試資料網址旗標：?instructorAlbumDemo=1 才用假資料（有的彩色、沒有的變暗、有星等），畫面標明測試資料，不碰存檔 */
export function instructorAlbumDemoEnabled(search?: string): boolean {
    return /[?&]instructorAlbumDemo=1(&|$)/.test(search ?? '');
}

export interface AlbumPageHost {
    demo?: boolean;
    data: AlbumData;
    source: InstructorAlbumSource;
    lookup?: UxLookup;
    bringToFront?: (node: Node) => void;
    onClosed?: () => void;
}

export class AlbumPage {
    public readonly node: Node;
    private readonly _page: UxPage;
    private readonly _flow: AlbumFlow;

    constructor(parent: Node, private readonly _host: AlbumPageHost) {
        this._flow = new AlbumFlow(_host);
        this._page = new UxPage(parent, 'InstructorAlbumPage', ({ width, height, insets }) => this._flow.draw(width, height, insets), (action) => this.act(action));
        this.node = this._page.node;
        // 滾輪捲動：一格滾輪＝一列；觸控用換頁鈕
        this.node.on(Node.EventType.MOUSE_WHEEL, (event: { getScrollY(): number }) => {
            const dy = event.getScrollY();
            if (dy !== 0 && this._flow.act(`scroll:${dy < 0 ? 1 : -1}`) === 'render') this._page.render();
        });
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
        if (next === 'render' && this.node.isValid && this.isOpen) this._page.render();
    }
}
