/**
 * AcademyInstructorDeck — 教官編組的「同一武將不能兩張」檢查（純邏輯，不依賴 cc；PROG-2-12620）。
 *
 * 編組裡的鍵有四種寫法，都要先解成統一教官卡 id（ICARD_*）才能比 personId：
 *   - mentor-supcard-<舊支援卡 id>（SUP_*／ITEM_SUPCARD_*，走 instructor-card-aliases.json）
 *   - mentor-<武將 id>（走 mentorGeneralIdToCardId）
 *   - borrowed:<好友 id>:<武將 id>（借用格，同樣走武將 id）
 *   - 已經是 ICARD_* 的新 id
 * 認不得的鍵略過（不擋、不報錯）。舊存檔已經重複的編組不會被改動，這裡只回報，由呼叫端決定只擋「新加的」。
 */
import cardsJson from '../../../../resources/data/instructor-cards.json';
import aliasJson from '../../../../resources/data/instructor-card-aliases.json';
import {
    resolveCardIdByMentorGeneral,
    resolveInstructorCardId,
    type InstructorAliasFile,
    type InstructorCardsFile,
} from '../../gacha/InstructorCardCatalog';
import { canAddToFormation, findDuplicatePersonIds, type DuplicatePerson } from '../../gacha/InstructorFormation';

const SUPPORT_UID_PREFIX = 'mentor-supcard-';
const CARDS = cardsJson as unknown as InstructorCardsFile;
const ALIASES = aliasJson as unknown as InstructorAliasFile;

/** 編組鍵 → 統一教官卡 id；認不得回 null */
export function deckKeyToCardId(key: string, cards: InstructorCardsFile = CARDS, aliases: InstructorAliasFile = ALIASES): string | null {
    if (typeof key !== 'string' || key.length === 0) return null;
    const byGeneral = (g: string): string | null => {
        const id = resolveCardIdByMentorGeneral(g, aliases);
        return id && cards.cards.some((c) => c.cardId === id) ? id : null;
    };
    if (key.startsWith(SUPPORT_UID_PREFIX)) return resolveInstructorCardId(key.slice(SUPPORT_UID_PREFIX.length), cards, aliases);
    if (key.startsWith('borrowed:')) return byGeneral(key.slice(key.lastIndexOf(':') + 1));
    if (key.startsWith('mentor-')) return byGeneral(key.slice('mentor-'.length)) ?? resolveInstructorCardId(key.slice('mentor-'.length), cards, aliases);
    return resolveInstructorCardId(key, cards, aliases) ?? byGeneral(key);
}

function toCardIds(keys: readonly string[], cards: InstructorCardsFile, aliases: InstructorAliasFile): string[] {
    const out: string[] = [];
    for (const k of keys) {
        const id = deckKeyToCardId(k, cards, aliases);
        if (id) out.push(id);
    }
    return out;
}

/** 編組內撞人的清單（空陣列＝合法）；鍵不同但解到同一張卡不算兩張 */
export function findDeckDuplicatePersons(keys: readonly string[], cards: InstructorCardsFile = CARDS, aliases: InstructorAliasFile = ALIASES): DuplicatePerson[] {
    return findDuplicatePersonIds(toCardIds(keys, cards, aliases), cards);
}

/** 要放進編組的鍵會不會和其他格撞人；true＝可以放。認不得的鍵一律可放 */
export function canAddToDeck(others: readonly string[], candidate: string, cards: InstructorCardsFile = CARDS, aliases: InstructorAliasFile = ALIASES): boolean {
    const cid = deckKeyToCardId(candidate, cards, aliases);
    if (!cid) return true;
    return canAddToFormation(toCardIds(others, cards, aliases), cid, cards);
}

/** 撞人時給玩家看的原因（用被佔位的那張卡名）；可放回 null。caller 可用 nameOf 換成顯示名 */
export function deckBlockedReason(others: readonly string[], candidate: string, cards: InstructorCardsFile = CARDS, aliases: InstructorAliasFile = ALIASES): string | null {
    if (canAddToDeck(others, candidate, cards, aliases)) return null;
    const cid = deckKeyToCardId(candidate, cards, aliases)!;
    const person = cards.cards.find((c) => c.cardId === cid)?.personId;
    const holder = toCardIds(others, cards, aliases).map((id) => cards.cards.find((c) => c.cardId === id)).find((c) => c && c.personId === person && c.cardId !== cid);
    const name = (holder?.name ?? cards.cards.find((c) => c.cardId === cid)?.name ?? '').split('·')[0];
    return `${name}已在編組中`;
}
