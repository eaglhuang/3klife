/**
 * UIBloodlineMirrorArt — 命鏡轉場載入的正式圖（背景、武將立繪）。
 *
 * 圖都是非阻塞載入：畫面先用 layout 既有的背景與文字，圖到了才換上去，不擋進度。
 * 未持有武將：立繪壓成暗色剪影，外圍加一圈淡金邊；沒有立繪的武將改用問號剪影。
 * 離開場景時由 releaseMirrorLoadingArt 清掉 sprite 並 releaseByTag 釋放資源。
 */
import { Color, Node, Sprite, SpriteFrame, UITransform, Widget, view } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { portraitPathOf } from '../../core/systems/GeneralArtPaths';
import { coverFitSize } from './LoadingBackgroundFit';
import type { UITemplateBinder } from './UITemplateBinder';

export const MIRROR_LOADING_ART_TAG = 'BloodlineMirrorLoading';

const BG_PORTRAIT = 'sprites/ui_bg/lobby_hall_autumn_bg_portrait';
const BG_LANDSCAPE = 'sprites/ui_bg/lobby_hall_autumn_bg';
const UNKNOWN_PORTRAIT = 'sprites/ui_avatars/unknown_avatar_m';

const BG_NODE = 'MirrorBackground';
const HERO_NODE = 'PublicHero';
const PORTRAIT_NODE = 'GeneralPortrait';
const RIM_NODE = 'GeneralPortraitRim';

/** 暗色剪影：把立繪乘上深色，保留輪廓 */
const SILHOUETTE = new Color(46, 42, 38, 255);
const LIT = new Color(255, 255, 255, 255);
/** 淡金邊：剪影底下放一張放大、染金的同一張圖 */
const RIM_GOLD = new Color(214, 178, 96, 220);
const RIM_SCALE = 1.03;
/** 背景壓暗，讓文字與角色在上面清楚（取代沒有的暗角素材） */
const BG_DIM = new Color(150, 146, 140, 255);

const seqByBinder = new WeakMap<object, number>();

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

/** 依直拿／橫拿換背景，cover 填滿畫面並壓暗 */
export async function applyMirrorLoadingBackground(binder: UITemplateBinder): Promise<void> {
    const node = binder.getNode(BG_NODE);
    if (!node) return;
    const frame = await loadArt(isPortraitView() ? BG_PORTRAIT : BG_LANDSCAPE);
    if (!frame || !node.isValid) return;
    const sprite = node.getComponent(Sprite) ?? node.addComponent(Sprite);
    sprite.spriteFrame = frame;
    sprite.type = Sprite.Type.SIMPLE;
    sprite.color = BG_DIM;
    const widget = node.getComponent(Widget);
    if (widget) widget.enabled = false;
    const scale = view.getScaleX() || 1;
    const canvas = view.getCanvasSize();
    const img = frame.originalSize;
    const size = coverFitSize(img.width, img.height, canvas.width / scale, canvas.height / scale);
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

/** 套上一位武將的立繪；已持有用原色，未持有用剪影加淡金邊。沒立繪就用問號剪影。 */
export async function applyMirrorLoadingPortrait(binder: UITemplateBinder, generalId: string, owned: boolean): Promise<void> {
    const hero = binder.getNode(HERO_NODE);
    if (!hero) return;
    const seq = (seqByBinder.get(binder) ?? 0) + 1;
    seqByBinder.set(binder, seq);
    const frame = (await loadArt(portraitPathOf(generalId))) ?? (await loadArt(UNKNOWN_PORTRAIT));
    if (!frame || !hero.isValid || seqByBinder.get(binder) !== seq) return;

    const portrait = childOf(hero, PORTRAIT_NODE);
    const rim = childOf(hero, RIM_NODE);
    rim.setSiblingIndex(0);
    const box = hero.getComponent(UITransform);
    hero.getComponent(Widget)?.updateAlignment();
    const boxW = box?.width ?? 0;
    const boxH = box?.height ?? 0;
    const img = frame.originalSize;
    const k = boxW > 0 && boxH > 0 && img.width > 0 && img.height > 0 ? Math.min(boxW / img.width, boxH / img.height) : 1;

    const sprite = portrait.getComponent(Sprite) ?? portrait.addComponent(Sprite);
    sprite.spriteFrame = frame;
    sprite.type = Sprite.Type.SIMPLE;
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.color = owned ? LIT : SILHOUETTE;
    portrait.getComponent(UITransform)?.setContentSize(img.width * k, img.height * k);
    portrait.setPosition(0, 0, 0);

    const rimSprite = rim.getComponent(Sprite) ?? rim.addComponent(Sprite);
    rimSprite.spriteFrame = frame;
    rimSprite.type = Sprite.Type.SIMPLE;
    rimSprite.sizeMode = Sprite.SizeMode.CUSTOM;
    rimSprite.color = RIM_GOLD;
    rim.active = !owned;
    rim.getComponent(UITransform)?.setContentSize(img.width * k * RIM_SCALE, img.height * k * RIM_SCALE);
    rim.setPosition(0, 0, 0);
}

/** 離開場景前：先把 sprite 脫鉤，再 releaseByTag（同步，不能 await 在中間） */
export function releaseMirrorLoadingArt(binder: UITemplateBinder | null | undefined): void {
    const hero = binder?.getNode(HERO_NODE);
    for (const node of [binder?.getNode(BG_NODE), hero?.getChildByName(PORTRAIT_NODE), hero?.getChildByName(RIM_NODE)]) {
        const sprite = node?.isValid ? node.getComponent(Sprite) : null;
        if (sprite) sprite.spriteFrame = null;
    }
    if (binder) seqByBinder.delete(binder);
    services().resource.releaseByTag(MIRROR_LOADING_ART_TAG);
}
