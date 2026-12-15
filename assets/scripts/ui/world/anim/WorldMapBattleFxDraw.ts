/**
 * WorldMapBattleFxDraw — 交戰特效的薄薄一層繪製（PROG-2-12255）。
 *
 * 只用既有 Graphics 畫幾筆線與圓，不載入任何貼圖、不建節點；邏輯（挑哪種、何時亮）在 core/world/SeasonShowBattleFx。
 * 刀光與 WorldMapAnimPlayback 的 DuelPlayback 共用同一個 drawCrossSlash。
 */
import { Color, Graphics } from 'cc';
import { spearPoseAt, type BattleFxKind, type FxFrame } from '../../../core/world/SeasonShowBattleFx';

/** 交叉兩道刀光：中心 (cx,cy)，半寬 hw、半高 hh，alpha 0..255 */
export function drawCrossSlash(g: Graphics, cx: number, cy: number, hw: number, hh: number, alpha: number, lineWidth = 3): void {
    g.strokeColor = new Color(255, 250, 230, Math.max(0, Math.min(255, Math.round(alpha))));
    g.lineWidth = lineWidth;
    g.moveTo(cx - hw, cy - hh);
    g.lineTo(cx + hw, cy + hh);
    g.moveTo(cx + hw, cy - hh);
    g.lineTo(cx - hw, cy + hh);
    g.stroke();
}

/** 箭雨：數支箭沿弧線落向落點；起手期箭在空中，撞擊期插地，收尾淡出 */
export function drawArrowRain(g: Graphics, cx: number, cy: number, f: FxFrame): void {
    const n = 6;
    const a = Math.round(230 * (f.phase === 'recover' ? f.intensity : 1));
    g.strokeColor = new Color(236, 224, 190, a);
    g.lineWidth = 2;
    for (let i = 0; i < n; i++) {
        const tx = cx + (i - (n - 1) / 2) * 12;
        const ty = cy + ((i % 2) * 6 - 3);
        // 落下進度：起手 0→0.6，撞擊 0.6→1，收尾停在地上
        const p = f.phase === 'windup' ? f.progress * 0.6 : f.phase === 'impact' ? 0.6 + f.progress * 0.4 : 1;
        const bx = tx - (1 - p) * 70;
        const by = ty + (1 - p) * 110 + Math.sin(p * Math.PI) * 24;
        g.moveTo(bx, by);
        g.lineTo(bx - 4 - (1 - p) * 6, by + 12 + (1 - p) * 8);
    }
    g.stroke();
}

/** 火攻：數團火苗往上飄、由橘轉紅，帶一圈煙 */
export function drawFire(g: Graphics, cx: number, cy: number, f: FxFrame): void {
    const k = f.phase === 'windup' ? f.progress * 0.5 : f.intensity;
    const n = 7;
    for (let i = 0; i < n; i++) {
        const ph = (f.progress * 1.6 + i * 0.17) % 1;
        const x = cx + (i - (n - 1) / 2) * 7 + Math.sin(ph * 9 + i) * 3;
        const y = cy + ph * 30;
        const r = (6 - ph * 4) * (0.5 + k * 0.5);
        g.fillColor = new Color(255, Math.round(190 - ph * 120), 40, Math.round(230 * k * (1 - ph * 0.6)));
        g.circle(x, y, Math.max(1, r));
        g.fill();
    }
    g.fillColor = new Color(70, 62, 56, Math.round(110 * k));
    g.circle(cx, cy + 34 + f.progress * 8, 10 + 6 * k);
    g.fill();
}

/**
 * 槍刺：槍尖朝右（+x）。雙手握桿——後手跟著槍尾、前手固定在桿前段（不離桿）；
 * 前腳隨刺出跨前一步；全伸命中時頓格（槍尖閃一圈衝擊）。
 */
export function drawSpearThrust(g: Graphics, cx: number, cy: number, f: FxFrame): void {
    const pose = spearPoseAt(f);
    const a = Math.round(235 * (f.phase === 'recover' ? Math.max(0.35, f.intensity) : 1));
    const L = 46; // 桿長（像素，暫定）
    const slide = pose.reach * 22; // 整支槍前後位移
    const tailX = cx - L * 0.5 + slide;
    const tipX = tailX + L;
    const y = cy + 6;
    // 桿
    g.strokeColor = new Color(190, 160, 110, a);
    g.lineWidth = 3;
    g.moveTo(tailX, y);
    g.lineTo(tipX, y);
    g.stroke();
    // 槍頭
    g.fillColor = new Color(240, 240, 235, a);
    g.moveTo(tipX, y);
    g.lineTo(tipX - 9, y + 3.5);
    g.lineTo(tipX - 9, y - 3.5);
    g.close();
    g.fill();
    // 雙手：後手近槍尾（0.18）、前手在桿前段（0.62），兩手都落在桿上
    g.fillColor = new Color(255, 214, 170, a);
    g.circle(tailX + L * 0.18, y, 3.2);
    g.circle(tailX + L * 0.62, y, 3.2);
    g.fill();
    // 腿：後腳固定，前腳隨 stride 跨出
    const baseY = cy - 18;
    g.strokeColor = new Color(120, 96, 70, a);
    g.lineWidth = 3;
    g.moveTo(cx - 6, cy - 4);
    g.lineTo(cx - 10, baseY);
    g.moveTo(cx - 2, cy - 4);
    g.lineTo(cx + 4 + pose.stride * 12, baseY);
    g.stroke();
    // 命中頓格：槍尖衝擊圈
    if (pose.hitStop) {
        g.strokeColor = new Color(255, 250, 230, 255);
        g.lineWidth = 2;
        g.circle(tipX + 3, y, 7 + f.progress * 4);
        g.stroke();
    }
}

/** 依種類畫一幀；idle 不畫 */
export function drawBattleFx(g: Graphics, kind: BattleFxKind, f: FxFrame, cx: number, cy: number): void {
    if (f.phase === 'idle') return;
    if (kind === 'slash') {
        // 刀光只在撞擊與收尾亮；起手時沒有
        if (f.phase === 'windup') return;
        drawCrossSlash(g, cx, cy, 30, 18, 255 * f.intensity, 3);
    } else if (kind === 'spear') {
        drawSpearThrust(g, cx, cy, f);
    } else if (kind === 'arrows') {
        drawArrowRain(g, cx, cy, f);
    } else {
        drawFire(g, cx, cy, f);
    }
}
