// @spec-source → 女神祈禱分鏡逐格表（69b，12/09）；使用者要求「女神祈禱」演出獨立元件（PROG-2-11425）
/**
 * AcademyGoddessPrayerFx — 女神祈禱演出（獨立元件，不接主畫面）
 *
 * 只讀 computeGoddessPrayer 的結果，不重算數值。時間軸與數字曲線在 AcademyGoddessPrayerTimeline.ts。
 * 節點全部程式建立，於 onLoad 建一次後重用（手機記憶體）；不載入新圖檔，光環用 fxFrame('glow')。
 * 音效只透過 onCue(name) 回呼，這裡不綁任何音訊素材。
 *
 * 掛載方式（給主畫面接線用）：在任一節點上掛此元件，呼叫 play(result, { onCue, onFinish })。
 * 節點需有 UITransform（元件會自動補），畫面以節點的寬高做比例排版。
 * 長按（第 1～7 格，第 6 格需 1 秒）會淡出後直接進第 8 格結算。
 *
 * Unity 對照：像一個 Timeline 播放器 MonoBehaviour，所有曲線是純 static 函式，播放頭每幀餵 t。
 */
import { _decorator, Component, Graphics, Label, Node, Sprite, UITransform, Vec3 } from 'cc';
import type { AcademyGoddessPrayerResult } from '../../core/systems/nurture/AcademyGoddessPrayer';
import type { AcademyStatKey } from '../../core/systems/nurture/AcademyTypes';
import {
    beamFraction,
    buildPrayerCues,
    canSkipAt,
    countValue,
    cuesBetween,
    dimAt,
    figureAlpha,
    PRAYER_SEGMENTS,
    PRAYER_TOTAL_SEC,
    type PrayerCue,
    ringRadiusAt,
    seal6Shake,
    SKIP_FADE_SEC,
    segmentIndexAt,
    shakeOffset,
    shouldSkip,
    skipTargetSec,
    statDisplayValue,
    statRevealStart,
} from './AcademyGoddessPrayerTimeline';
import { childGraphics, childLabel, childNode, childSprite, colorOf, fxFrame, opacityOf, STAGE_COLORS } from './AcademyStageNodes';

const { ccclass } = _decorator;

const STAT_NAMES: Record<AcademyStatKey, string> = { str: '武力', lea: '統率', int: '智力', pol: '政治', cha: '魅力' };
const STAT_ORDER: readonly AcademyStatKey[] = ['str', 'lea', 'int', 'pol', 'cha'];
const ACHIEVE_NAMES: Record<string, string> = {
    STAR_RESONANCE: '星宿共鳴',
    FIVE_STAR_CHAIN: '五星連鎖',
    MENTOR_MOUNTAIN: '師恩如山',
    CROSS_PASS: '跨越關口',
    AUSPICIOUS: '祥瑞天降',
};
const CAPTIONS = ['結業前夜', '女神降臨', '學子祈禱', '五維逐條爆發', '教官與支援卡加持', '主屬性大爆發', '小成就與天賦預告', '結算與評級', '第二年開學'];
/** 小於此 0～1 的光環強度不畫（省 draw call） */
const EPS = 0.001;

export interface AcademyGoddessPrayerFxOptions {
    /** 音效事件回呼；name 見 buildPrayerCues，呼叫端自行映射到素材 */
    onCue?: (name: string) => void;
    /** 演出結束（第 9 格結束或無演出）時呼叫一次 */
    onFinish?: () => void;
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

    /** 開始演出；result 為 null（例如非最後一學年）時直接結束 */
    play(result: AcademyGoddessPrayerResult | null, opts: AcademyGoddessPrayerFxOptions = {}): void {
        this.opts = opts;
        if (!result) {
            this.node.active = false;
            this.playing = false;
            opts.onFinish?.();
            return;
        }
        this.result = result;
        this.cues = buildPrayerCues(result.achievements.length);
        this.t = 0;
        this.cueCursor = -1;
        this.holding = false;
        this.holdSec = 0;
        this.skipping = false;
        this.skipFadeSec = 0;
        this.playing = true;
        this.node.active = true;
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

        if (this.holding && !this.skipping && canSkipAt(segmentIndexAt(this.t))) {
            this.holdSec += dt;
            if (shouldSkip(this.holdSec, segmentIndexAt(this.t))) {
                this.skipping = true;
                this.skipFadeSec = 0;
            }
        }

        if (this.skipping) {
            this.skipFadeSec += dt;
            if (this.skipFadeSec >= SKIP_FADE_SEC) {
                this.jumpTo(skipTargetSec());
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

        if (this.t >= PRAYER_TOTAL_SEC) {
            this.t = PRAYER_TOTAL_SEC;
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
    }

    /** 依目前 t 更新所有節點（不重建節點） */
    private render(): void {
        if (!this.result || !this.world) return;
        const ui = this.node.getComponent(UITransform);
        if (!ui) return;
        const W = ui.width;
        const H = ui.height;
        const t = this.t;
        const seg = segmentIndexAt(t);

        // 鏡頭震動與淡出
        const shake = seal6Shake(t) + shakeOffset(t, 2, 6.5, 0.15) + shakeOffset(t, 8, 33, 0.4);
        this.world.setPosition(new Vec3(shake, 0, 0));
        const fadeOpacity = this.skipping ? Math.round(255 * (1 - this.skipFadeSec / SKIP_FADE_SEC)) : 255;
        opacityOf(this.world).opacity = Math.max(0, fadeOpacity);

        // 光柱
        const bw = beamFraction(t) * W;
        this.beam!.clear();
        if (bw > EPS) {
            this.beam!.fillColor = colorOf(STAGE_COLORS.gold, 120);
            this.beam!.rect(-bw / 2, -H / 2, bw, H);
            this.beam!.fill();
        }

        // 光環（第 6 格）
        this.rings!.clear();
        const rr = ringRadiusAt(t) * W * 0.5;
        if (rr > EPS) {
            this.rings!.strokeColor = colorOf(STAGE_COLORS.gold, 200);
            this.rings!.lineWidth = 4;
            this.rings!.circle(0, 0, rr);
            this.rings!.stroke();
        }

        // 女神像輪廓
        const fa = figureAlpha(t);
        this.figure!.clear();
        if (fa > EPS) {
            this.figure!.strokeColor = colorOf(STAGE_COLORS.gold, Math.round(fa * 255));
            this.figure!.lineWidth = 3;
            this.figure!.circle(0, H * 0.15, H * 0.12);
            this.figure!.stroke();
        }
        this.halo!.node.setPosition(new Vec3(0, H * 0.15, 0));
        this.halo!.node.getComponent(UITransform)!.setContentSize(H * 0.4, H * 0.4);
        this.halo!.color = colorOf(STAGE_COLORS.gold, Math.round(fa * 160));

        // 暗場（第 6 格）
        const dv = dimAt(t);
        this.dim!.clear();
        if (dv > EPS) {
            this.dim!.fillColor = colorOf('#000000', Math.round(dv * 255));
            this.dim!.rect(-W / 2, -H / 2, W, H);
            this.dim!.fill();
        }

        // 文字
        this.caption!.string = CAPTIONS[seg] ?? '';
        this.caption!.node.setPosition(new Vec3(0, H * 0.38, 0));
        this.caption!.node.getComponent(UITransform)!.setContentSize(W, 40);

        this.renderStats(W, H, t);

        const achievesOn = t >= PRAYER_SEGMENTS[6].start && t < PRAYER_SEGMENTS[7].start;
        this.achieveLabel!.node.active = achievesOn;
        if (achievesOn) {
            const names = this.result.achievements.map((a) => ACHIEVE_NAMES[a.id] ?? a.id);
            this.achieveLabel!.string = names.length > 0 ? names.join('、') : '本年未達成小成就';
            this.achieveLabel!.node.setPosition(new Vec3(0, -H * 0.12, 0));
        }

        const settleOn = t >= PRAYER_SEGMENTS[7].start && t < PRAYER_SEGMENTS[8].start;
        this.settleLabel!.node.active = settleOn;
        if (settleOn) {
            const sumBefore = STAT_ORDER.reduce((s, k) => s + this.result!.perStat[k].before, 0);
            const sumAfter = STAT_ORDER.reduce((s, k) => s + this.result!.perStat[k].after, 0);
            this.settleLabel!.string = `五維合計 ${sumBefore} → ${countValue(sumBefore, sumAfter, t, 48, 1.2)}`;
            this.settleLabel!.node.setPosition(new Vec3(0, -H * 0.12, 0));
        }

        const newYearOn = t >= PRAYER_SEGMENTS[8].start;
        this.newYearLabel!.node.active = newYearOn;
        if (newYearOn) {
            this.newYearLabel!.string = '第二年開學';
            this.newYearLabel!.node.setPosition(new Vec3(0, 0, 0));
        }

        const hintOn = canSkipAt(seg);
        this.hint!.node.active = hintOn;
        if (hintOn) {
            this.hint!.string = seg === 5 ? '長按 1 秒略過' : '長按略過';
            this.hint!.node.setPosition(new Vec3(0, -H * 0.46, 0));
        }
    }

    /** 五維數字：第 4 格起逐維出現，數字依 statDisplayValue 滾動 */
    private renderStats(W: number, H: number, t: number): void {
        const r = this.result!;
        for (let i = 0; i < STAT_ORDER.length; i++) {
            const label = this.statLabels[i];
            const key = STAT_ORDER[i];
            const p = r.perStat[key];
            const visible = t >= statRevealStart(i) && t < PRAYER_SEGMENTS[7].start;
            label.node.active = visible;
            if (!visible) continue;
            const isMain = key === r.mainStat;
            const value = statDisplayValue(p, i, isMain, t);
            const mark = isMain ? ' ★' : '';
            label.string = `${STAT_NAMES[key]} ${value}${mark}`;
            label.node.setPosition(new Vec3(-W * 0.22, H * 0.2 - i * H * 0.085, 0));
            label.node.getComponent(UITransform)!.setContentSize(W * 0.5, 34);
        }
    }
}
