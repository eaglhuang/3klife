// @spec-source → 新手第一年樂趣四功能規格書 doc_spec_1347 §1.5 UI 與記憶體、§3.3、§4.3、§5.3；PROG-2-10185
/**
 * FunStageView — FUN-02 滿月酒、FUN-03 勝仗搭話、FUN-04 首次招募自我介紹共用的小舞台（View 層）。
 *
 *  - 只有一個舞台節點（掛在大廳 Canvas 最上層、重複使用）；賓客頭像節點固定 5 個，依序重用，播完收起不銷毀。
 *  - 座標一律用「Canvas 寬高比例＋中心點」，不寫死像素與橫式假設；尺寸變動時下次播放自然重排。
 *  - 武將說的話（古代口吻）用一般對話框；主角內心 OS 另起一行淡色小字，前綴「（心想）」，不是武將說的。
 *  - 說話的人半身像固定在框內左側、頭肩高出框上緣，名字只在右側出現一次；其他賓客是框上方的小頭像（位置算式在 FunStageLayout）。
 *  - 圖片只用既有貼圖（GeneralAvatarLoader），不新增圖集、不用逐幀動畫；滑入／彈出用節點補間。
 *  - modal 模式（FUN-02／04）：暗幕＋點一下換下一句、右上「跳過」；light 模式（FUN-03）：不擋操作，
 *    武將半身像滑進來說一句，玩家一碰畫面就收（不擋其他按鈕）。
 *
 * Unity 對照：像一個 DialogueStage prefab，Show(plan) 回傳 Task，跳過時 Task 以 skipped 完成。
 */
import { tapGuard } from '../../core/systems/TapGuardCore';
import { Color, Graphics, Label, Node, Sprite, SpriteFrame, Rect, UITransform, Vec3, Canvas, director, tween, Tween, input, Input } from 'cc';
import { borrowInto, dropBorrow } from '../core/AvatarBorrows';
import type { BorrowedPortrait } from '../core/GeneralAvatarLoader';
import { fitBottom, funStageLayout, portraitUpperRect, type FunStageLayout } from './FunStageLayout';

const STAGE_NAME = 'FunStage';
const MAX_SLOTS = 5;
const BEAT_SEC = 3.4;
const LIGHT_HOLD_SEC = 5.5;
const WALK_SEC = 1.5;

const DIM = new Color(0, 0, 0, 150);
const PANEL_FILL = new Color(28, 22, 16, 238);
const PANEL_BORDER = new Color(214, 178, 96, 255);
const NAME_COLOR = new Color(255, 214, 120, 255);
const TEXT_COLOR = new Color(250, 240, 214, 255);
/** 主角內心 OS：淡藍灰小字，和武將的暖白對話明顯分開 */
const OS_COLOR = new Color(165, 190, 214, 255);
/** 主角內心話的底色塊，和武將說的話分開 */
const OS_FILL = new Color(30, 44, 60, 235);
const OS_BAR = new Color(104, 140, 178, 255);
const NARRATION_COLOR = new Color(226, 214, 190, 255);

export interface FunStageSlot {
    generalId: string;
    name: string;
}

export interface FunStageBeat {
    /** 說話的頭像位置（FunStagePlan.slots 的索引）；省略＝旁白（沒有說話者） */
    slot?: number;
    /** 說話者顯示名（旁白留空） */
    speakerName?: string;
    /** 武將（或旁白）說的話 */
    text: string;
    /** 主角內心 OS，不含前綴；空字串＝沒有 */
    osText?: string;
    /** 補充小字（賀禮等） */
    noteText?: string;
}

export interface FunStageSpeakerArt {
    frame: SpriteFrame;
    /** 歸還這一份（舞台綁在顯示節點上） */
    release: () => void;
    kind: 'bust' | 'portrait' | 'avatar';
}

export interface FunStagePlan {
    mode: 'modal' | 'light';
    slots: readonly FunStageSlot[];
    beats: readonly FunStageBeat[];
    /** 「（心想）」前綴與按鈕字（已本地化） */
    osPrefix: string;
    skipLabel: string;
    tapLabel: string;
    /** 小頭像（兩人以上時，其他賓客用） */
    borrowAvatar: (generalId: string) => Promise<BorrowedPortrait | null>;
    /** 說話者的大圖：半身像 → 立繪（舞台自行裁上半身）→ 大頭照 */
    borrowSpeaker: (generalId: string) => Promise<FunStageSpeakerArt | null>;
    /** 每句開始時通知（記次數、播音效） */
    onBeat?: (index: number) => void;
}

export interface FunStageOutcome {
    /** 播完（沒被跳過／中止） */
    completed: boolean;
    /** 實際出現過的句數 */
    beatsShown: number;
}

interface StageNodes {
    root: Node;
    backdrop: Graphics;
    slots: Array<{ node: Node; sprite: Sprite; name: Label }>;
    panel: Node;
    panelGfx: Graphics;
    bust: Node;
    bustSprite: Sprite;
    /** 文字層，疊在半身像之上 */
    words: Node;
    osGfx: Graphics;
    speaker: Label;
    text: Label;
    os: Label;
    note: Label;
    tap: Label;
    skip: Node;
    skipLabel: Label;
}

let _nodes: StageNodes | null = null;
let _run: { finish: (o: FunStageOutcome) => void; timer: ReturnType<typeof setTimeout> | null } | null = null;
/** 出現次數累計（QA 證據：每個功能的出現次數＋截圖） */
const _shown: Record<string, number> = {};

export function funStageShownCount(kind: string): number {
    return _shown[kind] ?? 0;
}

export function countFunStageShown(kind: string): void {
    _shown[kind] = (_shown[kind] ?? 0) + 1;
}

function canvasOf(anchor: Node | null): Node | null {
    const scene = director.getScene();
    const canvas = scene?.getComponentInChildren(Canvas)?.node ?? null;
    return canvas ?? anchor ?? null;
}

function makeLabel(parent: Node, name: string, size: number, color: Color): Label {
    const node = new Node(name);
    node.layer = parent.layer;
    node.addComponent(UITransform);
    const label = node.addComponent(Label);
    label.fontSize = size;
    label.lineHeight = Math.round(size * 1.3);
    label.color = color;
    label.overflow = Label.Overflow.CLAMP;
    label.enableWrapText = true;
    label.horizontalAlign = Label.HorizontalAlign.LEFT;
    label.verticalAlign = Label.VerticalAlign.TOP;
    parent.addChild(node);
    return label;
}

function build(root: Node): StageNodes {
    const stage = new Node(STAGE_NAME);
    stage.layer = root.layer;
    stage.addComponent(UITransform);
    const backdropNode = new Node('Backdrop');
    backdropNode.layer = root.layer;
    backdropNode.addComponent(UITransform);
    const backdrop = backdropNode.addComponent(Graphics);
    stage.addChild(backdropNode);
    const slots: StageNodes['slots'] = [];
    for (let i = 0; i < MAX_SLOTS; i += 1) {
        const node = new Node(`Guest${i}`);
        node.layer = root.layer;
        node.addComponent(UITransform);
        const spriteNode = new Node('Avatar');
        spriteNode.layer = root.layer;
        spriteNode.addComponent(UITransform);
        const sprite = spriteNode.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        node.addChild(spriteNode);
        const name = makeLabel(node, 'Name', 26, NAME_COLOR);
        name.horizontalAlign = Label.HorizontalAlign.CENTER;
        name.verticalAlign = Label.VerticalAlign.CENTER;
        node.active = false;
        stage.addChild(node);
        slots.push({ node, sprite, name });
    }
    const panel = new Node('Panel');
    panel.layer = root.layer;
    panel.addComponent(UITransform);
    const panelGfx = panel.addComponent(Graphics);
    stage.addChild(panel);
    const bust = new Node('Bust');
    bust.layer = root.layer;
    bust.addComponent(UITransform);
    const bustSprite = bust.addComponent(Sprite);
    bustSprite.sizeMode = Sprite.SizeMode.CUSTOM;
    stage.addChild(bust);
    const words = new Node('Words');
    words.layer = root.layer;
    words.addComponent(UITransform);
    const osGfx = words.addComponent(Graphics);
    stage.addChild(words);
    const speaker = makeLabel(words, 'Speaker', 30, NAME_COLOR);
    const text = makeLabel(words, 'Text', 32, TEXT_COLOR);
    const os = makeLabel(words, 'OS', 26, OS_COLOR);
    const note = makeLabel(words, 'Note', 24, NAME_COLOR);
    const tap = makeLabel(words, 'Tap', 22, OS_COLOR);
    // 長句縮字塞進框內，不截斷
    text.overflow = Label.Overflow.SHRINK;
    os.overflow = Label.Overflow.SHRINK;
    note.verticalAlign = Label.VerticalAlign.BOTTOM;
    tap.horizontalAlign = Label.HorizontalAlign.RIGHT;
    tap.verticalAlign = Label.VerticalAlign.BOTTOM;
    const skip = new Node('Skip');
    skip.layer = root.layer;
    skip.addComponent(UITransform);
    const skipLabel = makeLabel(skip, 'Label', 30, TEXT_COLOR);
    skipLabel.horizontalAlign = Label.HorizontalAlign.CENTER;
    skipLabel.verticalAlign = Label.VerticalAlign.CENTER;
    stage.addChild(skip);
    root.addChild(stage);
    return { root: stage, backdrop, slots, panel, panelGfx, bust, bustSprite, words, osGfx, speaker, text, os, note, tap, skip, skipLabel };
}

function ensureNodes(canvas: Node): StageNodes {
    if (_nodes?.root.isValid) {
        if (_nodes.root.parent !== canvas) {
            _nodes.root.removeFromParent();
            canvas.addChild(_nodes.root);
        }
        _nodes.root.setSiblingIndex(canvas.children.length - 1);
        return _nodes;
    }
    _nodes = build(canvas);
    return _nodes;
}

function sizeOf(node: Node, w: number, h: number): void {
    node.getComponent(UITransform)!.setContentSize(w, h);
}

/** 版面：位置由 FunStageLayout 依 Canvas 寬高比例算，座標原點在 Canvas 中心 */
function layout(n: StageNodes, W: number, H: number, plan: FunStagePlan): FunStageLayout {
    const L = funStageLayout(W, H, plan.mode, plan.slots.length);
    sizeOf(n.root, W, H);
    n.root.setPosition(0, 0, 0);
    n.backdrop.clear();
    if (plan.mode === 'modal') {
        n.backdrop.fillColor = DIM;
        n.backdrop.rect(-W / 2, -H / 2, W, H);
        n.backdrop.fill();
    }
    n.slots.forEach((slot, i) => {
        const box = L.guests[i];
        slot.node.active = !!box;
        if (!box) return;
        slot.node.setPosition(box.x, box.y, 0);
        sizeOf(slot.node, box.w, box.h);
        sizeOf(slot.sprite.node, box.w, box.h);
        slot.sprite.node.setPosition(0, 0, 0);
        sizeOf(slot.name.node, box.w * 1.15, box.h * 0.26);
        slot.name.node.setPosition(0, -box.h * 0.64, 0);
        slot.name.string = plan.slots[i].name;
        slot.name.fontSize = Math.round(L.font * 0.75);
        slot.name.lineHeight = L.font;
    });
    const { w: pw, h: ph } = L.panel;
    sizeOf(n.panel, pw, ph);
    n.panel.setPosition(L.panel.x, L.panel.y, 0);
    n.words.setPosition(L.panel.x, L.panel.y, 0);
    n.panelGfx.clear();
    n.panelGfx.fillColor = PANEL_FILL;
    n.panelGfx.roundRect(-pw / 2, -ph / 2, pw, ph, 18);
    n.panelGfx.fill();
    n.panelGfx.lineWidth = 3;
    n.panelGfx.strokeColor = PANEL_BORDER;
    n.panelGfx.roundRect(-pw / 2, -ph / 2, pw, ph, 18);
    n.panelGfx.stroke();
    const tapT = n.tap.node.getComponent(UITransform)!;
    tapT.setAnchorPoint(1, 0);
    tapT.setContentSize(pw * 0.3, L.font);
    n.tap.node.setPosition(L.textRight, -ph / 2 + L.pad * 0.6, 0);
    n.tap.fontSize = Math.round(L.font * 0.7);
    n.tap.lineHeight = L.font;
    n.tap.node.active = plan.mode === 'modal';
    // 右上「跳過」
    n.skip.active = plan.mode === 'modal';
    const skipW = Math.max(Math.round(W * 0.09), L.font * 5);
    const skipH = Math.max(Math.round(H * 0.05), L.font * 2);
    sizeOf(n.skip, skipW, skipH);
    n.skip.setPosition(W / 2 - skipW / 2 - W * 0.025, (0.5 - 0.06) * H, 0);
    sizeOf(n.skipLabel.node, skipW, skipH);
    n.skipLabel.fontSize = L.font;
    n.skipLabel.lineHeight = Math.round(L.font * 1.3);
    n.skipLabel.string = plan.skipLabel;
    n.tap.string = plan.tapLabel;
    return L;
}

/** 文字區：有說話者時讓出左側給半身像，旁白用整個框寬 */
function placeWords(n: StageNodes, L: FunStageLayout, hasSpeaker: boolean, hasOs: boolean): void {
    const f = L.font;
    const left = hasSpeaker ? L.textLeft : L.textLeftPlain;
    const width = L.textRight - left;
    const top = L.panel.h / 2 - L.pad;
    const place = (label: Label, x: number, y: number, w: number, h: number, size: number): void => {
        const t = label.node.getComponent(UITransform)!;
        t.setAnchorPoint(0, 1);
        t.setContentSize(w, h);
        label.node.setPosition(x, y, 0);
        label.fontSize = size;
        label.lineHeight = Math.round(size * 1.3);
    };
    const nameH = hasSpeaker ? f * 1.45 : 0;
    const textH = f * 1.3 * L.textLines;
    place(n.speaker, left, top, width, f * 1.4, f);
    place(n.text, left, top - nameH, width, textH, f);
    const osSize = Math.round(f * 0.82);
    const osH = osSize * 1.3 * 2;
    const osTop = top - nameH - textH - f * 0.1;
    place(n.os, left + f * 0.5, osTop, width - f * 0.7, osH, osSize);
    n.osGfx.clear();
    if (hasOs) {
        n.osGfx.fillColor = OS_FILL;
        n.osGfx.rect(left, osTop - osH, width, osH);
        n.osGfx.fill();
        n.osGfx.fillColor = OS_BAR;
        n.osGfx.rect(left, osTop - osH, Math.max(3, f * 0.12), osH);
        n.osGfx.fill();
    }
    place(n.note, left, -L.panel.h / 2 + L.pad * 0.6 + f, width - L.panel.w * 0.3, f, Math.round(f * 0.72));
}

/** 立繪裁上半身用的共用貼圖矩形（不複製像素）；換人或收場時銷毀，不動原圖 */
let _croppedFrame: SpriteFrame | null = null;

function setBust(n: StageNodes, L: FunStageLayout, art: FunStageSpeakerArt | null): void {
    const old = _croppedFrame;
    _croppedFrame = null;
    let frame = art?.frame ?? null;
    if (art?.kind === 'portrait') {
        const c = portraitUpperRect(art.frame.rect, art.frame.originalSize, art.frame.offset);
        frame = art.frame.clone();
        frame.rect = new Rect(c.x, c.y, c.width, c.height);
        _croppedFrame = frame;
    }
    n.bustSprite.spriteFrame = frame;
    if (old?.isValid) old.destroy();
    n.bust.active = frame !== null;
    if (!frame) return;
    // 大頭照是方形小圖，放到半身像那麼大會糊，縮成差不多框高
    const box = art?.kind === 'avatar'
        ? { ...L.bust, y: L.bust.y - L.bust.h / 2 + L.panel.h / 2, h: L.panel.h * 0.92 }
        : L.bust;
    const fit = fitBottom(box, frame.rect.width, frame.rect.height);
    sizeOf(n.bust, fit.w, fit.h);
    n.bust.setPosition(fit.x, fit.y, 0);
}

function showBeat(n: StageNodes, L: FunStageLayout, plan: FunStagePlan, index: number): void {
    const beat = plan.beats[index];
    const hasSpeaker = beat.slot !== undefined;
    n.slots.forEach((slot, i) => {
        // 說話的人已換成左側半身像，小頭像先收起；旁白時全部都在
        if (L.guests[i]) slot.node.active = beat.slot !== i;
    });
    placeWords(n, L, hasSpeaker, !!beat.osText);
    n.speaker.string = beat.speakerName ?? '';
    n.text.string = beat.text;
    n.text.color = hasSpeaker ? TEXT_COLOR : NARRATION_COLOR;
    n.os.string = beat.osText ? `${plan.osPrefix}${beat.osText}` : '';
    n.note.string = beat.noteText ?? '';
    n.panel.active = true;
    n.words.active = true;
    if (!hasSpeaker) n.bust.active = false;
}

async function loadSlots(n: StageNodes, plan: FunStagePlan): Promise<void> {
    await Promise.all(plan.slots.map(async (slot, i) => {
        if (!n.slots[i]?.node.active) return;
        const frame = await borrowInto(n.slots[i].node, () => plan.borrowAvatar(slot.generalId)).catch(() => null);
        if (frame && n.slots[i].node.isValid) n.slots[i].sprite.spriteFrame = frame;
    }));
}

/** 中止目前正在播的舞台（離開大廳、開面板時可呼叫） */
export function stopFunStage(): void {
    const run = _run;
    if (!run) return;
    _run = null;
    if (run.timer) clearTimeout(run.timer);
    if (_nodes?.root.isValid) {
        _nodes.root.active = false;
        Tween.stopAllByTarget(_nodes.bust);
    }
    run.finish({ completed: false, beatsShown: 0 });
}

/**
 * 播一段舞台。同時只會有一段；新的來會先收掉舊的。回傳結果（播完／被跳過、實際出現句數）。
 * canvasAnchor 只用來在找不到場景 Canvas 時墊底。
 */
export function playFunStage(canvasAnchor: Node | null, plan: FunStagePlan): Promise<FunStageOutcome> {
    stopFunStage();
    const canvas = canvasOf(canvasAnchor);
    if (!canvas || plan.beats.length === 0) return Promise.resolve({ completed: false, beatsShown: 0 });
    const n = ensureNodes(canvas);
    const ui = canvas.getComponent(UITransform);
    const W = ui?.width ?? 1920;
    const H = ui?.height ?? 1080;
    const L = layout(n, W, H, plan);
    n.root.active = true;
    n.panel.active = false;
    n.words.active = false;
    n.bust.active = false;
    n.bust.setScale(1, 1, 1);

    return new Promise<FunStageOutcome>((resolve) => {
        let shown = 0;
        let index = -1;
        let done = false;
        const state: NonNullable<typeof _run> = { finish: () => undefined, timer: null };
        const finish = (completed: boolean): void => {
            if (done) return;
            done = true;
            if (state.timer) clearTimeout(state.timer);
            n.skip.off(Node.EventType.TOUCH_END);
            n.root.off(Node.EventType.TOUCH_END);
            if (plan.mode === 'light') input.off(Input.EventType.TOUCH_START, onGlobalTouch);
            if (n.root.isValid) {
                n.root.active = false;
                Tween.stopAllByTarget(n.bust);
                setBust(n, L, null);
                dropBorrow(n.bust);
                n.slots.forEach((s) => { s.node.active = false; s.sprite.spriteFrame = null; dropBorrow(s.node); });
            }
            if (_run === state) _run = null;
            resolve({ completed, beatsShown: shown });
        };
        // stopFunStage 會呼叫 finish；補上 shown 數
        state.finish = (o) => finish(o.completed);
        const onGlobalTouch = (): void => finish(false);
        _run = state;

        /** 左側目前是誰（-1＝沒有人） */
        let bustSlot = -1;
        /** 換上這位說話者的大圖；載入途中已換人或收場就丟掉 */
        const showSpeaker = async (slot: number): Promise<void> => {
            if (bustSlot === slot) return; // 同一人接著說，圖不重載
            setBust(n, L, null); // 先收掉上一位，避免新台詞配舊人
            bustSlot = slot;
            let art: FunStageSpeakerArt | null = null;
            await borrowInto(n.bust, async () => (art = await plan.borrowSpeaker(plan.slots[slot].generalId))).catch(() => null);
            if (done || bustSlot !== slot || !n.bust.isValid) return;
            setBust(n, L, art);
            if (art && plan.mode === 'modal') {
                Tween.stopAllByTarget(n.bust);
                n.bust.setScale(0.96, 0.96, 1);
                tween(n.bust).to(0.12, { scale: new Vec3(1, 1, 1) }).start();
            }
        };

        const next = (): void => {
            if (done) return;
            if (state.timer) clearTimeout(state.timer);
            index += 1;
            if (index >= plan.beats.length) { finish(true); return; }
            showBeat(n, L, plan, index);
            const slot = plan.beats[index].slot;
            if (slot === undefined) bustSlot = -1;
            else void showSpeaker(slot);
            shown += 1;
            plan.onBeat?.(index);
            const hold = plan.mode === 'light' ? LIGHT_HOLD_SEC : BEAT_SEC;
            state.timer = setTimeout(next, hold * 1000);
        };

        void loadSlots(n, plan).then(async () => {
            if (done) return;
            if (plan.mode === 'modal') {
                tapGuard.markRapid(n.root); // tap-to-advance dialogue
                n.root.on(Node.EventType.TOUCH_END, () => next());
                n.skip.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean; stopPropagation?: () => void }) => { e.stopPropagation?.(); finish(false); });
                next();
            } else {
                // light：半身像從畫面左側外滑到站位，到位才出對話框；玩家碰任何地方就收
                await showSpeaker(0);
                if (done) return;
                input.on(Input.EventType.TOUCH_START, onGlobalTouch);
                if (!n.bust.active) { next(); return; } // 沒有圖就直接說話
                const target = n.bust.position.clone();
                n.bust.setPosition(target.x - W * 0.6, target.y, 0);
                tween(n.bust).to(WALK_SEC, { position: target }, { easing: 'sineOut' }).call(() => next()).start();
            }
        });
    });
}
