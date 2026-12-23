// @spec-source → docs/academy-instructor-card-spec.md §7、§11；PROG-2-12618
/**
 * InstructorRatePage — 教官池「機率說明頁」的資料與版面規則（純函式，不依賴 cc、不碰存檔）。
 *
 * 數字全部來自 getPublicRateView(rules, pool) 與 instructor-gacha-rules.json，這裡不寫任何機率或抽數常數。
 * 公布的是基礎機率（不含天井）；入口預設關閉（見 instructorRatePageEnabled），
 * 因為線上教官池（POOL_SUPPORT）目前還沒接新規則，現在公開會對玩家講錯數字。
 */
import type { InstructorCardEntry } from './InstructorCardCatalog';
import { getPublicRateView, jadePriceOf, pullsUntilPity, type InstructorGachaRules } from './InstructorGachaRules';
import { gachaListCharsPerLine, gachaListModalSize, gachaListRowHeight } from './GachaListModalSize';

// ── 旗標 ──────────────────────────────────────────────

export const INSTRUCTOR_RATE_PAGE_FLAG_KEY = '3k.instructorRatePage';

function parseFlag(value: string | null | undefined): boolean | null {
    if (value === undefined || value === null) return null;
    if (value === '0' || value === 'false' || value === 'off') return false;
    if (value === '1' || value === 'true' || value === 'on') return true;
    return null;
}

/**
 * 預設關。等抽卡服務接上新規則（教官券優先靈玉補、天井 50、重複升星轉碎片）後，
 * 把預設值改成 true 或由伺服器下發旗標；在那之前只有網址帶 ?instructorRatePage=1（測試用）才會開。
 */
export function instructorRatePageEnabled(search: string | null | undefined, stored?: string | null): boolean {
    const match = /(?:^|[?&])instructorRatePage=([^&]*)/.exec(search ?? '');
    const fromUrl = parseFlag(match ? decodeURIComponent(match[1]) : null);
    if (fromUrl !== null) return fromUrl;
    return parseFlag(stored) ?? false;
}

// ── 文字 ──────────────────────────────────────────────

export type RateTextOf = (key: string, ...args: string[]) => string;

/** 新增的文字鍵與 zh-TW 後備字（總檔還沒併入時用；翻譯在 i18n-requests/PROG-2-12618*.json） */
export const INSTRUCTOR_RATE_TEXT: Record<string, string> = {
    'instructor.gacha.rates.entry': '機率',
    'instructor.gacha.rates.summary': '教官池機率與規則',
    'instructor.gacha.rates.basis': '公布的是基礎機率，不含天井',
    'instructor.gacha.rates.percard': '池內 {0} 張，每張 {1}',
    'instructor.gacha.pity.remain': '目前還差 {0} 抽',
    'instructor.gacha.shard.rule': '滿星重複：SSR {0}、SR {1}、R {2} 碎片',
    'instructor.gacha.shard.use': '碎片只用來補教官升星，不能換 SSR',
    // PROG-2-12615 已備的鍵
    'instructor.gacha.rates.title': '教官卡機率公開',
    'instructor.gacha.rates.row': '{0}　{1}',
    'instructor.gacha.pity.rule': '累計 {0} 抽必出一張 SSR，出貨後重新累計',
    'instructor.gacha.tenpull.rule': '十連至少一張 {0} 以上',
    'instructor.gacha.cost.rule': '先用教官券，不夠的抽數用靈玉補',
    'instructor.gacha.cost.price': '單抽 {0} 靈玉・十連 {1} 靈玉',
    'instructor.gacha.duplicate.rule': '重複抽到升一星，滿星轉成碎片',
};

function fill(template: string, args: string[]): string {
    return template.replace(/\{(\d+)\}/g, (_m, i: string) => args[Number(i)] ?? '');
}

function text(textOf: RateTextOf, key: string, ...args: string[]): string {
    const got = textOf(key, ...args);
    // 總檔還沒有這個鍵時，翻譯函式通常原樣回鍵名：改用後備字
    if (got && got !== key) return got;
    return fill(INSTRUCTOR_RATE_TEXT[key] ?? key, args);
}

export interface InstructorRatePageView {
    entryLabel: string;
    title: string;
    summary: string;
    rows: Array<{ title: string; detail: string }>;
}

/**
 * 機率說明頁內容。pullsSinceTop 是目前距離上次出 SSR 已累計幾抽（拿不到傳 null，就不顯示「還差幾抽」）。
 * 列的順序：基礎機率聲明、各稀有度機率與單張機率、天井規則與剩餘抽數、十連保底、費用、重複升星、碎片數量、碎片用途。
 */
export function buildInstructorRatePage(rules: InstructorGachaRules, pool: InstructorCardEntry[], pullsSinceTop: number | null, textOf: RateTextOf): InstructorRatePageView {
    const view = getPublicRateView(rules, pool);
    const rows: Array<{ title: string; detail: string }> = [];
    rows.push({ title: text(textOf, 'instructor.gacha.rates.basis'), detail: '' });
    for (const r of view.rows) {
        rows.push({
            title: text(textOf, r.rowKey, r.rarity, r.percentText),
            detail: text(textOf, 'instructor.gacha.rates.percard', String(r.cardCount), r.perCardPercentText),
        });
    }
    rows.push({
        title: text(textOf, view.pityRule.key, String(view.pityRule.params[0])),
        detail: pullsSinceTop === null ? '' : text(textOf, 'instructor.gacha.pity.remain', String(pullsUntilPity({ pullsSinceTop }, rules))),
    });
    rows.push({ title: text(textOf, view.tenPullRule.key, view.tenPullRule.params[0]), detail: '' });
    rows.push({ title: text(textOf, view.costRuleKey), detail: '' });
    // 價格與扣款同一報價函式（jadePriceOf）；券的抽數不收靈玉
    const priceKey = rules.textKeys.costPriceRule ?? 'instructor.gacha.cost.price';
    rows.push({ title: text(textOf, priceKey, String(jadePriceOf(1, rules)), String(jadePriceOf(rules.pullCount.ten, rules))), detail: '' });
    rows.push({ title: text(textOf, view.duplicateRuleKey), detail: '' });
    const s = rules.star.shardsOnMaxDuplicate;
    rows.push({ title: text(textOf, 'instructor.gacha.shard.rule', String(s.SSR), String(s.SR), String(s.R)), detail: '' });
    rows.push({ title: text(textOf, 'instructor.gacha.shard.use'), detail: '' });
    return {
        entryLabel: text(textOf, 'instructor.gacha.rates.entry'),
        title: text(textOf, view.titleKey),
        summary: text(textOf, 'instructor.gacha.rates.summary'),
        rows,
    };
}

// ── 版面檢查（純計算，供測試與執行期共用）──────────────

export interface RateViewport { name: string; width: number; height: number }

/** 驗收用三種螢幕：直式手機、橫式手機、桌機 */
export const RATE_PAGE_VIEWPORTS: readonly RateViewport[] = [
    { name: 'portrait-390x844', width: 390, height: 844 },
    { name: 'landscape-844x390', width: 844, height: 390 },
    { name: 'desktop-1280x720', width: 1280, height: 720 },
];

/** 設計解析度：直屏寬 1080、橫屏高 1080（與 listModalSize 的假設一致） */
export function designCanvasOf(vp: RateViewport): { width: number; height: number; portrait: boolean } {
    const portrait = vp.height > vp.width;
    return portrait
        ? { width: 1080, height: Math.round(1080 * vp.height / vp.width), portrait }
        : { width: Math.round(1080 * vp.width / vp.height), height: 1080, portrait };
}

/**
 * 檢查機率說明窗在某螢幕的版面，回傳問題列表（空＝通過）：
 * 視窗放得進畫面；標題與說明不超過各自框寬；每列文字不超出列寬；橫屏每列固定 88 高，標題與內文各只能一行；直屏單列不得高過清單區。
 */
export function checkRatePageLayout(view: InstructorRatePageView, vp: RateViewport): string[] {
    const problems: string[] = [];
    const canvas = designCanvasOf(vp);
    const size = gachaListModalSize(canvas.portrait, canvas.height);
    if (size.panelW > canvas.width) problems.push(`視窗寬 ${size.panelW} 超出畫面 ${canvas.width}`);
    if (size.panelH > canvas.height) problems.push(`視窗高 ${size.panelH} 超出畫面 ${canvas.height}`);
    // 標題框：直屏 720、橫屏 420（扣關閉鈕不計，標題左置）；說明框：直屏 bodyW、橫屏 1100
    const titleCap = Math.floor((canvas.portrait ? 720 : 420) / size.titleFont);
    const summaryCap = Math.floor((canvas.portrait ? size.bodyW : 1100) / size.font);
    if ([...view.title].length > titleCap) problems.push(`標題 ${[...view.title].length} 字超過 ${titleCap}`);
    if ([...view.summary].length > summaryCap) problems.push(`說明 ${[...view.summary].length} 字超過 ${summaryCap}`);
    const perLine = gachaListCharsPerLine(size.rowW, size.font);
    const listH = canvas.portrait ? size.panelH - size.headerH - 120 : 620;
    view.rows.forEach((row, i) => {
        if (!canvas.portrait) {
            if ([...row.title].length > perLine) problems.push(`第 ${i} 列標題 ${[...row.title].length} 字超過一行 ${perLine}`);
            if ([...row.detail].length > perLine) problems.push(`第 ${i} 列內文 ${[...row.detail].length} 字超過一行 ${perLine}`);
        } else if (gachaListRowHeight(row.title, row.detail, size.rowW, size.font) > listH) {
            problems.push(`第 ${i} 列高過清單區`);
        }
    });
    return problems;
}

// ── 入口鈕定位 ────────────────────────────────────────

export interface Rect { x: number; y: number; w: number; h: number }

export function rectsOverlap(a: Rect, b: Rect, gap = 0): boolean {
    return a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
}

/** 入口鈕尺寸：直屏手機縮約 0.36 倍，按鈕高至少 122、字 38；橫屏小一點 */
export function rateEntrySize(portrait: boolean): { w: number; h: number; font: number } {
    return portrait ? { w: 200, h: 122, font: 38 } : { w: 132, h: 60, font: 28 };
}

/**
 * 在 bounds 內找一塊放得下 size、且與所有 avoid 保持 gap 間距的空位；多個空位取離 near 最近的。找不到回 null（入口就不顯示，不硬擠）。
 * 座標系 y 向上（Cocos 世界座標），rect 的 x、y 為左下角。
 */
export function findFreeSlot(bounds: Rect, avoid: readonly Rect[], size: { w: number; h: number }, near: { x: number; y: number }, gap = 8, step = 12): Rect | null {
    let best: Rect | null = null;
    let bestD = Infinity;
    for (let y = bounds.y + gap; y + size.h <= bounds.y + bounds.h - gap; y += step) {
        for (let x = bounds.x + gap; x + size.w <= bounds.x + bounds.w - gap; x += step) {
            const cand: Rect = { x, y, w: size.w, h: size.h };
            const dx = x + size.w / 2 - near.x;
            const dy = y + size.h / 2 - near.y;
            const d = dx * dx + dy * dy;
            if (d >= bestD) continue;
            if (avoid.some((r) => rectsOverlap(cand, r, gap))) continue;
            best = cand; bestD = d;
        }
    }
    return best;
}
