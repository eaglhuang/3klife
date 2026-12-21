// @spec-source → 學府訓練畫面重設計規格書.md (doc_spec_1547) §1～§3（PROG-2-11272）
/**
 * AcademyStagePanel — 修業主畫面的繪製層：立繪、心情、倒數目標、五維評級、五張課程卡
 *
 * 只照 StageModel 畫，不做任何規則判斷。節點依名稱重用，重進畫面不會越長越多。
 * 版面位置由 academy-session-main.json 決定，這裡讀掛載節點的實際尺寸做相對排版。
 *
 * Unity 對照：像掛在畫面根節點的 MonoBehaviour，Bind(viewModel) 後在 Update 畫脈動光環。
 */
import { _decorator, Component, Graphics, Label, Node, SpriteFrame, UITransform, Vec3 } from 'cc';
import type { AcademyStatKey, AcademyStats } from '../../core/systems/nurture/AcademyTypes';
import { AcademyStatDeltaBoard } from '../../core/systems/nurture/AcademyStatDelta';
import type { IAcademyTrainFx } from '../../core/systems/nurture/AcademyCoursePlacement';
import { STAGE_MENTOR_SLOTS, type StageCourseModel, type StageModel } from './AcademyStageView';
import { ACADEMY_PARCHMENT_PALETTE as PAPER } from './AcademyUiTheme';
import { AcademyRadarDraw } from './AcademyRadarDraw';
import { toggleAcademyHelp } from './AcademyHelpButton';
import type { AcademyIconGroup } from './AcademyIconMap';
import { childGraphics, childLabel, childNode, childSprite, colorOf, fxFrame, hueColor, opacityOf, STAGE_COLORS } from './AcademyStageNodes';

const { ccclass } = _decorator;

export interface AcademyStageArt {
    /** 修業中子嗣的半身／立繪 */
    portrait(childId: string): Promise<SpriteFrame | null>;
    /** 教官頭像 */
    avatar(mentorId: string): Promise<SpriteFrame | null>;
    /** 學府圖示（對照表見 academy-icon-map.json）；缺圖回 null，畫面保留文字 */
    icon?(group: AcademyIconGroup, key: string): Promise<SpriteFrame | null>;
}

export interface AcademyStageBinder {
    getNode(id: string): Node | null;
}


/** 雷達與色條的軸序：力、智、統、政、魅（設計稿） */
const RADAR_ORDER: readonly AcademyStatKey[] = ['str', 'int', 'lea', 'pol', 'cha'];
/** 期中倒數膠囊內各行的節點名（_drawGoal 會關掉本次沒有的行） */
const GOAL_ROW_NAMES: readonly string[] = ['GoalTitle', 'GoalLeft', 'GoalSummer', 'GoalProgress'];
const MOOD_ORDER: readonly string[] = ['EXCELLENT', 'GOOD', 'NORMAL', 'LOW'];
/** 羊皮紙面板（學子、五維、行動）：有這些 id 才畫底 */
const PAPER_PANELS: readonly string[] = ['acStudentPanel', 'acStatPanel', 'acActionPanel'];
const INK_SOFT = '#6B5230';
/** 教官頭像框色：女粉紅、男淺藍 */
const FRAME_FEMALE = '#F28DB5';
const FRAME_MALE = '#7DB8EC';
const EDGE_WOOD = '#7A5C3A';

/** 換快取貨：新的先 addRef 再放掉舊的 decRef（同一張就不動），回傳新持有者 */
export function swapHeldRef<T extends { addRef(): unknown; decRef(): unknown }>(prev: T | null, next: T | null): T | null {
    if (prev === next) return next;
    next?.addRef();
    prev?.decRef();
    return next;
}

@ccclass('AcademyStagePanel')
export class AcademyStagePanel extends Component {
    private _model: StageModel | null = null;
    private _binder: AcademyStageBinder | null = null;
    private _art: AcademyStageArt | null = null;
    private _dirty = false;
    private _layoutKey = '';
    private _time = 0;
    /** 目前在脈動的彩虹光環節點 */
    private _pulse: Node[] = [];
    /** 掛過按下縮放回饋的按鈕節點；面板停用時還原縮放 */
    private _pressed: Node[] = [];
    private _spin: Node[] = [];
    private readonly _pulseScale = new Vec3(1, 1, 1);
    private _portraitId = '';
    private _portraitFrame: SpriteFrame | null = null;
    private _radar: AcademyRadarDraw | null = null;
    private _radarKey = '';
    /** 五維圖示（力智統政魅順序）；null 表示尚未載入或已請求過；缺圖的軸為 null */
    private _statFrames: (SpriteFrame | null)[] | null = null;
    private _statFramesRequested = false;
    /** 訓練後五維「+N」的顯示板（槽位一次建好，倒數 1.2 秒後自動隱藏） */
    private readonly _delta = new AcademyStatDeltaBoard();
    /** 「？說明鈕」是否展開；由面板自己持有，重繪（每回合 render）不會把它收起來 */
    private _helpOpen = false;
    private _helpPanel: Node | null = null;

    public bind(binder: AcademyStageBinder, art: AcademyStageArt, model: StageModel): void {
        this._binder = binder;
        this._art = art;
        this._model = model;
        this._dirty = true;
    }

    protected update(dt: number): void {
        this._time += dt;
        const key = this._sizeKey();
        // 版面（Widget）排好、或視窗尺寸改變後才畫，尺寸才是對的
        if (this._dirty || key !== this._layoutKey) {
            this._layoutKey = key;
            this._dirty = false;
            this._draw();
        }
        if (this._delta.tick(dt)) this._radar?.setDeltas(this._delta.slots);
        const wave = 0.5 + 0.5 * Math.sin(this._time * 5.2);
        for (const node of this._pulse) {
            opacityOf(node).opacity = 165 + Math.round(90 * wave);
            const s = 1 + 0.018 * wave;
            this._pulseScale.x = s;
            this._pulseScale.y = s;
            node.setScale(this._pulseScale);
        }
        for (const node of this._spin) node.angle = -this._time * 110;
    }

    private _sizeKey(): string {
        const t = this._binder?.getNode('btnAcTrain_str')?.getComponent(UITransform);
        const p = this._binder?.getNode('acPortraitBox')?.getComponent(UITransform);
        const r = this._binder?.getNode('acRadarBox')?.getComponent(UITransform);
        return `${Math.round(t?.width ?? 0)}x${Math.round(t?.height ?? 0)}:${Math.round(p?.width ?? 0)}:${Math.round(r?.width ?? 0)}x${Math.round(r?.height ?? 0)}`;
    }

    private _box(id: string): { node: Node; w: number; h: number } | null {
        const node = this._binder?.getNode(id);
        const tf = node?.getComponent(UITransform);
        return node && tf ? { node, w: tf.width, h: tf.height } : null;
    }

    private _draw(): void {
        const model = this._model;
        if (!model) return;
        this._pulse = [];
        this._spin = [];
        for (const id of PAPER_PANELS) {
            const box = this._box(id);
            if (box) this._backing(box.node, box.w, box.h, EDGE_WOOD, PAPER.panelPaper, 2);
        }
        this._drawPortrait(model);
        this._drawMood(model);
        this._drawGoal(model);
        this._drawRadar(model);
        for (const course of model.courses) this._drawCourse(course);
        this._drawHint(model);
        this._drawHelp(model);
    }

    /**
     * 「？說明鈕」：掛在五維面板右上角；點一下展開說明覆蓋層，再點或點覆蓋層收起。
     * 文字走 model.help（i18n 鍵解析後的字串），本檔不寫死任何中文。
     */
    private _drawHelp(model: StageModel): void {
        const host = this._box('acStatPanel');
        if (!host) return;
        const { w, h } = host;

        const panelW = w * 0.92;
        const panelH = h * 0.62;
        const overlay = childNode(host.node, 'AcHelpPanel', panelW, panelH);
        overlay.setPosition(0, -h * 0.08, 0);
        const backing = childGraphics(overlay, 'HelpBacking');
        backing.node.setSiblingIndex(0);
        this._frame(backing, panelW, panelH, PAPER.panelInner, PAPER.edgeTan, 3, 14);
        const title = childLabel(overlay, 'HelpTitle', 34, PAPER.inkBrown, panelW * 0.9, true, null);
        title.string = model.help.title;
        title.node.setPosition(0, panelH / 2 - 44, 0);
        const body = childLabel(overlay, 'HelpBody', 28, PAPER.inkBrown, panelW * 0.86, false, null);
        body.string = model.help.body;
        body.enableWrapText = true;
        body.overflow = Label.Overflow.SHRINK;
        body.horizontalAlign = Label.HorizontalAlign.LEFT;
        body.node.getComponent(UITransform)!.setContentSize(panelW * 0.86, panelH * 0.7);
        body.node.setPosition(0, -panelH * 0.06, 0);
        if (!(overlay as Node & { __helpTap?: boolean }).__helpTap) {
            (overlay as Node & { __helpTap?: boolean }).__helpTap = true;
            // 點說明覆蓋層本身也收起
            overlay.on(Node.EventType.TOUCH_END, (): void => this._toggleHelp());
        }
        this._helpPanel = overlay;
        overlay.active = this._helpOpen;

        const button = childNode(host.node, 'AcHelpBtn', 64, 64);
        button.setPosition(w / 2 - 44, h / 2 - 44, 0);
        const ring = childGraphics(button, 'HelpBacking');
        ring.node.setSiblingIndex(0);
        this._frame(ring, 64, 64, PAPER.panelInner, '#B8A07A', 3, 32);
        const mark = childLabel(button, 'HelpMark', 40, PAPER.inkBrown, 64, true, null);
        mark.string = model.help.buttonLabel;
        mark.node.setPosition(0, 0, 0);
        if (!(button as Node & { __helpTap?: boolean }).__helpTap) {
            (button as Node & { __helpTap?: boolean }).__helpTap = true;
            button.on(Node.EventType.TOUCH_END, (): void => this._toggleHelp());
        }
        // 按鈕與覆蓋層永遠排在五維面板子節點最上層
        overlay.setSiblingIndex(host.node.children.length - 1);
        button.setSiblingIndex(host.node.children.length - 1);
    }

    private _toggleHelp(): void {
        this._helpOpen = toggleAcademyHelp(this._helpOpen ? 'stage' : null, 'stage') !== null;
        if (this._helpPanel?.isValid) this._helpPanel.active = this._helpOpen;
    }

    private _frame(g: Graphics, w: number, h: number, fill: string, edge: string, edgeWidth = 3, radius = 14): void {
        g.clear();
        g.fillColor = colorOf(fill, 255);
        g.roundRect(-w / 2, -h / 2, w, h, radius);
        g.fill();
        g.strokeColor = colorOf(edge, 255);
        g.lineWidth = edgeWidth;
        g.roundRect(-w / 2, -h / 2, w, h, radius);
        g.stroke();
    }

    /** 羊皮紙底框：預設內頁紙色＋淺棕邊 */
    private _backing(host: Node, w: number, h: number, edge: string = PAPER.edgeTan, fill: string = PAPER.panelInner, edgeWidth = 3, radius = 14): void {
        const g = childGraphics(host, 'StageBacking');
        g.node.setSiblingIndex(0);
        this._frame(g, w, h, fill, edge, edgeWidth, radius);
    }

    private _drawPortrait(model: StageModel): void {
        const box = this._box('acPortraitBox');
        if (!box) return;
        this._backing(box.node, box.w, box.h, '#8A6D46', PAPER.pageBase, 2);
        const sprite = childSprite(box.node, 'StagePortrait', null, 10, 10);
        const childId = model.childId;
        const place = (frame: SpriteFrame): void => {
            sprite.spriteFrame = frame;
            const size = frame.originalSize;
            const k = Math.min((box.w - 12) / size.width, (box.h - 12) / size.height);
            sprite.node.getComponent(UITransform)!.setContentSize(size.width * k, size.height * k);
            sprite.node.setPosition(0, -(box.h - 12 - size.height * k) / 2, 0);
        };
        // 同一人已載過就直接用快取的圖重排，不重新請求
        if (this._portraitId === childId && this._portraitFrame) {
            place(this._portraitFrame);
            return;
        }
        void this._art?.portrait(childId).then((frame) => {
            if (!frame || !sprite.isValid || this._model?.childId !== childId) return;
            this._portraitId = childId;
            this._portraitFrame = swapHeldRef(this._portraitFrame, frame);
            place(frame);
        });
    }

    /** 心情四顆膠囊：目前這檔填翠綠、其餘淺底；文字節點由版面提供（acMoodChip_*） */
    private _drawMood(model: StageModel): void {
        const box = this._box('acMoodBox');
        if (!box) return;
        const g = childGraphics(box.node, 'StageMood');
        g.node.setSiblingIndex(0);
        g.clear();
        const slot = box.w / MOOD_ORDER.length;
        MOOD_ORDER.forEach((id, i) => {
            // 不調檔同時涵蓋 LOW 與 VERY_LOW（版面只有四顆膠囊）
            const on = id === model.moodId || (id === 'LOW' && model.moodId === 'VERY_LOW');
            const w = slot - 8;
            const x = -box.w / 2 + slot * i + 4;
            g.fillColor = colorOf(on ? PAPER.jadeGreen : PAPER.panelInner);
            g.roundRect(x, -box.h / 2, w, box.h, box.h / 2);
            g.fill();
            g.strokeColor = colorOf(on ? PAPER.jadeGreen : '#B8A07A');
            g.lineWidth = 2;
            g.roundRect(x, -box.h / 2, w, box.h, box.h / 2);
            g.stroke();
            const label = this._binder?.getNode(`acMoodChip_${id}`)?.getComponent(Label) ?? null;
            if (label) label.color = colorOf(on ? '#FFFFFF' : '#8A7150');
            this._drawMoodFace(box.node, id, x + w / 2, w, box.h, on, label);
        });
    }

    /**
     * 心情臉譜（以圖為主）：每顆膠囊中央放一張臉譜，目前檔全亮、其餘半透明。
     * 圖載入成功才隱藏該顆文字；缺圖或尚未載入時保留文字佔位。節點依名稱重用。
     */
    private _drawMoodFace(parent: Node, id: string, cx: number, w: number, h: number, on: boolean, label: Label | null): void {
        const size = Math.min(w, h) - 6;
        const sprite = childSprite(parent, `MoodFace_${id}`, null, size, size);
        sprite.node.setPosition(cx, 0, 0);
        sprite.color = colorOf('#FFFFFF', on ? 255 : 110);
        const tagged = sprite.node as Node & { __moodKey?: string };
        if (tagged.__moodKey === id) return;
        tagged.__moodKey = id;
        sprite.spriteFrame = null;
        void this._art?.icon?.('mood', id)?.then((frame) => {
            if (!frame || !sprite.isValid || tagged.__moodKey !== id) return;
            sprite.spriteFrame = frame;
            if (label) label.node.active = false;
        });
    }

    /** 頂列右側的期中倒數膠囊：第一行目標與剩餘回合，第二行進度與狀態（或期中結果） */
    private _drawGoal(model: StageModel): void {
        const box = this._box('acGoalBox');
        if (!box) return;
        const goal = model.goal;
        const { w, h } = box;
        const edge = goal.status === 'met' ? '#7BD0A8' : PAPER.gold;
        const g = childGraphics(box.node, 'StageBacking');
        g.node.setSiblingIndex(0);
        g.clear();
        g.fillColor = colorOf(PAPER.gold, 36);
        g.roundRect(-w / 2, -h / 2, w, h, h / 2);
        g.fill();
        g.strokeColor = colorOf(edge);
        g.lineWidth = 2;
        g.roundRect(-w / 2, -h / 2, w, h, h / 2);
        g.stroke();
        // 各自一行：目標名、期中倒數（goal.left，已過節點為空不顯示）、夏訓剩餘回合（無夏訓不顯示）、進度與狀態
        // 沒有資料的行不排版、不顯示；行數依實際有的行決定，字級依膠囊高度縮
        const second = goal.history || `${goal.progress}　${goal.statusText}`;
        const rows: { name: string; text: string; color: string }[] = [
            { name: 'GoalTitle', text: goal.title, color: PAPER.goldLight },
        ];
        if (goal.left) rows.push({ name: 'GoalLeft', text: goal.left, color: PAPER.goldLight });
        if (model.summerLeft) rows.push({ name: 'GoalSummer', text: model.summerLeft, color: PAPER.goldLight });
        rows.push({ name: 'GoalProgress', text: second, color: goal.status === 'met' ? '#BFEBD3' : '#F3E9D2' });
        const n = rows.length;
        const fontSize = Math.max(16, Math.min(30, Math.floor(h / (n * 1.13))));
        // 節點會沿用：本次沒有的行要關掉，免得上一輪的夏訓行或期中倒數殘留
        for (const name of GOAL_ROW_NAMES) {
            if (!rows.some((r) => r.name === name)) {
                const stale = box.node.getChildByName(name);
                if (stale) stale.active = false;
            }
        }
        rows.forEach((row, i) => {
            const label = childLabel(box.node, row.name, fontSize, row.color, w * 0.9, true, null);
            label.fontSize = fontSize;
            label.lineHeight = Math.round(fontSize * 1.2);
            label.string = row.text;
            label.node.active = true;
            label.node.setPosition(0, h * (0.5 - (i + 0.5) / n), 0);
        });
    }

    /** 五維雷達＋五色條（AcademyRadarDraw）；面板尺寸變動就重建 */
    private _drawRadar(model: StageModel): void {
        const box = this._box('acRadarBox');
        if (!box) return;
        this._loadStatIcons();
        const key = `${Math.round(box.w)}x${Math.round(box.h)}`;
        if (!this._radar || this._radarKey !== key) {
            this._radar?.destroy();
            const font = 30;
            const radius = Math.max(40, Math.min(box.w * 0.19, box.h * 0.36));
            const barLeft = box.w * 0.5 - box.w * 0.02 + font * 1.4;
            this._radar = new AcademyRadarDraw(box.node, {
                radius,
                radarCenter: { x: -box.w * 0.27, y: 0 },
                barLeft,
                barMaxWidth: box.w * 0.2,
                barTop: box.h * 0.36,
                rowGap: box.h * 0.18,
                barHeight: 14,
                fontSize: font,
                axisNames: RADAR_ORDER.map((k) => model.stats.find((s) => s.stat === k)?.shortLabel ?? k),
            });
            this._radarKey = key;
            this._radar.setDeltas(this._delta.slots);
            if (this._statFrames) this._radar.setIcons(this._statFrames);
        }
        const byStat = (k: AcademyStatKey) => model.stats.find((s) => s.stat === k);
        this._radar.update(RADAR_ORDER.map((k) => byStat(k)?.value ?? 0), RADAR_ORDER.map((k) => byStat(k)?.grade ?? ''));
    }

    /** 五維圖示只請求一次；缺圖回 null，雷達保留文字軸名。載入完成後套到目前的雷達上 */
    private _loadStatIcons(): void {
        const icon = this._art?.icon;
        if (this._statFramesRequested || !icon) return;
        this._statFramesRequested = true;
        void Promise.all(RADAR_ORDER.map((k) => icon('stat', k).catch(() => null))).then((frames) => {
            this._statFrames = frames;
            this._radar?.setIcons(frames);
        });
    }

    private _drawCourse(course: StageCourseModel): void {
        const box = this._box(`btnAcTrain_${course.stat}`);
        if (!box) return;
        const { node, w, h } = box;
        this._backing(node, w, h, course.selected ? PAPER.sealRed : course.rainbow ? STAGE_COLORS.friend : '#B8A07A', PAPER.cardPaper);

        this._pressFeedback(node);
        const aura = childGraphics(node, 'StageAura');
        aura.clear();
        aura.node.setScale(Vec3.ONE);
        if (course.rainbow) {
            this._strokeRainbow(aura, w, h);
            this._pulse.push(aura.node);
        }
        const select = childGraphics(node, 'StageSelect');
        select.clear();
        if (course.selected) {
            select.strokeColor = colorOf(PAPER.sealRed);
            select.lineWidth = 8;
            select.roundRect(-w / 2 + 8, -h / 2 + 8, w - 16, h - 16, 12);
            select.stroke();
        }

        this._drawCourseIcon(node, course, w, h);
        const size = Math.min(78, (w - 24) / STAGE_MENTOR_SLOTS - 6);
        const shown = course.mentors.length;
        for (let i = 0; i < STAGE_MENTOR_SLOTS; i++) {
            this._drawMentor(node, i, course.mentors[i], size, (i - (shown - 1) / 2) * (size + 8), h * 0.14);
        }
        // 淺色紙卡上用深色字、不描邊
        const put = (name: string, text: string, fontSize: number, color: string, x: number, y: number, width: number): void => {
            const label = childLabel(node, name, fontSize, color, width, true, null);
            label.string = text;
            label.node.setPosition(x, y, 0);
        };
        put('CourseEmpty', course.emptyText, 26, '#8A7150', 0, h * 0.14, w - 16);
        put('CourseMore', course.moreText, 26, PAPER.inkBrown, w / 2 - 26, h * 0.29, 44);
        put('CourseGain', course.gainText, 52, course.rainbow ? '#C77700' : PAPER.inkBrown, 0, -h * 0.17, w - 16);
        put('CourseBonus', course.bonusText, 26, '#C25B00', 0, -h * 0.3, w - 16);
        put('CourseFail', course.failText, 26,
            course.failLevel === 'danger' ? '#B02A2A' : course.failLevel === 'warn' ? '#9A6A00' : '#2F7A52',
            0, -h * 0.41, w - 16);
        put('CourseRainbow', course.rainbowText, 26, '#C77700', -w / 2 + 34, h * 0.43, 60);
    }

    /**
     * 訓練卡圖示（卡 A 缺口 2）：卡片上方置中。圖未載入或缺檔時節點留空，文字照常顯示（佔位）。
     * 節點依名稱重用；同一張卡的圖只請求一次，卡換了課程才重載。
     */
    private _drawCourseIcon(node: Node, course: StageCourseModel, w: number, h: number): void {
        const size = Math.min(w * 0.4, h * 0.2);
        const sprite = childSprite(node, 'CourseIcon', null, size, size);
        sprite.node.setPosition(0, h * 0.34, 0);
        const tagged = sprite.node as Node & { __iconKey?: string };
        const key = String(course.stat);
        if (tagged.__iconKey === key) return;
        tagged.__iconKey = key;
        sprite.spriteFrame = null;
        void this._art?.icon?.('training', key)?.then((frame) => {
            if (!frame || !sprite.isValid || tagged.__iconKey !== key) return;
            sprite.spriteFrame = frame;
        });
    }

    /** 按下縮小、放開還原；每個按鈕節點只掛一次 */
    private _pressFeedback(node: Node): void {
        const tagged = node as Node & { __pressFx?: boolean };
        if (tagged.__pressFx) return;
        tagged.__pressFx = true;
        const down = (): void => { node.setScale(0.94, 0.94, 1); };
        const up = (): void => { node.setScale(1, 1, 1); };
        node.on(Node.EventType.TOUCH_START, down);
        node.on(Node.EventType.TOUCH_END, up);
        node.on(Node.EventType.TOUCH_CANCEL, up);
        // 按住時節點被隱藏（切畫面）不會收到 TOUCH_END／CANCEL，這裡補還原
        node.on(Node.EventType.ACTIVE_IN_HIERARCHY_CHANGED, (): void => {
            if (!node.activeInHierarchy) up();
        });
        this._pressed.push(node);
    }

    protected onDestroy(): void {
        // 頭像快取持有的引用在面板銷毀時放掉，避免圖庫釋放貼圖後留下黑塊
        this._portraitFrame = swapHeldRef(this._portraitFrame, null);
        this._portraitId = '';
    }

    /** 一次訓練結束後顯示五維「+N」；before/after 為真實套用值，新的一次直接覆蓋舊的 */
    public showTrainDelta(before: Readonly<AcademyStats>, after: Readonly<AcademyStats>, fx: Pick<IAcademyTrainFx, 'stat' | 'challengeCapped'> | null, lookup?: (key: string) => string): void {
        this._delta.show(before, after, fx, lookup);
        this._radar?.setDeltas(this._delta.slots);
    }

    protected onDisable(): void {
        this._delta.hide();
        this._radar?.setDeltas(this._delta.slots);
        for (const node of this._pressed) {
            if (node.isValid) node.setScale(1, 1, 1);
        }
    }

    private _drawMentor(card: Node, index: number, mentor: StageCourseModel['mentors'][number] | undefined, size: number, x: number, y: number): void {
        const slot = childNode(card, `StageMentor${index}`, size, size);
        slot.active = !!mentor;
        if (!mentor) return;
        slot.setPosition(x, y, 0);
        const ring = childSprite(slot, 'Ring', fxFrame('ring'), size * 1.45, size * 1.45);
        ring.node.active = mentor.rainbow;
        if (mentor.rainbow) this._spin.push(ring.node);
        const plate = childGraphics(slot, 'Plate');
        plate.clear();
        plate.fillColor = colorOf(STAGE_COLORS.ink, 235);
        plate.roundRect(-size / 2, -size / 2, size, size, 12);
        plate.fill();
        // 無頭像時顯示姓名首字，不留黑色方塊；頭像載入後會蓋在上面
        const initial = childLabel(slot, 'Initial', Math.round(size * 0.42), STAGE_COLORS.text);
        initial.string = (mentor.name ?? '').charAt(0);
        const face = childSprite(slot, 'Face', null, size - 8, size - 8);
        if ((slot as Node & { __mentorId?: string }).__mentorId !== mentor.id) {
            (slot as Node & { __mentorId?: string }).__mentorId = mentor.id;
            face.spriteFrame = null;
            void this._art?.avatar(mentor.id).then((frame) => {
                if (!frame || !face.isValid || (slot as Node & { __mentorId?: string }).__mentorId !== mentor.id) return;
                face.spriteFrame = frame;
                initial.node.active = false;
                face.node.getComponent(UITransform)!.setContentSize(size - 8, size - 8);
            });
        }
        const edge = childGraphics(slot, 'Edge');
        edge.clear();
        // 框色依性別：女粉紅、男淺藍；擅長這課的框加粗
        edge.strokeColor = colorOf(mentor.female ? FRAME_FEMALE : FRAME_MALE);
        edge.lineWidth = mentor.isSpecialty ? 6 : 3;
        edge.roundRect(-size / 2, -size / 2, size, size, 12);
        edge.stroke();
        // 好感條：滿彩圈門檻轉橙色
        const bw = size - 4;
        edge.fillColor = colorOf(STAGE_COLORS.ink, 230);
        edge.rect(-bw / 2, -size / 2 - 14, bw, 9);
        edge.fill();
        if (mentor.bondRatio > 0) {
            edge.fillColor = colorOf(mentor.bondRatio >= 0.8 ? STAGE_COLORS.friend : STAGE_COLORS.bond);
            edge.rect(-bw / 2, -size / 2 - 14, bw * mentor.bondRatio, 9);
            edge.fill();
        }
        // 羈絆數值：好感條下方，滿彩圈門檻同樣轉橙色（PROG-2-12504）
        const bondLabel = childLabel(slot, 'Bond', 20, mentor.bondRatio >= 0.8 ? '#C77700' : PAPER.inkBrown, size + 16, true, null);
        bondLabel.string = mentor.bondText;
        bondLabel.node.setPosition(0, -size / 2 - 30, 0);
        const name = childLabel(slot, 'Name', 24, PAPER.inkBrown, size + 6, true, null);
        name.string = mentor.name;
        name.node.setPosition(0, size / 2 + 11, 0);
    }

    /** 沿卡片外框分段上色，疊三層寬度做出外暈 */
    private _strokeRainbow(g: Graphics, w: number, h: number): void {
        const hw = w / 2 + 2;
        const hh = h / 2 + 2;
        const corners: [number, number][] = [[-hw, hh], [hw, hh], [hw, -hh], [-hw, -hh]];
        const perimeter = 4 * (hw + hh);
        for (const [width, alpha] of [[22, 55], [13, 120], [6, 255]] as const) {
            let walked = 0;
            for (let side = 0; side < 4; side++) {
                const [x0, y0] = corners[side];
                const [x1, y1] = corners[(side + 1) % 4];
                const length = Math.abs(x1 - x0) + Math.abs(y1 - y0);
                const steps = Math.max(1, Math.round(length / 30));
                for (let i = 0; i < steps; i++) {
                    const a = i / steps;
                    const b = (i + 1) / steps;
                    g.strokeColor = hueColor(((walked + length * a) / perimeter) * 360, alpha);
                    g.lineWidth = width;
                    g.moveTo(x0 + (x1 - x0) * a, y0 + (y1 - y0) * a);
                    g.lineTo(x0 + (x1 - x0) * b, y0 + (y1 - y0) * b);
                    g.stroke();
                }
                walked += length;
            }
        }
    }

    /** 引導官框：左側圓章（名字由版面標籤 acGuideName 提供），右側一句建議 */
    private _drawHint(model: StageModel): void {
        const box = this._box('acStageHint');
        if (!box) return;
        const { w, h } = box;
        this._backing(box.node, w, h, '#B8A07A', PAPER.panelInner, 2, 12);
        const g = childGraphics(box.node, 'GuideFace');
        g.node.setSiblingIndex(1);
        const r = Math.min(h * 0.4, w * 0.1);
        g.clear();
        g.fillColor = colorOf('#D8C9A6');
        g.circle(-w / 2 + w * 0.115, 0, r);
        g.fill();
        g.strokeColor = colorOf(EDGE_WOOD);
        g.lineWidth = 3;
        g.circle(-w / 2 + w * 0.115, 0, r);
        g.stroke();
        const label = childLabel(box.node, 'HintText', 30, model.resonanceHint ? '#C25B00' : INK_SOFT, w * 0.72, false, null);
        label.string = model.guideText;
        label.enableWrapText = true;
        label.overflow = Label.Overflow.SHRINK;
        label.horizontalAlign = Label.HorizontalAlign.LEFT;
        label.node.getComponent(UITransform)!.setContentSize(w * 0.72, h * 0.9);
        label.node.setPosition(w * 0.135, 0, 0);
    }

    /** 測試與除錯用：目前掛著彩虹光環的課程 */
    public get rainbowCourses(): AcademyStatKey[] {
        return this._model?.courses.filter((c) => c.rainbow).map((c) => c.stat) ?? [];
    }
}
