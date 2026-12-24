// @spec-source → docs/遊戲規格文件/系統規格書/直屏橫屏切換與區域版面規格書.md (§5 區域資料檔)
// 純函式模組：不 import 'cc'，可直接單元測試。
import type { SafeInsets } from '../../shared/cutin/cutinSupport';

export type Orientation = 'landscape' | 'portrait';

/** 一個區域的錨點／尺寸宣告；像素與百分比同軸可並存（百分比先換算再相加） */
export interface RegionSpec {
    left?: number; right?: number; top?: number; bottom?: number;
    leftPct?: number; rightPct?: number; topPct?: number; bottomPct?: number;
    width?: number; height?: number; widthPct?: number; heightPct?: number;
    /** 置中偏移（沒給左右邊距時才生效） */
    hCenter?: number; vCenter?: number;
    /** true＝邊距另外加上安全區內縮 */
    safeArea?: boolean;
    /** 預設 true */
    visible?: boolean;
    scroll?: 'v' | 'h';
}

export interface RegionOrientationSet {
    designWidth: number;
    designHeight: number;
    regions: Record<string, RegionSpec>;
}

export interface RegionFile {
    id: string;
    version: number;
    orientations: Partial<Record<Orientation, RegionOrientationSet>>;
}

/** 解析結果：以畫面中心為原點、y 向上（對齊 Cocos 節點座標） */
export interface RegionRect {
    x: number; y: number; width: number; height: number;
    visible: boolean;
    scroll?: 'v' | 'h';
}

const NO_INSETS: SafeInsets = { left: 0, right: 0, top: 0, bottom: 0 };

function axis(
    total: number, near: number | undefined, nearPct: number | undefined, far: number | undefined, farPct: number | undefined,
    size: number | undefined, sizePct: number | undefined, center: number | undefined,
    nearInset: number, farInset: number,
): { start: number; size: number } {
    const hasNear = near !== undefined || nearPct !== undefined;
    const hasFar = far !== undefined || farPct !== undefined;
    const n = hasNear ? (near ?? 0) + (nearPct ?? 0) * total + nearInset : 0;
    const f = hasFar ? (far ?? 0) + (farPct ?? 0) * total + farInset : 0;
    const hasSize = size !== undefined || sizePct !== undefined;
    let s = hasSize ? (size ?? 0) + (sizePct ?? 0) * total : total - n - f;
    if (s < 0) s = 0;
    let start: number;
    if (hasNear) start = n;
    else if (hasFar) start = total - f - s;
    else start = (total - s) / 2 + (center ?? 0);
    return { start, size: s };
}

/** 把一個區域宣告換算成矩形（設計單位，中心原點、y 向上） */
export function resolveRegionRect(spec: RegionSpec, designWidth: number, designHeight: number, insets: SafeInsets = NO_INSETS): RegionRect {
    const safe = spec.safeArea === true;
    const h = axis(designWidth, spec.left, spec.leftPct, spec.right, spec.rightPct, spec.width, spec.widthPct, spec.hCenter,
        safe ? insets.left : 0, safe ? insets.right : 0);
    // 垂直軸以「從上往下」計算，再翻成 y 向上
    const v = axis(designHeight, spec.top, spec.topPct, spec.bottom, spec.bottomPct, spec.height, spec.heightPct,
        spec.vCenter === undefined ? undefined : -spec.vCenter, safe ? insets.top : 0, safe ? insets.bottom : 0);
    return {
        x: h.start + h.size / 2 - designWidth / 2,
        y: designHeight / 2 - (v.start + v.size / 2),
        width: h.size,
        height: v.size,
        visible: spec.visible !== false,
        scroll: spec.scroll,
    };
}

/** 取得某方向的設計尺寸與全部區域矩形；該方向沒有資料時回傳 null */
export function resolveRegions(
    file: RegionFile, orientation: Orientation, insets: SafeInsets = NO_INSETS,
): { designWidth: number; designHeight: number; rects: Record<string, RegionRect> } | null {
    const set = file.orientations?.[orientation];
    if (!set) return null;
    const rects: Record<string, RegionRect> = {};
    for (const id of Object.keys(set.regions ?? {})) {
        rects[id] = resolveRegionRect(set.regions[id], set.designWidth, set.designHeight, insets);
    }
    return { designWidth: set.designWidth, designHeight: set.designHeight, rects };
}

const NUM_KEYS: ReadonlyArray<keyof RegionSpec> = [
    'left', 'right', 'top', 'bottom', 'leftPct', 'rightPct', 'topPct', 'bottomPct',
    'width', 'height', 'widthPct', 'heightPct', 'hCenter', 'vCenter',
];

/** 區域檔驗證：回傳錯誤字串陣列（空＝合格）。兩個方向的 region id 必須一致；每個區域兩軸都要可決定 */
export function validateRegionFile(file: unknown): string[] {
    const errors: string[] = [];
    const f = file as RegionFile | null;
    if (!f || typeof f !== 'object') return ['region file is not an object'];
    if (typeof f.id !== 'string' || !f.id) errors.push('id missing');
    if (typeof f.version !== 'number') errors.push('version missing');
    const sets = (['landscape', 'portrait'] as const)
        .filter((o) => f.orientations?.[o] !== undefined)
        .map((o) => ({ o, set: f.orientations[o]! }));
    if (sets.length === 0) errors.push('no orientation defined');
    for (const { o, set } of sets) {
        if (!(set.designWidth > 0) || !(set.designHeight > 0)) errors.push(`${o}: designWidth/designHeight must be > 0`);
        for (const [rid, spec] of Object.entries(set.regions ?? {})) {
            for (const k of NUM_KEYS) {
                const v = spec[k];
                if (v !== undefined && !(typeof v === 'number' && Number.isFinite(v))) errors.push(`${o}.${rid}.${k} must be a finite number`);
            }
            const hDet = spec.width !== undefined || spec.widthPct !== undefined
                || ((spec.left !== undefined || spec.leftPct !== undefined) && (spec.right !== undefined || spec.rightPct !== undefined));
            const vDet = spec.height !== undefined || spec.heightPct !== undefined
                || ((spec.top !== undefined || spec.topPct !== undefined) && (spec.bottom !== undefined || spec.bottomPct !== undefined));
            if (!hDet) errors.push(`${o}.${rid}: horizontal size undetermined (give width/widthPct or both left and right)`);
            if (!vDet) errors.push(`${o}.${rid}: vertical size undetermined (give height/heightPct or both top and bottom)`);
        }
    }
    if (sets.length === 2) {
        const a = new Set(Object.keys(sets[0].set.regions ?? {}));
        const b = new Set(Object.keys(sets[1].set.regions ?? {}));
        for (const id of a) if (!b.has(id)) errors.push(`region "${id}" exists in ${sets[0].o} but not in ${sets[1].o}`);
        for (const id of b) if (!a.has(id)) errors.push(`region "${id}" exists in ${sets[1].o} but not in ${sets[0].o}`);
    }
    return errors;
}

/** 依方向挑 Layout ID：直屏且 screen 宣告了 layoutPortrait 才用變體，否則一律用 layout（橫屏版） */
export function pickLayoutId(screen: { layout: string; layoutPortrait?: string }, orientation: Orientation): string {
    return orientation === 'portrait' && screen.layoutPortrait ? screen.layoutPortrait : screen.layout;
}

/** 這個方向要套的節點改版表；橫屏或畫面沒宣告時回 null（版面原封不動） */
export function pickNodeOverrides<T>(screen: { portraitOverrides?: T }, orientation: Orientation): T | null {
    return orientation === 'portrait' && screen.portraitOverrides ? screen.portraitOverrides : null;
}

interface OverridableNode { name: string; children?: OverridableNode[] }

/**
 * 把改版表套到一棵版面樹，回傳新的樹（原樹有快取，不可改）。鍵可用逗號列多個節點名；值為 null 的欄位會被拿掉。
 * 只換節點自己的欄位，name 與 children 不給換，程式依節點名找按鈕與文字的地方才不會失效。
 */
export function applyNodeOverrides<T extends OverridableNode>(root: T, overrides: Readonly<Record<string, Readonly<Record<string, unknown>>>>): T {
    const byName = new Map<string, Record<string, unknown>>();
    for (const keys of Object.keys(overrides)) {
        for (const name of keys.split(',')) byName.set(name.trim(), { ...byName.get(name.trim()), ...overrides[keys] });
    }
    const visit = (node: OverridableNode): OverridableNode => {
        const out = { ...node } as OverridableNode & Record<string, unknown>;
        const patch = byName.get(node.name);
        for (const key of Object.keys(patch ?? {})) {
            if (key === 'name' || key === 'children') continue;
            if (patch![key] === null) delete out[key];
            else out[key] = patch![key];
        }
        if (node.children) out.children = node.children.map(visit);
        return out;
    };
    return visit(root) as T;
}

/**
 * 方向改變後是否要以新變體重建畫面：只有「畫面有直屏變體」且「目前掛載的方向與現在方向不同」才需要。
 * 沒有直屏變體的畫面一律沿用既有節點（橫屏版），方向再怎麼變都不重建。
 */
export function needsOrientationRebuild(mounted: Orientation, current: Orientation, hasPortraitVariant: boolean): boolean {
    return hasPortraitVariant && mounted !== current;
}

/**
 * 版面掛好後再核對一次方向：載入途中方向改了（例如上一場景的橫屏鎖在換場後才解開）時，
 * 方向事件還沒訂閱、重複請求又會被略過，只能在這裡補掛，否則直拿手機會停在橫式版面。
 */
export async function remountIfOrientationMoved(
    mounted: Orientation, hasPortraitVariant: boolean, current: () => Orientation, remount: () => Promise<void>,
): Promise<void> {
    if (needsOrientationRebuild(mounted, current(), hasPortraitVariant)) await remount();
}
