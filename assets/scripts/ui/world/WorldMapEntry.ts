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
import type { SeasonShowLayer, SeasonShowStartOptions } from './SeasonShowLayer';
import type { ShowScriptInput } from '../../core/world/SeasonShowStage';
import { nationName } from './anim/WorldMapNationNames';
import { parseCityOwnerOverrides, resolveCityOwners } from './anim/WorldMapCityOwners';
import { makeSampleJob } from './anim/WorldMapQaHook';
import type { AnimKind, WorldGeo } from './anim/WorldMapContracts';

export class WorldMapEntry {
    private _panel: WorldMapPanel | null = null;
    private _geoRequested = false;
    private _marks: readonly HallMapOwnerMark[] = [];
    private _geo: WorldGeo | null = null;
    /** 勢力色（大寫 #RRGGBB）→ 勢力 id；來自 hall-map-events.json 的 nationColors */
    private readonly _nationByColor = new Map<string, string>();
    private _nationsRequested = false;
    /** 飛地城 id → 勢力 id（world-city-owner.v1.json） */
    private _cityOverrides: Record<string, string> = {};
    private _cityOwnersRequested = false;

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
        this._loadNations();
        this._loadCityOwners();
        this._applyMarks();
        return panel;
    }

    /** 季末天下演出入口：開大地圖並演出（ShowScriptInput 由結算端組好；開發驗收用 ?seasonShowDemo=1，見 SeasonShowEntry）。 */
    openSeasonShow(
        input: ShowScriptInput,
        extra: Pick<SeasonShowStartOptions, 'seasonLabel' | 'onFinish' | 'onAction'>,
    ): SeasonShowLayer | null {
        const panel = this.open();
        return panel ? panel.openSeasonShow(input, extra) : null;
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
        // 州色 → 持有勢力 id（州歸屬來自大廳勢力圖），再疊上逐城飛地（world-city-owner.v1.json）
        const provinceNation: Record<string, string> = {};
        const rawProvinceColors: Record<string, string> = {};
        for (const m of this._marks) {
            rawProvinceColors[m.provinceId] = m.color;
            const nation = this._nationByColor.get(m.color.toUpperCase());
            if (nation) provinceNation[m.provinceId] = nation;
        }
        const nationColors: Record<string, string> = {};
        for (const [hex, id] of this._nationByColor) nationColors[id] = hex;
        const cityOwners: Record<string, { colorHex: string; name?: string }> = {};
        let provinceColors = rawProvinceColors;
        if (this._geo) {
            const r = resolveCityOwners(this._geo.cities, provinceNation, nationColors, this._cityOverrides);
            provinceColors = { ...rawProvinceColors, ...r.provinceColors };
            for (const c of this._geo.cities) {
                const nation = r.cityNation[c.id];
                if (nation) {
                    cityOwners[c.id] = { colorHex: nationColors[nation], name: nationName(nation) };
                } else if (rawProvinceColors[c.province]) {
                    // 州色查不到勢力（色表尚未載入或自訂色）：維持舊做法，城跟州色
                    cityOwners[c.id] = { colorHex: rawProvinceColors[c.province] };
                }
            }
        }
        this._panel.setOwnership({ provinceColors, cityOwners });
    }

    /** 讀逐城飛地表；失敗就當沒有飛地（城全跟州）。 */
    private _loadCityOwners(): void {
        if (this._cityOwnersRequested) return;
        this._cityOwnersRequested = true;
        resources.load('data/world-city-owner.v1', JsonAsset, (err, asset) => {
            if (err || !asset) return;
            this._cityOverrides = parseCityOwnerOverrides(asset.json);
            this._applyMarks();
        });
    }

    /** 讀勢力色表（州色 → 勢力 id），讓資訊卡顯示勢力名而不是「有主」。 */
    private _loadNations(): void {
        if (this._nationsRequested) return;
        this._nationsRequested = true;
        resources.load('data/hall-map/hall-map-events', JsonAsset, (err, asset) => {
            if (err || !asset) {
                this._nationsRequested = false;
                return;
            }
            const colors = (asset.json as { nationColors?: Record<string, string> } | null)?.nationColors ?? {};
            for (const [id, hex] of Object.entries(colors)) this._nationByColor.set(hex.toUpperCase(), id);
            this._applyMarks();
        });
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
                this._geo = geo;
                panel.setGeo(geo);
                panel.setFrontier((asset.json as { frontier?: unknown } | null)?.frontier, geo);
                this._applyMarks();
            } catch {
                this._geoRequested = false;
            }
        });
    }
}
