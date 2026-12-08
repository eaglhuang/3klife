/**
 * BattleTouchEnlarge — 戰場操作介面小螢幕放大純邏輯測試（PROG-2-10634）
 */
import { TestSuite, assert } from './TestRunner';
import {
    BATTLE_TOUCH_TARGET_PX,
    DEFAULT_BATTLE_TOUCH_ENLARGE,
    computeTouchEnlargeScale,
    groupsFor,
    hitAreasFor,
    liftsFor,
    isTouchEnlargeActive,
    compactLogLayout,
    topRightSlotDesign,
    topRightSlotsFor,
    resourceInfoHitSide,
    parseBattleTouchEnlargeConfig,
    touchHitLocalRect,
} from '../assets/scripts/core/systems/BattleTouchEnlarge';
import { designToScreenScale } from '../assets/scripts/ui/core/TouchTargetMin';
import dataJson from '../assets/resources/data/battle-touch-enlarge.json';
import { computeBattleLogHeights } from '../assets/scripts/shared/BattleLogExpand';
import actionLayoutJson from '../assets/resources/ui-spec/layouts/action-command-main.json';


interface LayoutNodeLike {
    name?: string;
    width?: number;
    height?: number;
    widget?: Record<string, number | string>;
    children?: LayoutNodeLike[];
}

interface CssRect { x: number; y: number; w: number; h: number }

/** 在版面 JSON 任意層級以名稱深度優先尋找（layout 檔的包裝層級不固定） */
function findLayoutNode(node: unknown, name: string): LayoutNodeLike | null {
    if (!node || typeof node !== 'object') return null;
    if (!Array.isArray(node) && (node as LayoutNodeLike).name === name) return node as LayoutNodeLike;
    for (const value of Object.values(node as Record<string, unknown>)) {
        const hit = findLayoutNode(value, name);
        if (hit) return hit;
    }
    return null;
}

/** 控制項在父節點內的設計座標（左上為原點）；只支援 left/right、top/bottom 數值錨定 */
function designRectOf(node: LayoutNodeLike, parentW: number, parentH: number): CssRect | null {
    const w = node.width ?? 0;
    const h = node.height ?? 0;
    const wd = node.widget ?? {};
    const x = typeof wd.left === 'number' ? wd.left : typeof wd.right === 'number' ? parentW - wd.right - w : null;
    const y = typeof wd.top === 'number' ? wd.top : typeof wd.bottom === 'number' ? parentH - wd.bottom - h : null;
    if (x === null || y === null) return null;
    return { x, y, w, h };
}

/** 熱區 = 視覺框依 ext（CSS px，top 往上、bottom 往下）向外延伸；k 為設計→CSS px 倍率（含群組縮放） */
function hitRectCss(visual: CssRect, ext: { left: number; right: number; top: number; bottom: number }, k: number): CssRect {
    return {
        x: visual.x * k - ext.left,
        y: visual.y * k - ext.top,
        w: visual.w * k + ext.left + ext.right,
        h: visual.h * k + ext.top + ext.bottom,
    };
}

function rectsOverlap(a: CssRect, b: CssRect): boolean {
    const ow = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
    const oh = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    return ow > 1e-6 && oh > 1e-6;
}

/** 取某 composite 的視覺框（CSS px）與熱區（CSS px）；UltimateBtn 等無熱區的控制項也列入視覺障礙 */
function layoutGeometry(
    layoutJson: unknown,
    rootName: string,
    k: number,
    cfg: ReturnType<typeof parseBattleTouchEnlargeConfig>,
    owner: string,
): { visuals: Record<string, CssRect>; hits: Record<string, CssRect> } {
    const root = findLayoutNode(layoutJson, rootName);
    if (!root) throw new Error('layout root missing: ' + rootName);
    const visuals: Record<string, CssRect> = {};
    for (const child of root.children ?? []) {
        if (!child.name) continue;
        const rect = designRectOf(child, root.width ?? 0, root.height ?? 0);
        if (rect && (rect.w > 0 && rect.h > 0)) visuals[child.name] = { x: rect.x * k, y: rect.y * k, w: rect.w * k, h: rect.h * k };
    }
    for (const lift of liftsFor(cfg, owner)) {
        if (!visuals[lift.node]) continue;
        visuals[lift.node].y -= lift.dy * k;
        visuals[lift.node].x -= lift.dx * k;
    }
    const hits: Record<string, CssRect> = {};
    for (const area of hitAreasFor(cfg, owner)) {
        const visual = visuals[area.node];
        if (visual) hits[area.node] = hitRectCss(visual, area.ext, 1);
    }
    return { visuals, hits };
}

export function createBattleTouchEnlargeSuite(): TestSuite {
    const suite = new TestSuite('BattleTouchEnlarge (戰場操作介面小螢幕放大，PROG-2-10634)');

    suite.test('812x375 倍率約 0.347，啟用；1920x1080 倍率 1，不啟用（1920 不變）', () => {
        const cfg = parseBattleTouchEnlargeConfig(dataJson);
        const s812 = designToScreenScale(812, 375, 1920, 1080, false);
        assert.equals(0.35, Number(s812.toFixed(2)));
        assert.equals(true, isTouchEnlargeActive(s812, cfg));
        assert.equals(false, isTouchEnlargeActive(1, cfg));
        assert.equals(false, isTouchEnlargeActive(0.75, cfg));
        assert.equals(false, isTouchEnlargeActive(0, cfg));
    });

    suite.test('大螢幕不放大：倍率 1 回傳 1', () => {
        const cfg = parseBattleTouchEnlargeConfig(dataJson);
        assert.equals(1, computeTouchEnlargeScale(1, 72, cfg, 1.9));
    });

    suite.test('812x375 行動群最小邊 72 設計px：倍率拉到 48 CSS px 所需，但受 maxScale 限制', () => {
        const cfg = parseBattleTouchEnlargeConfig(dataJson);
        const s = designToScreenScale(812, 375, 1920, 1080, false);
        const wanted = BATTLE_TOUCH_TARGET_PX / (s * 72);
        // 理想倍率約 1.92，但資料檔上限較低，應取上限
        const g = groupsFor(cfg, 'ActionCommandComposite')[0];
        assert.equals(true, wanted > g.maxScale);
        assert.equals(g.maxScale, computeTouchEnlargeScale(s, 72, cfg, g.maxScale));
    });

    suite.test('上限夠大時，放大後最小邊的畫面 px 達到目標下限', () => {
        const cfg = parseBattleTouchEnlargeConfig(dataJson);
        const s = designToScreenScale(812, 375, 1920, 1080, false);
        const k = computeTouchEnlargeScale(s, 72, cfg, 5);
        assert.equals(true, 72 * k * s >= BATTLE_TOUCH_TARGET_PX - 1e-9);
        assert.equals(true, Math.abs(72 * k * s - BATTLE_TOUCH_TARGET_PX) < 1e-9);
    });

    suite.test('已達下限的群組不放大（倍率不小於 1）', () => {
        const cfg = parseBattleTouchEnlargeConfig(dataJson);
        const s = designToScreenScale(812, 375, 1920, 1080, false);
        // 設計 200px 高 → 畫面 69px，已超過 48，回傳 1
        assert.equals(1, computeTouchEnlargeScale(s, 200, cfg, 3));
    });

    suite.test('資料不足（最小邊 0）不放大', () => {
        const cfg = parseBattleTouchEnlargeConfig(dataJson);
        assert.equals(1, computeTouchEnlargeScale(0.35, 0, cfg, 3));
    });

    suite.test('資料檔缺漏或壞掉：逐欄退回預設，不丟例外', () => {
        const cfg = parseBattleTouchEnlargeConfig({ activeBelowScale: 'x', targetMinPx: -3, groups: { A: [{ node: '' }, 7] } });
        assert.equals(DEFAULT_BATTLE_TOUCH_ENLARGE.activeBelowScale, cfg.activeBelowScale);
        assert.equals(1, cfg.targetMinPx);
        assert.equals(undefined, cfg.groups.A);
        assert.equals(undefined, parseBattleTouchEnlargeConfig(null).groups.X);
    });

    suite.test('資料檔的群組都指定錨點與 minChildren', () => {
        const cfg = parseBattleTouchEnlargeConfig(dataJson);
        const all = groupsFor(cfg, 'ActionCommandComposite');
        assert.equals(true, all.length >= 1);
        for (const g of all) {
            assert.equals(true, g.minChildren.length >= 1);
            assert.equals(true, g.anchor[0] >= 0 && g.anchor[0] <= 1 && g.anchor[1] >= 0 && g.anchor[1] <= 1);
        }
    });

    suite.test('判定區：延伸 0 時等於視覺框（錨點 0.5，中心在原點）', () => {
        const r = touchHitLocalRect(76, 72, 0.5, 0.5, { left: 0, right: 0, top: 0, bottom: 0 }, 0.347, 1);
        assert.equals(0, Number(r.x.toFixed(6)));
        assert.equals(0, Number(r.y.toFixed(6)));
        assert.equals(76, Number(r.w.toFixed(6)));
        assert.equals(72, Number(r.h.toFixed(6)));
    });

    suite.test('判定區：延伸以 CSS px 計，換回本地單位後畫面上正確增加', () => {
        const s = 0.347;
        const ext = { left: 21, right: 0, top: 2, bottom: 21 };
        const r = touchHitLocalRect(76, 72, 0.5, 0.5, ext, s, 1.04);
        // 畫面寬 = 本地寬 × 世界縮放 × 螢幕倍率 應為 視覺寬 + 左右延伸
        const cssW = r.w * s * 1.04;
        const cssH = r.h * s * 1.04;
        assert.equals(true, Math.abs(cssW - (76 * s * 1.04 + 21)) < 1e-6);
        assert.equals(true, Math.abs(cssH - (72 * s * 1.04 + 23)) < 1e-6);
    });

    suite.test('判定區資料：ActionCommandComposite 有列表、戰報控制列改走右上版面，延伸皆非負', () => {
        const cfg = parseBattleTouchEnlargeConfig(dataJson);
        const log = hitAreasFor(cfg, 'BattleLogComposite');
        const act = hitAreasFor(cfg, 'ActionCommandComposite');
        assert.equals(0, log.length);
        assert.equals(true, act.some(a => a.node === 'DuelBtn'));
        for (const a of [...log, ...act]) {
            assert.equals(true, a.ext.left >= 0 && a.ext.right >= 0 && a.ext.top >= 0 && a.ext.bottom >= 0);
        }
    });

    suite.test('判定區資料壞掉時逐欄退回空列表，不丟例外', () => {
        const cfg = parseBattleTouchEnlargeConfig({ hitAreas: { X: [{ node: '' }, { node: 'A', ext: { left: -5 } }] } });
        assert.equals(1, hitAreasFor(cfg, 'X').length);
        assert.equals(0, hitAreasFor(cfg, 'X')[0].ext.left);
        assert.equals(0, hitAreasFor(cfg, 'Nope').length);
    });

    suite.test('目標下限為 44（常數與資料檔一致）', () => {
        const cfg = parseBattleTouchEnlargeConfig(dataJson);
        assert.equals(44, BATTLE_TOUCH_TARGET_PX);
        assert.equals(44, cfg.targetMinPx);
    });

    suite.test('熱區幾何：同群熱區互不重疊，且不蓋住同群其他按鈕的外觀（含奧義圓盤）', () => {
        const cfg = parseBattleTouchEnlargeConfig(dataJson);
        const s = designToScreenScale(812, 375, 1920, 1080, false);
        const action = layoutGeometry(actionLayoutJson, 'ActionCommandRoot', s * 1.04, cfg, 'ActionCommandComposite');
        for (const geo of [action]) {
            const names = Object.keys(geo.hits);
            assert.equals(true, names.length >= 3);
            for (let i = 0; i < names.length; i++) {
                for (let j = i + 1; j < names.length; j++) {
                    assert.equals(false, rectsOverlap(geo.hits[names[i]], geo.hits[names[j]]));
                }
                for (const [visualName, visual] of Object.entries(geo.visuals)) {
                    if (visualName === names[i]) continue;
                    assert.equals(false, rectsOverlap(geo.hits[names[i]], visual));
                }
            }
        }
    });

    suite.test('812x375 觸控寬高 ≥48：指令座四鈕（PROG-2-11098）', () => {
        const cfg = parseBattleTouchEnlargeConfig(dataJson);
        const s = designToScreenScale(812, 375, 1920, 1080, false);
        const action = layoutGeometry(actionLayoutJson, 'ActionCommandRoot', s * 1.04, cfg, 'ActionCommandComposite');
        for (const [name, hit] of Object.entries(action.hits)) assert.isTrue(hit.w >= 48 && hit.h >= 48, `${name} ${hit.w}x${hit.h}`);
        // 判定區右緣不超出指令座右緣外的畫面邊距（root 右邊距 12 設計px）
        const rootRight = (360 + 12) * s * 1.04;
        for (const [name, hit] of Object.entries(action.hits)) assert.isTrue(hit.x + hit.w <= rootRight + 1e-6, name);
        assert.equals(4, Object.keys(action.hits).length);
    });

    suite.test('右上兩排版面：七顆鈕寬高 ≥48、互不重疊、不超出 812x375，戰報面板排在其下', () => {
        const cfg = parseBattleTouchEnlargeConfig(dataJson);
        const s = designToScreenScale(812, 375, 1920, 1080, false);
        const grid = cfg.topRight!;
        const slots = [...topRightSlotsFor(cfg, 'BattleLogComposite'), ...topRightSlotsFor(cfg, 'BattleHUDComposite')];
        assert.equals(7, slots.length);
        const rects = slots.map(slot => {
            const d = topRightSlotDesign(grid, slot, s);
            return { x: 812 - (d.fromRight + d.size / 2) * s, y: (d.fromTop - d.size / 2) * s, w: d.size * s, h: d.size * s };
        });
        for (let i = 0; i < rects.length; i++) {
            const r = rects[i];
            assert.isTrue(r.w >= 48 && r.h >= 48, `${slots[i].node} ${r.w}x${r.h}`);
            assert.isTrue(r.x >= 0 && r.y >= 0 && r.x + r.w <= 812 && r.y + r.h <= 375, slots[i].node);
            for (let j = i + 1; j < rects.length; j++) assert.isFalse(rectsOverlap(r, rects[j]), `${slots[i].node}/${slots[j].node}`);
        }
        const panel = compactLogLayout(grid, s);
        assert.isTrue(panel.top * s >= Math.max(...rects.map(r => r.y + r.h)));
        assert.isTrue(panel.header * s >= 48 && panel.expandWidth * s >= 48);
        assert.isTrue(panel.maxBottomRatio > panel.top * s / 375);
    });

    suite.test('右上版面資料缺漏時不啟用；戰報面板高度受小螢幕底緣上限限制', () => {
        assert.equals(null, parseBattleTouchEnlargeConfig({ topRight: { cellPx: 0 } }).topRight);
        assert.equals(0, topRightSlotsFor(parseBattleTouchEnlargeConfig({}), 'BattleLogComposite').length);
        const h = computeBattleLogHeights(312, 140, 1080, true, 0, { topRatio: 0.4, maxBottomRatio: 0.74 });
        assert.isTrue(h.panel <= Math.round(1080 * 0.34));
    });

    suite.test('指令座上排上移後，智謀條上移量足以讓開（1920 不啟用）', () => {
        const cfg = parseBattleTouchEnlargeConfig(dataJson);
        const lift = liftsFor(cfg, 'ActionCommandComposite')[0].dy;
        const wisdom = liftsFor(cfg, 'StrategistHudComposite')[0].dy;
        const commandTop = 20 + (156 + lift) * groupsFor(cfg, 'ActionCommandComposite')[0].maxScale;
        assert.isTrue(184 + wisdom >= commandTop);
        assert.isFalse(isTouchEnlargeActive(1, cfg));
        assert.equals(0, liftsFor(parseBattleTouchEnlargeConfig({ lifts: { X: [{ node: '' }] } }), 'X').length);
    });

    suite.test('資源條 Info：812x375 放大到 48 CSS px（138 設計px），1920x1080 維持 44', () => {
        const s812 = designToScreenScale(812, 375, 1920, 1080, false);
        const side = resourceInfoHitSide(s812, 44);
        assert.isTrue(Math.abs(side * s812 - 48) < 0.01);
        assert.equals(44, resourceInfoHitSide(1, 44));
        assert.equals(44, resourceInfoHitSide(0, 44));
    });

    return suite;
}
