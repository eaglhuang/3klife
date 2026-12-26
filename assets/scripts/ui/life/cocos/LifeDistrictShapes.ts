/**
 * LifeDistrictShapes — 積木圖還沒到時的素色幾何塊；圖形寫在 pieces.json 的 parts，預覽腳本照同一份畫。
 * 座標：節點左下角為原點，畫在 d.w × d.h 的框內。
 */
import { Color, Graphics } from 'cc';
import type { DistrictDraw } from '../DistrictAssembly';
import { lifeColor } from './LifeLayerUi';

export function drawDistrictShape(g: Graphics, d: DistrictDraw): void {
    const { w, h } = d;
    const fill = new Color().fromHEX(d.tint ?? d.color);
    if (d.kind === 'road') {
        g.lineWidth = d.thick ?? 0;
        g.lineCap = Graphics.LineCap.ROUND;
        g.strokeColor = fill;
        g.moveTo(0, 0);
        g.lineTo(w, h);
        g.stroke();
        return;
    }
    if (d.kind === 'ground') { g.fillColor = fill; g.rect(0, 0, w, h); g.fill(); return; }
    if (d.kind === 'shadow') {
        fill.a = 56;
        g.fillColor = fill;
        g.ellipse(w / 2, h / 2, w / 2, h / 2);
        g.fill();
        return;
    }
    g.lineWidth = 2;
    g.strokeColor = lifeColor('lifeWhite');
    for (const [kind, color, ...n] of d.parts) {
        if (kind === 'r') g.rect(n[0] * w, n[1] * h, n[2] * w, n[3] * h);
        else if (kind === 'e') g.ellipse(n[0] * w, n[1] * h, n[2] * w, n[3] * h);
        else {
            for (let i = 0; i < n.length; i += 2) if (i) g.lineTo(n[i] * w, n[i + 1] * h); else g.moveTo(n[i] * w, n[i + 1] * h);
            g.close();
        }
        g.fillColor = color ? new Color().fromHEX(color) : fill;
        g.fill();
        g.stroke();
    }
}
