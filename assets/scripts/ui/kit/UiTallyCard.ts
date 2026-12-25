// @spec-source → docs/ui-ux/ui-tally-card-interface.md (doc_other_4293) v0.2
/**
 * UiTallyCard — 全遊戲共用的虎符卡。外框七階、稀有度色、兵種章都沿用戰場那一套資料，
 * 補正式框圖只要改 tiger-tally-card-theme.json。
 */
import { Color, Graphics, Label, Node, Sprite, SpriteFrame, UITransform } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { TALLY_CARD_ART_FALLBACK } from '../../core/systems/TallyCardFace';
import { tallyInfuseBadgeOf, validateTallyCardTheme, type Rgba, type TallyCardTheme } from '../../core/systems/TallyCardStyle';
import { resolveTallyFrameTier } from '../../core/systems/TallyFrameTier';
import { TroopTypeBadge } from '../shared/TroopTypeBadge';
import { uiBadgeText, UI_KIT } from './UiKitLogic';
import { uiDrawLock, uiFillMiddle, uiLabel, uiLifetime, uiNode, uiPlace, uiPress, uiPx, uiString, uiWrite } from './UiKitNodes';
import type { UiHandle, UiText } from './UiKitTypes';
import { coverCrop, tallyArtShade, tallyCardDraggable, tallyCardLayout, tallyCardRatio, tallyCardTap, tallyFrameScale, tallyFrameSources, tallyStars, TALLY_REASON_CSS, type TallyFrameSource, type TallyPart } from './UiTallyLogic';
import type { TallyCardEvent, TallyCardOptions, TallyCardView, TallyMatchup } from './UiTallyTypes';

const THEME_PATH = 'ui-spec/tiger-tally-card-theme';
const BADGE_BASE = 40;
const WHITE: Rgba = [255, 255, 255, 255];
const GOLD: Rgba = [255, 226, 140, 255];
const SHADE: Rgba = [8, 18, 34, 150];
const ALERT: Rgba = [179, 38, 30, 255];
const color = (c: Rgba): Color => new Color(c[0], c[1], c[2], c[3]);

/** 圖形不同並附文字，不只靠顏色 */
const MATCHUP: Readonly<Record<TallyMatchup['kind'], { mark: string; text: UiText; ink: Rgba }>> = {
    recommended: { mark: '★', text: { key: 'ui.tally.match.recommended', zhTW: '推薦' }, ink: GOLD },
    advantage: { mark: '▲', text: { key: 'ui.tally.match.advantage', zhTW: '優勢' }, ink: [170, 236, 176, 255] },
    disadvantage: { mark: '▼', text: { key: 'ui.tally.match.disadvantage', zhTW: '劣勢' }, ink: [255, 176, 164, 255] },
};
const T = {
    deployed: { key: 'ui.tally.kit.deployed', zhTW: '出戰中' },
    unowned: { key: 'ui.tally.kit.unowned', zhTW: '未擁有' },
    locked: { key: 'ui.tally.kit.locked', zhTW: '未解鎖' },
    troops: (n: number): UiText => ({ key: 'battle.deploy.cost.troops', zhTW: '兵 {0}', args: [String(n)] }),
    food: (n: number): UiText => ({ key: 'battle.deploy.cost.food', zhTW: '糧 {0}', args: [String(n)] }),
} as const;

export interface TallyCardHandle extends UiHandle<TallyCardView> {
    readonly node: Node;
    /** 高度依比例算；回傳含下方原因列的總高（設計單位）。y 是卡面中心 */
    place(x: number, y: number, width: number): number;
}

let ownerSeq = 0;

export function mountTallyCard(parent: Node, first: TallyCardView, options: TallyCardOptions, onEvent: (event: TallyCardEvent) => void): TallyCardHandle {
    const { size } = options;
    const node = uiNode(parent, `TallyCard:${first.id}`);
    const art = uiNode(node, 'Art').addComponent(Sprite);
    const shade = uiNode(node, 'Shade').addComponent(Graphics);
    const frame = uiNode(node, 'Frame').addComponent(Sprite);
    const troop = uiNode(node, 'Troop');
    uiPlace(troop, { x: 0, y: 0, w: BADGE_BASE, h: BADGE_BASE });
    const troopBadge = TroopTypeBadge.mount(troop, { size: BADGE_BASE });
    const label = (name: string): Label => uiLabel(node, name);
    const name = label('Name');
    const rarity = label('Rarity');
    const stars = label('Stars');
    const cost = label('Cost');
    const count = label('Count');
    const owner = label('Owner');
    const infuse = label('Infuse');
    const flag = label('Flag');
    const matchup = label('Matchup');
    const reason = label('Reason');
    const lock = uiNode(node, 'Lock').addComponent(Graphics);
    const chosen = uiNode(node, 'Chosen').addComponent(Graphics);
    const dot = uiNode(node, 'Badge').addComponent(Graphics);
    const dotText = uiLabel(dot.node, 'Text');

    const owned = `uikit.tally.${++ownerSeq}`;
    let view = first;
    let width = 0;
    let alive = true;
    let theme: TallyCardTheme | null = null;
    let shownArt: string | null = null;
    let artSeq = 0;
    let artTag = '';
    let frameShown = '';
    let frameSeq = 0;
    let framePortrait = false;

    const emit = (event: TallyCardEvent): void => { if (alive) onEvent(event); };
    const release = uiPress(node, {
        tap: () => emit(tallyCardTap(view)),
        longPress: () => emit(tallyCardTap(view, true)),
        wantsLongPress: () => true,
        drag: options.draggable ? (x, y) => { if (tallyCardDraggable(view)) emit({ type: 'dragStart', id: view.id, x, y }); } : undefined,
    });

    const cropArt = (): void => {
        const box = { w: width - uiPx(4), h: width * tallyCardRatio(size) - uiPx(4) };
        const source = art.spriteFrame?.originalSize;
        const crop = coverCrop({ w: source?.width ?? 0, h: source?.height ?? 0 }, box);
        art.sizeMode = Sprite.SizeMode.CUSTOM;
        art.type = Sprite.Type.FILLED;
        uiFillMiddle(art, crop.horizontal, crop.range);
        uiPlace(art.node, { x: 0, y: 0, w: crop.w, h: crop.h });
        const v = Math.round(255 * tallyArtShade(view));
        art.color = new Color(v, v, v, 255);
        art.node.active = !!art.spriteFrame;
    };

    const loadArt = async (): Promise<void> => {
        const wanted = view.artId ?? TALLY_CARD_ART_FALLBACK;
        if (wanted === shownArt) return;
        shownArt = wanted;
        const seq = ++artSeq;
        const tag = `${owned}.${seq}`;
        const { resource } = services();
        const load = (path: string): Promise<SpriteFrame | null> => resource.loadSpriteFrame(path, { tags: [tag], preferTextureFallback: true }).catch(() => null);
        const got = await load(wanted) ?? (wanted === TALLY_CARD_ART_FALLBACK ? null : await load(TALLY_CARD_ART_FALLBACK));
        if (!alive || seq !== artSeq) { resource.releaseByTag(tag); return; }
        art.spriteFrame = got;
        if (artTag) resource.releaseByTag(artTag);
        artTag = tag;
        cropArt();
    };

    const fitFrame = (): void => {
        const height = width * tallyCardRatio(size);
        const k = tallyFrameScale(width, height, framePortrait);
        if (k <= 0) return;
        uiPlace(frame.node, { x: 0, y: 0, w: width / k, h: height / k });
        frame.node.setScale(k, k, 1);
    };

    const loadFrame = async (skin: TallyCardTheme, tierId: keyof TallyCardTheme['frameTiers']): Promise<void> => {
        if (frameShown === tierId) return;
        frameShown = tierId;
        const seq = ++frameSeq;
        const tier = skin.frameTiers[tierId];
        let got: SpriteFrame | null = null;
        let from: TallyFrameSource | null = null;
        for (from of tallyFrameSources(size, tier, skin.placeholderFrame)) {
            got = await services().resource.loadSpriteFrame(from.path, { preferTextureFallback: true }).catch(() => null);
            if (!alive || seq !== frameSeq) return;
            if (got) break;
        }
        if (!got || !from) return;
        [got.insetLeft, got.insetTop, got.insetRight, got.insetBottom] = skin.sliceBorder;
        frame.sizeMode = Sprite.SizeMode.CUSTOM;
        frame.type = Sprite.Type.SLICED;
        frame.spriteFrame = got;
        frame.color = color(from.tinted ? tier.tint : WHITE);
        framePortrait = from.portrait;
        fitFrame();
    };

    const draw = (): void => {
        if (!alive || !node.isValid || width <= 0) return;
        const px = uiPx;
        const height = width * tallyCardRatio(size);
        node.getComponent(UITransform)?.setContentSize(width, height);
        const boxes = tallyCardLayout(size, width, px(1));
        const tier = theme?.tiers[view.rarity];
        const starCount = tallyStars(view.rarity, view.stars);
        const accent = theme ? theme.frameTiers[resolveTallyFrameTier(theme.frameTierRules, view.rarity, starCount)].accent : WHITE;
        const have = view.ownership;
        const state = view.state?.kind ?? 'normal';

        const write = (target: Label, part: TallyPart, text: string, ink: Rgba, font: number = UI_KIT.tagFont, align = Label.HorizontalAlign.CENTER): void => {
            const box = boxes[part];
            target.node.active = !!box && text.length > 0;
            if (!box || !text) return;
            target.horizontalAlign = align;
            uiWrite(target, text, box, font);
            target.color = color(ink);
            target.isBold = true;
        };
        const { LEFT, RIGHT } = Label.HorizontalAlign;

        // 字底壓暗，任何卡圖上都讀得到
        shade.clear();
        shade.fillColor = color(SHADE);
        const band = px(size === 'slot' ? 44 : size === 'large' ? 50 : 24);
        const topBand = px(size === 'slot' ? 0 : size === 'large' ? 44 : 36);
        const w = width - px(4);
        shade.rect(-w / 2, -height / 2 + px(2), w, band);
        if (topBand) shade.rect(-w / 2, height / 2 - px(2) - topBand, w, topBand);
        shade.fill();

        fitFrame();

        const troopBox = boxes.troop;
        troop.active = !!troopBox;
        if (troopBox) {
            troop.setPosition(troopBox.x, troopBox.y, 0);
            troop.setScale(troopBox.w / BADGE_BASE, troopBox.w / BADGE_BASE, 1);
            troopBadge.setType(view.troopType);
        }

        write(name, 'name', uiString(view.name), accent, size === 'large' ? UI_KIT.bodyFont : UI_KIT.buttonFont, size === 'slot' ? undefined : LEFT);
        write(rarity, 'rarity', view.rarity, tier?.chipText ?? WHITE, UI_KIT.buttonFont, RIGHT);
        write(stars, 'stars', '★'.repeat(starCount), GOLD, UI_KIT.tagFont, size === 'slot' ? undefined : LEFT);
        const costs = [view.cost?.troops === undefined ? null : T.troops(view.cost.troops), view.cost?.food === undefined ? null : T.food(view.cost.food)];
        write(cost, 'cost', costs.flatMap((c) => (c ? [uiString(c)] : [])).join('　'), WHITE);
        write(count, 'count', have.kind === 'owned' && have.count > 1 ? `×${have.count}` : '', WHITE, UI_KIT.buttonFont, RIGHT);
        write(owner, 'owner', have.kind === 'unowned' ? uiString(have.howTo) : view.ownerName ? uiString(view.ownerName) : '', WHITE, UI_KIT.tagFont, LEFT);
        const infused = tallyInfuseBadgeOf(view.infuseLevel);
        write(infuse, 'infuse', infused ? `Lv${infused.slice(2)}` : '', theme ? (infused === 'lv8' ? theme.infuse.lv8Color : theme.infuse.lv5Color) : WHITE);

        const status = have.kind === 'unowned' ? T.unowned
            : view.state?.kind === 'unavailable' ? view.state.short
                : state === 'locked' ? T.locked : view.deployed ? T.deployed : null;
        write(flag, 'flag', status ? uiString(status) : '', state === 'unavailable' ? [255, 190, 178, 255] : GOLD, UI_KIT.buttonFont, size === 'slot' ? undefined : RIGHT);

        const match = view.matchup;
        const style = match ? MATCHUP[match.kind] : null;
        // slot 太窄只放圖形，原因長按看
        write(matchup, 'matchup', !style ? '' : size === 'slot' ? style.mark : `${style.mark}${uiString(style.text)}`, style?.ink ?? WHITE, UI_KIT.buttonFont, LEFT);
        if (size === 'cell') boxes.reason = { x: 0, y: -height / 2 - px(TALLY_REASON_CSS / 2), w: width, h: px(TALLY_REASON_CSS - 2) };
        write(reason, 'reason', match ? uiString(match.reason) : '', style?.ink ?? WHITE);

        lock.clear();
        if (state === 'locked') {
            lock.node.setPosition(0, size === 'slot' ? px(22) : 0, 0);
            uiDrawLock(lock, px(16), color(GOLD));
        }

        chosen.clear();
        if (view.selected) {
            chosen.strokeColor = color(GOLD);
            chosen.lineWidth = px(3);
            chosen.roundRect(-width / 2 - px(1), -height / 2 - px(1), width + px(2), height + px(2), px(6));
            chosen.stroke();
            // 右下的勾：不只靠顏色分辨
            const cx = width / 2 - px(12);
            const cy = -height / 2 + px(12);
            chosen.fillColor = color([36, 120, 72, 255]);
            chosen.circle(cx, cy, px(10));
            chosen.fill();
            chosen.strokeColor = color(WHITE);
            chosen.lineWidth = px(2.5);
            chosen.moveTo(cx - px(5), cy);
            chosen.lineTo(cx - px(1), cy - px(4));
            chosen.lineTo(cx + px(5), cy + px(4));
            chosen.stroke();
        }

        dot.clear();
        dot.node.active = !!view.badge;
        const badgeBox = boxes.badge;
        if (view.badge && badgeBox) {
            const d = view.badge.kind === 'count' ? badgeBox.w : px(10);
            uiPlace(dot.node, { ...badgeBox, w: d, h: d });
            dot.fillColor = color(ALERT);
            dot.circle(0, 0, d / 2);
            dot.fill();
            uiWrite(dotText, view.badge.kind === 'count' ? uiBadgeText(view.badge.value) : '', { x: 0, y: 0, w: d, h: d }, UI_KIT.tagFont);
            dotText.color = color(WHITE);
        }

        cropArt();
        void loadArt();
        if (theme) void loadFrame(theme, resolveTallyFrameTier(theme.frameTierRules, view.rarity, starCount));
    };

    void loadTheme().then((loaded) => { theme = loaded; draw(); });
    const destroy = uiLifetime(parent, node, draw, () => {
        alive = false;
        release();
        if (artTag) services().resource.releaseByTag(artTag);
    });

    return {
        node,
        update: (next) => { view = next; draw(); },
        place: (x, y, nextWidth) => {
            width = nextWidth;
            node.setPosition(x, y, 0);
            draw();
            return width * tallyCardRatio(size) + (size === 'cell' && view.matchup ? uiPx(TALLY_REASON_CSS) : 0);
        },
        destroy,
    };
}

let themeJob: Promise<TallyCardTheme | null> | null = null;
function loadTheme(): Promise<TallyCardTheme | null> {
    themeJob ??= services().resource.loadJson<TallyCardTheme>(THEME_PATH)
        .then((raw) => (validateTallyCardTheme(raw).length === 0 ? raw : null))
        // 下次再試，卡片先以無框顯示
        .catch(() => { themeJob = null; return null; });
    return themeJob;
}
