// @spec-source → docs/academy-instructor-card-spec.md；PROG-2-12645（教官卡圖鑑，唯讀）
/**
 * InstructorAlbumModel — 教官卡圖鑑的純資料轉換（不依賴 cc、不寫存檔）。
 *
 * 張數、稀有度、池別全部從 instructor-cards.json 讀，不寫死。
 * 玩家擁有狀況由「唯讀來源」（InstructorAlbumSource）注入：卡 id → 是否擁有、星等；碎片數。
 * 現況資料位置（都經別名表對到統一 id）：
 *  - 教官池抽到的學府卡：物品庫存 category=supportCard，itemId=ITEM_SUPCARD_*，星等＝instance.limitBreak
 *  - 舊教官卡存檔（LegacyService.getMentorCards，uid=mentor-<武將 id>）：source=Gacha 的才算教官池抽到，星等＝stars
 *  - 紅顏池卡：圖鑑查不到持有紀錄（known=false），不編造
 *  - 碎片：目前沒有存檔欄位，shards() 回 null，畫面顯示「—」
 */
import {
    resolveCardIdByMentorGeneral,
    resolveInstructorCardId,
    type InstructorAliasFile,
    type InstructorCardEntry,
    type InstructorCardsFile,
    type InstructorRarity,
} from './InstructorCardCatalog';
import { instructorArtGeneralIdOf, type InstructorCardArtEntry } from '../systems/InstructorCardArt';

export type AlbumDim = 'str' | 'int' | 'lea' | 'pol' | 'cha';
export const ALBUM_DIMS: readonly AlbumDim[] = ['str', 'int', 'lea', 'pol', 'cha'];
export const ALBUM_MAX_STAR = 5;

/** 五維圖示（resources 相對路徑，既有學府屬性圖） */
export const ALBUM_DIM_ICON: Readonly<Record<AlbumDim, string>> = {
    str: 'icons/academy/academy_attribute_strength',
    int: 'icons/academy/academy_attribute_intelligence',
    lea: 'icons/academy/academy_attribute_leadership',
    pol: 'icons/academy/academy_attribute_politics',
    cha: 'icons/academy/academy_attribute_charisma',
};

/** 學府支援卡主屬性（武智統政魅陣醫藝）→ 五維；與 SupportCardMentorBridge.FOCUS_KIND 相同 */
export const ALBUM_FOCUS_DIM: Readonly<Record<string, AlbumDim>> = {
    武: 'str', 智: 'int', 統: 'lea', 政: 'pol', 魅: 'cha', 陣: 'lea', 醫: 'int', 藝: 'cha',
};
/** 教官卡訓練親和鍵 → 五維；與 MentorSupportSchema.SPEC_STAT_TO_TRAINING 相同（AGI 歸統率） */
export const ALBUM_AFFINITY_DIM: Readonly<Record<string, AlbumDim>> = {
    STR: 'str', INT: 'int', AGI: 'lea', POL: 'pol', CHA: 'cha',
};

export interface AlbumOwnership {
    owned: boolean;
    /** 0–5；沒擁有一律 0 */
    star: number;
    /** false＝圖鑑查不到這張卡的持有紀錄（紅顏池卡），畫面不可當成「確定沒有」 */
    known: boolean;
}

/** 圖鑑唯讀資料來源 */
export interface InstructorAlbumSource {
    ownership(cardId: string): AlbumOwnership;
    /** 碎片總數（所有卡共用一個）；沒有存檔欄位時回 null */
    shards(): number | null;
}

export type AlbumAcquire = 'instructor' | 'heroine' | 'other';

export interface AlbumCard {
    cardId: string;
    name: string;
    nameKey: string;
    rarity: InstructorRarity;
    kind: string;
    /** 頭像用的武將 id；空字串＝畫剪影 */
    headId: string;
    dims: AlbumDim[];
    owned: boolean;
    known: boolean;
    star: number;
    acquire: AlbumAcquire;
}

export interface AlbumData {
    cards: InstructorCardsFile;
    aliases: InstructorAliasFile;
    artEntries: readonly InstructorCardArtEntry[];
    /** academy-support-cards.json 的 cards（cardId、focus） */
    academyCards: readonly { cardId: string; focus: string }[];
    /** mentor-support-cards.json 整個陣列 */
    mentorCards: readonly { General_ID: string; Support: { Training_Slot_Affinity: readonly string[] } }[];
}

function dimsOf(card: InstructorCardEntry, data: AlbumData): AlbumDim[] {
    const out: AlbumDim[] = [];
    const push = (d: AlbumDim | undefined): void => { if (d && !out.includes(d)) out.push(d); };
    const ref = (card as InstructorCardEntry & { dataRef?: Record<string, string> }).dataRef ?? {};
    if (ref.academy) push(ALBUM_FOCUS_DIM[data.academyCards.find((c) => c.cardId === ref.academy)?.focus ?? '']);
    if (ref.mentor) {
        for (const a of data.mentorCards.find((m) => m.General_ID === ref.mentor)?.Support.Training_Slot_Affinity ?? []) push(ALBUM_AFFINITY_DIM[a]);
    }
    return out;
}

function headOf(card: InstructorCardEntry, data: AlbumData): string {
    const academyId = card.legacy?.academyCardId;
    // 學府線：走 #5208 的對照表（沒有對應武將的名士回空字串＝剪影）
    if (academyId) {
        const g = instructorArtGeneralIdOf(academyId, data.artEntries);
        return g === academyId ? '' : g;
    }
    // 教官線／紅顏線：personId 就是武將 id；名冊沒有的，畫面載圖失敗會留剪影
    return card.personId ?? '';
}

export function acquireOf(card: InstructorCardEntry): AlbumAcquire {
    if (card.pools.includes('instructor')) return 'instructor';
    if (card.pools.includes('heroine')) return 'heroine';
    return 'other';
}

export function buildAlbumCards(data: AlbumData, source: InstructorAlbumSource): AlbumCard[] {
    return data.cards.cards.map((card): AlbumCard => {
        const own = source.ownership(card.cardId);
        return {
            cardId: card.cardId,
            name: card.name,
            nameKey: card.nameKey,
            rarity: card.rarity,
            kind: card.kind,
            headId: headOf(card, data),
            dims: dimsOf(card, data),
            owned: own.owned,
            known: own.known,
            star: own.owned ? Math.max(0, Math.min(ALBUM_MAX_STAR, Math.floor(own.star) || 0)) : 0,
            acquire: acquireOf(card),
        };
    });
}

// ── 篩選 ────────────────────────────────────────────────

export interface AlbumFilter {
    rarity: InstructorRarity | null;
    dim: AlbumDim | null;
    /** have＝已有、none＝未有 */
    owned: 'have' | 'none' | null;
}
export const ALBUM_NO_FILTER: AlbumFilter = { rarity: null, dim: null, owned: null };

export function filterAlbumCards(cards: readonly AlbumCard[], f: AlbumFilter): AlbumCard[] {
    return cards.filter((c) =>
        (!f.rarity || c.rarity === f.rarity)
        && (!f.dim || c.dims.includes(f.dim))
        // 已有／未有只篩持有紀錄已知的卡；持有未知（紅顏池）只在不篩或稀有度、五維篩選時出現
        && (!f.owned || (c.known && (f.owned === 'have') === c.owned)));
}

export function albumProgress(cards: readonly AlbumCard[]): { owned: number; total: number } {
    return { owned: cards.filter((c) => c.owned).length, total: cards.length };
}

/** 稀有度由高到低出現在資料裡的種類（篩選鈕用；從資料讀） */
export function albumRarities(cards: readonly AlbumCard[], order: readonly InstructorRarity[]): InstructorRarity[] {
    return order.filter((r) => cards.some((c) => c.rarity === r));
}

/** 測試資料來源（只在網址 ?instructorAlbumDemo=1 下使用，不讀不寫任何存檔）：教官池每三張擁有一張，星等 0–5 輪流，其餘沒有 */
export function albumDemoSource(cards: InstructorCardsFile): InstructorAlbumSource {
    const pool = cards.cards.filter((c) => c.pools.includes('instructor'));
    const heroine = new Set(cards.cards.filter((c) => !c.pools.includes('instructor')).map((c) => c.cardId));
    const star = new Map<string, number>();
    pool.forEach((c, i) => { if (i % 3 === 0) star.set(c.cardId, (i / 3) % (ALBUM_MAX_STAR + 1)); });
    return {
        ownership: (id) => (heroine.has(id) ? { owned: false, star: 0, known: false } : star.has(id) ? { owned: true, star: star.get(id)!, known: true } : { owned: false, star: 0, known: true }),
        shards: () => null,
    };
}

// ── 唯讀來源（接真資料）────────────────────────────────

export interface AlbumItemRow { itemId: string; quantity: number; instance?: { limitBreak?: number } }
export interface AlbumLegacyMentor { sourceGeneralId: string; source?: string; stars?: number }

/**
 * 由真資料組出唯讀來源。
 * itemRows＝item.list 的列（只看 category=supportCard 的由呼叫端先濾，或這裡只靠別名表認得 ITEM_SUPCARD_*）；
 * legacyMentors＝LegacyService.getMentorCards()（未合併庫存前的原始清單）。
 * 兩邊都有同一張時取星等較高者。shards 固定回 null（沒有存檔欄位，不編數字）。
 */
export function albumSourceFromSaves(
    cards: InstructorCardsFile,
    aliases: InstructorAliasFile,
    itemRows: readonly AlbumItemRow[],
    legacyMentors: readonly AlbumLegacyMentor[],
): InstructorAlbumSource {
    const star = new Map<string, number>();
    const put = (id: string | null, s: number): void => {
        if (!id) return;
        star.set(id, Math.max(star.get(id) ?? 0, Math.max(0, Math.min(ALBUM_MAX_STAR, Math.floor(s) || 0))));
    };
    for (const row of itemRows) {
        if (row.quantity > 0 && row.itemId.startsWith('ITEM_SUPCARD_')) put(resolveInstructorCardId(row.itemId, cards, aliases), row.instance?.limitBreak ?? 0);
    }
    for (const m of legacyMentors) {
        if (m.source !== 'Gacha') continue;
        const id = resolveCardIdByMentorGeneral(m.sourceGeneralId, aliases);
        put(id && cards.cards.some((c) => c.cardId === id) ? id : null, m.stars ?? 0);
    }
    const heroine = new Set(cards.cards.filter((c) => !c.pools.includes('instructor')).map((c) => c.cardId));
    return {
        ownership: (cardId) => {
            if (heroine.has(cardId)) return { owned: false, star: 0, known: false };
            return star.has(cardId) ? { owned: true, star: star.get(cardId)!, known: true } : { owned: false, star: 0, known: true };
        },
        shards: () => null,
    };
}
