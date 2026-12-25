/**
 * MaterialPlateLogic — swappable material skins (white porcelain, gold titanium...) for plates and buttons.
 * Pure logic: material scope lookup and sprite layout. The screen that opens decides its material.
 */
export type MaterialKind = 'main' | 'sub' | 'square' | 'capsule' | 'plate';
export type MaterialState = 'normal' | 'pressed' | 'disabled';

export interface MaterialInk { color: string; shadow: string; shadowY: number; }

/** Atlas region of one kind. border = [left, right]; pad = shadow margin [left, top, right, bottom]; texture px. */
export interface MaterialRegion {
    border: [number, number];
    pad: [number, number, number, number];
    states: Record<MaterialState, [number, number, number, number]>;
}

/** A material is either an atlas (regions) or a mapping onto premium-kit slots. */
export interface MaterialSpec {
    atlas?: string;
    regions?: Record<MaterialKind, MaterialRegion>;
    slots?: Record<MaterialKind, string>;
    inks: Record<MaterialKind, MaterialInk>;
    disabledInk: MaterialInk;
}

export type MaterialTable = Record<string, MaterialSpec>;

export interface MaterialScopeNode { parent: MaterialScopeNode | null; }

const scopes = new WeakMap<object, string>();

/** A screen calls this on its root; every plate below picks that material up. */
export function setMaterialScope(root: object, material: string): void {
    scopes.set(root, material);
}

export function resolveMaterialScope(node: MaterialScopeNode | null): string | null {
    for (let current = node; current; current = current.parent) {
        const material = scopes.get(current);
        if (material) return material;
    }
    return null;
}

export function materialInk(spec: MaterialSpec, kind: MaterialKind, state: MaterialState): MaterialInk {
    return state === 'disabled' ? spec.disabledInk : spec.inks[kind];
}

export interface MaterialSpriteLayout {
    /** Uniform node scale of the sprite. */
    scale: number;
    /** Unscaled sprite size. */
    width: number;
    height: number;
    /** Offset of the sprite centre from the plate centre, design units. */
    x: number;
    y: number;
}

/** Scales the art by height and stretches only the middle; narrow plates shrink uniformly instead. */
export function layoutMaterialSprite(region: MaterialRegion, width: number, height: number): MaterialSpriteLayout {
    const [, , regionWidth, regionHeight] = region.states.normal;
    const [left, top, right, bottom] = region.pad;
    const contentHeight = regionHeight - top - bottom;
    const minContent = Math.min(regionWidth - left - right, Math.max(1, region.border[0] + region.border[1] - left - right));
    const scale = Math.min(height / contentHeight, width / minContent);
    return {
        scale,
        width: width / scale + left + right,
        height: height / scale + top + bottom,
        x: (right - left) / 2 * scale,
        y: (top - bottom) / 2 * scale,
    };
}
