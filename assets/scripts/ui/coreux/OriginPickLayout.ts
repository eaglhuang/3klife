// @spec-source → 選地區、選出身新畫面（總 PM 2026-12-17 審過 core-ux6 第 1～5 頁）
/**
 * OriginPickLayout — 選地區、選出身、最後確認三步的排版：只算出要畫什麼（畫面清單），不依賴 cc。
 * 橫屏邏輯寬 1600、直屏 390；字與按鈕不小於 UX_MIN（手機上仍有 12px、44px）。
 *
 * Unity 對照：像三個 Panel 版型，狀態由 Page 持有，這裡只負責「給我狀態，我排版」。
 */
import { ORIGIN_REGION_COPY, type OriginPickT } from './OriginPickText';
import { uxConfirm } from './UxConfirm';
import {
    UX_LINE, UX_MIN, uxBackdrop, uxFitText, uxFrame, uxLineCount, uxSay, uxTextWidth,
    type UxFrame, type UxInsets, type UxItem, type UxRect,
} from './UxDraw';
import { ORIGIN_REGIONS, originsForRegion, regionById, type OriginPickStage, type OriginRegionDef } from '../../core/systems/OriginRegionPick';
import type { PlayerOriginDef } from '../../core/systems/PlayerOriginPick';

export interface OriginPickView {
    stage: OriginPickStage;
    regionId: string;
    originId: string;
}

const SCENE_DIR = 'life/scenes/';

/** 地圖上的州按鈕：先照經緯度擺，再把互相壓住的推開，保證每顆都按得到 */
export function spreadRegions(
    regions: readonly OriginRegionDef[],
    area: UxRect,
    size: { w: number; h: number },
): Map<string, UxRect> {
    const xs = regions.map((r) => r.centroid[0]);
    const ys = regions.map((r) => r.centroid[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const spanX = Math.max(1e-6, maxX - minX), spanY = Math.max(1e-6, maxY - minY);
    const pos = regions.map((r) => ({
        id: r.id,
        x: area.x + size.w / 2 + ((r.centroid[0] - minX) / spanX) * (area.w - size.w),
        y: area.y + size.h / 2 + ((r.centroid[1] - minY) / spanY) * (area.h - size.h),
    }));
    const gap = 6;
    for (let iter = 0; iter < 400; iter++) {
        let moved = false;
        for (let i = 0; i < pos.length; i++) {
            for (let j = i + 1; j < pos.length; j++) {
                const ox = size.w + gap - Math.abs(pos[i].x - pos[j].x);
                const oy = size.h + gap - Math.abs(pos[i].y - pos[j].y);
                if (ox <= 0 || oy <= 0) continue;
                moved = true;
                // 沿重疊較少的那一軸推開，各退一半
                if (ox < oy) {
                    const d = (pos[i].x <= pos[j].x ? -1 : 1) * (ox / 2 + 0.5);
                    pos[i].x += d; pos[j].x -= d;
                } else {
                    const d = (pos[i].y <= pos[j].y ? -1 : 1) * (oy / 2 + 0.5);
                    pos[i].y += d; pos[j].y -= d;
                }
            }
        }
        for (const p of pos) {
            p.x = Math.min(area.x + area.w - size.w / 2, Math.max(area.x + size.w / 2, p.x));
            p.y = Math.min(area.y + area.h - size.h / 2, Math.max(area.y + size.h / 2, p.y));
        }
        if (!moved) break;
    }
    const out = new Map<string, UxRect>();
    for (const p of pos) out.set(p.id, { x: p.x - size.w / 2, y: p.y - size.h / 2, w: size.w, h: size.h });
    return out;
}

function giftLine(def: PlayerOriginDef, t: OriginPickT): string {
    const parts: string[] = [];
    if (def.gift.silver > 0) parts.push(t('ui.origin.flow.gift_silver', String(def.gift.silver)));
    const n = def.gift.items.reduce((sum, i) => sum + i.count, 0);
    if (n > 0) parts.push(t('ui.origin.flow.gift_items', String(n)));
    return t('ui.origin.flow.gift', parts.join('、'));
}

function title(f: UxFrame, out: UxItem[], text: string, sub: string, x: number, y: number, w: number): number {
    const p = f.portrait;
    const th = p ? 30 : 62;
    const sh = p ? 20 : 42;
    out.push({ k: 'text', text, size: p ? 20 : 46, bold: true, color: 'hi', x, y, w, h: th });
    out.push({ k: 'text', text: sub, size: p ? UX_MIN.portrait.font : UX_MIN.landscape.font, color: 'dim', x, y: y + th, w, h: sh });
    return y + th + sh + (p ? 6 : 14);
}

/** 第 1 步：整張地圖點州名，下面（橫屏在右邊）是當地介紹與「就在某州落腳」 */
function regionStep(f: UxFrame, out: UxItem[], v: OriginPickView, t: OriginPickT): void {
    const p = f.portrait;
    const pad = p ? 12 : 28;
    const { safe } = f;
    const top = title(f, out, t('ui.origin.flow.title'), t('ui.origin.flow.step1'), safe.x + pad, safe.y + (p ? 8 : 16), safe.w - pad * 2);
    const bottom = safe.y + safe.h - (p ? 10 : 22);
    const area = p
        ? { x: safe.x + pad, y: top, w: safe.w - pad * 2, h: Math.min(300, (bottom - top) * 0.46) }
        : { x: safe.x + pad, y: top, w: (safe.w - pad * 2) * 0.58, h: bottom - top };
    // 橫屏：出生城三行放地圖下方（右邊卡片與場景圖維持原樣），地圖讓出高度。沒有可顯示的文字就不開這一格
    const birth = p ? '' : (['special', 'trouble', 'play'] as const)
        .map((k) => t(`ui.origin.region.${v.regionId}.${k}`)).filter((line) => line).join('\n');
    if (birth) {
        const bp = 16;
        const gap = 10;
        const min = UX_MIN.landscape.font;
        const tw = area.w - bp * 2;
        const fit = uxFitText(birth, tw, Math.ceil(uxLineCount(birth, min, tw) * min * UX_LINE), 32, min);
        const h = fit.height + bp * 2;
        area.h -= h + gap;
        const note = { x: area.x, y: area.y + area.h + gap, w: area.w, h };
        out.push({ k: 'box', style: 'panel', ...note });
        out.push({ k: 'text', text: birth, size: fit.size, color: 'cream', wrap: true, valign: 'top', x: note.x + bp, y: note.y + bp, w: tw, h: fit.height });
    }
    out.push({ k: 'box', style: 'panel', ...area });
    const btn = p ? { w: 54, h: UX_MIN.portrait.tap } : { w: 130, h: UX_MIN.landscape.tap };
    const inner = { x: area.x + 8, y: area.y + 8, w: area.w - 16, h: area.h - 16 };
    const spots = spreadRegions(regionsOf(), inner, btn);
    for (const r of regionsOf()) {
        const rect = spots.get(r.id)!;
        const on = r.id === v.regionId;
        out.push({ k: 'button', name: `BtnRegion_${r.id}`, action: `region:${r.id}`, style: on ? 'rowOn' : 'row', label: t(r.nameKey), size: p ? 15 : 34, ...rect });
    }
    const card = p
        ? { x: area.x, y: area.y + area.h + 8, w: area.w, h: bottom - (area.y + area.h + 8) }
        : { x: area.x + area.w + 20, y: top, w: safe.x + safe.w - pad - (area.x + area.w + 20), h: bottom - top };
    out.push({ k: 'box', style: 'panel', ...card });
    const cp = p ? 10 : 24;
    const cw = card.w - cp * 2;
    let y = card.y + cp;
    const scene = ORIGIN_REGION_COPY.regions[v.regionId]?.scene;
    const imgH = p ? Math.min(110, card.h * 0.3) : Math.min(300, card.h * 0.38);
    if (scene) out.push({ k: 'image', path: SCENE_DIR + scene, bright: 1, framed: true, x: card.x + cp, y, w: cw, h: imgH });
    y += imgH + (p ? 6 : 14);
    const nameH = p ? UX_MIN.portrait.tap : UX_MIN.landscape.tap;
    const arrow = p ? 52 : 110;
    const region = regionById(v.regionId, regionsOf());
    out.push({ k: 'button', name: 'BtnRegionPrev', action: 'region:step:-1', style: 'dark', icon: 'left', x: card.x + cp, y, w: arrow, h: nameH });
    out.push({ k: 'text', text: region ? t(region.nameKey) : '', size: p ? 24 : 56, bold: true, color: 'hi', align: 'center', x: card.x + cp + arrow, y, w: cw - arrow * 2, h: nameH });
    out.push({ k: 'button', name: 'BtnRegionNext', action: 'region:step:1', style: 'dark', icon: 'right', x: card.x + card.w - cp - arrow, y, w: arrow, h: nameH });
    y += nameH + (p ? 4 : 10);
    const buttonH = p ? UX_MIN.portrait.tap + 6 : 120;
    const textBottom = card.y + card.h - cp - buttonH - (p ? 8 : 16);
    const intro = t(`ui.origin.region.${v.regionId}.intro`);
    const famous = t('ui.origin.flow.famous', t(`ui.origin.region.${v.regionId}.famous`));
    const body = `${intro}\n${famous}`;
    const fit = uxFitText(body, cw, Math.max(0, textBottom - y), p ? 15 : 34, p ? UX_MIN.portrait.font : UX_MIN.landscape.font);
    out.push({ k: 'text', text: body, size: fit.size, color: 'cream', wrap: true, valign: 'top', x: card.x + cp, y, w: cw, h: Math.max(fit.height, textBottom - y) });
    out.push({ k: 'button', name: 'BtnRegionSettle', action: 'next', style: 'gold', label: t('ui.origin.flow.settle', region ? t(region.nameKey) : ''), size: p ? 19 : 42, x: card.x + cp, y: card.y + card.h - cp - buttonH, w: cw, h: buttonH });
}

let REGIONS: readonly OriginRegionDef[] = ORIGIN_REGIONS;
/** 讓排版可注入州清單做測試；傳 null 還原資料檔 */
export function setOriginPickRegions(regions: readonly OriginRegionDef[] | null): void { REGIONS = regions ?? ORIGIN_REGIONS; }
function regionsOf(): readonly OriginRegionDef[] { return REGIONS; }

/** 第 2 步：上面是醒來的地方與撿到你的人，12 格身分任選，下面是詳細與確認鈕 */
function originStep(f: UxFrame, out: UxItem[], v: OriginPickView, t: OriginPickT, defs: readonly PlayerOriginDef[]): void {
    const p = f.portrait;
    const pad = p ? 12 : 28;
    const { safe } = f;
    const bottom = safe.y + safe.h - (p ? 10 : 22);
    const list = originsForRegion(v.regionId, defs, regionsOf());
    const def = list.find((d) => d.id === v.originId) ?? list[0];
    const copy = ORIGIN_REGION_COPY.origins[def.id];
    const region = regionById(v.regionId, regionsOf());
    const localId = region?.localOriginId ?? null;
    const reselectW = Math.ceil(uxTextWidth(t('ui.origin.flow.reselect'), p ? 14 : 32) + (p ? 24 : 60));
    const tap = p ? UX_MIN.portrait.tap : UX_MIN.landscape.tap;
    out.push({ k: 'button', name: 'BtnOriginReselect', action: 'reselect', style: 'dark', label: t('ui.origin.flow.reselect'), size: p ? 14 : 32, x: safe.x + pad, y: safe.y + (p ? 6 : 10), w: reselectW, h: tap });
    const top = title(f, out, t('ui.origin.flow.title2'), t('ui.origin.flow.step2'), safe.x + pad + reselectW + (p ? 24 : 60), safe.y + (p ? 4 : 8), safe.w - pad * 2 - reselectW - (p ? 24 : 60)) ;
    const contentTop = Math.max(top, safe.y + tap + (p ? 12 : 22));

    const gridCols = p ? 4 : 3;
    const gridRows = Math.ceil(list.length / gridCols);
    const gap = p ? 6 : 14;
    const leftW = p ? safe.w - pad * 2 : (safe.w - pad * 2) * 0.5;
    const left = { x: safe.x + pad, y: contentTop, w: leftW, h: p ? 0 : bottom - contentTop };

    // 右邊（直屏在中間）：12 格身分
    const grid = p
        ? { x: safe.x + pad, y: contentTop + 132 + 124, w: safe.w - pad * 2, h: 0 }
        : { x: left.x + left.w + 20, y: contentTop, w: safe.x + safe.w - pad - (left.x + left.w + 20), h: bottom - contentTop };
    const tileH = p ? 50 : Math.min(150, (grid.h - gap * (gridRows - 1)) / gridRows);
    const tileW = (grid.w - gap * (gridCols - 1)) / gridCols;
    grid.h = gridRows * tileH + (gridRows - 1) * gap;

    // 上方（直屏）或左邊（橫屏）：場景、撿到你的人、詳細、確認鈕
    const sceneH = p ? 132 : Math.min(300, left.h * 0.2);
    out.push({ k: 'image', path: SCENE_DIR + copy.scene, bright: 1, framed: true, x: left.x, y: contentTop, w: left.w, h: sceneH });
    const sayH = p ? 112 : Math.min(240, left.h * 0.27);
    const sayY = p ? contentTop + sceneH + 6 : contentTop + sceneH + 12;
    const line = t(`ui.origin.${def.id}.line`, region ? t(region.nameKey) : '');
    uxSay(f, out, { x: left.x, y: sayY, w: left.w, h: sayH }, t(`ui.origin.${def.id}.picker`), line);

    list.forEach((d, i) => {
        const x = grid.x + (i % gridCols) * (tileW + gap);
        const y = grid.y + Math.floor(i / gridCols) * (tileH + gap);
        const on = d.id === def.id;
        out.push({ k: 'button', name: `BtnOrigin_${d.id}`, action: `origin:${d.id}`, style: on ? 'rowOn' : 'row', label: t(d.nameKey), size: p ? 14 : 30, x, y, w: tileW, h: tileH });
        if (d.id === localId) {
            const tsz = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
            const tw = Math.ceil(uxTextWidth(t('ui.origin.flow.local'), tsz)) + (p ? 6 : 14);
            // Portrait tiles are too narrow for the tag beside the name: it hangs over the top edge
            const tg = { x: x + tileW - tw - 2, y: y + (p ? -gap : 2), w: tw, h: Math.round(tsz * 1.3) };
            out.push({ k: 'box', style: 'tag', ...tg });
            out.push({ k: 'text', text: t('ui.origin.flow.local'), size: tsz, bold: true, color: 'cream', align: 'center', ...tg });
        }
    });

    // 詳細與確認
    const detail = p
        ? { x: safe.x + pad, y: grid.y + grid.h + 8, w: safe.w - pad * 2, h: bottom - (grid.y + grid.h + 8) }
        : { x: left.x, y: sayY + sayH + 12, w: left.w, h: bottom - (sayY + sayH + 12) };
    out.push({ k: 'box', style: 'panel', ...detail });
    const dp = p ? 10 : 20;
    const buttonH = p ? UX_MIN.portrait.tap + 6 : UX_MIN.landscape.tap + 4;
    let y = detail.y + dp;
    const lh = p ? 22 : 42;
    const size = p ? 15 : 33;
    out.push({ k: 'text', text: t(def.nameKey), size: p ? 19 : 42, bold: true, color: 'hi', x: detail.x + dp, y, w: detail.w - dp * 2, h: p ? 26 : 50 });
    y += p ? 26 : 50;
    out.push({ k: 'text', text: t('ui.origin.flow.cover', '●'.repeat(def.coverStars) + '○'.repeat(5 - def.coverStars)), size, color: 'cream', x: detail.x + dp, y, w: detail.w - dp * 2, h: lh });
    y += lh;
    const info = `${t(def.descKey)}\n${giftLine(def, t)}`;
    const room = detail.y + detail.h - dp - buttonH - (p ? 6 : 12) - y;
    const fit = uxFitText(info, detail.w - dp * 2, Math.max(0, room), size, p ? UX_MIN.portrait.font : UX_MIN.landscape.font);
    out.push({ k: 'text', text: info, size: fit.size, color: 'cream', wrap: true, valign: 'top', x: detail.x + dp, y, w: detail.w - dp * 2, h: Math.max(0, room) });
    out.push({ k: 'button', name: 'BtnOriginConfirm', action: 'next', style: 'gold', label: t('ui.origin.flow.say_as', t(def.nameKey)), size: p ? 19 : 42, x: detail.x + dp, y: detail.y + detail.h - dp - buttonH, w: detail.w - dp * 2, h: buttonH });
}

/** 三步共用入口：回傳畫面清單 */
export function originPickScreen(
    width: number,
    height: number,
    v: OriginPickView,
    t: OriginPickT,
    defs: readonly PlayerOriginDef[],
    insets?: UxInsets,
): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const copy = ORIGIN_REGION_COPY.origins[v.originId];
    const out: UxItem[] = v.stage === 'region'
        ? uxBackdrop(f, SCENE_DIR + (ORIGIN_REGION_COPY.regions[v.regionId]?.scene ?? 'out_farm'), 0.3)
        : uxBackdrop(f, SCENE_DIR + (copy?.scene ?? 'gov_library'), 0.3);
    if (v.stage === 'region') regionStep(f, out, v, t);
    else originStep(f, out, v, t, defs);
    if (v.stage === 'confirm') {
        const list = originsForRegion(v.regionId, defs, regionsOf());
        const def = list.find((d) => d.id === v.originId) ?? list[0];
        const region = regionById(v.regionId, regionsOf());
        uxConfirm(f, out, {
            title: t('ui.origin.flow.confirm_title', t(def.nameKey)),
            lines: [t('ui.origin.flow.confirm_line1', region ? t(region.nameKey) : '', t(def.nameKey)), t('ui.origin.flow.confirm_line2')],
            no: t('ui.origin.flow.no'), yes: t('ui.origin.flow.yes'),
        });
    }
    return { frame: f, items: out };
}
