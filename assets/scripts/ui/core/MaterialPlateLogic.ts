/**
 * MaterialPlateLogic — swappable material skins (white porcelain, gold titanium...) for plates and buttons.
 * Pure logic: material scope lookup and sprite layout. The screen that opens decides its material.
 */
export type MaterialKind = 'main' | 'sub' | 'square' | 'capsule' | 'plate' | 'panel';
/**
 * Plates drawn by code instead of art. info: read-only board, translucent with a thin gold line, must not
 * look tappable; bubble: speech; bare: a button that sits on a shared plate (only a press tint).
 */
export type MaterialBoardKind = 'info' | 'bubble' | 'bare';
export type MaterialState = 'normal' | 'pressed' | 'disabled';

export interface MaterialInk { color: string; shadow: string; shadowY: number; }

/** Atlas region of one kind. border = [left, right]; pad = shadow margin [left, top, right, bottom]; texture px. */
export interface MaterialRegion {
    border: [number, number];
    /** [top, bottom] for nine-slice panels; without it the art stretches only horizontally. */
    borderV?: [number, number];
    /** Atlas of this region when it is not the material atlas. */
    atlas?: string;
    pad: [number, number, number, number];
    states: Record<MaterialState, [number, number, number, number]>;
}

/** A material is either an atlas (regions) or a mapping onto premium-kit slots. */
export interface MaterialSpec {
    atlas?: string;
    /** A region wins over a slot of the same kind. */
    regions?: Partial<Record<MaterialKind, MaterialRegion>>;
    slots?: Partial<Record<MaterialKind, string>>;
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

export function isBoardKind(kind: MaterialKind | MaterialBoardKind): kind is MaterialBoardKind {
    return kind === 'info' || kind === 'bubble' || kind === 'bare';
}

export type BoardRgba = readonly [number, number, number, number];
export interface MaterialBoardSkin { fill: BoardRgba | null; line: BoardRgba | null; /** css px */ radius: number; }

const CREAM = [244, 238, 228] as const;
const NAVY = [18, 34, 60] as const;

/** Lobby look picked by the user on 12/26 ("pale white"): info boards about 78% opaque, speech 83%. */
export function materialBoardSkin(material: string, kind: MaterialBoardKind, state: MaterialState): MaterialBoardSkin {
    const titan = material === 'titan';
    if (kind === 'bare') {
        const tint: BoardRgba = titan ? [255, 241, 200, 40] : [23, 68, 90, 40];
        return { fill: state === 'pressed' ? tint : null, line: null, radius: 10 };
    }
    const [r, g, b] = titan ? NAVY : CREAM;
    const line: BoardRgba = titan ? [224, 184, 92, 220] : [201, 163, 90, 220];
    return { fill: [r, g, b, kind === 'bubble' ? 212 : 200], line, radius: kind === 'bubble' ? 12 : 10 };
}

export interface PlateRowItem { x: number; y: number; w: number; h: number; solid: boolean }

/** One plate around all items; dividers (x from the plate centre) sit halfway between two flat neighbours. */
export function plateRowLayout(items: readonly PlateRowItem[], padX: number, padY: number): { x: number; y: number; w: number; h: number; dividers: number[] } | null {
    if (items.length === 0) return null;
    const row = [...items].sort((a, b) => a.x - b.x);
    const left = Math.min(...row.map((i) => i.x - i.w / 2)) - padX;
    const right = Math.max(...row.map((i) => i.x + i.w / 2)) + padX;
    const bottom = Math.min(...row.map((i) => i.y - i.h / 2)) - padY;
    const top = Math.max(...row.map((i) => i.y + i.h / 2)) + padY;
    const x = (left + right) / 2;
    const dividers = row.slice(1).flatMap((next, i) => {
        const prev = row[i];
        return prev.solid || next.solid ? [] : [(prev.x + prev.w / 2 + next.x - next.w / 2) / 2 - x];
    });
    return { x, y: (top + bottom) / 2, w: right - left, h: top - bottom, dividers };
}

export function materialInk(spec: MaterialSpec, kind: MaterialKind, state: MaterialState): MaterialInk {
    return state === 'disabled' ? spec.disabledInk : spec.inks[kind];
}

/** Light words on a mid-tone main plate need a dark rim to read; dark words do not */
export function materialRim(ink: MaterialInk, kind: MaterialKind): string | null {
    const light = [1, 3, 5].every((at) => parseInt(ink.color.slice(at, at + 2), 16) > 200);
    return kind === 'main' && light ? ink.shadow : null;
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

export interface MaterialTreeNode extends MaterialScopeNode {
    active: boolean;
    children: readonly MaterialTreeNode[];
}

/** Material of the screen on top: the last active child (or grandchild) with its own scope, else the container's. */
export function topScreenMaterial(container: MaterialTreeNode | null, skip: object): string | null {
    for (let i = (container?.children.length ?? 0) - 1; i >= 0; i--) {
        const child = container!.children[i];
        if (child === skip || !child.active) continue;
        const own = scopes.get(child) ?? [...child.children].reverse().map((c) => (c.active ? scopes.get(c) : undefined)).find(Boolean);
        if (own) return own;
    }
    return resolveMaterialScope(container);
}

/** Lobby screen hosts that sell or show generals, or belong to battle, wear gold titanium; every other screen keeps the lobby material. */
const TITAN_HOSTS: ReadonlySet<string> = new Set([
    'GachaHost', 'DestinyPoolHost', 'DestinyShopHost', 'ShopMainHost', 'DuplicatePullPopupHost', 'CharacterDs3Host',
    'GeneralVersionGalleryHost', 'MercenaryPanelHost', 'InitialShowcaseHost',
    // 戰鬥類彈窗：出征模式選擇、戰前偵查、戰後俘虜
    'QuickSortieHost', 'ScoutPanelHost', 'PrisonerPopupHost',
]);

export function materialForScreenHost(hostName: string): string {
    return TITAN_HOSTS.has(hostName) ? 'titan' : 'porcelain';
}

/**
 * Scales the art by height and stretches only the middle; narrow plates shrink uniformly instead.
 * Nine-slice regions keep their corners at `unit` design units per texture pixel.
 */
export function layoutMaterialSprite(region: MaterialRegion, width: number, height: number, unit = 1): MaterialSpriteLayout {
    const [, , regionWidth, regionHeight] = region.states.normal;
    const [left, top, right, bottom] = region.pad;
    const contentHeight = regionHeight - top - bottom;
    const minContent = Math.min(regionWidth - left - right, Math.max(1, region.border[0] + region.border[1] - left - right));
    // Nine-slice art keeps its corners at "unit", but shrinks them evenly when the box is smaller than both caps.
    const scale = region.borderV
        ? Math.min(unit, height / Math.max(1, region.borderV[0] + region.borderV[1] - top - bottom), width / minContent)
        : Math.min(height / contentHeight, width / minContent);
    return {
        scale,
        width: width / scale + left + right,
        height: height / scale + top + bottom,
        x: (right - left) / 2 * scale,
        y: (top - bottom) / 2 * scale,
    };
}

/**
 * Which titan plate a battle button wears: gold for the main action and toggled-on buttons,
 * sapphire for the rest. null keeps the drawn plate (red buttons mean enemy or danger).
 */
export function battleButtonArt(variant: string, skin: 'primary' | 'glass' | null, active: boolean): 'main' | 'sub' | null {
    if (active || skin === 'primary') return 'main';
    if (skin === 'glass') return 'sub';
    if (variant === 'gold' || variant === 'jade') return 'main';
    return variant === 'secondary' ? 'sub' : null;
}

export type BattleButtonMaterial = 'titan' | 'porcelain';
export interface BattleButtonLook { material: BattleButtonMaterial; art: 'main' | 'sub'; tint?: string; ink?: string; }

/** 棗紅：白瓷底板染色，光影與厚度和其他按鈕同一套；只給「退出、撤退」這類危險操作 */
export const DANGER_TINT = '#9B2C3E';
export const DANGER_INK = '#FFF3DC';

/** 按鈕穿哪一塊底板；null＝沿用畫出來的底板 */
export function battleButtonLook(variant: string, skin: 'primary' | 'glass' | null, active: boolean, material: BattleButtonMaterial = 'titan'): BattleButtonLook | null {
    if (variant === 'danger') return { material: 'porcelain', art: 'sub', tint: DANGER_TINT, ink: DANGER_INK };
    const art = battleButtonArt(variant, skin, active);
    return art && { material: active ? 'titan' : material, art };
}

/** Sizes of the shared detail window, in design units. */
export const DETAIL_WINDOW = {
    width: 560, minHeight: 360, padding: 44, closeArt: 72, titleHeight: 76,
    /** Title-to-body block below the close button row (kind line and gaps). */
    headGap: 58,
} as const;

/**
 * Vertical layout of the detail window. The gilt corner frets of the panel art reach 19 css px in,
 * so the close button and the text stay `keep` away from the corners and the title is centred between them.
 * The panel follows the body height; `bodyHeight` in the result is smaller than asked when it must be shrunk.
 */
export function detailWindowLayout(wantedBodyHeight: number, hostHeight: number, cssScale: number) {
    const { width, minHeight, padding, closeArt, titleHeight, headGap } = DETAIL_WINDOW;
    const keep = Math.round(Math.min(72, Math.max(24, 20 / Math.max(0.01, cssScale))));
    const head = keep + closeArt + headGap;
    const foot = Math.max(padding, keep + 8);
    const maxHeight = Math.max(minHeight, hostHeight - 120);
    const height = Math.min(maxHeight, Math.max(minHeight, Math.ceil(head + wantedBodyHeight + foot)));
    const top = height / 2;
    const rowY = top - keep - closeArt / 2;
    return {
        keep, height,
        rowY,
        closeX: width / 2 - keep - closeArt / 2,
        titleWidth: Math.min(width - padding * 2, width - (keep + closeArt + 8) * 2),
        titleHeight,
        kindY: top - keep - closeArt - 28,
        bodyTop: top - head,
        bodyHeight: Math.min(wantedBodyHeight, height - head - foot),
    };
}

/**
 * 深色 skin 頁（黑底＋黃字＋紅鈕）換白瓷皮的白名單，只比 screenId 全字相等（issue 5484）。
 * 榮譽牆的 nurture-flow-default 也被其他 screen 共用：那些不在此表，不受影響。
 */
export const PORCELAIN_RESKIN_SCREENS: ReadonlySet<string> = new Set([
    'job-change-screen',
    'spirit-codex-screen',
    'mercenary-panel-screen',
    'oath-hall-screen',
    'relation-graph-screen',
    'wish-altar-screen',
    'honor-wall-panel-screen',
]);

/** 換皮一律明確指定白瓷（傭兵頁的 screen scope 是 titan，不能沿用） */
export const RESKIN_MATERIAL = 'porcelain';

export function isPorcelainReskinScreen(screenId: string): boolean {
    return !!screenId && PORCELAIN_RESKIN_SCREENS.has(screenId);
}

export type ReskinColorRole = 'dark' | 'red' | 'gold';

/** 依畫好的顏色判斷角色：黑底（每通道 ≤ 0x2A）、紅鈕（紅色系）、黃字（secondaryLight 類）；其他回 null */
export function reskinColorRole(c: { r: number; g: number; b: number }): ReskinColorRole | null {
    if (Math.max(c.r, c.g, c.b) <= 0x2a) return 'dark';
    if (c.r >= 0x80 && c.g * 2 <= c.r && c.b * 2 <= c.r) return 'red';
    if (c.r >= 0xd0 && c.g >= 0xb0 && c.b <= 0x90) return 'gold';
    return null;
}

/** 紅鈕依節點名分底板：關閉、取消、返回等次要鈕用 sub，其餘用 main */
export function reskinButtonKind(nodeName: string): 'main' | 'sub' {
    return /close|cancel|back|dismiss|secondary|(^|[-_.])sub($|[-_.])/i.test(nodeName) ? 'sub' : 'main';
}

/** 全螢幕遮罩、背景幕不換白瓷（只留半透明暗幕），依節點名排除（issue 5484） */
export function isReskinBackdropName(nodeName: string): boolean {
    return /backdrop|mask|overlay|scrim|dimmer|shade/i.test(nodeName);
}

/** 黃字（或深字）要換成「最近底板」的字色：按鈕板用該 kind 的 ink，panel 板用 panel ink；不在任何板上（暗幕）回 null＝保留原色 */
export function reskinLabelInk(plateKind: string | null, spec: MaterialSpec): string | null {
    if (!plateKind) return null;
    const kind = plateKind as MaterialKind;
    return materialInk(spec, kind, 'normal').color;
}

/** 重掛節流：白名單頁每累計 0.5 秒觸發一輪（issue 5484） */
export const RESKIN_TICK_SECONDS = 0.5;

/**
 * 每幀呼叫一次：只有白名單 screenId 且節點仍有效才累計；否則歸零、不累計、不觸發。
 * 回傳 true 表示這一幀該跑一輪重掛。
 */
export function reskinTickStep(state: { clock: number }, dt: number, screenId: string | null, alive: boolean): boolean {
    if (!alive || !isPorcelainReskinScreen(screenId ?? '')) {
        state.clock = 0;
        return false;
    }
    state.clock += dt;
    if (state.clock < RESKIN_TICK_SECONDS) return false;
    state.clock = 0;
    return true;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
    const n = parseInt(hex.replace('#', ''), 16);
    return { r: (n >> 16) & 0xff, g: (n >> 8) & 0xff, b: n & 0xff };
}

/** 黃字要不要寫回底板字色：必須是黃字、有字色可用、且與現值不同。相同就不碰節點。 */
export function reskinLabelNeedsInk(current: { r: number; g: number; b: number }, ink: { r: number; g: number; b: number } | null): boolean {
    if (!ink) return false;
    if (reskinColorRole(current) !== 'gold') return false;
    return current.r !== ink.r || current.g !== ink.g || current.b !== ink.b;
}

/** 板上保留可見的子節點：有圖、沒有文字、底色不是黑／紅（頭像等）。其餘非標籤子節點照舊被底板停用（issue 5484：關係圖頭像被藏掉） */
export function reskinKeepChild(child: { hasLabel: boolean; hasImage: boolean; role: ReskinColorRole | null }): boolean {
    return !child.hasLabel && child.hasImage && child.role === null;
}
