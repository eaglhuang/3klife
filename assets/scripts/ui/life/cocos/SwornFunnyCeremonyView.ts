/**
 * SwornFunnyCeremonyView — 結拜搞笑演出（棚景、人物、時間線）。
 * 花版與裙版共用同一棚景結構；細部動作（姿勢圖）待美術給圖後補，見下方 TODO。
 * 只演出：不寫存檔、不發任何東西。尚未接線到任何入口（接線留下一步）。
 * 開關 SWORN_FUNNY_CEREMONY_ENABLED 為 false 時 play() 直接呼叫 onDone，不播。
 * 點擊任一處略過到 end 並呼叫 onDone；同一對人物組合只播一次（本次開遊戲內）。
 */
import { _decorator, BlockInputEvents, Color, Component, Node, Sprite, SpriteFrame, UITransform } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { loadGeneralChibi } from '../../core/GeneralAvatarLoader';
import {
    ceremonyVariantFor,
    getFaceEntry,
    SWORN_FUNNY_CEREMONY_ENABLED,
    SWORN_TIMELINE,
    SWORN_TOTAL_SECONDS,
    timelineAt,
} from '../SwornCeremonyStage';
import type { SwornFaceEntry } from '../SwornCeremonyStage';
import { makeBox, newUiNode, placeBox } from './LifeUiKit';

const { ccclass } = _decorator;

const ROOT_NAME = 'SwornFunnyCeremony';
const C_BACK = new Color(40, 28, 24, 255);
const C_FLOOR = new Color(92, 66, 46, 255);

/** 地面線（棚高比例，自下往上） */
const GROUND_Y = 0.18;
/** 人物高（棚高比例）；寬依圖的長寬比 */
const FIGURE_H = 0.6;
/** 左右兩人站立時的中心 x（棚寬比例） */
const FIGURE_X: readonly [number, number] = [0.34, 0.66];
/** 倒地角度（度）；範圍 70–80 */
const FALL_DEG = 75;
/** wind_start 的小幅搖擺（度） */
const SWAY_DEG = 3;
/** sit_laugh 身體下移比例（人物高的比例） */
const SIT_DROP = 0.3;
/** rite_done 回正所需秒數 */
const RECOVER_SEC = 0.5;

/** 本次開遊戲內已播過的人物組合（排序後以 | 連接） */
const playedPairs = new Set<string>();

interface Figure {
    readonly node: Node;
    readonly sprite: Sprite;
    readonly face: SwornFaceEntry;
    readonly id: string;
    /** 左人 +1（向左倒）、右人 -1（向右倒） */
    readonly sign: 1 | -1;
    readonly cx: number;
    /** 人物尺寸（px）；載入後依圖的長寬比更新 */
    w: number;
    h: number;
    /** 已借來的圖（離場時還掉） */
    loaded: { path: string; frame: SpriteFrame } | null;
}

interface Pose {
    /** 不分左右的搖擺角（度） */
    readonly deg: number;
    /** 倒地比例 0–1（乘上 FALL_DEG 與左右 sign） */
    readonly fall: number;
    /** 下移比例 0–1（乘上 SIT_DROP × 人物高） */
    readonly drop: number;
}

const IDLE: Pose = { deg: 0, fall: 0, drop: 0 };

/** 步驟的起訖秒數（最後一步到 SWORN_TOTAL_SECONDS）。 */
function spanOf(id: string): [number, number] {
    const i = SWORN_TIMELINE.findIndex((s) => s.id === id);
    if (i < 0) return [0, 0];
    const end = i + 1 < SWORN_TIMELINE.length ? SWORN_TIMELINE[i + 1].t : SWORN_TOTAL_SECONDS;
    return [SWORN_TIMELINE[i].t, end];
}

function clamp01(v: number): number {
    return Math.min(1, Math.max(0, v));
}

function easeOut(p: number): number {
    const q = clamp01(p);
    return 1 - (1 - q) * (1 - q);
}

/** 每一步的姿勢；sec 為演出經過秒數。 */
function poseAt(id: string, sec: number): Pose {
    const [start, end] = spanOf(id);
    switch (id) {
        case 'wind_start':
            // 0.5 秒一個完整來回，結束時回到 0
            return { deg: SWAY_DEG * Math.sin(2 * Math.PI * 2 * (sec - start)), fall: 0, drop: 0 };
        case 'stare_hold':
            return IDLE;
        case 'fall':
            return { deg: 0, fall: easeOut((sec - start) / (end - start)), drop: 0 };
        case 'sit_laugh':
            return { deg: 0, fall: 1, drop: 1 };
        case 'rite_done': {
            // 由倒地與下移慢慢回正
            const k = 1 - easeOut((sec - start) / RECOVER_SEC);
            return { deg: 0, fall: k, drop: k };
        }
        default:
            // intro、end 及未知步驟：站立不動
            return IDLE;
    }
}

/** Q 版圖的 texture 路徑與 loadSpriteFrame 實際用的路徑差一個 /texture（同 GeneralAvatarLoader） */
function spritePathOf(chibiPath: string): string {
    return chibiPath.replace(/\/texture$/, '');
}

@ccclass('SwornFunnyCeremonyView')
export class SwornFunnyCeremonyView extends Component {
    /** 花版／裙版（目前只記錄，細部動作待姿勢圖） */
    public variant: 'skirt' | 'flower' = 'skirt';

    private onDone: (() => void) | null = null;
    private playing = false;
    private elapsed = 0;
    private stageW = 0;
    private stageH = 0;
    private groundY = 0;
    private content: Node | null = null;
    private figures: Figure[] = [];

    /**
     * 演出一次。pairIds：左右兩位（依序左、右）。onDone：演完或略過後呼叫。
     * 開關關閉、或同一對已演過 → 直接呼叫 onDone，不播。
     */
    public play(pairIds: [string, string], playerChildUnder18: boolean, onDone: () => void): void {
        if (!SWORN_FUNNY_CEREMONY_ENABLED) { onDone(); return; }
        const key = [...pairIds].sort().join('|');
        if (playedPairs.has(key)) { onDone(); return; }
        playedPairs.add(key);

        this.onDone = onDone;
        this.variant = ceremonyVariantFor(pairIds, playerChildUnder18);
        this.elapsed = 0;
        this.playing = true;

        const parent = this.node.parent!;
        const { width: w, height: h } = parent.getComponent(UITransform)!.contentSize;
        placeBox(this.node, -w / 2, -h / 2, w, h);
        if (!this.node.getComponent(BlockInputEvents)) this.node.addComponent(BlockInputEvents);
        this.node.on(Node.EventType.TOUCH_END, this.skip, this);
        this.build(pairIds, w, h);
    }

    public update(dt: number): void {
        if (!this.playing) return;
        this.elapsed += dt;
        if (this.elapsed >= SWORN_TOTAL_SECONDS) { this.finish(); return; }
        this.applyStep(timelineAt(this.elapsed), this.elapsed);
    }

    /** 點擊任一處：直接跳到 end 並執行 onDone。 */
    public skip(): void {
        this.finish();
    }

    public onDestroy(): void {
        this.releaseFigures();
    }

    private build(pairIds: [string, string], w: number, h: number): void {
        this.stageW = w;
        this.stageH = h;
        this.groundY = h * GROUND_Y;
        this.clearContent();
        const root = this.content = newUiNode('Content', this.node);
        // 棚景：花版與裙版共用同一結構
        placeBox(makeBox(root, 'Back', C_BACK), 0, 0, w, h);
        placeBox(makeBox(root, 'Floor', C_FLOOR), 0, 0, w, this.groundY);
        // TODO(姿勢圖欄位)：花版／裙版各自的姿勢圖（坐、倒、笑）待美術給圖後，依 variant 換 SpriteFrame；
        // TODO(膚色)：face.skin 目前未使用，待確定是否需要上色。
        this.figures = pairIds.map((id, i) => this.makeFigure(root, id, i));
        this.figures.forEach((f) => this.loadFigure(f));
        this.applyStep('intro', 0);
    }

    private makeFigure(root: Node, id: string, i: number): Figure {
        const face = getFaceEntry(id);
        const node = newUiNode(`Figure${i}`, root);
        const ui = node.getComponent(UITransform)!;
        const h = this.stageH * FIGURE_H;
        const w = h * 0.5;
        // 錨點設在臉中心：旋轉（倒地）以臉為軸，節點位置即臉中心
        ui.setAnchorPoint(face.faceCenter.x, 1 - face.faceCenter.y);
        ui.setContentSize(w, h);
        const sprite = node.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        return { node, sprite, face, id, sign: i === 0 ? 1 : -1, cx: FIGURE_X[i], w, h, loaded: null };
    }

    private loadFigure(f: Figure): void {
        void loadGeneralChibi(f.id).then((art) => {
            if (!art) return;
            const path = spritePathOf(art.path);
            if (!this.playing || !f.node.isValid) {
                services().resource.releaseSpriteFrame(path, art.frame);
                return;
            }
            f.loaded = { path, frame: art.frame };
            f.sprite.spriteFrame = art.frame;
            const rect = art.frame.rect;
            f.w = f.h * (rect && rect.height > 0 ? rect.width / rect.height : 0.5);
            f.node.getComponent(UITransform)!.setContentSize(f.w, f.h);
            this.applyStep(timelineAt(this.elapsed), this.elapsed);
        }).catch((): void => {});
    }

    private applyStep(stepId: string, sec: number): void {
        if (stepId === 'end') return;
        const pose = poseAt(stepId, sec);
        this.figures.forEach((f) => this.placeFigure(f, pose));
    }

    /**
     * 依姿勢擺放人物：樞紐（臉中心）落在 pivot；倒地時抬高樞紐，讓轉後最低點貼地。
     * 最低點取四個角的最小 y（近似，無實際圖形可驗）。
     */
    private placeFigure(f: Figure, pose: Pose): void {
        const fc = f.face.faceCenter;
        const deg = pose.deg + f.sign * FALL_DEG * pose.fall;
        const a = deg * Math.PI / 180;
        const W = f.w;
        const H = f.h;
        const p = (1 - fc.y) * H; // 樞紐離人物底的高度
        let lowest = Infinity;
        for (const dx of [-fc.x * W, (1 - fc.x) * W]) {
            for (const dy of [-p, H - p]) {
                lowest = Math.min(lowest, dx * Math.sin(a) + dy * Math.cos(a));
            }
        }
        const pivotX = f.cx * this.stageW - W / 2 + fc.x * W;
        const pivotY = this.groundY - lowest - pose.drop * SIT_DROP * H;
        f.node.setPosition(pivotX, pivotY, 0);
        f.node.setRotationFromEuler(0, 0, deg);
    }

    private releaseFigures(): void {
        const res = services().resource;
        for (const f of this.figures) {
            if (!f.loaded) continue;
            f.sprite.spriteFrame = null;
            res.releaseSpriteFrame(f.loaded.path, f.loaded.frame);
            f.loaded = null;
        }
        this.figures = [];
    }

    private clearContent(): void {
        this.releaseFigures();
        this.content?.destroy();
        this.content = null;
    }

    private finish(): void {
        if (!this.playing) return;
        this.playing = false;
        this.node.off(Node.EventType.TOUCH_END, this.skip, this);
        this.clearContent();
        const done = this.onDone;
        this.onDone = null;
        this.node.destroy();
        done?.();
    }
}
