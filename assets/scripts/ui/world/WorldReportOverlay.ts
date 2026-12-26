// @spec-source → 諸侯戰報與城主轉移畫面（開關 WORLD_REPORT_ENABLED，預設關）
/**
 * WorldReportOverlay — 戰報面板的 Cocos 宿主：把 worldReportScreen 的清單交給 UxPainter 畫。
 *
 * - 開關關著時 open() 直接不動作，畫面與現在完全相同。
 * - 只負責顯示與關閉；資料由呼叫端用 buildWorldReportView 組好（目前尚未接真資料）。
 * - 尚未接進大地圖的入口鈕，也尚未接城資訊卡的「舊主→新主」（見回報）。
 */
import { Node } from 'cc';
import { UxPainter } from '../coreux/UxPainter';
import type { WorldReportView } from '../../core/world/WorldReportModel';
import { WORLD_REPORT_ENABLED } from '../../core/world/WorldReportFlags';
import { worldReportScreen, type WorldReportT } from './WorldReportScreen';

export class WorldReportOverlay {
    private readonly _root: Node;
    private readonly _painter: UxPainter;

    constructor(parent: Node, private readonly _onClose: () => void) {
        this._root = new Node('WorldReportOverlay');
        this._root.layer = parent.layer;
        parent.addChild(this._root);
        this._root.active = false;
        this._painter = new UxPainter(this._root, (action) => {
            if (action === 'close') this.close();
        });
    }

    /** 開關關著時不動作。width／height 是設計單位（與其他 UxPainter 畫面相同）。 */
    open(width: number, height: number, view: WorldReportView, t: WorldReportT): void {
        if (!WORLD_REPORT_ENABLED) return;
        const { frame, items } = worldReportScreen(width, height, view, t);
        this._painter.render(frame, items);
        this._root.active = true;
    }

    close(): void {
        if (!this._root.active) return;
        this._painter.clear();
        this._root.active = false;
        this._onClose();
    }
}
