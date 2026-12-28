// @spec-source → docs/ui-ux/ui-tally-card-interface.md (doc_other_4293) v0.2
/**
 * UiTallyCard — 全遊戲共用的虎符卡。卡面用戰場的 paintTallyCard，這裡只疊狀態、判定、花費等欄位與按下行為。
 */
import { Color, Graphics, Label, Node, Sprite, UITransform } from 'cc';
import { tallyInfuseBadgeOf, type Rgba, type TallyCardTheme } from '../../core/systems/TallyCardStyle';
import type { TallyVerdict } from '../../core/systems/TallyMatchup';
import { loadTallyCardTheme, paintTallyCard } from '../components/TallyCardPainter';
import { uiBadgeText, UI_KIT } from './UiKitLogic';
import { uiDrawLock, uiLabel, uiLifetime, uiNode, uiPlace, uiPress, uiPx, uiString, uiWrite } from './UiKitNodes';
import type { UiHandle, UiText } from './UiKitTypes';
import { tallyArtShade, tallyCardDraggable, tallyCardLayout, tallyCardRatio, tallyCardTap, tallyFaceFont, TALLY_REASON_CSS, type TallyPart } from './UiTallyLogic';
import type { TallyCardEvent, TallyCardOptions, TallyCardView } from './UiTallyTypes';

const WHITE: Rgba = [255, 255, 255, 255];
const GOLD: Rgba = [255, 226, 140, 255];
const SHADE: Rgba = [8, 18, 34, 150];
const ALERT: Rgba = [179, 38, 30, 255];
const color = (c: Rgba): Color => new Color(c[0], c[1], c[2], c[3]);

/** 圖形不同並附文字，不只靠顏色 */
const MATCHUP: Readonly<Record<Exclude<TallyVerdict, 'even'>, { mark: string; text: UiText; ink: Rgba }>> = {
    recommend: { mark: '★', text: { key: 'ui.tally.match.recommended', zhTW: '推薦' }, ink: GOLD },
    good: { mark: '▲', text: { key: 'ui.tally.match.advantage', zhTW: '優勢' }, ink: [170, 236, 176, 255] },
    bad: { mark: '▼', text: { key: 'ui.tally.match.disadvantage', zhTW: '劣勢' }, ink: [255, 176, 164, 255] },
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

export function mountTallyCard(parent: Node, first: TallyCardView, options: TallyCardOptions, onEvent: (event: TallyCardEvent) => void): TallyCardHandle {
    const { size } = options;
    const node = uiNode(parent, `TallyCard:${first.id}`);
    const face = uiNode(node, 'Face');
    const shade = uiNode(node, 'Shade').addComponent(Graphics);
    const label = (name: string): Label => uiLabel(node, name);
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

    let view = first;
    let width = 0;
    let alive = true;
    let theme: TallyCardTheme | null = null;
    let painted = '';

    const emit = (event: TallyCardEvent): void => { if (alive) onEvent(event); };
    const release = uiPress(node, {
        tap: () => emit(tallyCardTap(view)),
        longPress: () => emit(tallyCardTap(view, true)),
        wantsLongPress: () => true,
        drag: options.draggable ? (x, y) => { if (tallyCardDraggable(view)) emit({ type: 'dragStart', id: view.id, x, y }); } : undefined,
    });

    const tone = (): void => {
        const art = face.getChildByName('Art')?.getComponent(Sprite);
        const v = Math.round(255 * tallyArtShade(view));
        if (art) art.color = new Color(v, v, v, 255);
    };

    /** 卡面只在內容或大小變了才重畫 */
    const paintFace = (height: number): void => {
        const source = { unitName: uiString(view.name), unitType: view.troopType, rarity: view.rarity, qualityTier: view.rarity, starLevel: view.stars, cost: 0, artResource: view.artId };
        const font = tallyFaceFont(size, uiPx(1));
        const wanted = JSON.stringify([source, width, height, font]);
        if (wanted !== painted) {
            painted = wanted;
            uiPlace(face, { x: 0, y: 0, w: width, h: height });
            // 畫到一半卡片被收掉就不必再畫；還活著而失敗，下次更新再試
            void paintTallyCard(face, source, { font, scope: options.scope }).then(() => { if (alive) tone(); }, () => { if (alive) painted = ''; });
        }
        tone();
    };

    const draw = (): void => {
        if (!alive || !node.isValid || width <= 0) return;
        const px = uiPx;
        const height = width * tallyCardRatio(size);
        node.getComponent(UITransform)?.setContentSize(width, height);
        const boxes = tallyCardLayout(size, width, px(1));
        const have = view.ownership;
        const state = view.state?.kind ?? 'normal';

        const lines = new Map<number, number>();
        const write = (target: Label, part: TallyPart, text: string, ink: Rgba, font: number = UI_KIT.tagFont, align = Label.HorizontalAlign.CENTER): void => {
            const box = boxes[part];
            target.node.active = !!box && text.length > 0;
            if (!box || !text) return;
            target.horizontalAlign = align;
            uiWrite(target, text, box, font);
            lines.set(box.y, box.h);
            target.color = color(ink);
            target.isBold = true;
        };
        const { LEFT, RIGHT } = Label.HorizontalAlign;

        paintFace(height);
        const costs = [view.cost?.troops === undefined ? null : T.troops(view.cost.troops), view.cost?.food === undefined ? null : T.food(view.cost.food)];
        write(cost, 'cost', costs.flatMap((c) => (c ? [uiString(c)] : [])).join('　'), WHITE, UI_KIT.tagFont, LEFT);
        write(count, 'count', have.kind === 'owned' && have.count > 1 ? `×${have.count}` : '', WHITE, UI_KIT.tagFont, RIGHT);
        write(owner, 'owner', have.kind === 'unowned' ? uiString(have.howTo) : view.ownerName ? uiString(view.ownerName) : '', WHITE, UI_KIT.tagFont, LEFT);
        const infused = tallyInfuseBadgeOf(view.infuseLevel);
        write(infuse, 'infuse', infused ? `Lv${infused.slice(2)}` : '', theme ? (infused === 'lv8' ? theme.infuse.lv8Color : theme.infuse.lv5Color) : WHITE, UI_KIT.tagFont, RIGHT);

        // 橫式小卡中間只剩兩行，用小一級的字
        const small = size === 'large' ? UI_KIT.buttonFont : UI_KIT.tagFont;
        const status = have.kind === 'unowned' ? T.unowned
            : view.state?.kind === 'unavailable' ? view.state.short
                : state === 'locked' ? T.locked : view.deployed ? T.deployed : null;
        write(flag, 'flag', status ? uiString(status) : '', state === 'unavailable' ? [255, 190, 178, 255] : GOLD, small, size === 'slot' ? undefined : RIGHT);

        const match = view.matchup;
        const style = match && match.kind !== 'even' ? MATCHUP[match.kind] : null;
        // slot 太窄只放圖形，原因長按看
        write(matchup, 'matchup', !style ? '' : size === 'slot' ? style.mark : `${style.mark}${uiString(style.text)}`, style?.ink ?? WHITE, small, LEFT);
        if (size === 'cell') boxes.reason = { x: 0, y: -height / 2 - px(TALLY_REASON_CSS / 2), w: width, h: px(TALLY_REASON_CSS - 2) };
        write(reason, 'reason', match && style ? uiString(match.reason) : '', style?.ink ?? WHITE);
        // 卡內有字的那幾行才壓暗，其餘露出卡圖
        shade.clear();
        shade.fillColor = color(SHADE);
        for (const [y, h] of lines) if (y > -height / 2) shade.rect(-width * 0.45, y - h / 2, width * 0.9, h);
        shade.fill();

        lock.clear();
        if (state === 'locked') {
            // 橫式放在判定的位置，才不會壓到兵糧；窄版放中間
            const spot = size === 'slot' || style ? null : boxes.matchup;
            lock.node.setPosition(spot ? spot.x - spot.w / 2 + px(9) : 0, spot ? spot.y : px(6), 0);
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
    };

    void loadTallyCardTheme().then((loaded) => { theme = loaded; draw(); });
    const destroy = uiLifetime(parent, node, draw, () => {
        alive = false;
        release();
    });

    return {
        node,
        update: (next) => { view = next; draw(); },
        place: (x, y, nextWidth) => {
            width = nextWidth;
            node.setPosition(x, y, 0);
            draw();
            return width * tallyCardRatio(size) + (size === 'cell' && view.matchup && view.matchup.kind !== 'even' ? uiPx(TALLY_REASON_CSS) : 0);
        },
        destroy,
    };
}
