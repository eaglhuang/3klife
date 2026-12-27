/**
 * AcademyClinicLayout — 學府扭傷「看診」頁（直式手機版，純排版，不依賴 cc）。
 *
 * 上：學生半身像（共用 studentImage，臉不蓋）＋白話傷情。
 * 中：兩張大卡左右並排（療養／不處理），寫清楚花費、幾回合好、會不會失敗；不能選的卡變淡並寫原因。
 * 下：右上返回；右下大鈕，選了可選的卡才亮，文字寫出所選（例「確定看診：療養」）。
 * 預設不選。文字全部走語系鍵（ui.academy.clinic.*，新字串在 i18n-requests/）。
 */
import { uxFrame, type UxButton, type UxInsets, type UxItem, type UxRect } from './UxDraw';
import { sessionText, type SessionTextLookup } from './AcademySessionPageModel';
import { BUTTON, SKIN } from './AcademyMobileSkin';
import { studentImage, rectOf, type AcademyMobileScreen, type MobileArt } from './AcademyMobileLayout';
import type { AcademyMobileData } from './AcademyMobileTypes';
import { academyClinicCanConfirm, type AcademyClinicCardId, type AcademyClinicExtra } from './AcademyClinicModel';

/** 看診頁沒有動態特效，fx 固定空陣列（與選課頁同一個回傳形狀） */
export type AcademyClinicScreen = AcademyMobileScreen;

/** 看診頁的 action 字串（controller 的 sessionAction 認這些） */
export const ACADEMY_CLINIC_ACTIONS = {
    back: 'clinic:back',
    confirm: 'clinic:confirm',
    pick: (id: AcademyClinicCardId): string => `clinic:pick:${id}`,
} as const;

export function academyClinicScreen(
    width: number, height: number, extra: AcademyClinicExtra, mobile: AcademyMobileData,
    insets: UxInsets, art: MobileArt, lookup: SessionTextLookup,
): AcademyClinicScreen {
    const f = uxFrame(width, height, insets);
    const { x: sx, y: sy, w: sw, h: sh } = f.safe;
    const T = (key: string, fallback: string, ...args: (string | number)[]): string => sessionText(lookup, `ui.academy.clinic.${key}`, fallback, ...args);
    const m = extra.model;
    const out: UxItem[] = [];
    const regions: { name: string; rect: UxRect }[] = [];
    const reg = (name: string, r: UxRect): void => { regions.push({ name, rect: r }); };

    // ── 上：返回＋標題 ──
    const backR = rectOf(sx + sw - 12 - 96, sy + 8, 96, 44);
    out.push({ k: 'button', name: 'ClinicBack', action: ACADEMY_CLINIC_ACTIONS.back, style: 'row', paint: BUTTON.white, offPaint: BUTTON.off, label: T('back', '返回'), size: 18, ...backR });
    reg('ClinicBack', backR);
    out.push({ k: 'text', text: T('title', '看診'), size: 22, color: 'ink', tint: SKIN.ink, bold: true, align: 'left', valign: 'middle', x: sx + 12, y: sy + 8, w: sw - 140, h: 44 });

    // ── 上：學生半身像（左）＋白話傷情（右）──
    const portraitW = Math.round(sw * 0.42);
    out.push(studentImage(art, mobile, rectOf(sx, sy + 60, portraitW, 260)));
    const tx = sx + portraitW + 8;
    const tw = sx + sw - 12 - tx;
    out.push({ k: 'text', text: T('sprain_title', '腳踝扭傷了'), size: 22, color: 'ink', tint: SKIN.ink, bold: true, align: 'left', wrap: true, x: tx, y: sy + 80, w: tw, h: 34 });
    out.push({ k: 'text', text: T('sprain_body', '先養傷就立刻好；硬撐的話，接下來幾回合練功更容易失敗。'), size: 16, color: 'ink', tint: SKIN.ink, align: 'left', wrap: true, valign: 'top', x: tx, y: sy + 120, w: tw, h: 140 });

    // ── 中：兩張大卡 ──
    const cardW = Math.floor((sw - 32 - 12) / 2);
    const cardY = sy + 340;
    const cardH = 270;
    m.cards.forEach((card, i) => {
        const r = rectOf(sx + 16 + i * (cardW + 12), cardY, cardW, cardH);
        const picked = extra.pick === card.id;
        const name = card.id === 'rest' ? 'ClinicCardRest' : 'ClinicCardSkip';
        const paint = {
            fill: card.enabled ? SKIN.white : '#E4E7EB',
            edge: picked ? SKIN.tealDeep : '#9AA3AD',
            line: picked ? 4 : 2,
            radius: 10,
            text: card.enabled ? SKIN.ink : '#7A828C',
        };
        out.push({ k: 'button', name, action: ACADEMY_CLINIC_ACTIONS.pick(card.id), style: 'row', paint, offPaint: BUTTON.off, disabled: !card.enabled, ...r });
        reg(name, r);
        const title = card.id === 'rest' ? T('card_rest', '療養') : T('card_skip', '不處理');
        const lines: string[] = [T('cost_free', '花費：免費')];
        if (card.id === 'rest') {
            lines.push(T('rest_time', '立即痊癒'), T('rest_risk', '本回合不訓練，不會失敗'));
        } else {
            lines.push(T('skip_time', '還要 {0} 回合才會好', card.turnsToHeal), T('skip_risk', '練功失敗率 +{0}%，指定屬性成長只剩 {1}%', card.failBonusPct, m.growthMulPct));
        }
        const ink = card.enabled ? SKIN.ink : '#7A828C';
        out.push({ k: 'text', text: title, size: 22, color: 'ink', tint: ink, bold: true, align: 'center', x: r.x + 8, y: r.y + 14, w: r.w - 16, h: 36 });
        out.push({ k: 'text', text: lines.join('\n'), size: 16, color: 'ink', tint: ink, align: 'left', wrap: true, valign: 'top', x: r.x + 12, y: r.y + 60, w: r.w - 24, h: 150 });
        if (!card.enabled) {
            out.push({ k: 'text', text: card.reason ?? T('rest_unavailable', '現在不能療養'), size: 16, color: 'ink', tint: '#7A828C', bold: true, align: 'center', wrap: true, x: r.x + 10, y: r.y + r.h - 64, w: r.w - 20, h: 54 });
        }
    });

    // ── 下：右下大鈕（選了可選的卡才亮）──
    const ok = academyClinicCanConfirm(m, extra.pick);
    const pickName = extra.pick === 'rest' ? T('pick_rest', '療養') : extra.pick === 'skip' ? T('pick_skip', '不處理') : '';
    const label = ok ? T('confirm', '確定看診：{0}', pickName) : T('pick_hint', '請先選一張卡');
    const confirmW = 236;
    const confirmR = rectOf(sx + sw - 16 - confirmW, sy + sh - 16 - 60, confirmW, 60);
    const confirm: UxButton = { k: 'button', name: 'ClinicConfirm', action: ACADEMY_CLINIC_ACTIONS.confirm, style: 'gold', paint: BUTTON.green, offPaint: BUTTON.off, label, size: 18, disabled: !ok, ...confirmR };
    out.push(confirm);
    reg('ClinicConfirm', confirmR);

    return { frame: f, items: out, fx: [], regions };
}
