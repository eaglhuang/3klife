/**
 * CityUpgradeStage — 洛陽中升大播放器（v66 可跑原型，開關 cityPagesOn 預設關）。
 *
 * 時間軸來源：升級動畫時間軸與零件表格式.md（總長 4.5 秒，數字為洛陽 3→4 的示意）。
 * 暫用零件：Graphics 幾何色塊代替，不載入新圖片（美術未交）。
 * 開關關著時 playUpgradeAnimation 直接 resolve，什麼都不播。
 * 播放時隱藏城景以外的兄弟節點，播完還原（總PM 裁定）。
 * 升級按鈕仍由玩家按，本元件不自動升；可隨時 skip() 直接到完成狀態。
 * 低階降級：每幀量測 fps，連續低於門檻就關掉次要段（人群、船、煙火）；
 *   保留：光環、城牆升起、房子冒出、蓋章（總PM 裁定）。
 * 離頁：呼叫 destroy() 釋放節點、還原兄弟節點。
 *
 * 文字：本原型不畫字，「升為X」印章只畫外框；正式文字走 i18n。
 */
import { Color, Graphics, Node } from 'cc';
import { cityPagesOn } from '../../core/economy/CityPagesFlag';

/** 時間軸總長（毫秒） */
export const UPGRADE_TOTAL_MS = 4500;

/** 低階降級門檻：fps 低於此值算一幀「慢」 */
export const LOW_FPS_THRESHOLD = 30;
/** 連續慢幀數達此值就降級（45 幀約 1.5 秒） */
export const LOW_FPS_FRAMES = 45;

/** low = 低階版保留；drop = 低階版砍掉（人群、船、煙火） */
export type LowEndTier = 'keep' | 'drop';
export type UpgradeEasing = 'linear' | 'easeOut';

export interface UpgradeSegment {
    readonly id: string;
    readonly label: string;
    readonly startMs: number;
    readonly endMs: number;
    readonly easing: UpgradeEasing;
    readonly lowEnd: LowEndTier;
}

/** 20 段，對照規格第 1 節（只留段名與時間，零件細節由正式美術件再填） */
export const UPGRADE_SEGMENTS: readonly UpgradeSegment[] = [
    { id: 'charge', label: '蓄力', startMs: 0, endMs: 600, easing: 'easeOut', lowEnd: 'keep' },
    { id: 'halo', label: '爆光環', startMs: 600, endMs: 1000, easing: 'easeOut', lowEnd: 'keep' },
    { id: 'pull_back', label: '鏡頭拉遠', startMs: 600, endMs: 1700, easing: 'easeOut', lowEnd: 'keep' },
    { id: 'debris_clear', label: '遮擋物飛走', startMs: 600, endMs: 1700, easing: 'easeOut', lowEnd: 'keep' },
    { id: 'old_wall_sink', label: '舊城牆下沉', startMs: 1600, endMs: 2050, easing: 'easeOut', lowEnd: 'keep' },
    { id: 'old_house_shrink', label: '舊房縮小消失', startMs: 1700, endMs: 2100, easing: 'easeOut', lowEnd: 'keep' },
    { id: 'new_wall_rise', label: '新城牆升起', startMs: 1850, endMs: 2500, easing: 'easeOut', lowEnd: 'keep' },
    { id: 'new_tower_rise', label: '新角樓升起', startMs: 2000, endMs: 2800, easing: 'easeOut', lowEnd: 'keep' },
    { id: 'house_grow', label: '房子長出', startMs: 2420, endMs: 3400, easing: 'easeOut', lowEnd: 'keep' },
    { id: 'gate_drop', label: '新城門落下', startMs: 2450, endMs: 2780, easing: 'easeOut', lowEnd: 'keep' },
    { id: 'beacon', label: '烽燧（敦煌）', startMs: 2500, endMs: 2900, easing: 'easeOut', lowEnd: 'keep' },
    { id: 'water_reflect', label: '夜景水面倒影', startMs: 2600, endMs: 3800, easing: 'linear', lowEnd: 'keep' },
    { id: 'crowd_fade', label: '人群淡入', startMs: 3200, endMs: 3800, easing: 'linear', lowEnd: 'drop' },
    { id: 'animal_boat', label: '駱駝／小舟', startMs: 3300, endMs: 4200, easing: 'linear', lowEnd: 'drop' },
    { id: 'big_boat', label: '大樓船入港', startMs: 3550, endMs: 4450, easing: 'easeOut', lowEnd: 'drop' },
    { id: 'landmark_drop', label: '地標落下', startMs: 3720, endMs: 4020, easing: 'easeOut', lowEnd: 'keep' },
    { id: 'flags', label: '旗幟', startMs: 3800, endMs: 4250, easing: 'linear', lowEnd: 'keep' },
    { id: 'fireworks', label: '煙火', startMs: 3820, endMs: 4220, easing: 'linear', lowEnd: 'drop' },
    { id: 'seal', label: '「升為X」印章', startMs: 3950, endMs: 4150, easing: 'easeOut', lowEnd: 'keep' },
    { id: 'hall_smoke', label: '大殿落地煙圈', startMs: 4020, endMs: 4500, easing: 'linear', lowEnd: 'keep' },
];

/** 段在 t 毫秒的進度 0..1；不在段內回 -1 */
export function segmentProgress(seg: UpgradeSegment, tMs: number): number {
    if (tMs < seg.startMs || tMs > seg.endMs) return -1;
    const span = seg.endMs - seg.startMs;
    if (span <= 0) return 1;
    const x = (tMs - seg.startMs) / span;
    return seg.easing === 'easeOut' ? 1 - (1 - x) * (1 - x) : x;
}

/** 段是否要播：低階降級時砍掉 drop 段 */
export function segmentActive(seg: UpgradeSegment, tMs: number, degraded: boolean): boolean {
    if (degraded && seg.lowEnd === 'drop') return false;
    return segmentProgress(seg, tMs) >= 0;
}

/** 低幀率降級器：連續 LOW_FPS_FRAMES 幀 fps < LOW_FPS_THRESHOLD 就開降級，之後不回頭（本次播放內） */
export class LowFpsDegrader {
    private slowRun = 0;
    private on = false;

    get degraded(): boolean {
        return this.on;
    }

    /** 餵一幀的 dt（毫秒），回傳目前是否降級 */
    sample(dtMs: number): boolean {
        if (this.on) return true;
        if (dtMs <= 0) return false;
        const fps = 1000 / dtMs;
        this.slowRun = fps < LOW_FPS_THRESHOLD ? this.slowRun + 1 : 0;
        if (this.slowRun >= LOW_FPS_FRAMES) this.on = true;
        return this.on;
    }

    reset(): void {
        this.slowRun = 0;
        this.on = false;
    }
}

export class CityUpgradeStage {
    private readonly host: Node;
    private root: Node | null = null;
    private gfx: Graphics | null = null;
    private hidden: Node[] = [];
    private elapsedMs = 0;
    private lastNowMs = -1;
    private playing = false;
    private resolveDone: (() => void) | null = null;
    private readonly degrader = new LowFpsDegrader();

    constructor(host: Node) {
        this.host = host;
    }

    isPlaying(): boolean {
        return this.playing;
    }

    isDegraded(): boolean {
        return this.degrader.degraded;
    }

    /** 目前播放時間（毫秒）；測試與外部驅動用 */
    elapsed(): number {
        return this.elapsedMs;
    }

    /**
     * 播放洛陽中升大。from／to 為等級（2 → 3 等）。
     * 開關關著直接 resolve，不建節點。
     */
    playUpgradeAnimation(from: number, to: number): Promise<void> {
        if (!cityPagesOn()) return Promise.resolve();
        void from;
        void to;
        this.finish();
        this.begin();
        return new Promise<void>((resolve) => {
            this.resolveDone = resolve;
        });
    }

    /** 跳過：直接到完成狀態，resolve 播放 Promise */
    skip(): void {
        if (!this.playing) return;
        this.elapsedMs = UPGRADE_TOTAL_MS;
        this.draw(UPGRADE_TOTAL_MS);
        this.finish();
    }

    /** 每幀呼叫（由場景的 update 驅動）。nowMs 為單調遞增毫秒。 */
    tick(nowMs: number): void {
        if (!this.playing) return;
        const dt = this.lastNowMs < 0 ? 0 : nowMs - this.lastNowMs;
        this.lastNowMs = nowMs;
        this.degrader.sample(dt);
        this.elapsedMs += dt;
        if (this.elapsedMs >= UPGRADE_TOTAL_MS) {
            this.elapsedMs = UPGRADE_TOTAL_MS;
            this.draw(this.elapsedMs);
            this.finish();
            return;
        }
        this.draw(this.elapsedMs);
    }

    /** 離頁：釋放節點，還原兄弟節點，若在播則直接結束 */
    destroy(): void {
        this.finish();
        if (this.root) {
            this.root.destroy();
            this.root = null;
        }
        this.gfx = null;
    }

    private begin(): void {
        this.playing = true;
        this.elapsedMs = 0;
        this.lastNowMs = -1;
        this.degrader.reset();
        const parent = this.host.parent;
        if (parent) {
            this.hidden = parent.children.filter((c: Node) => c !== this.host && c.active);
            this.hidden.forEach((c: Node) => (c.active = false));
        }
        this.root = new Node('CityUpgradeStage');
        this.host.addChild(this.root);
        this.gfx = this.root.addComponent(Graphics);
        this.draw(0);
    }

    private finish(): void {
        if (!this.playing) return;
        this.playing = false;
        this.hidden.forEach((c: Node) => {
            c.active = true;
        });
        this.hidden = [];
        if (this.root) this.root.destroy();
        this.root = null;
        this.gfx = null;
        const done = this.resolveDone;
        this.resolveDone = null;
        if (done) done();
    }

    /** 暫用幾何色塊：依段進度畫矩形與圓，不載入圖片 */
    private draw(tMs: number): void {
        const g = this.gfx;
        if (!g) return;
        g.clear();
        const degraded = this.degrader.degraded;
        g.fillColor = new Color(30, 24, 20, 255);
        g.rect(-260, -160, 520, 320);
        g.fill();
        for (const seg of UPGRADE_SEGMENTS) {
            if (!segmentActive(seg, tMs, degraded)) continue;
            const p = segmentProgress(seg, tMs);
            this.drawSegment(g, seg.id, p);
        }
    }

    private drawSegment(g: Graphics, id: string, p: number): void {
        const q = Math.max(0, Math.min(1, p));
        switch (id) {
            case 'halo':
                g.fillColor = new Color(255, 220, 120, 120);
                g.circle(0, 0, 40 + 120 * q);
                g.fill();
                break;
            case 'new_wall_rise':
                g.fillColor = new Color(170, 130, 90, 255);
                g.rect(-200, -120, 400, 24 * q);
                g.fill();
                break;
            case 'new_tower_rise':
                g.fillColor = new Color(140, 100, 70, 255);
                g.rect(-210, -120, 40, 60 * q);
                g.rect(170, -120, 40, 60 * q);
                g.fill();
                break;
            case 'house_grow':
                g.fillColor = new Color(120, 90, 60, 255);
                for (let i = 0; i < 6; i++) g.rect(-150 + i * 50, -100, 30, 30 * q);
                g.fill();
                break;
            case 'landmark_drop':
                g.fillColor = new Color(200, 60, 50, 255);
                g.rect(-40, 60 + (1 - q) * 80, 80, 50);
                g.fill();
                break;
            case 'seal':
                g.strokeColor = new Color(220, 40, 40, 255);
                g.rect(-60, 110, 120, 40);
                g.stroke();
                break;
            case 'water_reflect':
                g.fillColor = new Color(60, 110, 160, 160);
                g.rect(-240, -150, 480, 30 * q);
                g.fill();
                break;
            case 'crowd_fade':
                g.fillColor = new Color(240, 230, 200, Math.round(200 * q));
                for (let i = 0; i < 8; i++) g.rect(-180 + i * 40, -60, 8, 16);
                g.fill();
                break;
            case 'fireworks':
                g.fillColor = new Color(255, 180, 60, Math.round(255 * q));
                g.circle(-120, 80, 20 * q);
                g.circle(120, 90, 16 * q);
                g.fill();
                break;
            default:
                break;
        }
    }
}
