/**
 * UIBloodlineMirrorArt — 命鏡轉場載入的正式圖（背景、武將立繪）。
 *
 * 圖都是非阻塞載入：畫面先用 layout 既有的背景與文字，圖到了才換上去，不擋進度。
 * 未持有武將：立繪壓成暗色剪影，外圍加一圈淡金邊；沒有立繪的武將退到半身像或頭像。
 * 離開場景時由 releaseMirrorLoadingArt 清掉 sprite 並 releaseByTag 釋放資源。
 */
import { Color, Graphics, Node, Sprite, SpriteFrame, Texture2D, UITransform, Widget, resources, view } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { avatarCandidates, bustCandidates, loadFirstAvailableArtCandidate, portraitCandidates } from '../../core/systems/GeneralArtPaths';
import { coverFitSize } from './LoadingBackgroundFit';
import type { UITemplateBinder } from './UITemplateBinder';

export const MIRROR_LOADING_ART_TAG = 'BloodlineMirrorLoading';

const BG_PORTRAIT = 'sprites/ui_bg/lobby_hall_autumn_bg_portrait';
const BG_LANDSCAPE = 'sprites/ui_bg/lobby_hall_autumn_bg';

const BG_NODE = 'MirrorBackground';
const HERO_NODE = 'PublicHero';
const PORTRAIT_NODE = 'GeneralPortrait';
const RIM_NODE = 'GeneralPortraitRim';
const VIGNETTE_NODE = 'MirrorVignette';

/** 暗色剪影：把立繪乘上深色（RGB 約 0.05～0.08），臉與盔甲看不出來，只留輪廓 */
export const MIRROR_SILHOUETTE_COLOR = new Color(18, 16, 14, 255);
const LIT = new Color(255, 255, 255, 255);
/** 淡金邊：剪影底下放一張放大、染金的同一張圖 */
export const MIRROR_RIM_GOLD = new Color(246, 214, 140, 255);
export const MIRROR_RIM_SCALE = 1.07;
/** 背景壓暗，讓文字與角色在上面清楚（取代沒有的暗角素材） */
const BG_DIM = new Color(150, 146, 140, 255);

/** Vignette: stacked dark frames, outer ring alpha adds up toward the screen edge */
const VIGNETTE_COLOR = new Color(12, 10, 8, 18);
const VIGNETTE_RINGS = 10;
const VIGNETTE_RING_STEP = 0.03;

const seqByBinder = new WeakMap<object, number>();
const bgSeqByBinder = new WeakMap<object, number>();

/** Art used on this page, best first: full body, bust, avatar */
export function mirrorArtCandidates(generalId: string): string[] {
    return [...portraitCandidates(generalId), ...bustCandidates(generalId), ...avatarCandidates(generalId)];
}

/** Bundle lookup without loading; assumes present when the lookup is unavailable */
function isBundled(path: string): boolean {
    if (typeof resources?.getInfoWithPath !== 'function') return true;
    return !!resources.getInfoWithPath(`${path}/spriteFrame`, SpriteFrame) || !!resources.getInfoWithPath(`${path}/texture`, Texture2D);
}

/** Generals without any art are left out of the rotation */
export function hasMirrorArt(generalId: string, exists: (path: string) => boolean = isBundled): boolean {
    return mirrorArtCandidates(generalId).some(exists);
}

async function loadArt(path: string): Promise<SpriteFrame | null> {
    try {
        return await services().resource.loadSpriteFrame(path, { tags: [MIRROR_LOADING_ART_TAG] });
    } catch {
        return null;
    }
}

function isPortraitView(): boolean {
    const size = view.getVisibleSize();
    return size.height > size.width;
}

/** Draw the vignette above the background and below heroes and text (no asset needed) */
function ensureVignette(bg: Node): void {
    const parent = bg.parent;
    if (!parent) return;
    const size = view.getVisibleSize();
    const w = size.width;
    const h = size.height;
    const minSide = Math.min(w, h);
    let node = parent.getChildByName(VIGNETTE_NODE);
    if (!node) {
        node = new Node(VIGNETTE_NODE);
        node.layer = parent.layer;
        parent.addChild(node);
        node.setSiblingIndex(bg.getSiblingIndex() + 1);
        node.addComponent(UITransform);
        node.addComponent(Graphics);
    }
    node.getComponent(UITransform)?.setContentSize(w, h);
    node.setPosition(0, 0, 0);
    const g = node.getComponent(Graphics);
    if (!g) return;
    g.clear();
    for (let i = 0; i < VIGNETTE_RINGS; i++) {
        const t = minSide * VIGNETTE_RING_STEP * (i + 1);
        g.fillColor = VIGNETTE_COLOR;
        g.rect(-w / 2, -h / 2, t, h);
        g.rect(w / 2 - t, -h / 2, t, h);
        g.rect(-w / 2, -h / 2, w, t);
        g.rect(-w / 2, h / 2 - t, w, t);
        g.fill();
    }
}

/** 依直拿／橫拿換背景，cover 填滿畫面並壓暗 */
export async function applyMirrorLoadingBackground(binder: UITemplateBinder): Promise<void> {
    const node = binder.getNode(BG_NODE);
    if (!node) return;
    // a newer call (after a rotation) wins; an older one must not overwrite its background
    const seq = (bgSeqByBinder.get(binder) ?? 0) + 1;
    bgSeqByBinder.set(binder, seq);
    ensureVignette(node);
    const frame = await loadArt(isPortraitView() ? BG_PORTRAIT : BG_LANDSCAPE);
    if (!frame || !node.isValid || bgSeqByBinder.get(binder) !== seq) return;
    const sprite = node.getComponent(Sprite) ?? node.addComponent(Sprite);
    sprite.spriteFrame = frame;
    sprite.type = Sprite.Type.SIMPLE;
    sprite.color = BG_DIM;
    const widget = node.getComponent(Widget);
    if (widget) widget.enabled = false;
    // visible size is already in design units, so it fits the cover math directly
    const visible = view.getVisibleSize();
    const img = frame.originalSize;
    const size = coverFitSize(img.width, img.height, visible.width, visible.height);
    node.getComponent(UITransform)?.setContentSize(size.width, size.height);
    node.setPosition(0, 0, 0);
}

function childOf(parent: Node, name: string): Node {
    const existing = parent.getChildByName(name);
    if (existing) return existing;
    const child = new Node(name);
    child.layer = parent.layer;
    parent.addChild(child);
    child.addComponent(UITransform);
    child.addComponent(Sprite);
    return child;
}

/** 套上一位武將的立繪；已持有用原色，未持有用剪影加淡金邊。立繪缺就用半身像或頭像；都沒有就不顯示。 */
export async function applyMirrorLoadingPortrait(binder: UITemplateBinder, generalId: string, owned: boolean): Promise<void> {
    const hero = binder.getNode(HERO_NODE);
    if (!hero) return;
    const seq = (seqByBinder.get(binder) ?? 0) + 1;
    seqByBinder.set(binder, seq);
    const frame = await loadFirstAvailableArtCandidate(mirrorArtCandidates(generalId), loadArt);
    if (!hero.isValid || seqByBinder.get(binder) !== seq) return;
    if (!frame) {
        // no placeholder rectangle: hide the previous hero instead
        for (const name of [PORTRAIT_NODE, RIM_NODE]) {
            const child = hero.getChildByName(name);
            if (child) child.active = false;
        }
        return;
    }

    const portrait = childOf(hero, PORTRAIT_NODE);
    const rim = childOf(hero, RIM_NODE);
    rim.setSiblingIndex(0);
    const box = hero.getComponent(UITransform);
    const boxW = box?.width ?? 0;
    const boxH = box?.height ?? 0;
    const img = frame.originalSize;
    const k = boxW > 0 && boxH > 0 && img.width > 0 && img.height > 0 ? Math.min(boxW / img.width, boxH / img.height) : 1;

    portrait.active = true;
    const sprite = portrait.getComponent(Sprite) ?? portrait.addComponent(Sprite);
    sprite.spriteFrame = frame;
    sprite.type = Sprite.Type.SIMPLE;
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.color = owned ? LIT : MIRROR_SILHOUETTE_COLOR;
    portrait.getComponent(UITransform)?.setContentSize(img.width * k, img.height * k);
    portrait.setPosition(0, 0, 0);

    const rimSprite = rim.getComponent(Sprite) ?? rim.addComponent(Sprite);
    rimSprite.spriteFrame = frame;
    rimSprite.type = Sprite.Type.SIMPLE;
    rimSprite.sizeMode = Sprite.SizeMode.CUSTOM;
    rimSprite.color = MIRROR_RIM_GOLD;
    rim.active = !owned;
    rim.getComponent(UITransform)?.setContentSize(img.width * k * MIRROR_RIM_SCALE, img.height * k * MIRROR_RIM_SCALE);
    rim.setPosition(0, 0, 0);
}

/** 離開場景前：先把 sprite 脫鉤，再 releaseByTag（同步，不能 await 在中間） */
export function releaseMirrorLoadingArt(binder: UITemplateBinder | null | undefined): void {
    const hero = binder?.getNode(HERO_NODE);
    for (const node of [binder?.getNode(BG_NODE), hero?.getChildByName(PORTRAIT_NODE), hero?.getChildByName(RIM_NODE)]) {
        const sprite = node?.isValid ? node.getComponent(Sprite) : null;
        if (sprite) sprite.spriteFrame = null;
    }
    if (binder) {
        seqByBinder.delete(binder);
        bgSeqByBinder.delete(binder);
    }
    services().resource.releaseByTag(MIRROR_LOADING_ART_TAG);
}
