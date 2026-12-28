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

/**
 * 噗變小人：女將變成通用小人約 1 秒再變回來。起點對齊 wind_start（風起）。
 * 前 POOF_SHRINK_SEC 秒：煙霧縮到 POOF_SCALE 倍；其後：小人由 POOF_SCALE 倍放大回原樣。
 * TODO 待確認：起點時刻與姿勢切換點（風起／低頭按裙）為暫定。
 */
const POOF_AT = SWORN_TIMELINE[0].t;
const POOF_SEC = 1.0;
const POOF_SHRINK_SEC = 0.3;
const POOF_SCALE = 0.2;
/** 通用小人圖（Codex 白點版，待 Codex 清邊後換正式圖） */
const FUNNY_DIR = 'sprites/sworn/funny-generic/';
const POOF_FRAME_PATHS: readonly (readonly [string, string])[] = [
    ['poof1', `${FUNNY_DIR}煙霧_1`],
    ['poof2', `${FUNNY_DIR}煙霧_2`],
    ['chibiWind', `${FUNNY_DIR}漫畫小人_風起`],
    ['chibiBow', `${FUNNY_DIR}漫畫小人_低頭按裙`],
];
/**
 * 女將名單（噗變小人用）。女女段＝兩人皆在名單內才噗變。
 * TODO 待確認：改用武將性別資料，取代寫死的名單。
 */
const SWORN_FEMALE_IDS: readonly string[] = [
    'zhen_ji', 'da_qiao', 'cai_yan', 'tang_ji', 'dong_bai', 'cao_hua', 'sun_shang_xiang', 'huang_yue_ying',
];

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
    /** 噗變小人節點組；非女女段為 null */
    readonly poof: PoofSet | null;
}

interface PoofNode {
    readonly node: Node;
    readonly sprite: Sprite;
}

interface PoofSet {
    readonly poof: PoofNode;
    readonly chibi: PoofNode;
    /** 已借來的圖（離場時還掉） */
    readonly held: { path: string; frame: SpriteFrame }[];
    /** key 見 POOF_FRAME_PATHS */
    readonly frames: Map<string, SpriteFrame>;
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

/** 只在圖不同時才換，避免每幀重設。 */
function setFrame(sprite: Sprite, frame: SpriteFrame | undefined): void {
    if (frame && sprite.spriteFrame !== frame) sprite.spriteFrame = frame;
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
        // TODO(女將表情)：臉紅、低頭、壓裙的動作待姿勢圖，目前只用通用小人的 風起／低頭按裙 兩張。
        // TODO(飄揚裙子)：裙_寬襬襦裙_1～4 為獨立疊件，尚未接上（風起圖已含裙）；待確認哪張為飄揚版。
        // TODO(膚色)：face.skin 目前未使用，待確定是否需要上色。
        const poofOn = pairIds.every((id) => SWORN_FEMALE_IDS.includes(id));
        this.figures = pairIds.map((id, i) => this.makeFigure(root, id, i, poofOn));
        this.figures.forEach((f) => {
            this.loadFigure(f);
            this.loadPoofFrames(f);
        });
        this.applyStep('intro', 0);
    }

    private makeFigure(root: Node, id: string, i: number, poofOn: boolean): Figure {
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
        const poof = poofOn && SWORN_FEMALE_IDS.includes(id) ? this.makePoofSet(node, face, w, h) : null;
        return { node, sprite, face, id, sign: i === 0 ? 1 : -1, cx: FIGURE_X[i], w, h, loaded: null, poof };
    }

    /** 噗變小人節點組掛在女將節點下，與女將同錨點、同旋轉；預設隱藏。 */
    private makePoofSet(figure: Node, face: SwornFaceEntry, w: number, h: number): PoofSet {
        const make = (name: string): PoofNode => {
            const node = newUiNode(name, figure);
            const ui = node.getComponent(UITransform)!;
            ui.setAnchorPoint(face.faceCenter.x, 1 - face.faceCenter.y);
            ui.setContentSize(w, h);
            node.active = false;
            const sprite = node.addComponent(Sprite);
            sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            return { node, sprite };
        };
        const chibi = make('Chibi');
        // 染色：整張小人依衣色乘色。TODO 髮色：需用頭髮灰階分層才能單獨染髮，待分層圖。
        if (face.clothColor) chibi.sprite.color = new Color().fromHEX(face.clothColor);
        return { poof: make('Poof'), chibi, held: [], frames: new Map<string, SpriteFrame>() };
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
            if (f.poof) f.poof.poof.node.getComponent(UITransform)!.setContentSize(f.w, f.h);
            this.applyStep(timelineAt(this.elapsed), this.elapsed);
        }).catch((): void => {});
    }

    /** 借噗變小人要用的四張圖；借到時若已離場就立刻還。 */
    private loadPoofFrames(f: Figure): void {
        const set = f.poof;
        if (!set) return;
        const res = services().resource;
        for (const [key, path] of POOF_FRAME_PATHS) {
            void res.loadSpriteFrame(path, { preferTextureFallback: true }).then((frame) => {
                if (!this.playing || !f.node.isValid) { res.releaseSpriteFrame(path, frame); return; }
                set.held.push({ path, frame });
                set.frames.set(key, frame);
                if (key.startsWith('chibi')) {
                    const rect = frame.rect;
                    const cw = f.h * (rect && rect.height > 0 ? rect.width / rect.height : 0.5);
                    set.chibi.node.getComponent(UITransform)!.setContentSize(cw, f.h);
                }
                this.applyStep(timelineAt(this.elapsed), this.elapsed);
            }).catch((): void => {});
        }
    }

    private applyStep(stepId: string, sec: number): void {
        if (stepId === 'end') return;
        const pose = poseAt(stepId, sec);
        this.figures.forEach((f) => {
            this.placeFigure(f, pose);
            this.applyPoof(f, sec);
        });
    }

    /**
     * 噗變小人：POOF_AT 起 POOF_SEC 秒內，隱藏女將本體（只關 Sprite，子節點不受影響）。
     * 前段煙霧縮到 POOF_SCALE；後段小人由 POOF_SCALE 放大回原樣，並依衣色染色。
     */
    private applyPoof(f: Figure, sec: number): void {
        const set = f.poof;
        if (!set) return;
        // 噗變圖未全部載入（檔案缺或載入失敗）→ 略過噗變，女將維持現行小人，不隱藏
        if (!POOF_FRAME_PATHS.every(([key]) => set.frames.has(key))) {
            f.sprite.enabled = true;
            set.poof.node.active = false;
            set.chibi.node.active = false;
            return;
        }
        const t = sec - POOF_AT;
        const on = t >= 0 && t < POOF_SEC;
        f.sprite.enabled = !on;
        const toPoof = on && t < POOF_SHRINK_SEC;
        const toChibi = on && !toPoof;
        set.poof.node.active = toPoof;
        set.chibi.node.active = toChibi;
        if (toPoof) {
            const k = clamp01(t / POOF_SHRINK_SEC);
            const s = 1 - (1 - POOF_SCALE) * k;
            set.poof.node.setScale(s, s, 1);
            setFrame(set.poof.sprite, set.frames.get(t < POOF_SHRINK_SEC / 2 ? 'poof1' : 'poof2'));
        } else if (toChibi) {
            const k = clamp01((t - POOF_SHRINK_SEC) / (POOF_SEC - POOF_SHRINK_SEC));
            const s = POOF_SCALE + (1 - POOF_SCALE) * k;
            set.chibi.node.setScale(s, s, 1);
            // TODO 待確認：風起／低頭按裙的切換時點（暫定中點）
            setFrame(set.chibi.sprite, set.frames.get(k < 0.5 ? 'chibiWind' : 'chibiBow'));
        }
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
            if (f.poof) {
                for (const h of f.poof.held) res.releaseSpriteFrame(h.path, h.frame);
                f.poof.held.length = 0;
                f.poof.frames.clear();
            }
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
