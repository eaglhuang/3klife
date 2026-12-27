// @spec-source → docs/ui-ux/ui-scene-hub-interface.md (doc_other_4294) v0.2
/**
 * UiSceneHub — 可捲動據點：一段場景一個功能；直拿往下接段，橫拿往右接段。
 * 右上返回（共用返回鈕，UiBackButton）、右下「速往」開清單（方鈕，上圖示下文字）；最多同時留 5 張場景圖。底列由畫面自己畫，這裡只避開。
 */
import { BlockInputEvents, Color, Graphics, Label, Node, Rect, Size, Sprite, SpriteFrame, Tween, tween, UIOpacity, UITransform, Vec2 } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { MaterialPlate } from '../components/MaterialPlate';
import { mountUiButton } from './UiButton';
import { mountBackButton, type UiBackButtonHandle } from './UiBackButton';
import {
    hubAnchorOf, hubArtPlan, hubCurrent, hubHasBadge, hubHitBox, hubJump, hubLength, hubLock, hubPoint, hubRestore, hubSlots,
    type HubAnchor, type HubOrientation, type HubSlot,
} from './UiHubLogic';
import type { HubArtPort, HubBadge, HubEntrance, HubEvent, HubHandle, HubPorts, HubSection, HubView } from './UiHubTypes';
import { uiBadgeText, UI_KIT } from './UiKitLogic';
import {
    uiDrawLock, uiFillMiddle, uiHostInsets, uiHostSize, uiInk, uiLabel, uiLifetime, uiMaterial, uiNode, uiPlace, uiPress, uiPx,
    uiScroll, uiScrollSize, uiString, uiWrite, UI_SCROLLING, UI_WHITE, type UiScroll,
} from './UiKitNodes';
import type { UiText } from './UiKitTypes';
import { mountUiLoading } from './UiStatus';
import { coverCrop } from './UiTallyLogic';

const T = {
    quick: { key: 'ui.hub.quick', zhTW: '速往' },
    fold: { key: 'ui.hub.fold', zhTW: '收起' },
    loading: { key: 'ui.hub.loading', zhTW: '場景載入中' },
} as const;
const JUMP_SECONDS = 0.35;
const BUBBLE_SECONDS = 4;
/** 段與段接縫的月門圖集（與 life/hub-link 同一張 1024 圖）；月門在圖內的矩形 */
const GATE_ATLAS = 'life/hub-link/hub_link_atlas_1024';
const GATE_RECT = { x: 16, y: 16, w: 992, h: 331 };
/** 橫拿交界用的直立廊柱（同一張圖集），寬度窄、照原比例 */
const PILLAR_RECT = { x: 768, y: 380, w: 240, h: 612 };
const PILLAR_CSS = 56;
/** 段落銜接的雲霧（柔邊半透明，整張使用） */
const MIST_PATH = 'life/hub-link/hub_prop_mist';
/** 直拿月門收成段寬的一半比例（置中），高度照比例跟著縮；腳位在 UiHubLogic 的 feetY 讓出 */
const GATE_PORTRAIT_SCALE = 0.6;
/** 雲霧半透明：255 的一半 */
const MIST_ALPHA = 128;
/** 圖沒載到時的淡底 */
const BASE = new Color(214, 224, 222, 255);
const DIM = new Color(12, 20, 28, 120);
const ALERT = new Color(179, 38, 30, 255);
const BUBBLE = new Color(250, 248, 242, 240);
const ROPE = new Color(150, 118, 70, 255);
/** 掛牌標題用專案內明體（走 ResourceManager） */
const SIGN_FONT = 'fonts/notoserif_tc/notoserif_tc';
const PIP_ON = new Color(70, 160, 190, 255);
const PIP_OFF = new Color(200, 208, 206, 255);
const SIGN_SIZE = 22;
/** 速往方鈕的邊長（css px）；返回鈕見 UiBackButton */
const SQUARE = 56;
/** 左右各讓出方鈕寬＋邊距 */
const SIDE_KEEP = SQUARE + 20;

interface SectionNodes { root: Node; art: Sprite; bubbles: Node[]; loading: (() => void) | null }

let ownerSeq = 0;

/** backHost：返回鈕掛的節點（預設＝據點自己）；要蓋在上層暗幕之上時由畫面指定 */
export function mountSceneHub(parent: Node, first: HubView, ports: HubPorts, onEvent: (event: HubEvent) => void, backHost?: Node): HubHandle {
    const owner = `uikit.hub.${++ownerSeq}`;
    const root = uiNode(parent, 'UiSceneHub');
    root.addComponent(BlockInputEvents);
    const list = uiScroll(root, 'Sections');
    let view = first;
    let alive = true;
    let paused = false;
    let jumping = false;
    let slots: HubSlot[] = [];
    let ids: string[] = [];
    let sections: SectionNodes[] = [];
    let seams: Node[] = [];
    let side: HubOrientation = 'portrait';
    let current = -1;
    let announced: string | null = null;
    let viewLengthDrawn = 0;
    let back: UiBackButtonHandle | null = null;
    let quick: SquareButton | null = null;
    let sheet: { node: Node; close: () => void } | null = null;
    /** 場景圖代號 → 圖；undefined＝載入中，null＝載不到 */
    const frames = new Map<string, SpriteFrame | null | undefined>();
    const bubbleClock = { t: 0 };
    const jumpClock = { t: 0 };
    let jumpDone: ((ok: boolean) => void) | null = null;
    /** 直拿尾端地面的高（換算後），算捲動長度用 */
    let edgeTail = 0;

    const emit = (event: HubEvent): void => { if (alive) onEvent(event); };
    const viewLength = (): number => (side === 'landscape' ? uiHostSize(parent).width : uiHostSize(parent).height);
    const offsetNow = (): number => {
        const at = list.scroll.getScrollOffset?.();
        return Math.max(0, side === 'landscape' ? -(at?.x ?? 0) : at?.y ?? 0);
    };
    const offsetVec = (offset: number): Vec2 => (side === 'landscape' ? new Vec2(offset, 0) : new Vec2(0, offset));
    const lead = (): number => (side === 'landscape' ? uiHostInsets(parent).left : uiHostInsets(parent).top);
    // 跳段時的上緣要避開頂列與暗幕（掛牌不壓到頂列）；直拿才加，橫拿沿用安全區
    const jumpLead = (): number => lead() + (side === 'landscape' ? 0 : uiPx(view.topClear ?? 0));
    const sizeOf = (index: number): { width: number; height: number } => (side === 'landscape'
        ? { width: slots[index].height, height: uiHostSize(parent).height }
        : { width: uiHostSize(parent).width, height: slots[index].height });
    const artIdOf = (index: number): string => view.sections[index].art[side].id;

    const showArt = (index: number): void => {
        const nodes = sections[index];
        if (!nodes?.root.isValid) return;
        const frame = frames.get(artIdOf(index));
        if (frame) nodes.art.spriteFrame = frame;
        else clearArt(nodes.art);
        // 圖的比例和這段不同時等比填滿、裁掉多的，不拉扁
        const size = sizeOf(index);
        const crop = coverCrop({ w: frame?.originalSize?.width ?? 0, h: frame?.originalSize?.height ?? 0 }, { w: size.width, h: size.height });
        uiPlace(nodes.art.node, { x: 0, y: 0, w: crop.w, h: crop.h });
        if (frame) {
            nodes.art.type = Sprite.Type.FILLED;
            uiFillMiddle(nodes.art, crop.horizontal, crop.range);
        }
        nodes.art.node.active = !!frame;
        if (frame !== undefined) { nodes.loading?.(); nodes.loading = null; }
    };

    const releaseUnused = (keep: ReadonlySet<string>): void => {
        for (const id of Array.from(frames.keys())) {
            // 還在載的先留著，載完會再檢查一次
            if (keep.has(id) || frames.get(id) === undefined) continue;
            sections.forEach((nodes, i) => { if (view.sections[i] && artIdOf(i) === id) clearArt(nodes.art); });
            ports.art.release(id, owner);
            frames.delete(id);
        }
    };

    const loadArt = async (index: number): Promise<void> => {
        const id = artIdOf(index);
        if (frames.has(id)) { showArt(index); return; }
        frames.set(id, undefined);
        const nodes = sections[index];
        const loading = mountUiLoading(nodes.root, { scope: 'inline', state: { kind: 'loading', text: T.loading } }, () => undefined);
        nodes.loading = () => loading.destroy();
        const got = await ports.art.acquire(id, owner).catch(() => null);
        if (!alive) { ports.art.release(id, owner); return; }
        frames.set(id, got);
        view.sections.forEach((_, i) => { if (artIdOf(i) === id) showArt(i); });
        follow();
    };

    const follow = (): void => {
        if (!alive || slots.length === 0 || jumping) return;
        const now = hubCurrent(slots, offsetNow(), viewLength());
        current = now;
        const held = new Set(view.sections.flatMap((_, i) => (frames.has(artIdOf(i)) ? [i] : [])));
        const plan = hubArtPlan(now, slots.length, held);
        const dropped = new Set(plan.drop);
        const keep = new Set(view.sections.flatMap((_, i) => (held.has(i) && !dropped.has(i) ? [artIdOf(i)] : [])));
        releaseUnused(keep);
        for (const i of plan.load) void loadArt(i);
        for (const i of held) if (!dropped.has(i)) showArt(i);
        const id = ids[now];
        const before = announced;
        announced = id;
        // 剛打開不算換段
        if (before !== null && before !== id) emit({ type: 'sectionChange', section: id });
    };

    /** 每段都有一個氣泡；同一段有多句才輪流 */
    const turnBubbles = (): void => {
        Tween.stopAllByTarget(bubbleClock);
        let turn = 0;
        const next = (): void => {
            sections.forEach((nodes) => nodes.bubbles.forEach((bubble, i) => { if (bubble.isValid) bubble.active = !paused && i === turn % nodes.bubbles.length; }));
            turn++;
        };
        next();
        if (!paused && sections.some((nodes) => nodes.bubbles.length > 1)) tween(bubbleClock).by(BUBBLE_SECONDS, { t: 1 }).call(next).union().repeatForever().start();
    };

    const finishJump = (ok: boolean): void => {
        Tween.stopAllByTarget(jumpClock);
        const done = jumpDone;
        jumpDone = null;
        jumping = false;
        done?.(ok);
    };
    const jumpTo = (offset: number): Promise<boolean> => new Promise((resolve) => {
        finishJump(false);
        jumpDone = resolve;
        // 途中經過的段不載
        jumping = true;
        list.scroll.scrollToOffset?.(offsetVec(offset), JUMP_SECONDS, true);
        tween(jumpClock).delay(JUMP_SECONDS + 0.05).call(() => { finishJump(true); follow(); }).start();
    });

    const openQuick = (): void => {
        if (sheet) { sheet.close(); return; }
        quick?.set(T.fold);
        sheet = mountQuickSheet(root, view, current, (index) => {
            sheet?.close();
            void jumpTo(hubJump(slots, index, viewLength(), jumpLead(), undefined, edgeTail));
        }, () => { sheet = null; quick?.set(T.quick); });
    };

    const draw = (): void => {
        const host = uiHostSize(parent);
        if (!alive || host.width <= 0 || host.height <= 0) return;
        const anchor: HubAnchor | null = slots.length > 0 ? hubAnchorOf(slots, offsetNow(), viewLengthDrawn) : null;
        finishJump(false);
        sheet?.close();
        uiPlace(root, { x: 0, y: 0, w: host.width, h: host.height });
        side = host.width > host.height ? 'landscape' : 'portrait';
        const across = side === 'landscape';
        viewLengthDrawn = across ? host.width : host.height;
        list.scroll.horizontal = across;
        list.scroll.vertical = !across;
        list.content.getComponent(UITransform)?.setAnchorPoint(across ? 0 : 0.5, across ? 0.5 : 1);
        const oldIds = ids;
        const px = uiPx;
        // 直拿頂部留白（edge.lead）與尾端地面（edge.tail）；橫拿沒有
        const edgeLead = across ? 0 : px(view.edge?.lead ?? 0);
        edgeTail = across ? 0 : px(view.edge?.tail ?? 0);
        slots = hubSlots(view.sections, across ? host.height : host.width, side, edgeLead);
        ids = slots.map((slot) => slot.id);

        sections.forEach((nodes) => { nodes.loading?.(); nodes.root.destroy(); });
        seams.forEach((node) => node.destroy());
        seams = [];
        uiScrollSize(list, { x: 0, y: 0, w: host.width, h: host.height }, hubLength(slots, edgeTail));
        sections = view.sections.map((section, i) => buildSection(list, section, slots[i], sizeOf(i), side, ports, emit, owner));
        // 雲霧接在段與段之間：放在段的後面（蓋住硬切處），不跟著段的底層畫
        seams = buildSeamMists(list, slots, sizeOf, side, owner);

        const insets = uiHostInsets(parent);

        const low = -host.height / 2 + Math.max(insets.bottom, px(view.bottomBar)) + px(UI_KIT.gap + SQUARE / 2);
        const edge = px(12);
        back?.destroy();
        quick?.node.destroy();
        // 返回固定右上角；速往開著先只關速往，否則回上一頁
        back = mountBackButton(backHost ?? root, () => { if (sheet) sheet.close(); else emit({ type: 'back' }); });
        quick = mountSquare(root, 'hub.quick', T.quick, view.sections.some(hubHasBadge), openQuick);
        quick.node.setPosition(host.width / 2 - insets.right - edge - px(SQUARE) / 2, low, 0);
        quick.node.active = view.sections.length > 1;

        if (slots.length === 0) { releaseUnused(new Set()); return; }
        const opening = Math.max(0, ids.indexOf(view.openAt ?? ids[0]));
        const offset = anchor ? hubRestore(slots, viewLength(), anchor, oldIds, edgeTail) : hubJump(slots, opening, viewLength(), lead(), undefined, edgeTail);
        list.scroll.scrollToOffset?.(offsetVec(offset), 0);
        const before = anchor?.section;
        current = ids.indexOf(before ?? '');
        follow();
        turnBubbles();
    };

    list.node.on(UI_SCROLLING, follow);
    const destroy = uiLifetime(parent, root, draw, () => {
        alive = false;
        finishJump(false);
        Tween.stopAllByTarget(bubbleClock);
        sheet?.close();
        sections.forEach((nodes) => nodes.loading?.());
        for (const [id, frame] of frames) if (frame !== undefined) ports.art.release(id, owner);
        frames.clear();
        services().resource.releaseByTag(`${owner}|prop`, { autoReleaseTexture: true });
        services().resource.releaseByTag(`${owner}|gate`, { autoReleaseTexture: true });
        services().resource.releaseByTag(`${owner}|mist`, { autoReleaseTexture: true });
    });
    draw();

    return {
        update: (next) => {
            // 換了據點就從頭開始，不沿用位置
            if (next.key !== view.key) { slots = []; ids = []; current = -1; announced = null; }
            view = next;
            draw();
        },
        scrollTo: (target) => {
            const index = view.sections.findIndex((section) => ('section' in target
                ? section.id === target.section : section.entrances.some((entrance) => entrance.id === target.entrance)));
            if (!alive || index < 0) return Promise.resolve(false);
            const hit = 'entrance' in target ? view.sections[index].entrances.find((entrance) => entrance.id === target.entrance)?.hit[side] : undefined;
            const focus = hit ? (side === 'landscape' ? hit.x + hit.width / 2 : hit.y + hit.height / 2) : undefined;
            return jumpTo(hubJump(slots, index, viewLength(), jumpLead(), focus, edgeTail));
        },
        setPaused: (next) => { paused = next; turnBubbles(); },
        destroy,
    };
}

function buildSection(list: UiScroll, section: HubSection, slot: HubSlot, size: { width: number; height: number }, side: HubOrientation, ports: HubPorts, emit: (event: HubEvent) => void, owner: string): SectionNodes {
    const px = uiPx;
    const { width, height } = size;
    const root = uiNode(list.content, `HubSection:${section.id}`);
    uiPlace(root, side === 'landscape'
        ? { x: slot.top + width / 2, y: 0, w: width, h: height }
        : { x: 0, y: -slot.top - height / 2, w: width, h: height });
    const base = uiNode(root, 'Base').addComponent(Graphics);
    base.fillColor = BASE;
    base.rect(-width / 2, -height / 2, width, height);
    base.fill();
    const title = uiLabel(root, 'Title');
    uiWrite(title, uiString(section.title), { x: 0, y: height * 0.2, w: width - px(48), h: px(32) }, 20);
    uiInk(title, 'porcelain');

    const art = uiNode(root, 'Art').addComponent(Sprite);
    art.sizeMode = Sprite.SizeMode.CUSTOM;
    art.node.active = false;

    // 段與段之間的月門：貼在這段的底（直拿）或右（橫拿）邊，框在段內，不蓋到下一段
    const gate = uiNode(root, 'Gate').addComponent(Sprite);
    gate.sizeMode = Sprite.SizeMode.CUSTOM;
    gate.node.active = false;
    const gateRect = side === 'landscape' ? PILLAR_RECT : GATE_RECT;
    void gateFrameOf(owner, gateRect).then((frame) => {
        if (!gate.node.isValid || !frame) return;
        gate.spriteFrame = frame;
        if (side === 'landscape') {
            // 直立廊柱：窄帶貼在段的右緣，照原比例
            const w = px(PILLAR_CSS);
            const h = w * gateRect.h / gateRect.w;
            uiPlace(gate.node, { x: width / 2 - w / 2, y: -height / 2 + h / 2, w, h });
        } else {
            // 直拿月門：收窄置中、照比例縮矮，站在牆前的人物腳位在上面讓出（見 NurtureHubModel）
            const w = width * GATE_PORTRAIT_SCALE;
            const band = w * GATE_RECT.h / GATE_RECT.w;
            uiPlace(gate.node, { x: 0, y: -height / 2 + band / 2, w, h: band });
        }
        gate.node.active = true;
    }).catch(() => undefined);
    const over = uiNode(root, 'Over').addComponent(Graphics);
    if (section.gate?.kind === 'locked') {
        over.fillColor = DIM;
        over.rect(-width / 2, -height / 2, width, height);
        over.fill();
    }

    for (const prop of section.props ?? []) {
        const at = hubPoint(prop.at[side], width, height);
        const tall = prop.height * height;
        const node = uiNode(root, `Prop:${prop.id}`);
        node.active = false;
        const sprite = node.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        // 圖載到才定大小（依圖比例），載不到就不畫
        void services().resource.loadSpriteFrame(prop.path, { tags: [`${owner}|prop`] }).then((frame) => {
            // Destroyed while loading: releaseByTag already ran, so give back this borrow here (PROG-2-12785)
            if (!node.isValid) { services().resource.releaseSpriteFrame(prop.path, frame, { autoReleaseTexture: true }); return; }
            sprite.spriteFrame = frame;
            const ratio = frame.originalSize.width / Math.max(1, frame.originalSize.height);
            uiPlace(node, { x: at.x, y: at.y + tall / 2, w: tall * ratio, h: tall });
            node.active = true;
        }).catch(() => undefined);
    }

    const bubbles: Node[] = [];
    for (const person of section.people ?? []) {
        const at = hubPoint(person.at[side], width, height);
        const tall = Math.max(px(UI_KIT.touch), person.height * height);
        // 左右兩欄留給浮在上面的方鈕（返回在右上、速往在右下）
        const aside = Math.max(0, width / 2 - px(SIDE_KEEP) - tall * 0.3);
        at.x = Math.max(-aside, Math.min(aside, at.x));
        const spot = uiNode(root, `Person:${person.id}`);
        uiPlace(spot, { x: at.x, y: at.y + tall / 2, w: tall * 0.6, h: tall });
        const body = uiNode(spot, 'Body');
        uiPlace(body, { x: 0, y: 0, w: tall * 0.6, h: tall });
        body.setScale(person.facing === 'left' ? -1 : 1, 1, 1);
        ports.showPerson(body, person.generalId);
        uiPress(spot, { tap: () => emit({ type: 'person', section: section.id, person: person.id }), longPress: () => undefined, wantsLongPress: () => false });
        if (person.bubble) bubbles.push(buildBubble(root, uiString(person.bubble), at.x, at.y + tall, width));
    }

    for (const entrance of section.entrances) buildEntrance(root, section, entrance, width, height, side, emit);
    // 氣泡浮在掛牌上面，但不擋點擊
    bubbles.forEach((bubble) => bubble.setSiblingIndex(root.children.length - 1));
    return { root, art, bubbles, loading: null };
}

/** 氣泡帶尖角，尖角貼在小人頭頂（x 是小人中心、y 是頭頂） */
function buildBubble(root: Node, text: string, x: number, y: number, width: number): Node {
    const px = uiPx;
    const node = uiNode(root, 'Bubble');
    const w = Math.min(px(200), px(24 + Array.from(text).length * 14));
    const lines = Math.ceil((Array.from(text).length * 14) / 176);
    const h = px(12 + Math.max(1, Math.min(3, lines)) * 19);
    const limit = Math.max(0, (width - w) / 2 - px(SIDE_KEEP));
    const cx = Math.max(-limit, Math.min(limit, x));
    uiPlace(node, { x: cx, y: y + h / 2 + px(4), w, h });
    const label = uiLabel(node, 'Text');
    uiWrite(label, text, { x: 0, y: 0, w: w - px(16), h: h - px(6) }, UI_KIT.buttonFont, true);
    MaterialPlate.attach(node, { kind: 'bubble', material: uiMaterial(root) });
    uiInk(label, uiMaterial(root), false);
    // 尖角：底邊往下伸到頭頂
    const tip = uiNode(node, 'Tail').addComponent(Graphics);
    const apex = Math.max(-w / 2 + px(10), Math.min(w / 2 - px(10), x - cx));
    tip.fillColor = BUBBLE;
    tip.moveTo(apex - px(7), -h / 2 + 1);
    tip.lineTo(apex, -h / 2 - px(4));
    tip.lineTo(apex + px(7), -h / 2 + 1);
    tip.close();
    tip.fill();
    node.active = false;
    return node;
}

function buildEntrance(root: Node, section: HubSection, entrance: HubEntrance, width: number, height: number, side: HubOrientation, emit: (event: HubEvent) => void): void {
    const px = uiPx;
    const lock = hubLock(section, entrance);
    const box = hubHitBox(entrance.hit[side], width, height, px(UI_KIT.touch));
    // 節點名與共用按鈕同一套，引導紅框找得到
    const node = uiNode(root, `UiButton:${entrance.id}`);
    uiPlace(node, box);
    const tap = (): void => emit(lock
        ? { type: 'locked', section: section.id, entrance: entrance.id, condition: lock.condition }
        : { type: 'enter', section: section.id, entrance: entrance.id });
    const press = (target: Node, stopPropagation = false): void => {
        if (!entrance.inert) uiPress(target, { tap, longPress: () => undefined, wantsLongPress: () => false, stopPropagation });
    };
    press(node);

    const progress = lock?.progress ? `　${lock.progress.now}/${lock.progress.goal}` : '';
    const second: UiText | null = lock ? { literal: `${uiString(lock.condition)}${progress}` } : entrance.status?.text ?? null;
    const titleText = uiString(entrance.title);
    const secondText = second ? uiString(second) : '';
    const w = Math.min(width - px(24), px(Math.max(160, Math.min(240, Array.from(titleText).length * 22 + 72))));
    const h = px(entrance.pips ? 60 : 52);
    const wanted = entrance.sign ? hubPoint(entrance.sign[side], width, height) : { x: box.x, y: box.y - box.h / 2 + h / 2 };
    const fit = (value: number, limit: number): number => Math.max(-limit, Math.min(limit, value));
    const sign = uiNode(node, 'Sign');
    // 不能超出這一段
    uiPlace(sign, { x: fit(wanted.x, (width - w) / 2 - px(8)) - box.x, y: fit(wanted.y, (height - h) / 2 - px(8)) - box.y, w, h });
    // 掛牌可能掛在可按範圍外，自己也要接；不往上傳才不會發兩次
    press(sign, true);
    const title = uiLabel(sign, 'Title');
    const mark = uiNode(sign, 'Lock').addComponent(Graphics);
    const lead = lock && !entrance.inert ? px(18) : 0;
    uiWrite(title, titleText, { x: lead / 2, y: entrance.pips ? px(5) : 0, w: w - px(24) - lead, h: px(30) }, SIGN_SIZE);
    void services().resource.loadFont(SIGN_FONT).then((font) => { if (title.isValid) title.font = font; }).catch(() => undefined);
    if (lead) {
        mark.node.setPosition(-w / 2 + px(20), 0, 0);
        uiDrawLock(mark, px(14));
    }
    const material = uiMaterial(node);
    if (entrance.pips) drawPips(sign, entrance.pips, -h / 2 + px(14));
    MaterialPlate.attach(sign, { kind: 'plate', material, disabled: !!lock, keep: ['Lock', 'Badge', 'Pips', 'Ropes'] });
    // 掛牌用兩條細繩吊著（畫在牌子上緣往上）
    const ropes = uiNode(sign, 'Ropes').addComponent(Graphics);
    ropes.strokeColor = ROPE;
    ropes.lineWidth = px(1.5);
    for (const dx of [-w / 2 + px(20), w / 2 - px(20)]) {
        ropes.moveTo(dx, h / 2);
        ropes.lineTo(dx, h / 2 + px(28));
        ropes.stroke();
    }
    ropes.node.setSiblingIndex(0);
    if (entrance.badge) drawBadge(sign, entrance.badge, w / 2 - px(4), h / 2 - px(4));
    if (!second) return;
    // 狀態只給看：半透明小條，掛在掛牌下面
    const tab = uiNode(node, 'Status');
    const tabW = Math.min(width - px(24), px(Math.max(96, Array.from(secondText).length * 16 + 24)));
    uiPlace(tab, { x: sign.position.x, y: sign.position.y - h / 2 - px(18), w: tabW, h: px(28) });
    const detail = uiLabel(tab, 'Detail');
    uiWrite(detail, secondText, { x: 0, y: 0, w: tabW - px(16), h: px(22) }, UI_KIT.bodyFont);
    MaterialPlate.attach(tab, { kind: 'info', material });
    uiInk(detail, material, false);
    if (!lock && entrance.status?.tone === 'busy') detail.node.addComponent(UIOpacity).opacity = 190;
}

function drawPips(parent: Node, pips: { now: number; total: number }, y: number): void {
    const bar = uiNode(parent, 'Pips').addComponent(Graphics);
    const w = uiPx(20);
    const gap = uiPx(4);
    const left = -(pips.total * w + (pips.total - 1) * gap) / 2;
    for (let i = 0; i < pips.total; i++) {
        bar.fillColor = i < pips.now ? PIP_ON : PIP_OFF;
        bar.roundRect(left + i * (w + gap), y - uiPx(3), w, uiPx(6), uiPx(3));
        bar.fill();
    }
}

function drawBadge(parent: Node, badge: HubBadge, x: number, y: number): void {
    const size = uiPx(badge.kind === 'count' ? 20 : 10);
    const dot = uiNode(parent, 'Badge').addComponent(Graphics);
    uiPlace(dot.node, { x, y, w: size, h: size });
    dot.fillColor = ALERT;
    dot.circle(0, 0, size / 2);
    dot.fill();
    if (badge.kind !== 'count') return;
    const label: Label = uiLabel(dot.node, 'Count');
    uiWrite(label, uiBadgeText(badge.value), { x: 0, y: 0, w: size, h: size }, UI_KIT.tagFont);
    label.color = UI_WHITE;
}

interface SquareButton { node: Node; set(text: UiText): void }

/** 方鈕：上面畫上下箭頭、下面文字（速往） */
function mountSquare(root: Node, id: string, text: UiText, dot: boolean, tap: () => void): SquareButton {
    const px = uiPx;
    const size = px(SQUARE);
    // 節點名與共用按鈕同一套，引導紅框找得到
    const node = uiNode(root, `UiButton:${id}`);
    uiPlace(node, { x: 0, y: 0, w: size, h: size });
    uiPress(node, { tap, longPress: () => undefined, wantsLongPress: () => false, stopPropagation: true });
    const material = uiMaterial(root);
    const art = uiNode(node, 'Icon').addComponent(Graphics);
    art.fillColor = art.strokeColor = new Color(23, 68, 90, 255);
    for (const [from, tip] of [[14, 22], [10, 2]]) {
        art.moveTo(-px(7), px(from));
        art.lineTo(0, px(tip));
        art.lineTo(px(7), px(from));
        art.fill();
    }
    const label = uiLabel(node, 'Text');
    const set = (next: UiText): void => {
        if (label.isValid) uiWrite(label, uiString(next), { x: 0, y: -px(13), w: size - px(6), h: px(20) }, UI_KIT.buttonFont);
    };
    set(text);
    MaterialPlate.attach(node, { kind: 'plate', material, keep: ['Icon', 'Badge'] });
    uiInk(label, material);
    if (dot) drawBadge(node, { kind: 'dot' }, size / 2 - px(5), size / 2 - px(5));
    return { node, set };
}

/** 右下「速往」按開的清單；點旁邊收起 */
function mountQuickSheet(root: Node, view: HubView, current: number, onPick: (index: number) => void, onClosed: () => void): { node: Node; close: () => void } {
    const px = uiPx;
    const host = uiHostSize(root);
    const insets = uiHostInsets(root);
    const layer = uiNode(root, 'QuickSheet');
    uiPlace(layer, { x: 0, y: 0, w: host.width, h: host.height });
    layer.addComponent(BlockInputEvents);
    const rowH = px(UI_KIT.touch + 6);
    const w = px(200);
    const pad = px(UI_KIT.corner);
    const bottom = -host.height / 2 + Math.max(insets.bottom, px(view.bottomBar)) + px(SQUARE + UI_KIT.gap * 2);
    const room = host.height / 2 - insets.top - px(12) - bottom;
    const h = Math.min(room, view.sections.length * rowH + pad * 2);
    const panel = uiNode(layer, 'Panel');
    uiPlace(panel, { x: host.width / 2 - insets.right - px(12) - w / 2, y: bottom + h / 2, w, h });
    panel.addComponent(BlockInputEvents);
    const list = uiScroll(panel, 'List');
    uiScrollSize(list, { x: 0, y: 0, w: w - pad, h: h - pad * 2 }, view.sections.length * rowH);
    MaterialPlate.attach(panel, { kind: 'panel', material: uiMaterial(root), keep: ['List'] });
    const rows = view.sections.map((section, i) => {
        const lock = hubLock(section);
        const button = mountUiButton(list.content, {
            id: `hub.quick.${section.id}`, role: 'tertiary', selected: i === current,
            text: lock ? { key: 'ui.hub.quick_locked', zhTW: '{0}・未開', args: [uiString(section.title)] } : section.title,
            state: lock ? { kind: 'locked', reason: lock.condition } : undefined,
            badge: hubHasBadge(section) ? { kind: 'dot' } : undefined,
        }, () => onPick(i));
        button.place(0, -(i + 0.5) * rowH, w - pad - px(12));
        return button;
    });
    let open = true;
    const close = (): void => {
        if (!open) return;
        open = false;
        rows.forEach((row) => row.destroy());
        if (layer.isValid) layer.destroy();
        onClosed();
    };
    layer.on(Node.EventType.TOUCH_END, close);
    panel.on(Node.EventType.TOUCH_END, (touch?: { propagationStopped: boolean }) => { if (touch) touch.propagationStopped = true; });
    return { node: layer, close };
}

/** 裁切模式不能沒有圖，先退回一般模式再拿掉 */
function clearArt(art: Sprite): void {
    art.type = Sprite.Type.SIMPLE;
    art.spriteFrame = null;
}

/** 月門：共用一張圖集，用子矩形切出；歸還走本段標籤（畫面銷毀時一起還） */
/** 每條段交界一張雲霧，置中蓋在硬切線上（半透明）；最後一段後面沒有交界 */
function buildSeamMists(list: UiScroll, slots: readonly HubSlot[], sizeOf: (index: number) => { width: number; height: number }, side: HubOrientation, owner: string): Node[] {
    const nodes: Node[] = [];
    slots.forEach((slot, i) => {
        if (i === slots.length - 1) return;
        const { width, height } = sizeOf(i);
        const node = uiNode(list.content, `SeamMist:${slot.id}`);
        const mist = node.addComponent(Sprite);
        mist.sizeMode = Sprite.SizeMode.CUSTOM;
        node.active = false;
        nodes.push(node);
        void mistFrameOf(owner).then((frame) => {
            if (!node.isValid || !frame) return;
            mist.spriteFrame = frame;
            mist.color = new Color(255, 255, 255, MIST_ALPHA);
            const ratio = frame.originalSize.height / frame.originalSize.width;
            if (side === 'landscape') {
                // 交界在段的右緣（段的捲動方向）；雲霧轉成直的，置中蓋在線上
                const thick = height * ratio;
                uiPlace(node, { x: slot.top + width, y: 0, w: height, h: thick });
                node.angle = 90;
            } else {
                // 交界在段的底緣（slot 底）；雲霧置中蓋在線上
                uiPlace(node, { x: 0, y: -(slot.top + height), w: width, h: width * ratio });
            }
            node.active = true;
        }).catch(() => undefined);
    });
    return nodes;
}

function mistFrameOf(owner: string): Promise<SpriteFrame | null> {
    return services().resource.loadSpriteFrame(MIST_PATH, { tags: [`${owner}|mist`], preferTextureFallback: true }).catch(() => null);
}

function gateFrameOf(owner: string, rect: { x: number; y: number; w: number; h: number }): Promise<SpriteFrame | null> {
    return services().resource.loadSpriteFrame(GATE_ATLAS, { tags: [`${owner}|gate`], preferTextureFallback: true })
        .then((base) => {
            const frame = new SpriteFrame();
            frame.texture = base.texture;
            frame.rect = new Rect(rect.x, rect.y, rect.w, rect.h);
            frame.originalSize = new Size(rect.w, rect.h);
            return frame;
        })
        .catch(() => null);
}

/** 資源管理器定案前的轉接：代號轉路徑由畫面給，用標籤歸還 */
export function resourceHubArt(pathOf: (artId: string) => string): HubArtPort {
    const tagOf = (artId: string, owner: string): string => `${owner}|${artId}`;
    return {
        acquire: (artId, owner) => services().resource
            .loadSpriteFrame(pathOf(artId), { tags: [tagOf(artId, owner)], preferTextureFallback: true }).catch(() => null),
        // 最後一個持有者放掉時才連貼圖一起釋放（其他持有者仍在時 SpriteFrame 不銷毀，貼圖也不動）
        release: (artId, owner) => services().resource.releaseByTag(tagOf(artId, owner), { autoReleaseTexture: true }),
    };
}
