// @spec-source → 學府手機版訓練畫面（doc_spec_0302 第 6 節，使用者裁定 2026-12-23）
/**
 * AcademyMobileLessonScene — 學府手機版「上課演出」（全螢幕蓋層，引擎結算後才建立，不影響結果）。
 * 時間軸與分配在 AcademyLessonTimeline／AcademyLessonSplit（純函式）；這裡只負責畫面。
 * 單一 tween 推進時間，每幀只改節點屬性，不重建節點。
 */
import {
    BlockInputEvents, Color, Graphics, Label, Layers, Node, resources, Sprite, SpriteFrame, sys, Texture2D,
    tween, Tween, UIOpacity, UITransform,
} from 'cc';
import type { AcademyStatKey, LessonSceneInput, LessonSceneHandle } from './AcademyMobileTypes';
import { LESSON_SCENE_MS } from './AcademyMobileTypes';
import { chibiOf, headOf, sceneOf, studentHeroOf } from './AcademyMobileArt';
import { LESSON_BASE_SOURCE, planNumberChunks } from './AcademyLessonSplit';
import { LessonClock, lessonArrivedSum, lessonChunkAt, lessonPhaseAt } from './AcademyLessonTimeline';

/** 候選載圖等多久（毫秒）還沒好就先用替代畫面開演 */
const LOAD_WAIT_MS = 600;
const DEFAULT_W = 720;
const DEFAULT_H = 1280;
const BTN_W = 150;
const BTN_H = 56;

type ActStyle = 'jump' | 'thrust' | 'sway';
const ACT_STYLE: Record<AcademyStatKey, ActStyle> = { str: 'thrust', int: 'sway', lea: 'sway', pol: 'sway', cha: 'jump' };

interface Actor {
    root: Node;
    id: string;
    burst: boolean;
    homeX: number;
    homeY: number;
    aura: Node | null;
    auraOp: UIOpacity | null;
    op: UIOpacity;
}

interface ChunkView { node: Node; op: UIOpacity; label: Label; source: string; value: number; fromX: number; fromY: number }

function mk(parent: Node, name: string, w = 0, h = 0, x = 0, y = 0): Node {
    const n = new Node(name);
    n.layer = Layers.Enum.UI_2D;
    parent.addChild(n);
    if (w > 0 || h > 0) n.addComponent(UITransform).setContentSize(w, h);
    n.setPosition(x, y, 0);
    return n;
}

function fillRect(parent: Node, name: string, w: number, h: number, x: number, y: number, color: Color, anchorLeft = false): Node {
    const n = mk(parent, name, w, h, x, y);
    const ui = n.getComponent(UITransform);
    if (ui && anchorLeft) ui.setAnchorPoint(0, 0.5);
    const g = n.addComponent(Graphics);
    g.fillColor = color;
    g.rect(anchorLeft ? 0 : -w / 2, -h / 2, w, h);
    g.fill();
    return n;
}

function mkLabel(parent: Node, name: string, text: string, size: number, color: Color, x = 0, y = 0, w = 0): Label {
    const n = mk(parent, name, w || size * 8, size + 12, x, y);
    const l = n.addComponent(Label);
    l.string = text;
    l.fontSize = size;
    l.lineHeight = size + 4;
    l.color = color;
    l.isBold = true;
    l.horizontalAlign = Label.HorizontalAlign.CENTER;
    l.verticalAlign = Label.VerticalAlign.CENTER;
    return l;
}

function colorOfId(id: string): Color {
    let h = 0;
    for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
    const hue = h % 360;
    const c = ((hue / 60) % 6);
    const x = 1 - Math.abs((c % 2) - 1);
    const [r, g, b] = c < 1 ? [1, x, 0] : c < 2 ? [x, 1, 0] : c < 3 ? [0, 1, x] : c < 4 ? [0, x, 1] : c < 5 ? [x, 0, 1] : [1, 0, x];
    return new Color(Math.round(90 + r * 110), Math.round(90 + g * 110), Math.round(90 + b * 110), 255);
}

const easeOut = (t: number): number => 1 - (1 - t) * (1 - t);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** 依序嘗試候選路徑，回傳第一張讀得到的貼圖；全失敗回 null。tex 已 addRef，呼叫端負責 decRef */
function loadFirstTexture(paths: readonly string[], isAlive: () => boolean, done: (tex: Texture2D | null) => void): void {
    const list: string[] = [];
    for (const p of paths) {
        list.push(p);
        if (!/\/(texture|spriteFrame)$/.test(p)) list.push(p + '/texture');
    }
    let i = 0;
    const next = (): void => {
        if (!isAlive()) return done(null);
        if (i >= list.length) return done(null);
        const path = list[i++];
        resources.load(path, Texture2D, (err, tex) => {
            if (!isAlive()) {
                // 已離開：這張圖沒人要了，不加參照，交給資源管理自然回收
                return done(null);
            }
            if (err || !tex) return next();
            tex.addRef();
            done(tex);
        });
    };
    next();
}

export function openAcademyLessonScene(parent: Node, input: LessonSceneInput, onDone: () => void): LessonSceneHandle {
    const parentUi = parent.getComponent(UITransform);
    const W = parentUi && parentUi.width > 0 ? parentUi.width : DEFAULT_W;
    const H = parentUi && parentUi.height > 0 ? parentUi.height : DEFAULT_H;

    const owned: Texture2D[] = [];
    let alive = true;
    const clock = new LessonClock(() => { if (alive) onDone(); });
    const hasBurst = !input.failed && input.split.mentors.some((m) => m.burst && m.amount > 0);

    // ── 根節點：全螢幕擋住底下點擊 ──
    const root = mk(parent, 'AcademyLessonScene', W, H, 0, 0);
    root.addComponent(BlockInputEvents);
    const bg = mk(root, 'Bg', W, H);
    fillRect(bg, 'BgColor', W, H, 0, 0, new Color(60, 48, 40, 255));
    const bgSprite = mk(bg, 'BgSprite', W, H);
    const bgOp = bgSprite.addComponent(UIOpacity);
    bgOp.opacity = 0;
    bgSprite.active = false;

    // ── 角色 ──
    const stage = mk(root, 'Stage', W, H);
    const actors: Actor[] = [];
    const groundY = -H * 0.06;
    const mentors = input.split.mentors.filter((m) => m.amount > 0 || m.burst).slice(0, 3);

    const makeActor = (id: string, name: string, burst: boolean, x: number, y: number, size: number, hero: boolean): Actor => {
        const node = mk(stage, 'Actor_' + id, size, size * 1.25, x, y);
        const op = node.addComponent(UIOpacity);
        op.opacity = 0;
        // 先放色塊加名字首字（替代畫面），圖到了再換
        const fb = mk(node, 'Fallback', size * 0.7, size * 0.9, 0, 0);
        const g = fb.addComponent(Graphics);
        g.fillColor = colorOfId(id);
        g.roundRect(-size * 0.35, -size * 0.45, size * 0.7, size * 0.9, size * 0.12);
        g.fill();
        mkLabel(fb, 'Initial', (name || id).charAt(0), Math.round(size * 0.4), new Color(255, 255, 255, 255), 0, 0, size);
        let aura: Node | null = null;
        let auraOp: UIOpacity | null = null;
        if (burst) {
            aura = mk(node, 'Aura', size * 1.4, size * 1.4, 0, 0);
            const ag = aura.addComponent(Graphics);
            const cols = [new Color(255, 120, 150, 70), new Color(255, 220, 90, 60), new Color(110, 230, 150, 60), new Color(110, 180, 255, 60), new Color(190, 130, 255, 60)];
            cols.forEach((c, i) => {
                ag.fillColor = c;
                const r = size * (0.72 - i * 0.07);
                ag.circle(0, 0, r);
                ag.fill();
            });
            auraOp = aura.addComponent(UIOpacity);
            auraOp.opacity = 0;
            aura.setSiblingIndex(0);
        }
        const actor: Actor = { root: node, id, burst, homeX: x, homeY: y, aura, auraOp, op };
        const paths = hero ? [...studentHeroOf(id), ...chibiOf(id), ...headOf(id)] : [...chibiOf(id), ...headOf(id)];
        const slot = node;
        const slotSize = size;
        loadFirstTexture(paths, () => alive, (tex) => {
            if (!tex) return;
            if (!alive) { tex.decRef(); return; }
            owned.push(tex);
            const sp = mk(slot, 'Art', slotSize, slotSize * 1.25);
            const frame = new SpriteFrame();
            frame.texture = tex;
            const s = sp.addComponent(Sprite);
            s.sizeMode = Sprite.SizeMode.CUSTOM;
            s.spriteFrame = frame;
            const ratio = tex.width > 0 && tex.height > 0 ? tex.width / tex.height : 0.8;
            const hh = slotSize * 1.25;
            sp.getComponent(UITransform)!.setContentSize(Math.min(slotSize * 1.3, hh * ratio), hh);
            fb.active = false;
            sp.setSiblingIndex(1);
        });
        actors.push(actor);
        return actor;
    };

    const studentSize = Math.min(W * 0.46, 330);
    const student = makeActor(input.studentId, input.studentName, false, mentors.length > 0 ? -W * 0.2 : 0, groundY, studentSize, true);
    const mSize = Math.min(W * 0.26, 190);
    mentors.forEach((m, i) => {
        const x = W * (0.12 + i * 0.17) - (mentors.length - 1) * W * 0.04;
        makeActor(m.id, m.name, m.burst, x, groundY - 10 + (i % 2) * -28, mSize, false);
    });

    // 背景圖：載到才換上，等太久先開演
    loadFirstTexture(sceneOf(input.stat), () => alive, (tex) => {
        if (!tex) { startShow(); return; }
        if (!alive) { tex.decRef(); return; }
        owned.push(tex);
        const frame = new SpriteFrame();
        frame.texture = tex;
        const s = bgSprite.addComponent(Sprite);
        s.sizeMode = Sprite.SizeMode.CUSTOM;
        s.spriteFrame = frame;
        const tw = tex.width > 0 ? tex.width : W;
        const th = tex.height > 0 ? tex.height : H;
        const k = Math.max(W / tw, H / th);
        bgSprite.getComponent(UITransform)!.setContentSize(tw * k, th * k);
        bgSprite.active = true;
        bgOp.opacity = 255;
        startShow();
    });

    // ── 閃光（蓄勢爆發）──
    const flash = fillRect(root, 'Flash', W, H, 0, 0, new Color(255, 245, 210, 255));
    const flashOp = flash.addComponent(UIOpacity);
    flashOp.opacity = 0;
    flash.active = false;

    // ── 標題 ──
    const titleNode = mk(root, 'Title', Math.min(W * 0.8, 520), 64, 0, H / 2 - 56);
    fillRect(titleNode, 'Plate', Math.min(W * 0.8, 520), 52, 0, 0, new Color(160, 50, 40, 235));
    mkLabel(titleNode, 'Text', input.title, 28, new Color(255, 245, 225, 255), 0, 0, Math.min(W * 0.8, 520));

    // ── 失敗字樣 ──
    const failLabel = mkLabel(root, 'Failed', input.texts.failed, 64, new Color(120, 150, 230, 255), 0, H * 0.18, W);
    const failOp = failLabel.node.addComponent(UIOpacity);
    failOp.opacity = 0;
    failLabel.node.active = input.failed;

    // 蓄勢爆發字樣
    const burstLabel = mkLabel(root, 'BurstText', input.texts.burst, 44, new Color(255, 230, 120, 255), 0, H * 0.24, W);
    const burstOp = burstLabel.node.addComponent(UIOpacity);
    burstOp.opacity = 0;
    burstLabel.node.active = hasBurst;

    // ── 結算條 ──
    const barW = Math.min(W * 0.86, 560);
    const barY = -H * 0.3;
    const bar = mk(root, 'Settle', barW, 120, 0, barY);
    const barOp = bar.addComponent(UIOpacity);
    barOp.opacity = 0;
    fillRect(bar, 'Plate', barW, 110, 0, 0, new Color(40, 32, 28, 225));
    const statLabel = mkLabel(bar, 'Stat', input.texts.statName + ' +' + input.split.total, 30, new Color(255, 225, 140, 255), 0, 30, barW);
    const trackW = barW - 40;
    fillRect(bar, 'Track', trackW, 22, 0, -4, new Color(90, 78, 68, 255));
    const fill = fillRect(bar, 'Fill', trackW, 22, -trackW / 2, -4, new Color(240, 160, 50, 255), true);
    const valueLabel = mkLabel(bar, 'Value', String(input.before), 22, new Color(255, 255, 255, 255), 0, -34, barW);
    const capOf = Math.max(1, input.cap, input.after, input.before);
    const fillTo = (v: number): void => {
        fill.setScale(Math.max(0.001, Math.min(1, v / capOf)), 1, 1);
        valueLabel.string = Math.round(v) + ' / ' + capOf;
    };
    fillTo(input.before);
    const extras = input.extraGains.filter((e) => e.amount > 0);
    if (extras.length > 0) {
        const t = extras.map((e) => e.stat.toUpperCase() + ' +' + e.amount).join('   ');
        mkLabel(bar, 'Extra', t, 20, new Color(200, 235, 200, 255), 0, -58, barW);
    }
    const barTargetX = 0;
    const barTargetY = barY + 30;

    // ── 噴出數字 ──
    const chunks = input.failed ? [] : planNumberChunks(input.split);
    const values = chunks.map((c) => c.value);
    const chunkViews: ChunkView[] = chunks.map((c, i) => {
        const a = c.source === LESSON_BASE_SOURCE ? student : actors.find((x) => x.id === c.source) || student;
        const big = c.value >= 10;
        const l = mkLabel(root, 'Num' + i, '+' + c.value, big ? 56 : 40, new Color(255, 150, 30, 255), 0, 0, 220);
        const op = l.node.addComponent(UIOpacity);
        op.opacity = 0;
        l.node.active = false;
        const jx = ((i * 37) % 7 - 3) * 18;
        return { node: l.node, op, label: l, source: c.source, value: c.value, fromX: a.homeX + jx, fromY: a.homeY + 150 };
    });

    // ── 按鈕：左下加速、右下跳過 ──
    let insetX = 24;
    let insetB = 48;
    try {
        // 安全區只用來加大邊距，取不到就用預設
        const r = sys.getSafeAreaRect ? sys.getSafeAreaRect() : null;
        if (r && r.height > 0) insetB = Math.min(96, Math.max(insetB, Math.round(r.y) + 24));
        if (r && r.width > 0) insetX = Math.min(64, Math.max(insetX, Math.round(r.x) + 16));
    } catch { /* 沒有安全區資訊 */ }
    const makeBtn = (name: string, text: string, x: number, onTap: () => void): Label => {
        const n = mk(root, name, BTN_W, BTN_H, x, -H / 2 + insetB + BTN_H / 2);
        const g = n.addComponent(Graphics);
        g.fillColor = new Color(250, 240, 215, 255);
        g.strokeColor = new Color(80, 55, 35, 255);
        g.lineWidth = 4;
        g.roundRect(-BTN_W / 2, -BTN_H / 2, BTN_W, BTN_H, 14);
        g.fill();
        g.stroke();
        const l = mkLabel(n, 'Text', text, 26, new Color(70, 45, 25, 255), 0, 0, BTN_W);
        n.on(Node.EventType.TOUCH_END, () => { if (alive) onTap(); });
        return l;
    };
    const speedText = (): string => input.texts.speed.replace(/[×x]\s*\d+/, '').trim() + ' ×' + clock.speed;
    const speedLabel = makeBtn('SpeedBtn', speedText(), -W / 2 + insetX + BTN_W / 2, () => {
        clock.setSpeed(clock.speed === 1 ? 2 : 1);
        speedLabel.string = speedText();
    });
    makeBtn('SkipBtn', input.texts.skip, W / 2 - insetX - BTN_W / 2, () => { clock.skip(); render(); });

    // ── 每幀更新：只改屬性 ──
    const setOp = (o: UIOpacity | null, v: number): void => { if (o) o.opacity = Math.max(0, Math.min(255, Math.round(v))); };
    function render(): void {
        const ms = clock.sceneMs;
        const ph = lessonPhaseAt(ms, hasBurst);
        // 閃光
        if (ph.burstT >= 0) {
            flash.active = true;
            setOp(flashOp, Math.sin(ph.burstT * Math.PI) * 150);
            setOp(burstOp, Math.sin(ph.burstT * Math.PI) * 255);
        } else {
            flash.active = false;
            setOp(burstOp, ph.phase === 'enter' ? (1 - ph.t) * 255 : 0);
        }
        // 入場與動作
        const style = ACT_STYLE[input.stat] || 'sway';
        actors.forEach((a, idx) => {
            const enterT = ph.phase === 'burst' ? 0 : ph.phase === 'enter' ? easeOut(ph.t) : 1;
            setOp(a.op, enterT * 255);
            let dx = (1 - enterT) * (a.homeX < 0 ? -W * 0.3 : W * 0.3);
            let dy = 0;
            let rot = 0;
            if (ph.phase === 'burst' && a.burst && hasBurst) {
                // 蓄勢爆發的陪練先縮放晃動（入場前就預告，所以先淡入一點）
                setOp(a.op, 255 * (0.3 + 0.7 * ph.t));
                dx = 0;
                rot = Math.sin(ph.t * 40) * 6;
            }
            if (ph.phase === 'act' && !input.failed) {
                const p = Math.sin(ph.actT * Math.PI);
                const delay = idx === 0 ? 0 : 0.12 * idx;
                const q = Math.sin(Math.max(0, Math.min(1, ph.actT - delay)) * Math.PI);
                if (style === 'jump') dy = 60 * q;
                else if (style === 'thrust') dx = (a.homeX < 0 ? 1 : -1) * 50 * q * (idx === 0 ? 1 : 0.6);
                else rot = Math.sin(ph.actT * Math.PI * 2 + idx) * 8 * p;
                if (idx === 0 && style === 'sway') dy = 14 * p;
            }
            if (input.failed && (ph.phase === 'act' || ph.phase === 'settle' || ph.phase === 'done')) {
                dy = -10;
                rot = idx === 0 ? -8 : -4;
                dx = Math.sin(ms / 60) * 3 * (idx === 0 ? 1 : 0);
            }
            a.root.setPosition(a.homeX + dx, a.homeY + dy, 0);
            a.root.setRotationFromEuler(0, 0, rot);
            let sc = 1;
            if (ph.phase === 'burst' && a.burst && hasBurst) sc = 1 + 0.12 * Math.abs(Math.sin(ph.t * 20));
            else if (a.burst && hasBurst && ph.phase === 'enter') sc = lerp(1.12, 1, ph.t);
            a.root.setScale(sc, sc, 1);
            if (a.auraOp) {
                const on = hasBurst && (ph.phase === 'burst' || (ph.phase === 'enter' && ph.t < 0.6));
                setOp(a.auraOp, on ? (ph.phase === 'burst' ? ph.t : 1 - ph.t / 0.6) * 255 : 0);
                if (a.aura) a.aura.setRotationFromEuler(0, 0, ms * 0.12);
            }
        });
        // 數字
        for (let i = 0; i < chunkViews.length; i++) {
            const c = chunkViews[i];
            const st = lessonChunkAt(ms, i, chunkViews.length);
            if (st.phase === 'wait' || st.phase === 'gone') { c.node.active = false; continue; }
            c.node.active = true;
            if (st.phase === 'rise') {
                const e = easeOut(st.t);
                c.node.setPosition(c.fromX, c.fromY + 70 * e, 0);
                const s = 0.6 + 0.5 * e;
                c.node.setScale(s, s, 1);
                setOp(c.op, 255);
            } else {
                const e = st.t * st.t;
                c.node.setPosition(lerp(c.fromX, barTargetX, e), lerp(c.fromY + 70, barTargetY, e), 0);
                const s = lerp(1.1, 0.5, e);
                c.node.setScale(s, s, 1);
                setOp(c.op, 255 * (1 - e * 0.6));
            }
        }
        // 失敗字樣
        if (input.failed) setOp(failOp, ph.phase === 'act' || ph.phase === 'settle' || ph.phase === 'done' ? 255 * (ph.phase === 'act' ? ph.t : 1) : 0);
        // 結算條：數字飛到才長；結算段補滿到 after
        const showBar = ph.phase === 'act' || ph.phase === 'settle' || ph.phase === 'done';
        setOp(barOp, showBar ? (ph.phase === 'act' ? 255 * Math.min(1, ph.t * 3) : 255) : 0);
        let v: number;
        if (input.failed) v = input.after;
        else if (ph.phase === 'settle' || ph.phase === 'done') v = lerp(input.before + lessonArrivedSum(ms, values), input.after, ph.phase === 'done' ? 1 : easeOut(ph.t));
        else v = input.before + lessonArrivedSum(ms, values);
        fillTo(Math.min(v, Math.max(input.after, input.before)));
    }

    // ── 單一 tween 推進（以牆鐘時間算 dt，倍速由時鐘處理）──
    const driver = { k: 0 };
    let lastAt = 0;
    let started = false;
    function startShow(): void {
        if (started || !alive) return;
        started = true;
        lastAt = Date.now();
        tween(driver)
            .to(60, { k: 1 }, {
                onUpdate: () => {
                    if (!alive) return;
                    const now = Date.now();
                    const dt = now - lastAt;
                    lastAt = now;
                    const running = clock.advance(dt);
                    render();
                    if (!running) Tween.stopAllByTarget(driver);
                },
            })
            .start();
    }
    render();
    // 載圖最多等 LOAD_WAIT_MS，超過就先用替代畫面開演（圖之後到會直接換上）
    const lateStart = setTimeout(startShow, LOAD_WAIT_MS);

    return {
        skip(): void {
            if (!alive) return;
            clock.skip();
            render();
        },
        dispose(): void {
            if (!alive) return;
            alive = false;
            clock.dispose();
            clearTimeout(lateStart);
            Tween.stopAllByTarget(driver);
            if (root.isValid) root.destroy();
            for (const t of owned) t.decRef();
            owned.length = 0;
        },
    };
}

export const LESSON_SCENE_TOTAL_MS = LESSON_SCENE_MS;
