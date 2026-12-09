// @spec-source → 學府訓練畫面重設計規格書.md (doc_spec_1547) §1～§3（PROG-2-11272）
/**
 * AcademyStagePanel — 修業主畫面的繪製層：立繪、心情、倒數目標、五維評級、五張課程卡
 *
 * 只照 StageModel 畫，不做任何規則判斷。節點依名稱重用，重進畫面不會越長越多。
 * 版面位置由 academy-session-main.json 決定，這裡讀掛載節點的實際尺寸做相對排版。
 *
 * Unity 對照：像掛在畫面根節點的 MonoBehaviour，Bind(viewModel) 後在 Update 畫脈動光環。
 */
import { _decorator, Component, Graphics, Node, SpriteFrame, UITransform, Vec3 } from 'cc';
import type { AcademyStatKey } from '../../core/systems/nurture/AcademyTypes';
import { STAGE_MENTOR_SLOTS, type StageCourseModel, type StageModel } from './AcademyStageView';
import { childGraphics, childLabel, childNode, childSprite, colorOf, fxFrame, hueColor, opacityOf, STAGE_COLORS } from './AcademyStageNodes';

const { ccclass } = _decorator;

export interface AcademyStageArt {
    /** 修業中子嗣的半身／立繪 */
    portrait(childId: string): Promise<SpriteFrame | null>;
    /** 教官頭像 */
    avatar(mentorId: string): Promise<SpriteFrame | null>;
}

export interface AcademyStageBinder {
    getNode(id: string): Node | null;
}

const GRADE_COLORS: Readonly<Record<string, string>> = {
    S: '#FF6FB5', A: '#FF8C1A', B: '#E8C677', C: '#7BD88F', D: '#4EA8DE', E: '#B7A6E8', F: '#9AA3B2',
};
const MOOD_STYLE: Readonly<Record<string, { color: string; mouth: number }>> = {
    EXCELLENT: { color: '#FF6FB5', mouth: 1 },
    GOOD: { color: '#FF9E3D', mouth: 0.55 },
    NORMAL: { color: '#E8C677', mouth: 0 },
    LOW: { color: '#6C8FD6', mouth: -0.7 },
};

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
    private _spin: Node[] = [];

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
        const wave = 0.5 + 0.5 * Math.sin(this._time * 5.2);
        for (const node of this._pulse) {
            opacityOf(node).opacity = 165 + Math.round(90 * wave);
            const s = 1 + 0.018 * wave;
            node.setScale(new Vec3(s, s, 1));
        }
        for (const node of this._spin) node.angle = -this._time * 110;
    }

    private _sizeKey(): string {
        const t = this._binder?.getNode('btnAcTrain_str')?.getComponent(UITransform);
        const p = this._binder?.getNode('acPortraitBox')?.getComponent(UITransform);
        return `${Math.round(t?.width ?? 0)}x${Math.round(t?.height ?? 0)}:${Math.round(p?.width ?? 0)}`;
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
        this._drawPortrait(model);
        this._drawMood(model);
        this._drawGoal(model);
        this._drawStats(model);
        for (const course of model.courses) this._drawCourse(course);
        this._drawHint(model);
    }

    private _frame(g: Graphics, w: number, h: number, fill: string, edge: string, edgeWidth = 3): void {
        g.clear();
        g.fillColor = colorOf(fill, 236);
        g.roundRect(-w / 2, -h / 2, w, h, 16);
        g.fill();
        // 上半部提亮做出漸層感
        for (let i = 0; i < 4; i++) {
            g.fillColor = colorOf('#FFFFFF', 7);
            g.roundRect(-w / 2 + 3, h / 2 - (h * (i + 1)) / 10, w - 6, (h * (i + 1)) / 10 - 3, 13);
            g.fill();
        }
        g.strokeColor = colorOf(edge, 220);
        g.lineWidth = edgeWidth;
        g.roundRect(-w / 2, -h / 2, w, h, 16);
        g.stroke();
    }

    private _backing(host: Node, w: number, h: number, edge: string = STAGE_COLORS.gold): void {
        const g = childGraphics(host, 'StageBacking');
        g.node.setSiblingIndex(0);
        this._frame(g, w, h, STAGE_COLORS.card, edge);
    }

    private _drawPortrait(model: StageModel): void {
        const box = this._box('acPortraitBox');
        if (!box) return;
        this._backing(box.node, box.w, box.h);
        const halo = childSprite(box.node, 'StageHalo', fxFrame('glow'), box.w * 1.1, box.h * 1.1);
        halo.color = colorOf(STAGE_COLORS.gold, 70);
        const sprite = childSprite(box.node, 'StagePortrait', null, 10, 10);
        const childId = model.childId;
        void this._art?.portrait(childId).then((frame) => {
            if (!frame || !sprite.isValid || this._model?.childId !== childId) return;
            sprite.spriteFrame = frame;
            const size = frame.originalSize;
            const k = Math.min((box.w - 12) / size.width, (box.h - 12) / size.height);
            sprite.node.getComponent(UITransform)!.setContentSize(size.width * k, size.height * k);
            sprite.node.setPosition(0, -(box.h - 12 - size.height * k) / 2, 0);
        });
    }

    private _drawMood(model: StageModel): void {
        const box = this._box('acMoodBox');
        if (!box) return;
        const style = MOOD_STYLE[model.moodId] ?? MOOD_STYLE.NORMAL;
        const g = childGraphics(box.node, 'StageMood');
        const r = Math.min(box.w, box.h) / 2 - 2;
        g.clear();
        for (let i = 0; i < 3; i++) {
            g.fillColor = colorOf(style.color, [90, 170, 255][i]);
            g.circle(0, i * r * 0.04, r * (1 - i * 0.1));
            g.fill();
        }
        g.strokeColor = colorOf(STAGE_COLORS.ink);
        g.lineWidth = Math.max(3, r * 0.1);
        for (const side of [-1, 1]) {
            g.moveTo(side * r * 0.34, r * 0.34);
            g.lineTo(side * r * 0.34, r * 0.1);
        }
        const lift = style.mouth * r * 0.32;
        g.moveTo(-r * 0.4, -r * 0.28 + lift * 0.35);
        g.quadraticCurveTo(0, -r * 0.28 - lift, r * 0.4, -r * 0.28 + lift * 0.35);
        g.stroke();
    }

    private _drawGoal(model: StageModel): void {
        const box = this._box('acGoalBox');
        if (!box) return;
        const goal = model.goal;
        const { w, h } = box;
        this._backing(box.node, w, h, goal.status === 'met' ? STAGE_COLORS.good : STAGE_COLORS.gold);
        const put = (name: string, text: string, size: number, color: string, x: number, y: number, width: number): void => {
            const label = childLabel(box.node, name, size, color, width);
            label.string = text;
            label.node.setPosition(x, y, 0);
        };
        put('GoalTitle', goal.title, 26, STAGE_COLORS.gold, -w * 0.17, h * 0.27, w * 0.62);
        put('GoalLeft', goal.left, 30, STAGE_COLORS.text, w * 0.32, h * 0.27, w * 0.32);
        put('GoalProgress', goal.progress, 24, STAGE_COLORS.text, -w * 0.24, -h * 0.07, w * 0.46);
        put('GoalStatus', goal.statusText, 24,
            goal.status === 'met' ? STAGE_COLORS.good : goal.status === 'short' ? STAGE_COLORS.friend : STAGE_COLORS.dim,
            w * 0.24, -h * 0.07, w * 0.46);
        put('GoalHistory', goal.history, 18, STAGE_COLORS.dim, 0, -h * 0.34, w * 0.9);
        const bar = childGraphics(box.node, 'GoalBar');
        bar.clear();
        if (goal.ratio !== null && !goal.history) {
            const bw = w * 0.9;
            bar.fillColor = colorOf(STAGE_COLORS.ink, 220);
            bar.roundRect(-bw / 2, -h * 0.39, bw, 10, 5);
            bar.fill();
            if (goal.ratio > 0) {
                bar.fillColor = colorOf(goal.status === 'met' ? STAGE_COLORS.good : STAGE_COLORS.friend);
                bar.roundRect(-bw / 2, -h * 0.39, Math.max(10, bw * goal.ratio), 10, 5);
                bar.fill();
            }
        }
    }

    private _drawStats(model: StageModel): void {
        for (const stat of model.stats) {
            const box = this._box(`acStatBox_${stat.stat}`);
            if (!box) continue;
            this._backing(box.node, box.w, box.h, GRADE_COLORS[stat.grade]);
            const grade = childLabel(box.node, 'StageGrade', 54, GRADE_COLORS[stat.grade] ?? STAGE_COLORS.text);
            grade.string = stat.grade;
            grade.node.setPosition(-box.w / 2 + 40, 0, 0);
        }
    }

    private _drawCourse(course: StageCourseModel): void {
        const box = this._box(`btnAcTrain_${course.stat}`);
        if (!box) return;
        const { node, w, h } = box;
        this._backing(node, w, h, course.selected ? STAGE_COLORS.text : course.rainbow ? STAGE_COLORS.friend : '#6B6252');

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
            select.strokeColor = colorOf(STAGE_COLORS.gold);
            select.lineWidth = 8;
            select.roundRect(-w / 2 + 8, -h / 2 + 8, w - 16, h - 16, 12);
            select.stroke();
        }

        const size = Math.min(78, (w - 24) / STAGE_MENTOR_SLOTS - 6);
        const shown = course.mentors.length;
        for (let i = 0; i < STAGE_MENTOR_SLOTS; i++) {
            this._drawMentor(node, i, course.mentors[i], size, (i - (shown - 1) / 2) * (size + 8), h * 0.14);
        }
        const put = (name: string, text: string, fontSize: number, color: string, x: number, y: number, width: number): void => {
            const label = childLabel(node, name, fontSize, color, width);
            label.string = text;
            label.node.setPosition(x, y, 0);
        };
        put('CourseEmpty', course.emptyText, 22, STAGE_COLORS.dim, 0, h * 0.14, w - 16);
        put('CourseMore', course.moreText, 22, STAGE_COLORS.text, w / 2 - 26, h * 0.29, 44);
        put('CourseGain', course.gainText, 52, course.rainbow ? '#FFE45C' : STAGE_COLORS.text, 0, -h * 0.17, w - 16);
        put('CourseBonus', course.bonusText, 19, STAGE_COLORS.friend, 0, -h * 0.3, w - 16);
        put('CourseFail', course.failText, 22,
            course.failLevel === 'danger' ? STAGE_COLORS.danger : course.failLevel === 'warn' ? STAGE_COLORS.gold : STAGE_COLORS.good,
            0, -h * 0.41, w - 16);
        put('CourseRainbow', course.rainbowText, 24, '#FFE45C', -w / 2 + 34, h * 0.43, 60);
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
        edge.strokeColor = colorOf(mentor.isSpecialty ? STAGE_COLORS.gold : '#7A8090');
        edge.lineWidth = mentor.isSpecialty ? 4 : 2;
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
        const name = childLabel(slot, 'Name', 17, STAGE_COLORS.text, size + 6);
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

    private _drawHint(model: StageModel): void {
        const box = this._box('acStageHint');
        if (!box) return;
        const label = childLabel(box.node, 'HintText', 28, model.resonanceHint ? STAGE_COLORS.friend : STAGE_COLORS.gold, box.w);
        label.string = model.resonanceHint || model.hint;
    }

    /** 測試與除錯用：目前掛著彩虹光環的課程 */
    public get rainbowCourses(): AcademyStatKey[] {
        return this._model?.courses.filter((c) => c.rainbow).map((c) => c.stat) ?? [];
    }
}
