/**
 * WorldMapEntry — 大廳進天下大地圖的入口（PROG-2-12206）。
 *
 * - open()：取得或建立 WorldMapPanel（掛在 Canvas，置頂），第一次開啟時載入 world-geo.v1 給城標。
 * - setMarks()：大廳勢力圖的州色標記（HallMapOwnerMark）同步給大地圖：州色疊層與城旗色。
 * - 開發旗標：網址參數 worldMapDemo=1 → 自動開啟並同時試播 army、duel、flag 各一組。
 */
import { JsonAsset, Node, find, resources } from 'cc';
import { createWorldGeo } from '../../core/world/WorldGeo';
import type { HallMapOwnerMark } from '../../core/systems/HallMapOwnership';
import { WorldMapPanel } from './WorldMapPanel';
import { makeSampleJob } from './anim/WorldMapQaHook';
import type { AnimKind, WorldGeo } from './anim/WorldMapContracts';

export class WorldMapEntry {
    private _panel: WorldMapPanel | null = null;
    private _geoRequested = false;
    private _marks: readonly HallMapOwnerMark[] = [];

    constructor(private readonly _fallbackParent: Node) {}

    /** 開啟全螢幕大地圖（可由面板自己的關閉鈕關閉）。 */
    open(): WorldMapPanel | null {
        const parent = find('Canvas') ?? this._fallbackParent;
        if (!parent) return null;
        const panel = WorldMapPanel.ensure(parent);
        this._panel = panel;
        panel.node.setSiblingIndex(parent.children.length - 1);
        panel.show();
        this._loadGeo(panel);
        this._applyMarks();
        return panel;
    }

    setMarks(marks: readonly HallMapOwnerMark[]): void {
        this._marks = marks;
        this._applyMarks();
    }

    /** 網址帶 worldMapDemo=1 時自動開啟並試播三種動畫。 */
    runDemoIfFlagged(): void {
        if (!WorldMapEntry.demoFlagged()) return;
        const panel = this.open();
        if (!panel) return;
        const kinds: AnimKind[] = ['army', 'duel', 'flag'];
        setTimeout(() => kinds.forEach((k) => panel.play(makeSampleJob(k))), 1200);
    }

    static demoFlagged(): boolean {
        try {
            const search = (globalThis as { location?: { search?: string } }).location?.search ?? '';
            return /[?&]worldMapDemo=1(&|$)/.test(search);
        } catch {
            return false;
        }
    }

    private _applyMarks(): void {
        if (!this._panel) return;
        const provinceColors: Record<string, string> = {};
        for (const m of this._marks) provinceColors[m.provinceId] = m.color;
        this._panel.setOwnership({ provinceColors });
    }

    private _loadGeo(panel: WorldMapPanel): void {
        if (this._geoRequested) return;
        this._geoRequested = true;
        resources.load('data/world-geo.v1', JsonAsset, (err, asset) => {
            if (err || !asset) {
                this._geoRequested = false;
                return;
            }
            try {
                const geo = createWorldGeo(asset.json) as unknown as WorldGeo;
                panel.setGeo(geo);
                const cityOwners: Record<string, { colorHex: string }> = {};
                const byProv = new Map(this._marks.map((m) => [m.provinceId, m.color]));
                for (const c of geo.cities) {
                    const color = byProv.get(c.province);
                    if (color) cityOwners[c.id] = { colorHex: color };
                }
                panel.setOwnership({ cityOwners });
            } catch {
                this._geoRequested = false;
            }
        });
    }
}
