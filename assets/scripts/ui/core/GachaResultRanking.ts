// @spec-source → PROG-2-2221 / PROG-2-2236（結果主角挑選與立繪縮放）
/**
 * 抽卡結果排序：滿版結算的大立繪取最高稀有度那位（同階取先抽到的）。
 * 純函式獨立成檔，讓開場結算與一般抽卡共用，也不必載入整個抽卡流程就能測。
 */
import type { LocalGachaResultEntry } from '../../core/services/LocalGachaService';
import { INSTRUCTOR_GACHA_RESULT_POOL_ID } from '../../core/gacha/InstructorGachaScreen';
import { resolveCommercialBand, type CommercialBand } from '../../core/utils/CommercialRarityBand';
import { percentView } from '../../core/systems/StatLayers';
import { gachaResultText, type Translate } from '../../core/systems/GachaResultTexts';

const RARITY_RANK: Readonly<Record<string, number>> = { mythic: 5, legendary: 4, epic: 3, rare: 2, common: 1 };

/**
 * 商業化顯示稀有度對映（PROG-2-12286，只在顯示層；不改原始 cha、平衡 tier、抽卡機率）。
 * 結果卡標籤、星數、卡面配色、最高稀有度、摘要統計一律用這張表，不再直接用平衡 rarityTier。
 * 七色 → 結果卡等階（回傳值沿用 tier 字串，讓 pullResultRarityLabel／toGachaCardTier 照舊轉成 N/R/SR/SSR）：
 *   white → common（N）；green、blue → rare（R）；purple → epic（SR）；gold、red、rainbow → legendary（SSR）。
 * UR（mythic）不在商業七色對映內，結果卡不再出現 UR。
 */
export const COMMERCIAL_BAND_TO_DISPLAY_TIER: Readonly<Record<CommercialBand, string>> = {
    white: 'common',
    green: 'rare',
    blue: 'rare',
    purple: 'epic',
    gold: 'legendary',
    red: 'legendary',
    rainbow: 'legendary',
};

/**
 * 一筆抽卡結果的商業化顯示等階（common／rare／epic／legendary 之一）。
 * 用抽到當下的平衡 tier（entry.rarityTier）加上武將資料算七色，再依 COMMERCIAL_BAND_TO_DISPLAY_TIER 對映。
 * 女將魅力曲線補正已含在 resolveCommercialBand 內。
 */
export function commercialDisplayTier(entry: Pick<LocalGachaResultEntry, 'general' | 'rarityTier'> & { poolId?: string }): string {
    // 教官卡的稀有度是「卡」的稀有度，不是武將的：沒有五維可推算，直接用抽到的等階
    if (entry.poolId === INSTRUCTOR_GACHA_RESULT_POOL_ID) return entry.rarityTier;
    const g = percentView(entry.general);
    const result = resolveCommercialBand({
        id: g.id, gender: g.gender, characterCategory: g.characterCategory,
        str: g.str, int: g.int, lea: g.lea, pol: g.pol, cha: g.cha,
        troopAptitude: g.troopAptitude, terrainAptitude: g.terrainAptitude, weatherAptitude: g.weatherAptitude,
        tier: entry.rarityTier,
    });
    return COMMERCIAL_BAND_TO_DISPLAY_TIER[result.band];
}

/** 最高稀有度：先比商業化顯示等階，同階再比平衡 tier，仍同階取先抽到的 */
export function pickTopGachaResult(results: readonly LocalGachaResultEntry[]): LocalGachaResultEntry | undefined {
    let best: LocalGachaResultEntry | undefined;
    let bestKey = -1;
    for (const entry of results) {
        const key = (RARITY_RANK[commercialDisplayTier(entry)] ?? 0) * 10 + (RARITY_RANK[entry.rarityTier] ?? 0);
        if (key > bestKey) { best = entry; bestKey = key; }
    }
    return best;
}

/** 結果卡稀有度標籤（與卡面角標一致）；未知階級原樣大寫 */
export function pullResultRarityLabel(rarityTier: string | null | undefined): string {
    switch ((rarityTier || '').toLowerCase()) {
        case 'mythic': return 'UR';
        case 'legendary': return 'SSR';
        case 'epic': return 'SR';
        case 'rare': return 'R';
        case 'common': return 'N';
        default: return (rarityTier || 'R').toUpperCase();
    }
}

/** 大圖旁的稀有度文字：規格只把「絕世」給 SSR，其他等級只寫等級 */
export function heroRarityText(rarityTier: string | null | undefined): string {
    return heroRarityLabel(rarityTier);
}

/** 同上，但文字走翻譯（t 缺省用繁中原文） */
export function heroRarityLabel(rarityTier: string | null | undefined, t?: Translate): string {
    const label = pullResultRarityLabel(rarityTier);
    return label === 'SSR' ? gachaResultText(t, 'ui.gacha.result.ssr_debut', label) : label;
}

const RARITY_LABEL_RANK: Readonly<Record<string, number>> = { UR: 5, SSR: 4, SR: 3, R: 2, N: 1 };

/**
 * 統計這一輪實際出現的稀有度（含 N），由高到低；只列出張數大於 0 的。
 * 不寫死三種：未知標籤排在最後，保留出現順序。
 */
export function countPullResultRarities(tiers: readonly (string | null | undefined)[]): Array<{ label: string; count: number }> {
    const counts = new Map<string, number>();
    for (const tier of tiers) {
        const label = pullResultRarityLabel(tier);
        counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    return Array.from(counts, ([label, count]) => ({ label, count }))
        .sort((a, b) => (RARITY_LABEL_RANK[b.label] ?? 0) - (RARITY_LABEL_RANK[a.label] ?? 0));
}

/**
 * 統計列每格（容器）是否顯示：有文字才顯示，沒用到的格整格隱藏（連同格內綠點一起收起）。
 * cellNames 與 slots 一一對應。
 */
export function raritySummaryCellActives(slots: readonly string[], cellNames: readonly string[]): Record<string, boolean> {
    const actives: Record<string, boolean> = {};
    cellNames.forEach((name, index) => { actives[name] = (slots[index] ?? '').length > 0; });
    return actives;
}

/**
 * 把統計條目分配到固定數量的統計列節點：前幾個各佔一格，最後一格收容剩下的（用全形空格接起來）。
 * 空格填空字串，不會留下殘字。
 */
export function raritySummarySlots(entries: readonly string[], slotCount: number): string[] {
    const slots: string[] = [];
    for (let i = 0; i < slotCount; i += 1) {
        slots.push(i === slotCount - 1 ? entries.slice(i).join('　') : (entries[i] ?? ''));
    }
    return slots;
}

/**
 * 頭像框實際顯示的寬高比：框的本地寬高乘上節點的世界縮放。
 * 父層若不是等比縮放，只用本地寬高裁切會把立繪壓扁，所以裁切比例要用世界縮放算。
 */
export function renderedBoxAspect(width: number, height: number, worldScaleX: number, worldScaleY: number): number {
    const w = Math.abs(width * worldScaleX);
    const h = Math.abs(height * worldScaleY);
    return w > 0 && h > 0 ? w / h : 1;
}

/** 等比縮放放進框內（object-fit: contain）；換結果主角立繪時用，與版面轉換的 contain 規則一致。 */
export function fitContain(boxWidth: number, boxHeight: number, naturalWidth: number, naturalHeight: number): { width: number; height: number } {
    const w = Math.max(1, naturalWidth || 1);
    const h = Math.max(1, naturalHeight || 1);
    const scale = Math.min(Math.max(1, boxWidth) / w, Math.max(1, boxHeight) / h);
    return { width: w * scale, height: h * scale };
}

/**
 * 全身立繪只取上面一段、左右置中，寬度配合框的寬高比：直高框裁到大腿（六成二），寬扁框（直式畫面）裁到腰（四成四），臉才夠大。
 * 已經是半身或方圖（寬高比 ≥ 0.8）就不裁高度。
 */
export function heroBustCropRect(srcWidth: number, srcHeight: number, aspect: number): { x: number; y: number; width: number; height: number } {
    const w = Math.max(1, srcWidth);
    const h = Math.max(1, srcHeight);
    const height = w / h < 0.8 ? h * (aspect > 1.2 ? 0.44 : 0.62) : h;
    const width = aspect > 0 ? Math.min(w, height * aspect) : w;
    return { x: (w - width) / 2, y: 0, width, height };
}

/**
 * 把來源圖裁成指定寬高比（object-fit: cover）：多出來的邊切掉，水平置中、垂直靠上（頭像臉在上半）。
 * 回傳裁切矩形（相對來源圖左上角，單位像素）；結果卡頭像不拉伸、不留空。
 */
export function coverCropRect(srcWidth: number, srcHeight: number, aspect: number): { x: number; y: number; width: number; height: number } {
    const w = Math.max(1, srcWidth);
    const h = Math.max(1, srcHeight);
    const target = aspect > 0 ? aspect : w / h;
    if (w / h > target) {
        const cropW = h * target;
        return { x: (w - cropW) / 2, y: 0, width: cropW, height: h };
    }
    const cropH = w / target;
    return { x: 0, y: 0, width: w, height: cropH };
}
