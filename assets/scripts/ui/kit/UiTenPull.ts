// @spec-source → 十連開獎分鏡（UIUX 專家 2026-12-26）；docs/ui-ux/ui-kit-interface.md (doc_other_4292)
/**
 * UiTenPull — the ten-pull show: light, card backs, flips, close-ups of SSR and better, then all ten with the buttons.
 * Display only: the draw, the roster and the payment are finished before this opens.
 */
import { BlockInputEvents, Color, Graphics, Node, Tween, tween, UIOpacity, Vec3 } from 'cc';
import { GeneralArtView } from '../components/GeneralArtView';
import { MaterialPlate } from '../components/MaterialPlate';
import { drawHeroRays, drawRoyalBackdrop } from '../core/GachaTenPortraitFx';
import { resolveGachaArtId } from '../core/GeneralAvatarLoader';
import { balancedLines } from '../core/OnboardingCardLogic';
import { setMaterialScope } from '../core/MaterialPlateLogic';
import { currentScreenCssScale } from '../core/ReadableText';
import { mountUiButton, type UiButtonHandle } from './UiButton';
import { UI_KIT, type UiBox } from './UiKitLogic';
import { uiHostInsets, uiHostSize, uiInk, uiLabel, uiLifetime, uiNode, uiPlace, uiPress, uiPx, uiString, uiWrite } from './UiKitNodes';
import type { UiText } from './UiKitTypes';
import {
    isTopRarity, tenPullFlipped, tenPullLayout, tenPullSeconds, tenPullSkip, tenPullSteps, tenPullTap, type TenPullStep,
} from './UiTenPullLogic';

const GOLD = '#E4B85C';
const SILVER = '#DCE8FF';
const RARITY_TAG: Readonly<Record<string, string>> = { N: '#5E676D', R: '#2A6496', SR: '#6B3FA0', SSR: '#8F5A00', UR: '#A3223A' };
const NEW_TAG = '#1F6B45';
const T = {
    skip: { key: 'ui.opening.intro.skip', zhTW: '略過' },
    tap: { key: 'ui.gacha.reveal.tap_continue', zhTW: '點擊畫面繼續' },
    heart: (text: string): UiText => ({ key: 'ui.drawres.heart', zhTW: '心裡話：{0}', args: [text] }),
} as const;
const hex = (value: string): Color => new Color().fromHEX(value);

export interface TenPullCard {
    id: string; name: string; title: string; rarity: string; stars: number;
    badge: 'new' | 'dup' | null; badgeLabel: string;
    line: string; os: string;
}
export interface TenPullView {
    title: string; sub: string;
    cards: TenPullCard[];
    /** null = this pool has no way back to the lobby */
    back: string | null;
    keep: string;
    again: { label: string; cost: string } | null;
    notice: string; noticeButton: string;
}
export interface TenPullHandlers {
    onLobby(): void; onKeep(): void; onAgain(): void; onStarUp(): void;
    /** A hero is on stage; `picked` = the player tapped the card, not the show */
    onHero(index: number, picked: boolean): void;
    /** All ten are face up */
    onSettled(): void;
}
export interface TenPullHandle {
    readonly node: Node;
    /** Same cards, new texts */
    update(view: TenPullView): void;
    destroy(): void;
}

interface CardNodes { root: Node; back: Node; face: Node; paint(card: TenPullCard, box: UiBox): void }

function drawTag(g: Graphics, box: UiBox, color: string): void {
    uiPlace(g.node, box);
    g.clear();
    g.fillColor = hex(color);
    g.roundRect(-box.w / 2, -box.h / 2, box.w, box.h, box.h / 2);
    g.fill();
}

function darken(g: Graphics, box: UiBox, alpha: number): void {
    g.clear();
    g.fillColor = new Color(6, 14, 38, alpha);
    g.rect(-box.w / 2, -box.h / 2, box.w, box.h);
    g.fill();
}

/** Soft ball of light: faint rings adding up towards the middle */
function drawGlow(g: Graphics, radius: number, color: string): void {
    const tint = hex(color);
    g.clear();
    for (let i = 10; i > 0; i -= 1) {
        g.fillColor = new Color(tint.r, tint.g, tint.b, 36);
        g.circle(0, 0, radius * i / 10);
        g.fill();
    }
}

const EMBLEM_NAVY = '#12306F';

/** Tiger head of the tally: gold shape, features cut out in the colour of the card back */
function drawEmblem(g: Graphics, size: number): void {
    const u = size;
    const poly = (points: readonly number[][]): void => {
        points.forEach(([x, y], i) => { if (i === 0) g.moveTo(x * u, y * u); else g.lineTo(x * u, y * u); });
        g.close();
        g.fill();
    };
    const bar = (x: number, y: number, w: number, h: number): void => {
        g.roundRect((x - w / 2) * u, (y - h / 2) * u, w * u, h * u, h * u * 0.4);
        g.fill();
    };
    g.clear();
    g.fillColor = hex(GOLD);
    for (const side of [-1, 1]) { g.circle(side * 0.33 * u, 0.33 * u, 0.15 * u); g.fill(); }
    g.ellipse(0, 0, 0.47 * u, 0.42 * u);
    g.fill();
    g.fillColor = hex(EMBLEM_NAVY);
    for (const side of [-1, 1]) {
        g.circle(side * 0.33 * u, 0.33 * u, 0.07 * u);
        g.fill();
        poly([[side * 0.1, 0], [side * 0.3, 0.1], [side * 0.27, -0.03], [side * 0.17, -0.06]]);
        poly([[side * 0.46, 0.02], [side * 0.34, -0.02], [side * 0.45, -0.05]]);
        poly([[side * 0.43, -0.13], [side * 0.3, -0.13], [side * 0.39, -0.2]]);
    }
    // The three strokes on the forehead
    bar(0, 0.33, 0.2, 0.04);
    bar(0, 0.24, 0.26, 0.04);
    bar(0, 0.15, 0.16, 0.04);
    bar(0, 0.24, 0.045, 0.2);
    poly([[-0.09, -0.09], [0.09, -0.09], [0, -0.18]]);
    g.strokeColor = hex(EMBLEM_NAVY);
    g.lineWidth = 0.035 * u;
    g.moveTo(-0.18 * u, -0.22 * u);
    g.quadraticCurveTo(-0.08 * u, -0.32 * u, 0, -0.2 * u);
    g.quadraticCurveTo(0.08 * u, -0.32 * u, 0.18 * u, -0.22 * u);
    g.stroke();
}

function mountCard(parent: Node, index: number): CardNodes {
    const root = uiNode(parent, `TenPullCard:${index}`);
    const back = uiNode(root, 'Back');
    const emblem = uiNode(back, 'Emblem').addComponent(Graphics);
    const face = uiNode(root, 'Face');
    const avatar = uiNode(face, 'Avatar');
    const art = avatar.addComponent(GeneralArtView);
    const frame = uiNode(face, 'Frame').addComponent(Graphics);
    const tag = uiNode(face, 'RarityTag').addComponent(Graphics);
    const rarity = uiLabel(tag.node, 'Text');
    const name = uiLabel(face, 'Name');
    const stars = uiLabel(face, 'Stars');
    const badge = uiNode(face, 'BadgeTag').addComponent(Graphics);
    const badgeText = uiLabel(badge.node, 'Text');
    let shown = '';
    const paint = (card: TenPullCard, box: UiBox): void => {
        const px = uiPx;
        uiPlace(root, box);
        for (const side of [back, face]) uiPlace(side, { x: 0, y: 0, w: box.w, h: box.h });
        MaterialPlate.attach(back, { kind: 'panel', material: 'titan', keep: ['Emblem'] });
        drawEmblem(emblem, Math.min(box.w, box.h) * 0.6);
        MaterialPlate.attach(face, { kind: 'panel', material: 'porcelain', keep: ['Avatar', 'Frame', 'RarityTag', 'BadgeTag'] });

        // Low cards (small phones) keep two rows: rarity with the badge beside it, then the name
        const low = box.h < px(80);
        const pad = px(low ? 6 : 10);
        const side = Math.min(box.h - pad * 2, box.w * 0.46);
        uiPlace(avatar, { x: -box.w / 2 + pad + side / 2, y: 0, w: side, h: side });
        const textW = box.w - side - pad * 2 - px(6);
        const x = box.w / 2 - pad - textW / 2;
        const rows = low ? 2 : 4;
        const line = Math.min(px(24), (box.h - pad * 2) / rows);
        const at = (row: number): UiBox => ({ x, y: ((rows - 1) / 2 - row) * line, w: textW, h: line });
        const chipH = Math.min(line, px(18));
        const chipW = Math.min(low ? textW * 0.48 : textW, px(44));
        drawTag(tag, { ...at(0), x: low ? x - textW / 2 + chipW / 2 : x, w: chipW, h: chipH }, RARITY_TAG[card.rarity] ?? RARITY_TAG.N);
        uiWrite(rarity, card.rarity, { x: 0, y: 0, w: chipW, h: chipH }, UI_KIT.tagFont);
        uiWrite(name, card.name, at(1), UI_KIT.bodyFont);
        uiInk(name, 'porcelain');
        stars.node.active = !low;
        uiWrite(stars, '★'.repeat(card.stars), at(2), UI_KIT.tagFont);
        stars.color = hex(RARITY_TAG.SSR);
        badge.node.active = card.badge !== null;
        if (card.badge) {
            const badgeW = Math.min(low ? textW * 0.48 : textW, px(52));
            drawTag(badge, { ...at(low ? 0 : 3), x: low ? x + textW / 2 - badgeW / 2 : x, w: badgeW, h: chipH }, card.badge === 'new' ? NEW_TAG : RARITY_TAG.N);
            uiWrite(badgeText, card.badgeLabel, { x: 0, y: 0, w: badgeW, h: chipH }, UI_KIT.tagFont);
        }
        for (const label of [rarity, badgeText]) { label.color = Color.WHITE; label.isBold = true; }

        frame.clear();
        if (isTopRarity(card.rarity)) {
            frame.strokeColor = hex(GOLD);
            frame.lineWidth = px(3);
            frame.roundRect(-box.w / 2 + px(2), -box.h / 2 + px(2), box.w - px(4), box.h - px(4), px(10));
            frame.stroke();
        }
        if (shown !== card.id) {
            shown = card.id;
            void resolveGachaArtId(card.id).then((id) => { if (art.node?.isValid && shown === card.id) void art.show(id, 'avatar'); });
        }
    };
    return { root, back, face, paint };
}

/** `replay` false opens straight on the overview (the same ten drawn again after a rebuild) */
export function mountTenPull(parent: Node, first: TenPullView, on: TenPullHandlers, replay = true): TenPullHandle {
    const root = uiNode(parent, 'UiTenPull');
    setMaterialScope(root, 'porcelain');
    root.addComponent(BlockInputEvents);
    const board = uiNode(root, 'Board');
    const title = uiLabel(board, 'Title');
    const sub = uiLabel(board, 'Sub');
    const notice = uiNode(board, 'Notice');
    const noticeText = uiLabel(notice, 'Text');
    const cards = first.cards.map((_, i) => mountCard(board, i));
    const dim = uiNode(root, 'Dim').addComponent(Graphics);
    const light = uiNode(root, 'Light');
    const lightCore = uiNode(light, 'Core').addComponent(Graphics);
    const stage = uiNode(root, 'Stage');
    const shade = uiNode(stage, 'Shade').addComponent(Graphics);
    const heroArt = uiNode(stage, 'HeroArt');
    const heroView = heroArt.addComponent(GeneralArtView);
    const heroFade = heroArt.addComponent(UIOpacity);
    const heroTag = uiNode(stage, 'HeroRarity').addComponent(Graphics);
    const heroRarity = uiLabel(heroTag.node, 'Text');
    const heroName = uiLabel(stage, 'HeroName');
    const heroPlate = uiNode(stage, 'HeroLine');
    const heroLine = uiLabel(heroPlate, 'Text');
    const hint = uiLabel(stage, 'Hint');
    drawRoyalBackdrop(root, board);

    let view = first;
    const ranks = first.cards.map((c) => ({ rarity: c.rarity, isNew: c.badge === 'new' }));
    const steps = tenPullSteps(ranks);
    const end = steps.length - 1;
    const plain = !ranks.some((r) => isTopRarity(r.rarity));
    let at = replay ? 0 : end;
    let since = Date.now();
    /** Card opened by the player from the overview */
    let picked: number | null = null;
    let skipping = false;
    let alive = true;
    let artShown = '';
    const clock = { t: 0 };

    const step = (): TenPullStep => steps[at];
    const heroIndex = (): number | null => { const s = step(); return picked ?? (s.kind === 'spotlight' ? s.card : null); };
    const elapsed = (): number => (Date.now() - since) / 1000;

    const buttons: Record<'skip' | 'keep' | 'again' | 'back' | 'starUp', UiButtonHandle> = {
        skip: mountUiButton(root, { id: 'tenPull.skip', role: 'secondary', text: T.skip }, () => skip()),
        keep: mountUiButton(board, { id: 'tenPull.keep', role: 'primary' }, () => on.onKeep()),
        again: mountUiButton(board, { id: 'tenPull.again', role: 'secondary' }, () => on.onAgain()),
        back: mountUiButton(board, { id: 'tenPull.back', role: 'secondary' }, () => on.onLobby()),
        starUp: mountUiButton(notice, { id: 'tenPull.starUp', role: 'secondary' }, () => on.onStarUp()),
    };
    const place = (name: keyof typeof buttons, where: UiBox | null, text: string): void => {
        const button = buttons[name];
        button.node.active = where !== null;
        if (!where) return;
        button.update({ id: `tenPull.${name}`, role: name === 'keep' ? 'primary' : 'secondary', text: { literal: text } });
        button.place(where.x, where.y, where.w, where.h);
    };

    const drawHero = (card: TenPullCard, box: ReturnType<typeof tenPullLayout>['hero'], whole: UiBox): void => {
        const px = uiPx;
        darken(shade, whole, 255);
        uiPlace(heroArt, box.art);
        drawHeroRays(stage, heroArt, !isTopRarity(card.rarity)).setSiblingIndex(1);
        drawTag(heroTag, box.rarity, RARITY_TAG[card.rarity] ?? RARITY_TAG.N);
        uiWrite(heroRarity, card.rarity, { x: 0, y: 0, w: box.rarity.w, h: box.rarity.h }, UI_KIT.bodyFont);
        uiWrite(heroName, [card.title, card.name].filter(Boolean).join('　'), box.name, 26);
        for (const label of [heroRarity, heroName]) { label.color = Color.WHITE; label.isBold = true; }
        const words = [card.line, picked !== null && card.os ? uiString(T.heart(card.os)) : ''].filter(Boolean).join('\n');
        heroPlate.active = words !== '';
        uiPlace(heroPlate, box.line);
        MaterialPlate.attach(heroPlate, { kind: 'bubble' });
        const lineW = box.line.w - px(24);
        // Own line breaks: a closing quote never stands alone
        const broken = words.split('\n').map((part) => balancedLines(part, lineW, Math.ceil(px(UI_KIT.bodyFont)))).join('\n');
        uiWrite(heroLine, broken, { x: 0, y: 0, w: lineW, h: box.line.h - px(12) }, UI_KIT.bodyFont, true);
        uiInk(heroLine, 'porcelain', false);
        uiWrite(hint, uiString(T.tap), box.hint, UI_KIT.buttonFont);
        hint.color = Color.WHITE;
        if (artShown === card.id) return;
        artShown = card.id;
        heroView.clear();
        void resolveGachaArtId(card.id).then((id) => { if (heroView.node?.isValid && artShown === card.id) void heroView.show(id, 'full'); });
    };

    const draw = (): void => {
        const size = uiHostSize(parent);
        if (!alive || !root.isValid || size.width <= 0) return;
        const px = uiPx;
        const whole: UiBox = { x: 0, y: 0, w: size.width, h: size.height };
        for (const node of [root, board, stage]) uiPlace(node, whole);
        const has = { back: view.back !== null, notice: view.notice !== '', again: view.again !== null };
        const box = tenPullLayout(size, uiHostInsets(parent), currentScreenCssScale(), cards.length, has);
        const now = step();
        const settled = now.kind === 'overview';

        uiWrite(title, view.title, box.title, 20);
        uiWrite(sub, view.sub, box.sub, UI_KIT.buttonFont);
        for (const label of [title, sub]) { label.color = Color.WHITE; label.isBold = label === title; label.node.active = settled; }
        notice.active = settled && box.notice !== null;
        if (box.notice) {
            const buttonW = view.noticeButton ? px(96) : 0;
            uiPlace(notice, box.notice);
            MaterialPlate.attach(notice, { kind: 'info', keep: ['UiButton:tenPull.starUp'] });
            uiWrite(noticeText, view.notice, { x: -buttonW / 2, y: 0, w: box.notice.w - buttonW - px(20), h: box.notice.h }, UI_KIT.buttonFont);
            uiInk(noticeText, 'porcelain');
            place('starUp', buttonW ? { x: box.notice.w / 2 - buttonW / 2, y: 0, w: buttonW, h: box.notice.h } : null, view.noticeButton);
        }
        cards.forEach((card, i) => {
            card.paint(view.cards[i], box.cards[i]);
            card.root.active = now.kind !== 'summon';
            card.face.active = tenPullFlipped(steps, at, i);
            card.back.active = !card.face.active;
        });

        place('keep', settled ? box.keep : null, view.keep);
        place('again', settled ? box.again : null, [view.again?.label, view.again?.cost].filter(Boolean).join('\n'));
        place('back', settled ? box.back : null, view.back ?? '');
        place('skip', settled ? null : box.skip, uiString(T.skip));

        light.active = now.kind === 'summon';
        dim.node.active = light.active;
        if (light.active) {
            darken(dim, whole, 200);
            drawHeroRays(light, lightCore.node, plain);
            drawGlow(lightCore, px(70), plain ? SILVER : GOLD);
        }
        const hero = heroIndex();
        stage.active = hero !== null;
        board.active = hero === null;
        if (hero !== null) drawHero(view.cards[hero], box.hero, whole);
    };

    const stopMotion = (): void => {
        Tween.stopAllByTarget(clock);
        Tween.stopAllByTarget(heroFade);
        for (const node of [light, ...cards.map((c) => c.root)]) {
            Tween.stopAllByTarget(node);
            if (node.isValid) node.setScale(1, 1, 1);
        }
        if (heroFade.isValid) heroFade.opacity = 255;
    };
    const wait = (): void => {
        if (step().kind !== 'overview') tween(clock).delay(tenPullSeconds(step())).call(advance).start();
    };
    const advance = (): void => go(skipping ? end : Math.min(at + 1, end));
    const go = (next: number): void => {
        if (!alive || next === at) return;
        stopMotion();
        at = next;
        since = Date.now();
        draw();
        play();
    };
    const fadeHero = (): void => {
        heroFade.opacity = 0;
        tween(heroFade).to(0.6, { opacity: 255 }).start();
    };

    const play = (): void => {
        const now = step();
        wait();
        if (now.kind === 'summon') {
            light.setScale(0.1, 0.1, 1);
            tween(light).to(tenPullSeconds(now), { scale: new Vec3(1, 1, 1) }, { easing: 'quadOut' }).start();
        } else if (now.kind === 'deal') {
            cards.forEach(({ root: card }, i) => {
                const home = card.position.clone();
                card.setPosition(0, 0, 0);
                card.setScale(0.3, 0.3, 1);
                tween(card).delay(i * 0.02).to(0.3, { position: home, scale: new Vec3(1, 1, 1) }, { easing: 'quadOut' }).start();
            });
        } else if (now.kind === 'flip') {
            const card = cards[now.card];
            card.face.active = false;
            card.back.active = true;
            tween(card.root).to(0.1, { scale: new Vec3(0, 1, 1) })
                .call(() => { card.face.active = true; card.back.active = false; })
                .to(0.12, { scale: new Vec3(1, 1, 1) }).start();
        } else if (now.kind === 'spotlight') {
            fadeHero();
            on.onHero(now.card, false);
        } else on.onSettled();
    };

    const skip = (): void => {
        const next = tenPullSkip(steps, at, elapsed(), ranks);
        if (next === at) return;
        skipping = true;
        go(next);
    };
    const tap = (): void => {
        if (picked !== null) { picked = null; stopMotion(); draw(); return; }
        if (tenPullTap(steps, at, elapsed()) !== at) advance();
    };
    const pick = (index: number): void => {
        if (step().kind !== 'overview' || picked !== null) { tap(); return; }
        picked = index;
        draw();
        fadeHero();
        on.onHero(index, true);
    };

    const press = (node: Node, onTap: () => void, stopPropagation: boolean): (() => void) =>
        uiPress(node, { tap: onTap, wantsLongPress: () => false, longPress: () => undefined, stopPropagation });
    const releases = [press(root, tap, false), ...cards.map((card, i) => press(card.root, () => pick(i), true))];
    const destroy = uiLifetime(parent, root, () => { stopMotion(); draw(); wait(); }, () => {
        stopMotion();
        alive = false;
        for (const release of releases) release();
        for (const button of Object.values(buttons)) button.destroy();
    });
    draw();
    if (replay) play();

    return { node: root, update: (next) => { view = next; draw(); }, destroy };
}
