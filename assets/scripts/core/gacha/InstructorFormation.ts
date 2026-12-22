// @spec-source → docs/academy-instructor-card-spec.md §9；PROG-2-12618
/**
 * InstructorFormation — 教官卡編組規則（純函式，不依賴 cc、不碰存檔）。
 *
 * 已裁定：同一 personId 的兩張卡不能同時編組（例：趙雲 R 與趙雲 SSR 只能上一張）。
 * 呼叫端把編組內的 cardId 傳進來；不認得的 cardId 略過（交給別名層處理）。
 */
import type { InstructorCardsFile } from './InstructorCardCatalog';

export interface DuplicatePerson {
    personId: string;
    cardIds: string[];
}

/** 編組內重複的 personId（每個重複人物一筆，列出佔用的卡）；沒有 personId 的卡（null）不算重複；回傳空陣列＝合法 */
export function findDuplicatePersonIds(cardIds: readonly string[], cards: InstructorCardsFile): DuplicatePerson[] {
    const byPerson = new Map<string, string[]>();
    const seen = new Set<string>();
    for (const id of cardIds) {
        if (seen.has(id)) continue; // 同一張卡重複傳入視為同一張，不算兩張
        seen.add(id);
        const card = cards.cards.find((c) => c.cardId === id);
        if (!card || !card.personId) continue;
        const list = byPerson.get(card.personId) ?? [];
        list.push(id);
        byPerson.set(card.personId, list);
    }
    const out: DuplicatePerson[] = [];
    byPerson.forEach((list, personId) => { if (list.length > 1) out.push({ personId, cardIds: list }); });
    return out;
}

/** 要加入的卡會不會和編組內既有的卡撞人（同 personId、不同 cardId）；true＝可以加 */
export function canAddToFormation(formation: readonly string[], candidateId: string, cards: InstructorCardsFile): boolean {
    if (formation.includes(candidateId)) return true;
    return findDuplicatePersonIds([...formation, candidateId], cards).length === 0;
}
