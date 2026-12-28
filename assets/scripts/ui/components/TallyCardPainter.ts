// @spec-source → 虎符卡面UI佈局與部隊卡圖備援渲染規格書.md（doc_spec_0355）
/**
 * TallyCardPainter — 虎符卡面的共用畫法：等階框、星級、稀有光暈、兵種徽章、兵種名。
 * 戰場的 TigerTallyComposite 與編制頁的卡組、選卡都用這裡，不要再各畫一套。
 * 節點可重複呼叫；同一個 host 換資料只換內容。
 */
import { Color, Label, Node, Rect, Sprite, SpriteFrame, UITransform } from 'cc';
import { battleTr } from '../../core/managers/BattleTr';
import { services } from '../../core/managers/ServiceLoader';
import type { Lease, ResourceScope } from '../../core/systems/ResourceScope';
import { battleUnitLabel } from '../../battle/shared/BattleLogLabel';
import type { TallyFrameTierTheme } from '../../core/systems/TallyFrameTier';
import { buildTallyCardFaceB, tallyFrameTierOfCard, validateTallyCardTheme, withTallyCardTextFallback, type Rgba, type TallyCardFaceB, type TallyCardFaceSource, type TallyCardTheme } from '../../core/systems/TallyCardStyle';
import { UCUFLogger, LogCategory } from '../../core/utils/UCUFLogger';
import type { TroopType } from '../../shared/CommonEnums';
import type { TallyCardData } from '../../shared/TallyCardContract';
import { currentScreenCssScale } from '../core/ReadableText';
import { fitTallyCardName, TALLY_NAME_MIN_CSS } from '../core/TallyCardNameFit';
import { TroopTypeBadge } from '../shared/TroopTypeBadge';

const TALLY_THEME_PATH = 'ui-spec/tiger-tally-card-theme';
/** 星階共鳴卡的描邊色（淺金） */
const ENHANCED_RING_COLOR: Rgba = [255, 230, 140, 200];
/** 外光暈比卡片每邊多出的寬度（版面單位）：四邊一樣細，不會蓋到隔壁的卡 */
const glowRing = (cardWidth: number): number => Math.max(2, Math.min(4, cardWidth * 0.012));


let themePromise: Promise<TallyCardTheme | null> | null = null;
/** 主題資料只載一次；載入失敗或欄位不全就回 null（呼叫端改用內建預設色，不讓卡面空白），且不快取失敗結果 */
export function loadTallyCardTheme(): Promise<TallyCardTheme | null> {
    if (!themePromise) {
        themePromise = services().resource.loadJson<TallyCardTheme>(TALLY_THEME_PATH).then((raw) => {
            const problems = validateTallyCardTheme(raw);
            if (problems.length > 0) {
                UCUFLogger.warn(LogCategory.UI, `[TallyCardPainter] 主題資料不合格：${problems.join('；')}`);
                themePromise = null;
                return null;
            }
            return raw;
        }).catch(() => { themePromise = null; return null; });
    }
    return themePromise;
}

export function toTallyColor(c: Rgba, brightness = 1, alphaScale = 1): Color {
    return new Color(
        Math.round(c[0] * brightness),
        Math.round(c[1] * brightness),
        Math.round(c[2] * brightness),
        Math.round(c[3] * alphaScale),
    );
}

/** 外光暈：框圖放大一圈墊在後面。紫／金／紅／彩階依主題有常駐光暈；其餘階只有星階共鳴時畫淺金描邊；節點只在需要時才建 */
export function applyTallyGlow(cardNode: Node, name: string, frame: SpriteFrame | null, theme: TallyCardTheme, ft: TallyFrameTierTheme, face: TallyCardFaceB): void {
    const color = ft.glow ?? (face.enhancedGlow ? ENHANCED_RING_COLOR : null);
    let glow = cardNode.getChildByName(name);
    if (!color || !frame) {
        if (glow) glow.active = false;
        return;
    }
    if (!glow) {
        glow = new Node(name);
        glow.layer = cardNode.layer;
        glow.addComponent(UITransform);
        glow.addComponent(Sprite);
        cardNode.addChild(glow);
        glow.setSiblingIndex(0);
    }
    const sprite = glow.getComponent(Sprite)!;
    applyTallySliced(sprite, frame, theme);
    sprite.color = toTallyColor(color, face.brightness);
    const width = cardNode.getComponent(UITransform)?.width || theme.cardWidth;
    fitTallyFrame(cardNode, glow, theme, true, glowRing(width));
    glow.active = true;
}

export async function loadTallyThemeFrame(path: string): Promise<SpriteFrame | null> {
    return services().resource.loadSpriteFrame(path, { preferTextureFallback: true }).catch(() => null);
}

export function applyTallySliced(sprite: Sprite, frame: SpriteFrame, theme: TallyCardTheme): void {
    sprite.spriteFrame = frame;
    sprite.type = Sprite.Type.SLICED;
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    const [left, top, right, bottom] = theme.sliceBorder;
    frame.insetLeft = left;
    frame.insetTop = top;
    frame.insetRight = right;
    frame.insetBottom = bottom;
    sprite.node.active = true;
}

/**
 * 把框圖類節點鋪滿整張卡。scaled=true：節點等比縮放（卡寬 / 設計寬），尺寸補回設計座標，
 * 使九宮格切邊在 224 寬下維持 287 設計稿的比例，ring 是每邊再多出的寬度（光暈用）；scaled=false：不縮放，直接用卡片尺寸（拉絲層用，平鋪格不跟著縮）。
 */
export function fitTallyFrame(cardNode: Node, node: Node, theme: TallyCardTheme, scaled: boolean, ring = 0): void {
    const cardUi = cardNode.getComponent(UITransform);
    const ui = node.getComponent(UITransform);
    if (!cardUi || !ui) return;
    const w = cardUi.width > 0 ? cardUi.width : theme.cardWidth;
    const h = cardUi.height > 0 ? cardUi.height : theme.cardHeight;
    node.setPosition(0, 0, 0);
    if (!scaled) {
        node.setScale(1, 1, 1);
        ui.setContentSize(w, h);
        return;
    }
    const base = w / theme.cardWidth;
    node.setScale(base, base, 1);
    ui.setContentSize((w + ring * 2) / base, (h + ring * 2) / base);
}


/** 畫卡面要的欄位；圖鑑的未擁有卡沒有攻防血也能畫 */
export type TallyPaintSource = TallyCardFaceSource & Pick<TallyCardData, 'unitType'> & Partial<Pick<TallyCardData, 'artResource'>>;

export interface TallyCardPaintOptions {
    /** 卡名與等階字的最小字級（版面單位） */
    font: number;
    /** 比 artResource 更好的卡圖；沒有就回 null */
    art?: () => Promise<SpriteFrame | null>;
    /** 列表共用的範圍：借來的圖由它持有、這裡不歸還；列表銷毀時 dispose 一次還清。不給就每次重畫自己開、自己還 */
    scope?: ResourceScope;
}

const ART_FALLBACK = 'ui/tiger-tally/card-art/troops/spriteFrame';
/** 最上面的字條與下面的字條各佔字級的幾倍高 */
const BAND = 1.35;
const BAND_FILL = new Color(10, 22, 44, 205);
/** 同一張卡重畫時，擋掉前一次還沒載完的圖 */
const paints = new WeakMap<Node, number>();
/** 每張卡目前畫面上用的借用範圍；換圖時整包換掉，舊的還回去 */
const shown = new WeakMap<Node, ResourceScope>();
/** 已掛「節點銷毀就還圖」監聽的卡 */
const hooked = new WeakSet<Node>();
/** 框圖之類的 Sprite 子節點名；換圖前先把它們的引用拿掉 */
const PAINTED_SPRITES = ['Art', 'BandTop', 'BandBottom', 'Frame', 'FrameGlow'] as const;

function childOf(parent: Node, name: string, w: number, h: number, x: number, y: number): Node {
    let node = parent.getChildByName(name);
    if (!node) {
        node = new Node(name);
        node.layer = parent.layer;
        node.parent = parent;
        node.addComponent(UITransform);
    }
    node.getComponent(UITransform)!.setContentSize(w, h);
    node.setPosition(x, y, 0);
    return node;
}

function write(node: Node, text: string, font: number, color: Color): void {
    const label = node.getComponent(Label) ?? node.addComponent(Label);
    label.string = text;
    label.fontSize = font;
    label.lineHeight = Math.round(font * 1.2);
    label.isBold = true;
    label.color = color;
    label.enableWrapText = false;
    label.overflow = Label.Overflow.SHRINK;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.enableOutline = true;
    label.outlineColor = new Color(0, 0, 0, 220);
    label.outlineWidth = 2;
}

function band(host: Node, name: string, w: number, h: number, y: number, frame: SpriteFrame | null): void {
    const node = childOf(host, name, w, h, 0, y);
    const sprite = node.getComponent(Sprite) ?? node.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.spriteFrame = frame;
    sprite.color = BAND_FILL;
}

/** 列表共用範圍內，同一張圖只借一次（捲動時重畫不會重借）；失敗不快取 */
const sharedLoads = new WeakMap<ResourceScope, Map<string, Promise<Lease<SpriteFrame> | null>>>();
function loadInShared(shared: ResourceScope, path: string, preferTexture: boolean): Promise<Lease<SpriteFrame> | null> {
    let memo = sharedLoads.get(shared);
    if (!memo) sharedLoads.set(shared, memo = new Map());
    const key = `${preferTexture ? 't' : 's'}|${path}`;
    const hit = memo.get(key) ?? shared.load<SpriteFrame>(path, 'sprite', { preferTexture }).catch(() => null);
    memo.set(key, hit);
    const table = memo;
    void hit.then((lease) => { if (!lease && table.get(key) === hit) table.delete(key); });
    return hit;
}

const crops = new WeakMap<SpriteFrame, Map<number, SpriteFrame>>();

/** 裁成指定寬高比（取中間），不用遮罩，卡多時才不會拖慢 */
function cropTo(art: SpriteFrame, ratio: number): SpriteFrame {
    const key = Math.round(ratio * 100);
    let made = crops.get(art);
    if (!made) crops.set(art, made = new Map());
    let frame = made.get(key);
    if (!frame?.isValid) {
        const full = art.rect;
        const w = Math.min(full.width, full.height * ratio);
        const h = Math.min(full.height, full.width / ratio);
        frame = new SpriteFrame();
        frame.packable = false;
        frame.texture = art.texture;
        frame.rect = new Rect(full.x + (full.width - w) / 2, full.y + (full.height - h) / 2, w, h);
        made.set(key, frame);
    }
    return frame;
}

/** 在 host 裡畫一張完整的虎符卡；尺寸照 host，直的橫的都可以 */
export async function paintTallyCard(host: Node, source: TallyPaintSource, options: TallyCardPaintOptions): Promise<void> {
    const seq = (paints.get(host) ?? 0) + 1;
    paints.set(host, seq);
    const res = services().resource;
    const face = buildTallyCardFaceB({ ...source, unitName: battleUnitLabel(source.unitType as TroopType, source.unitName, battleTr) }, withTallyCardTextFallback((k, ...a) => services().i18n.t(k, ...a)));
    const theme = await loadTallyCardTheme();
    if (!theme) return;
    // 這次畫的借用都掛在同一個範圍上：被後來的畫法蓋掉、或節點已銷毀，整包還掉；列表共用範圍則由列表持有
    const listScope = options.scope;
    const scope = listScope ?? res.scope('TallyCardPaint');
    const ft: TallyFrameTierTheme & { framePortrait?: string | null } = theme.frameTiers[tallyFrameTierOfCard(theme, face)];
    const { width: w, height: h } = host.getComponent(UITransform)!;
    // 直的卡優先用直式框，沒有就用一般框
    const framePath = (h > w ? ft.framePortrait : null) ?? ft.frame;
    const loadScoped = (path: string, opts?: { preferTexture?: boolean }): Promise<Lease<SpriteFrame> | null> =>
        listScope ? loadInShared(listScope, path, !!opts?.preferTexture) : scope.load<SpriteFrame>(path, 'sprite', opts).catch(() => null);
    // 呼叫端自己給的圖不屬於範圍（不歸還）；範圍借來的才歸還
    const loadArt = async (): Promise<{ frame: SpriteFrame | null; lease: Lease<SpriteFrame> | null }> => {
        const given = await options.art?.();
        if (given) return { frame: given, lease: null };
        const lease = (source.artResource ? await loadScoped(source.artResource, { preferTexture: true }) : null)
            ?? await loadScoped(ART_FALLBACK);
        return { frame: lease?.asset ?? null, lease };
    };
    const [ownL, sharedL, plainL, artH] = await Promise.all([
        framePath ? loadScoped(framePath, { preferTexture: true }) : null, loadScoped(theme.placeholderFrame, { preferTexture: true }),
        loadScoped(theme.brushed, { preferTexture: true }), loadArt(),
    ]);
    if (host.isValid === false || paints.get(host) !== seq) {
        if (!listScope) scope.dispose();
        return;
    }
    const own = ownL?.asset ?? null;
    const shared = sharedL?.asset ?? null;
    const plain = plainL?.asset ?? null;
    const art = artH.frame;
    // 先拿掉舊圖的引用，再還舊範圍；新圖在下面才指派
    for (const name of PAINTED_SPRITES) {
        const sprite = host.getChildByName(name)?.getComponent(Sprite);
        if (sprite) sprite.spriteFrame = null;
    }
    if (!listScope) {
        shown.get(host)?.dispose();
        shown.set(host, scope);
        if (!hooked.has(host)) {
            hooked.add(host);
            (host as unknown as { once?: (type: string, cb: () => void) => void }).once?.('node-destroyed', () => {
                shown.get(host)?.dispose();
                shown.delete(host);
            });
        }
    }

    const inset = 8;
    const picture = childOf(host, 'Art', w - inset * 2, h - inset * 2, 0, 0);
    if (art) {
        const node = picture;
        const sprite = node.getComponent(Sprite) ?? node.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.spriteFrame = cropTo(art, (w - inset * 2) / (h - inset * 2));
    }
    const line = Math.round(options.font * BAND);
    band(host, 'BandTop', w - inset * 2, line + 8, h / 2 - inset - (line + 8) / 2, plain);
    const nameW = w - inset * 2 - 12;
    const name = fitTallyCardName(face.name, nameW, options.font, Math.ceil(TALLY_NAME_MIN_CSS / Math.max(0.01, currentScreenCssScale())));
    const nameH = Math.max(line, Math.ceil(name.lines.length * name.font * 1.2));
    band(host, 'BandBottom', w - inset * 2, nameH + 10, -h / 2 + inset + (nameH + 10) / 2, plain);
    const frame = own ?? shared;
    const shell = childOf(host, 'Frame', w, h, 0, 0);
    if (frame) {
        const sprite = shell.getComponent(Sprite) ?? shell.addComponent(Sprite);
        applyTallySliced(sprite, frame, theme);
        sprite.color = own ? Color.WHITE.clone() : toTallyColor(ft.tint);
        fitTallyFrame(host, shell, theme, true);
    }
    applyTallyGlow(host, 'FrameGlow', frame, theme, ft, face);

    const accent = toTallyColor(ft.accent);
    const badge = Math.round(line * 1.25);
    const topY = h / 2 - inset - (line + 8) / 2;
    TroopTypeBadge.mount(childOf(host, 'TroopBadge', badge, badge, -w / 2 + inset + badge / 2, topY - 2), { size: badge }).setType(source.unitType);
    const tierW = options.font * 1.9;
    write(childOf(host, 'Tier', tierW, line, w / 2 - inset - 4 - tierW / 2, topY), face.tier, options.font, toTallyColor(theme.tiers[face.tier].chipText));
    const starsW = w - inset * 2 - badge - tierW - 10;
    write(childOf(host, 'Stars', starsW, line, -w / 2 + inset + badge + 2 + starsW / 2, topY), '★'.repeat(face.starsFilled), options.font, accent);
    write(childOf(host, 'CardName', nameW, nameH + 6, 0, -h / 2 + inset + (nameH + 10) / 2), name.lines.join('\n'), name.font, accent);
}
