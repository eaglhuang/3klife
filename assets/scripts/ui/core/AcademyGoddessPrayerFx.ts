// @spec-source → 女神祈禱分鏡逐格表（69b，12/09）；使用者要求「女神祈禱」演出獨立元件（PROG-2-11425）
/**
 * AcademyGoddessPrayerFx — 女神祈禱演出（獨立元件，不接主畫面）
 *
 * 只讀 computeGoddessPrayer 的結果，不重算數值。時間軸與數字曲線在 AcademyGoddessPrayerTimeline.ts。
 * 節點全部程式建立，於 onLoad 建一次後重用（手機記憶體）；不載入新圖檔，光環用 fxFrame('glow')。
 * 音效只透過 onCue(name) 回呼，這裡不綁任何音訊素材。
 *
 * 每年都演完整版（不分是否結業年）：result.isFinalYear 為 true 時多演 1b「最後衝刺」格（60 秒），其餘 55 秒。
 * play(null) 只代表設定檔明確要求略過（skipFinalYear=true），沒有資料可演才直接結束。
 * 視覺事件（印章、三道圓環、鏡頭推近）都由時間軸純函式依 t 取值，另以 fx.* 事件經 onCue 通知呼叫端；不新增圖集。
 * 掛載方式（給主畫面接線用）：在任一節點上掛此元件，呼叫 play(result, { onCue, onFinish, sprint })。
 * 節點需有 UITransform（元件會自動補），畫面以節點的寬高做比例排版。
 * 長按（第 1～7 格，第 6 格需 1 秒）會淡出後直接進第 8 格結算。
 *
 * Unity 對照：像一個 Timeline 播放器 MonoBehaviour，所有曲線是純 static 函式，播放頭每幀餵 t。
 */
import { _decorator, Color, Component, Graphics, Label, Node, Sprite, UITransform } from 'cc';
import { ACADEMY_GODDESS_PRAYER_CONFIG, type AcademyGoddessPrayerResult } from '../../core/systems/nurture/AcademyGoddessPrayer';
import type { AcademyStatKey } from '../../core/systems/nurture/AcademyTypes';
import {
    baseTimeAt,
    beamFraction,
    buildPrayerCues,
    burstBadgeScale,
    cameraScaleAt,
    canSkipAt,
    capHintAlpha,
    countValue,
    cuesBetween,
    dimAt,
    figureAlpha,
    mainBigValue,
    type PrayerCue,
    type PrayerSprintData,
    ringRadiiAt,
    sealAlphaAt,
    sealScaleAt,
    seal6Shake,
    segmentIndexAt,
    segmentIndexOfId,
    segmentsFor,
    shakeOffset,
    shouldSkip,
    SKIP_FADE_SEC,
    skipTargetSec,
    sprintPanelProgress,
    sprintValues,
    statDisplayValue,
    statRevealStart,
    totalSecFor,
} from './AcademyGoddessPrayerTimeline';
import { childGraphics, childLabel, childNode, childSprite, colorOf, fxFrame, opacityOf, STAGE_COLORS } from './AcademyStageNodes';
import type { AcademyFlowTextLookup } from './AcademyFlowView';

const { ccclass } = _decorator;

const STAT_ORDER: readonly AcademyStatKey[] = ['str', 'lea', 'int', 'pol', 'cha'];
const ACHIEVE_IDS: readonly string[] = ['STAR_RESONANCE', 'FIVE_STAR_CHAIN', 'MENTOR_MOUNTAIN', 'CROSS_PASS', 'AUSPICIOUS'];
/** 分段標題的語系鍵（沿用既有 ui.academy.prayer.frame.*；衝刺期文案為新鍵）；結業年另由 newyear 鍵處理 */
const CAPTION_KEYS: Readonly<Record<string, string>> = {
    eve: 'ui.academy.prayer.frame.1',
    sprint: 'ui.academy.prayer.caption.sprint',
    descent: 'ui.academy.prayer.frame.2',
    pupil: 'ui.academy.prayer.frame.3',
    wave1: 'ui.academy.prayer.frame.4',
    wave2: 'ui.academy.prayer.frame.5',
    wave3: 'ui.academy.prayer.frame.6',
    achieve: 'ui.academy.prayer.frame.7',
    settle: 'ui.academy.prayer.frame.8',
};
/** 沒給 lookup 時的繁中後備字（與 zh-TW.json 同值；新鍵的文字見 ACADI18N 分檔） */
const PRAYER_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    'ui.academy.prayer.stat.str': '武力',
    'ui.academy.prayer.stat.lea': '統率',
    'ui.academy.prayer.stat.int': '智力',
    'ui.academy.prayer.stat.pol': '政治',
    'ui.academy.prayer.stat.cha': '魅力',
    'ui.academy.prayer.achv.STAR_RESONANCE': '星輝共鳴',
    'ui.academy.prayer.achv.FIVE_STAR_CHAIN': '五星連珠',
    'ui.academy.prayer.achv.MENTOR_MOUNTAIN': '師恩如山',
    'ui.academy.prayer.achv.CROSS_PASS': '越關',
    'ui.academy.prayer.achv.AUSPICIOUS': '天降祥瑞',
    'ui.academy.prayer.achv.none': '本年未達成小成就',
    'ui.academy.prayer.frame.1': '結業前夜',
    'ui.academy.prayer.frame.2': '女神降臨',
    'ui.academy.prayer.frame.3': '學子祈禱',
    'ui.academy.prayer.frame.4': '五維逐條爆發',
    'ui.academy.prayer.frame.5': '教官與支援卡加持',
    'ui.academy.prayer.frame.6': '主屬性大爆發',
    'ui.academy.prayer.frame.7': '小成就與天賦預告',
    'ui.academy.prayer.frame.8': '結算與評級預告',
    'ui.academy.prayer.frame.9': '第二年開學',
    'ui.academy.prayer.caption.sprint': '最後衝刺・焚香祭天',
    'ui.academy.prayer.settle.sum': '五維合計 {0} → {1}',
    'ui.academy.prayer.settle.final': '結業評級將以此現值計算',
    'ui.academy.prayer.newyear.grad': '結業典禮',
    'ui.academy.prayer.frame.9': '第二年開學',
    'ui.academy.prayer.hint.wave3': '長按 1 秒略過',
    'ui.academy.prayer.hint.default': '長按略過',
    'ui.academy.prayer.sprint.body': '衝刺期訓練 {0} 次　彩圈 {1} 圈\n三年累計彩圈 {2}\n最後衝刺——今夜祈願，結算三年總成果',
    'ui.academy.prayer.cap.left': '距上限還有 {0}',
};
/** 小於此 0～1 的光環強度不畫（省 draw call） */
const EPS = 0.001;

export interface AcademyGoddessPrayerFxOptions {
    /** 音效／畫面事件回呼；name 見 buildPrayerCues（fx.* 為畫面事件），呼叫端自行映射到素材 */
    onCue?: (name: string) => void;
    /** 演出結束（最後一格結束或無演出）時呼叫一次 */
    onFinish?: () => void;
    /** 結業年 1b 最後衝刺格的數字；沒給時 1b 只顯示文字、數字為 0 */
    sprint?: PrayerSprintData;
    /** 語系查詢（學府 Flow 傳入）；沒給時用繁中後備字 */
    lookup?: AcademyFlowTextLookup;
}

@ccclass('AcademyGoddessPrayerFx')
export class AcademyGoddessPrayerFx extends Component {
    private result: AcademyGoddessPrayerResult | null = null;
    private opts: AcademyGoddessPrayerFxOptions = {};
    private cues: PrayerCue[] = [];
    private t = 0;
    private cueCursor = -1;
    private playing = false;
    private holding = false;
    private holdSec = 0;
    private skipping = false;
    private skipFadeSec = 0;
    private built = false;
    /** 本次演出是否為結業年版本（多 1b 格、總長 60 秒） */
    private final = false;

    private world: Node | null = null;
    private beam: Graphics | null = null;
    private rings: Graphics | null = null;
    private figure: Graphics | null = null;
    private dim: Graphics | null = null;
    private halo: Sprite | null = null;
    private caption: Label | null = null;
    private statLabels: Label[] = [];
    private achieveLabel: Label | null = null;
    private settleLabel: Label | null = null;
    private newYearLabel: Label | null = null;
    private hint: Label | null = null;
    private sprintLabel: Label | null = null;
    private bigLabel: Label | null = null;
    private badgeLabel: Label | null = null;
    private capLabel: Label | null = null;
    private sealLabel: Label | null = null;

    /** 重用的暫存色（render 每幀不 new Color），Graphics／Sprite 的 setter 會複製數值 */
    private readonly tmpColor = new Color();
    private readonly goldRgb = colorOf(STAGE_COLORS.gold);
    /** 上一幀畫過的圖形參數；沒變就不重畫（Graphics.clear 後重畫成本高） */
    private lastBeamW = -1;
    private lastRingKey = '';
    private lastFigureKey = '';
    private lastDimKey = '';
    private lastHaloKey = '';
    private lastLayoutKey = '';

    onLoad(): void {
        if (!this.node.getComponent(UITransform)) this.node.addComponent(UITransform);
        this.node.on(Node.EventType.TOUCH_START, this.onTouchStart, this);
        this.node.on(Node.EventType.TOUCH_END, this.onTouchEnd, this);
        this.node.on(Node.EventType.TOUCH_CANCEL, this.onTouchEnd, this);
        this.node.active = false;
        this.build();
    }

    onDestroy(): void {
        this.node.off(Node.EventType.TOUCH_START, this.onTouchStart, this);
        this.node.off(Node.EventType.TOUCH_END, this.onTouchEnd, this);
        this.node.off(Node.EventType.TOUCH_CANCEL, this.onTouchEnd, this);
    }

    /**
     * 開始演出。每年都演完整版；result.isFinalYear 為 true 時演結業年版（多 1b 最後衝刺）。
     * result 為 null 只會在設定 skipFinalYear=true 且為結業年時出現，此時沒有資料可演，直接結束。
     */
    play(result: AcademyGoddessPrayerResult | null, opts: AcademyGoddessPrayerFxOptions = {}): void {
        this.opts = opts;
        if (!result) {
            this.node.active = false;
            this.playing = false;
            opts.onFinish?.();
            return;
        }
        this.result = result;
        this.final = result.isFinalYear === true;
        this.cues = buildPrayerCues(result.achievements.length, this.final);
        this.t = 0;
        this.cueCursor = -1;
        this.holding = false;
        this.holdSec = 0;
        this.skipping = false;
        this.skipFadeSec = 0;
        this.playing = true;
        this.node.active = true;
        this.lastBeamW = -1;
        this.lastRingKey = this.lastFigureKey = this.lastDimKey = this.lastHaloKey = this.lastLayoutKey = '';
        this.render();
    }

    /** 立即停止（不呼叫 onFinish），用於離開畫面時 */
    stop(): void {
        this.playing = false;
        this.holding = false;
        this.node.active = false;
    }

    update(dt: number): void {
        if (!this.playing) return;

        const segNow = segmentIndexAt(this.t, this.final);
        if (this.holding && !this.skipping && canSkipAt(segNow, this.final)) {
            this.holdSec += dt;
            if (shouldSkip(this.holdSec, segNow, this.final)) {
                this.skipping = true;
                this.skipFadeSec = 0;
            }
        }

        if (this.skipping) {
            this.skipFadeSec += dt;
            if (this.skipFadeSec >= SKIP_FADE_SEC) {
                this.jumpTo(skipTargetSec(this.final));
                this.skipping = false;
                this.holding = false;
                this.holdSec = 0;
            }
            this.render();
            return;
        }

        this.t += dt;
        const fired = cuesBetween(this.cues, this.cueCursor, this.t);
        this.cueCursor = this.t;
        for (const name of fired) this.opts.onCue?.(name);

        const total = totalSecFor(this.final);
        if (this.t >= total) {
            this.t = total;
            this.render();
            this.playing = false;
            this.node.active = false;
            this.opts.onFinish?.();
            return;
        }
        this.render();
    }

    private jumpTo(sec: number): void {
        this.t = sec;
        this.cueCursor = sec;
    }

    private onTouchStart(): void {
        if (!this.playing || this.skipping) return;
        this.holding = true;
        this.holdSec = 0;
    }

    private onTouchEnd(): void {
        // 放開且尚未進入淡出就取消；淡出中途放開也取消（回到原畫面）
        this.holding = false;
        this.holdSec = 0;
        if (this.skipping) {
            this.skipping = false;
            this.skipFadeSec = 0;
        }
    }

    /** 建立所有節點（只做一次）；之後只更新屬性 */
    private build(): void {
        if (this.built) return;
        this.built = true;
        const root = this.node;
        const dimRoot = childNode(root, 'world');
        this.world = dimRoot;
        opacityOf(dimRoot);

        this.beam = childGraphics(dimRoot, 'beam');
        this.rings = childGraphics(dimRoot, 'rings');
        this.figure = childGraphics(dimRoot, 'figure');
        this.halo = childSprite(dimRoot, 'halo', fxFrame('glow'), 1, 1);
        this.dim = childGraphics(dimRoot, 'dim');

        this.caption = childLabel(dimRoot, 'caption', 28, STAGE_COLORS.gold, 0, true);
        for (let i = 0; i < STAT_ORDER.length; i++) {
            this.statLabels.push(childLabel(dimRoot, `stat${i}`, 26, STAGE_COLORS.text, 0, true));
        }
        this.achieveLabel = childLabel(dimRoot, 'achieve', 24, STAGE_COLORS.text, 0, true);
        this.settleLabel = childLabel(dimRoot, 'settle', 26, STAGE_COLORS.text, 0, true);
        this.newYearLabel = childLabel(dimRoot, 'newYear', 34, STAGE_COLORS.gold, 0, true);
        this.hint = childLabel(dimRoot, 'hint', 18, STAGE_COLORS.dim, 0, false);
        this.sprintLabel = childLabel(dimRoot, 'sprint', 26, STAGE_COLORS.text, 0, true);
        this.bigLabel = childLabel(dimRoot, 'bigNumber', 64, STAGE_COLORS.gold, 0, true);
        this.badgeLabel = childLabel(dimRoot, 'badge', 36, STAGE_COLORS.gold, 0, true);
        this.capLabel = childLabel(dimRoot, 'capHint', 20, STAGE_COLORS.dim, 0, false);
        this.sealLabel = childLabel(dimRoot, 'seal', 72, STAGE_COLORS.danger, 0, true);
        opacityOf(this.sealLabel.node);
        opacityOf(this.capLabel.node);
    }

    /** 字串沒變就不重設（Label 重設會觸發重排版） */
    private setText(label: Label, text: string): void {
        if (label.string !== text) label.string = text;
    }

    /** 取祈禱文案：有 lookup 走語系，否則退回繁中後備字；{0}、{1}… 代入 args */
    private tx(key: string, ...args: (string | number)[]): string {
        const lookup = this.opts.lookup;
        const localized = lookup ? lookup(key) : key;
        const template = localized === key ? (PRAYER_FALLBACK_ZH_TW[key] ?? key) : localized;
        return template.replace(/\{(\d+)\}/g, (match, index: string) => {
            const value = args[Number(index)];
            return value === undefined ? match : String(value);
        });
    }

    /** 依目前 t 更新所有節點（不重建節點、不 new 暫存物件） */
    private render(): void {
        if (!this.result || !this.world) return;
        const ui = this.node.getComponent(UITransform);
        if (!ui) return;
        const W = ui.width;
        const H = ui.height;
        const t = this.t;
        const fin = this.final;
        const seg = segmentIndexAt(t, fin);
        const segId = segmentsFor(fin)[seg].id;
        // 曲線函式一律吃「一般時間」；結業年 1b 期間凍結在第 1 格畫面
        const b = baseTimeAt(t, fin);

        // 鏡頭：震動、推拉、略過淡出
        const shake = seal6Shake(b) + shakeOffset(b, 2, 6.5, 0.15) + shakeOffset(b, 8, 33, 0.4);
        const scale = cameraScaleAt(t, fin);
        this.world.setPosition(shake, 0, 0);
        this.world.setScale(scale, scale, 1);
        const fadeOpacity = this.skipping ? Math.round(255 * (1 - this.skipFadeSec / SKIP_FADE_SEC)) : 255;
        const op = opacityOf(this.world);
        const nextOpacity = Math.max(0, fadeOpacity);
        if (op.opacity !== nextOpacity) op.opacity = nextOpacity;

        // 光柱
        const bw = Math.round(beamFraction(b) * W);
        if (bw !== this.lastBeamW) {
            this.lastBeamW = bw;
            this.beam!.clear();
            if (bw > EPS) {
                this.beam!.fillColor = this.tmpColor.set(this.goldRgb.r, this.goldRgb.g, this.goldRgb.b, 120);
                this.beam!.rect(-bw / 2, -H / 2, bw, H);
                this.beam!.fill();
            }
        }

        // 三道圓環（第 6 格，35 秒起）：半徑與透明度隨擴散遞減
        const radii = ringRadiiAt(b);
        const ringKey = `${Math.round(radii[0] * W)}|${Math.round(radii[1] * W)}|${Math.round(radii[2] * W)}`;
        if (ringKey !== this.lastRingKey) {
            this.lastRingKey = ringKey;
            this.rings!.clear();
            this.rings!.lineWidth = 4;
            for (let i = 0; i < radii.length; i++) {
                const rr = radii[i] * W * 0.5;
                if (rr <= EPS) continue;
                this.rings!.strokeColor = this.tmpColor.set(this.goldRgb.r, this.goldRgb.g, this.goldRgb.b, Math.round(200 * (1 - radii[i] * 0.6)));
                this.rings!.circle(0, 0, rr);
                this.rings!.stroke();
            }
        }

        // 女神像輪廓
        const fa = figureAlpha(b);
        const figureKey = `${Math.round(fa * 255)}|${Math.round(H)}`;
        if (figureKey !== this.lastFigureKey) {
            this.lastFigureKey = figureKey;
            this.figure!.clear();
            if (fa > EPS) {
                this.figure!.strokeColor = this.tmpColor.set(this.goldRgb.r, this.goldRgb.g, this.goldRgb.b, Math.round(fa * 255));
                this.figure!.lineWidth = 3;
                this.figure!.circle(0, H * 0.15, H * 0.12);
                this.figure!.stroke();
            }
        }
        const haloKey = `${Math.round(fa * 160)}|${Math.round(H)}`;
        if (haloKey !== this.lastHaloKey) {
            this.lastHaloKey = haloKey;
            this.halo!.node.setPosition(0, H * 0.15, 0);
            this.halo!.node.getComponent(UITransform)!.setContentSize(H * 0.4, H * 0.4);
            this.halo!.color = this.tmpColor.set(this.goldRgb.r, this.goldRgb.g, this.goldRgb.b, Math.round(fa * 160));
        }

        // 暗場（第 6 格）
        const dv = dimAt(b);
        const dimKey = `${Math.round(dv * 255)}|${Math.round(W)}|${Math.round(H)}`;
        if (dimKey !== this.lastDimKey) {
            this.lastDimKey = dimKey;
            this.dim!.clear();
            if (dv > EPS) {
                this.dim!.fillColor = this.tmpColor.set(0, 0, 0, Math.round(dv * 255));
                this.dim!.rect(-W / 2, -H / 2, W, H);
                this.dim!.fill();
            }
        }

        // 固定版位的文字節點只在尺寸變動時重設位置與大小
        const layoutKey = `${Math.round(W)}|${Math.round(H)}`;
        if (layoutKey !== this.lastLayoutKey) {
            this.lastLayoutKey = layoutKey;
            this.layoutStatic(W, H);
        }

        this.setText(this.caption!, this.captionFor(segId));
        this.renderSprint(segId, t, W);
        this.renderStats(W, H, b);
        this.renderBurst(b);

        const achievesOn = segId === 'achieve';
        this.achieveLabel!.node.active = achievesOn;
        if (achievesOn) {
            const names = this.result.achievements.map((a) => (ACHIEVE_IDS.includes(a.id) ? this.tx(`ui.academy.prayer.achv.${a.id}`) : a.id));
            this.setText(this.achieveLabel!, names.length > 0 ? names.join('、') : this.tx('ui.academy.prayer.achv.none'));
        }

        const settleOn = segId === 'settle';
        this.settleLabel!.node.active = settleOn;
        if (settleOn) {
            const sumBefore = STAT_ORDER.reduce((s, k) => s + this.result!.perStat[k].before, 0);
            const sumAfter = STAT_ORDER.reduce((s, k) => s + this.result!.perStat[k].after, 0);
            const head = this.tx('ui.academy.prayer.settle.sum', sumBefore, countValue(sumBefore, sumAfter, b, 48, 1.2));
            this.setText(this.settleLabel!, fin ? `${head}\n${this.tx('ui.academy.prayer.settle.final')}` : head);
        }

        const newYearOn = segId === 'newYear';
        this.newYearLabel!.node.active = newYearOn;
        if (newYearOn) this.setText(this.newYearLabel!, this.tx(fin ? 'ui.academy.prayer.newyear.grad' : 'ui.academy.prayer.frame.9'));

        const hintOn = canSkipAt(seg, fin);
        this.hint!.node.active = hintOn;
        if (hintOn) this.setText(this.hint!, this.tx(segId === 'wave3' ? 'ui.academy.prayer.hint.wave3' : 'ui.academy.prayer.hint.default'));
    }

    private captionFor(segId: string): string {
        const key = CAPTION_KEYS[segId];
        if (segId === 'newYear' || key === undefined) return '';
        return this.tx(key);
    }

    /** 固定位置的節點（不隨 t 變動）：尺寸變動才重設 */
    private layoutStatic(W: number, H: number): void {
        this.caption!.node.setPosition(0, H * 0.38, 0);
        this.caption!.node.getComponent(UITransform)!.setContentSize(W, 40);
        this.achieveLabel!.node.setPosition(0, -H * 0.12, 0);
        this.settleLabel!.node.setPosition(0, -H * 0.12, 0);
        this.newYearLabel!.node.setPosition(0, 0, 0);
        this.hint!.node.setPosition(0, -H * 0.46, 0);
        this.bigLabel!.node.setPosition(0, H * 0.08, 0);
        this.badgeLabel!.node.setPosition(W * 0.22, H * 0.08, 0);
        this.capLabel!.node.setPosition(0, -H * 0.06, 0);
        this.sealLabel!.node.setPosition(-W * 0.2, H * 0.08, 0);
        for (let i = 0; i < this.statLabels.length; i++) {
            this.statLabels[i].node.setPosition(-W * 0.22, H * 0.2 - i * H * 0.085, 0);
            this.statLabels[i].node.getComponent(UITransform)!.setContentSize(W * 0.5, 34);
        }
    }

    /** 結業年 1b 最後衝刺格：面板由左滑入、三個數字計數 */
    private renderSprint(segId: string, t: number, W: number): void {
        const on = segId === 'sprint';
        this.sprintLabel!.node.active = on;
        if (!on) return;
        const d = this.opts.sprint ?? { trainCount: 0, ringCircles: 0, totalRingCircles: 0 };
        const v = sprintValues(d, t);
        const slide = sprintPanelProgress(t);
        this.sprintLabel!.node.setPosition(-W * 0.5 * (1 - slide), 0, 0);
        this.setText(this.sprintLabel!, this.tx('ui.academy.prayer.sprint.body', v.train, v.rings, v.total));
    }

    /** 五維數字：第 4 格起逐維出現，數字依 statDisplayValue 滾動；第 6 格主祈願改由大數字顯示 */
    private renderStats(W: number, H: number, b: number): void {
        const r = this.result!;
        for (let i = 0; i < STAT_ORDER.length; i++) {
            const label = this.statLabels[i];
            const key = STAT_ORDER[i];
            const p = r.perStat[key];
            const isMain = key === r.mainStat;
            const inWave3Big = isMain && b >= 33 && b < 41;
            const visible = b >= statRevealStart(i) && b < 46 && !inWave3Big;
            label.node.active = visible;
            if (!visible) continue;
            const value = statDisplayValue(p, i, isMain, b);
            this.setText(label, `${this.tx(`ui.academy.prayer.stat.${key}`)} ${value}${isMain ? ' ★' : ''}`);
        }
    }

    /** 第 6 格高潮：主祈願大數字（168→184→191→停→203）、「+N」、距上限、×1.5 印章 */
    private renderBurst(b: number): void {
        const r = this.result!;
        const p = r.perStat[r.mainStat];
        const bigOn = b >= 33 && b < 41;
        this.bigLabel!.node.active = bigOn;
        this.badgeLabel!.node.active = false;
        this.capLabel!.node.active = false;
        this.sealLabel!.node.active = false;
        if (!bigOn) return;
        this.setText(this.bigLabel!, `${this.tx(`ui.academy.prayer.stat.${r.mainStat}`)} ${mainBigValue(p, b)}`);

        const bs = burstBadgeScale(b);
        if (bs > 0) {
            this.badgeLabel!.node.active = true;
            this.setText(this.badgeLabel!, `+${p.after - p.before}`);
            this.badgeLabel!.node.setScale(bs, bs, 1);
            const ca = capHintAlpha(b);
            this.capLabel!.node.active = ca > 0;
            this.setText(this.capLabel!, this.tx('ui.academy.prayer.cap.left', Math.max(0, ACADEMY_GODDESS_PRAYER_CONFIG.statCap - p.after)));
            const co = opacityOf(this.capLabel!.node);
            const capOpacity = Math.round(ca * 255);
            if (co.opacity !== capOpacity) co.opacity = capOpacity;
        }

        const ss = sealScaleAt(b);
        if (ss > 0) {
            this.sealLabel!.node.active = true;
            this.setText(this.sealLabel!, '×1.5');
            this.sealLabel!.node.setScale(ss, ss, 1);
            const so = opacityOf(this.sealLabel!.node);
            const sealOpacity = Math.round(sealAlphaAt(b) * 255);
            if (so.opacity !== sealOpacity) so.opacity = sealOpacity;
        }
    }
}
