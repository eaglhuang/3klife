// @spec-source → 學府支援卡與教官池規格書 (doc_spec_1264) §6.3、§7；學府培育畫面對齊設計稿第 2 頁；PROG-2-11337
/**
 * AcademySupportDeckView — 支援卡編組畫面的文字與顯示狀態（純邏輯，不依賴 cc）
 *
 * 輸入是控制器整理好的 ViewModel，輸出 FlowView（texts / actives / enabled / fills），
 * key 對應 academy-support-deck-main.json 的節點 id。
 * 版面 6 槽：前 5 格對應 MentorDeck，第 6 格是好友借用（未開放）；實際可用格數由 usableSlots 決定。
 * 右側清單只有固定數量的列節點，資料第 d 筆固定用第 d % POOL 個節點（捲動時重用）。
 * 語系檔還沒有的 key 退回本檔的繁中後備字。
 */
import { ACADEMY_BOND_MAX, ACADEMY_COURSE_CONFIG, academyCourseRoster, academyMentorRarityOf } from '../../core/systems/nurture/AcademyCourseStation';
import type { AcademyMentorRarity } from '../../core/systems/nurture/AcademyCoursePlacement';
import { SAME_SCHOOL_BOND_MIN } from '../../core/systems/nurture/AcademySameSchoolTraining';
import { academyEnrollRules } from '../../core/systems/nurture/AcademyEnrollRules';
import { ACADEMY_STAT_KEYS, type AcademyStateSnapshot, type AcademyStatKey } from '../../core/systems/nurture/AcademyTypes';
import { topTwoLegacyStats } from '../../core/systems/GenerationalLegacy';
import { MENTOR_DECK_SIZE, type MentorDeck } from '../../core/systems/MentorDeck';
import type { MentorCard } from '../../core/models/MentorCard';
import { academyTextOf, type AcademyFlowTextLookup, type AcademyFlowViewState } from './AcademyFlowView';

/** 版面上的槽位數（5 格自有 + 1 格好友借用） */
export const SUPPORT_DECK_SLOT_COUNT = 6;
export const SUPPORT_DECK_FRIEND_SLOT = SUPPORT_DECK_SLOT_COUNT - 1;
/** 清單重用的列節點數 */
export const SUPPORT_DECK_POOL = 10;
/** 清單每列高度（設計單位，大於畫面高 12.8% 的觸控下限） */
export const SUPPORT_DECK_ROW_HEIGHT = 148;

export type SupportDeckKind = 'mentor' | 'peer' | 'scholar';
export type SupportDeckFilter = 'all' | SupportDeckKind;
export const SUPPORT_DECK_FILTERS: readonly SupportDeckFilter[] = ['all', 'mentor', 'peer', 'scholar'];

export interface SupportDeckCard {
    uid: string;
    name: string;
    kind: SupportDeckKind;
    rarity: AcademyMentorRarity;
    /** 專長課 */
    specialty: AcademyStatKey;
    /** 好感 0～100 */
    bond: number;
    isAncestor?: boolean;
}

export interface SupportDeckViewModel {
    cards: readonly SupportDeckCard[];
    /** 長度 5；元素是卡片 uid 或 null */
    deck: MentorDeck;
    /** 本次可用格數（祠堂等級決定） */
    usableSlots: number;
    activeSlot: number | null;
    selectedUid: string | null;
    filter: SupportDeckFilter;
    readOnly: boolean;
    /** 目前要顯示的第一筆資料索引（清單重用視窗） */
    firstRow: number;
}

export const ACADEMY_SUPPORT_DECK_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    'ui.academy.deck.title': '支援卡編組',
    'ui.academy.deck.subtitle': '學府修業・挑選陪讀的教官',
    'ui.academy.deck.subtitle_readonly': '修業中教官已定，這裡只能查看',
    'ui.academy.deck.slot_count': '教官插槽 {0}／{1}',
    'ui.academy.deck.slots_title': '編組槽位',
    'ui.academy.deck.slot_empty': '點右側卡片\n加入此槽',
    'ui.academy.deck.slot_empty_readonly': '空槽位',
    'ui.academy.deck.slot_locked': '未開放',
    'ui.academy.deck.slot_locked_shrine': '祠堂 4 級開放',
    'ui.academy.deck.slot_friend': '好友借用\n（未開放）',
    'ui.academy.deck.detail_title': '選中卡詳細',
    'ui.academy.deck.detail_none': '點一張卡看詳細內容',
    'ui.academy.deck.detail_rarity': '稀有度　{0}',
    'ui.academy.deck.detail_bond': '目前好感　{0}',
    'ui.academy.deck.detail_boost': '專長課加成　+{0}%',
    'ui.academy.deck.effect_title': '效果描述',
    'ui.academy.deck.effect': '專長是{0}課，到場時能讓該課收穫更多；在其他課出現時加成較少。',
    'ui.academy.deck.bond_title': '羈絆加成說明',
    'ui.academy.deck.bond_value': '好感 {0}／門檻 {1}',
    'ui.academy.deck.bond_note': '好感達 {0} 且站在專長課，就會亮起彩圈。',
    'ui.academy.deck.glow_on': '發光：可亮彩圈',
    'ui.academy.deck.glow_off': '未達門檻',
    'ui.academy.deck.remove': '移出編組',
    'ui.academy.deck.list_title': '可選卡',
    'ui.academy.deck.list_empty': '目前沒有可選的卡',
    'ui.academy.deck.filter.all': '全部',
    'ui.academy.deck.kind.mentor': '教官',
    'ui.academy.deck.kind.peer': '同窗',
    'ui.academy.deck.kind.scholar': '名士',
    'ui.academy.deck.picked': '▶ {0}',
    'ui.academy.deck.ancestor': '【先祖】{0}',
    'ui.academy.deck.course': '{0}課',
    'ui.academy.deck.bond_short': '好感 {0}',
    'ui.academy.deck.row_meta': '{1}　好感 {2}',
    'ui.academy.deck.add': '加入編組',
    'ui.academy.deck.added': '已編組',
    'ui.academy.deck.sum_label': '編組合計效果（教官到專長課時）',
    'ui.academy.deck.sum_big': '訓練加成 +{0}%',
    'ui.academy.deck.sum_sub': '已編組 {0}／{1}　{2}',
    'ui.academy.deck.sum_course': '{0} +{1}%',
    'ui.academy.deck.sum_none': '尚未放入任何卡',
    'ui.academy.deck.back': '返回',
    'ui.academy.deck.confirm': '確定編組',
    'ui.academy.deck.full': '槽位已滿，先點一個槽位再換上',
};

export function supportDeckText(lookup: AcademyFlowTextLookup, key: string, ...args: (string | number)[]): string {
    const full = `ui.academy.deck.${key}`;
    const localized = lookup(full);
    const template = localized === full ? (ACADEMY_SUPPORT_DECK_FALLBACK_ZH_TW[full] ?? full) : localized;
    return template.replace(/\{(\d+)\}/g, (match, index: string) => {
        const value = args[Number(index)];
        return value === undefined ? match : String(value);
    });
}

// ── 資料轉換 ────────────────────────────────────────────

/** 家中教官卡 → 編組卡片；專長與稀有度的取法與入學時相同 */
export function supportDeckCardFromMentor(card: MentorCard, opts: { bond?: number; isAncestor?: boolean } = {}): SupportDeckCard {
    return {
        uid: card.uid,
        name: card.name,
        kind: 'mentor',
        rarity: academyMentorRarityOf(card.support?.rarity),
        specialty: topTwoLegacyStats(card.generalSnapshot)[0],
        bond: opts.bond ?? 0,
        isAncestor: opts.isAncestor ?? false,
    };
}

/** 修業中唯讀檢視用：取本屆帶入的教官（不含書院駐院名師），編組依帶入順序 */
export function supportDeckFromSnapshot(state: Readonly<AcademyStateSnapshot>): { cards: SupportDeckCard[]; deck: MentorDeck; usableSlots: number } {
    const cards: SupportDeckCard[] = academyCourseRoster(state)
        .filter((m) => !m.resident)
        .map((m) => ({ uid: m.id, name: m.name, kind: 'mentor' as const, rarity: m.rarity, specialty: m.specialty, bond: m.bond }));
    const deck = Array.from({ length: MENTOR_DECK_SIZE }, (_, i) => cards[i]?.uid ?? null);
    const usableSlots = Math.min(MENTOR_DECK_SIZE, Math.max(cards.length, state.mentorSlots ?? academyEnrollRules().mentorSlotsBase));
    return { cards, deck, usableSlots };
}

/** 清掉不可用格、不存在與重複的卡 */
export function normalizeSupportDeck(deck: MentorDeck, cards: readonly SupportDeckCard[], usableSlots: number): MentorDeck {
    const known = new Set(cards.map((c) => c.uid));
    const seen = new Set<string>();
    return Array.from({ length: MENTOR_DECK_SIZE }, (_, i) => {
        const uid = deck[i] ?? null;
        if (i >= usableSlots || !uid || !known.has(uid) || seen.has(uid)) return null;
        seen.add(uid);
        return uid;
    });
}

/**
 * 加入一張卡：指定的空格優先，其次第一個空格；全滿時換掉指定的那一格。
 * 回傳 slot = -1 代表沒有地方放（全滿且沒有指定格）。
 */
export function placeSupportCard(deck: MentorDeck, uid: string, usableSlots: number, activeSlot: number | null): { deck: MentorDeck; slot: number } {
    if (deck.indexOf(uid) >= 0) return { deck, slot: deck.indexOf(uid) };
    const limit = Math.min(usableSlots, MENTOR_DECK_SIZE);
    const active = activeSlot !== null && activeSlot >= 0 && activeSlot < limit ? activeSlot : -1;
    let slot = active >= 0 && !deck[active] ? active : -1;
    for (let i = 0; slot < 0 && i < limit; i++) if (!deck[i]) slot = i;
    if (slot < 0) slot = active;
    if (slot < 0) return { deck, slot };
    return { deck: deck.map((current, i) => (i === slot ? uid : current)), slot };
}

/** 與課程站位同一算式：稀有度基值 ×（1 + 好感比例），取專長課 */
export function supportDeckBoostPct(card: Pick<SupportDeckCard, 'rarity' | 'bond'>): number {
    const bond = Math.max(0, Math.min(ACADEMY_BOND_MAX, Math.floor(card.bond)));
    const factor = 100 + Math.floor((bond * ACADEMY_COURSE_CONFIG.bondScalePct) / ACADEMY_BOND_MAX);
    return Math.floor((ACADEMY_COURSE_CONFIG.trainBoostPctByRarity[card.rarity] * factor) / 100);
}

/** 已編組卡片各專長課的加成（每課套上限），以及五課加總 */
export function supportDeckTotals(cards: readonly SupportDeckCard[]): { total: number; byStat: Array<{ stat: AcademyStatKey; pct: number }> } {
    const byStat = ACADEMY_STAT_KEYS.map((stat) => ({
        stat,
        pct: Math.min(ACADEMY_COURSE_CONFIG.trainBoostCapPct, cards.filter((c) => c.specialty === stat).reduce((sum, c) => sum + supportDeckBoostPct(c), 0)),
    })).filter((entry) => entry.pct > 0);
    return { total: byStat.reduce((sum, entry) => sum + entry.pct, 0), byStat };
}

// ── 清單 ────────────────────────────────────────────

export function filterSupportCards(cards: readonly SupportDeckCard[], filter: SupportDeckFilter): SupportDeckCard[] {
    return cards.filter((c) => filter === 'all' || c.kind === filter);
}

/** 依捲動位置算出重用視窗的第一筆索引（上方預留 1 列） */
export function supportDeckFirstRow(total: number, offsetY: number): number {
    const first = Math.floor(Math.max(0, offsetY) / SUPPORT_DECK_ROW_HEIGHT) - 1;
    return Math.max(0, Math.min(first, total - SUPPORT_DECK_POOL));
}

/** 每個列節點目前顯示的資料索引；-1 代表這個節點不用 */
export function supportDeckRowSlots(total: number, firstRow: number): number[] {
    const slots = Array.from({ length: SUPPORT_DECK_POOL }, () => -1);
    for (let d = firstRow; d < Math.min(total, firstRow + SUPPORT_DECK_POOL); d++) slots[d % SUPPORT_DECK_POOL] = d;
    return slots;
}

/** 資料第 index 筆在內容節點裡的中心 y（內容節點錨點在頂端） */
export function supportDeckRowCenterY(index: number): number {
    return -(index + 0.5) * SUPPORT_DECK_ROW_HEIGHT;
}

// ── 畫面 ────────────────────────────────────────────

export function academySupportDeckView(vm: Readonly<SupportDeckViewModel>, lookup: AcademyFlowTextLookup): AcademyFlowViewState {
    const t = (key: string, ...args: (string | number)[]): string => supportDeckText(lookup, key, ...args);
    const statName = (key: AcademyStatKey): string => academyTextOf(lookup, `ui.stat.${key}`);
    const nameOf = (card: SupportDeckCard): string => (card.isAncestor ? t('ancestor', card.name) : card.name);
    const texts: Record<string, string> = {};
    const actives: Record<string, boolean> = {};
    const enabled: Record<string, boolean> = {};
    const fills: Record<string, number> = {};

    const byUid = new Map(vm.cards.map((c) => [c.uid, c]));
    const usable = Math.min(vm.usableSlots, MENTOR_DECK_SIZE);
    const equipped = vm.deck.map((uid) => (uid ? byUid.get(uid) : undefined)).filter((c): c is SupportDeckCard => !!c);

    texts.deckTitle = t('title');
    texts.deckSubtitle = t(vm.readOnly ? 'subtitle_readonly' : 'subtitle');
    texts.deckSlotCount = t('slot_count', equipped.length, usable);
    texts.deckSlotsTitle = t('slots_title');

    const shrineSlot = usable === academyEnrollRules().mentorSlotsBase ? usable : -1;
    for (let i = 0; i < SUPPORT_DECK_SLOT_COUNT; i++) {
        const open = i < usable && i !== SUPPORT_DECK_FRIEND_SLOT;
        const uid = open ? vm.deck[i] : null;
        const card = uid ? byUid.get(uid) : undefined;
        actives[`deckSlot${i}Body`] = !!card;
        actives[`deckSlot${i}Hint`] = !card;
        actives[`deckSlot${i}Sel`] = open && vm.activeSlot === i;
        actives[`deckSlot${i}Glow`] = !!card && card.bond >= SAME_SCHOOL_BOND_MIN;
        enabled[`btnDeckSlot${i}`] = open;
        let hint = t(vm.readOnly ? 'slot_empty_readonly' : 'slot_empty');
        if (i === SUPPORT_DECK_FRIEND_SLOT) hint = t('slot_friend');
        else if (!open) hint = t(i === shrineSlot ? 'slot_locked_shrine' : 'slot_locked');
        texts[`deckSlot${i}Hint`] = card ? '' : hint;
        texts[`deckSlot${i}Kind`] = card ? t(`kind.${card.kind}`) : '';
        texts[`deckSlot${i}Course`] = card ? t('course', statName(card.specialty)) : '';
        texts[`deckSlot${i}Art`] = card ? card.name.charAt(0) : '';
        texts[`deckSlot${i}Name`] = card ? nameOf(card) : '';
        texts[`deckSlot${i}Bond`] = card ? t('bond_value', card.bond, SAME_SCHOOL_BOND_MIN) : '';
        fills[`deckSlot${i}Fill`] = card ? card.bond / ACADEMY_BOND_MAX : 0;
    }

    const selected = vm.selectedUid ? byUid.get(vm.selectedUid) : undefined;
    texts.deckDetailTitle = t('detail_title');
    actives.deckDetailBody = !!selected;
    actives.deckDetailNone = !selected;
    texts.deckDetailNone = t('detail_none');
    texts.deckEffectTitle = t('effect_title');
    texts.deckBondTitle = t('bond_title');
    texts.deckDetailArt = selected ? selected.name.charAt(0) : '';
    texts.deckDetailName = selected ? nameOf(selected) : '';
    texts.deckDetailKind = selected ? `${t(`kind.${selected.kind}`)}　${t('course', statName(selected.specialty))}` : '';
    texts.deckDetailRarity = selected ? t('detail_rarity', selected.rarity) : '';
    texts.deckDetailBond = selected ? t('detail_bond', selected.bond) : '';
    texts.deckDetailBoost = selected ? t('detail_boost', supportDeckBoostPct(selected)) : '';
    texts.deckEffect = selected ? t('effect', statName(selected.specialty)) : '';
    texts.deckBondValue = selected ? t('bond_value', selected.bond, SAME_SCHOOL_BOND_MIN) : '';
    texts.deckBondNote = t('bond_note', SAME_SCHOOL_BOND_MIN);
    fills.deckBondFill = selected ? selected.bond / ACADEMY_BOND_MAX : 0;
    const glow = !!selected && selected.bond >= SAME_SCHOOL_BOND_MIN;
    actives.deckGlowOn = glow;
    actives.deckGlowOff = !glow;
    texts.deckGlowOnLabel = t('glow_on');
    texts.deckGlowOffLabel = t('glow_off');
    actives.btnDeckRemove = !vm.readOnly && !!selected && vm.deck.indexOf(selected.uid) >= 0;
    texts.deckRemoveLabel = t('remove');

    // 篩選鈕：只顯示資料裡真的有的類型
    texts.deckListTitle = t('list_title');
    for (const filter of SUPPORT_DECK_FILTERS) {
        const id = filter.charAt(0).toUpperCase() + filter.slice(1);
        actives[`btnDeckFilter${id}`] = filter === 'all' || vm.cards.some((c) => c.kind === filter);
        const label = filter === 'all' ? t('filter.all') : t(`kind.${filter}`);
        texts[`deckFilter${id}Label`] = vm.filter === filter ? t('picked', label) : label;
    }

    const list = filterSupportCards(vm.cards, vm.filter);
    actives.deckListEmpty = list.length === 0;
    texts.deckListEmpty = t('list_empty');
    supportDeckRowSlots(list.length, vm.firstRow).forEach((index, k) => {
        const card = index >= 0 ? list[index] : undefined;
        actives[`btnDeckRow${k}`] = !!card;
        const inDeck = !!card && vm.deck.indexOf(card.uid) >= 0;
        texts[`deckRow${k}Art`] = card ? card.name.charAt(0) : '';
        texts[`deckRow${k}Name`] = card ? (card.uid === vm.selectedUid ? t('picked', nameOf(card)) : nameOf(card)) : '';
        texts[`deckRow${k}Meta`] = card ? t('row_meta', t(`kind.${card.kind}`), t('course', statName(card.specialty)), card.bond) : '';
        actives[`btnDeckAdd${k}`] = !!card && !vm.readOnly;
        enabled[`btnDeckAdd${k}`] = !!card && !inDeck && usable > 0;
        texts[`deckAdd${k}Label`] = card ? t(inDeck ? 'added' : 'add') : '';
    });

    const totals = supportDeckTotals(equipped);
    texts.deckSumLabel = t('sum_label');
    texts.deckSumBig = t('sum_big', totals.total);
    const courses = totals.byStat.map((e) => t('sum_course', statName(e.stat), e.pct)).join('、');
    texts.deckSumSub = t('sum_sub', equipped.length, SUPPORT_DECK_SLOT_COUNT, courses || t('sum_none'));
    texts.deckBackLabel = t('back');
    texts.deckConfirmLabel = t('confirm');
    actives.btnDeckConfirm = !vm.readOnly;
    enabled.btnDeckConfirm = !vm.readOnly && equipped.length > 0;
    enabled.btnDeckBack = true;

    return { texts, actives, enabled, fills };
}
