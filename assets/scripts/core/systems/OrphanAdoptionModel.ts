// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §6.2 孤兒弟妹與領養規則（PROG-2-10400）
/**
 * OrphanAdoptionModel — 孤兒弟妹事件收容與取名純邏輯（純邏輯，不依賴 cc）
 *
 * 規格要點：
 * - 孤兒入家跟家主姓（surname = houseHeadSurname），一輩子不因拜師改姓。
 * - 性別與外觀由事件固定，玩家不可指定。
 * - 玩家取名（全名 2～4 字，不可與名冊重名）。
 * - 孤兒沒有家學奧義（hasFamilyArt = false），可立即進行開蒙禮拜師門。
 */

export interface OrphanEventPayload {
    eventId: string;
    gender: 'male' | 'female';
    appearanceId: string;
    initialAge: number;
}

export interface AdoptedOrphanState {
    id: string;
    eventId: string;
    surname: string;
    givenName: string;
    fullName: string;
    gender: 'male' | 'female';
    appearanceId: string;
    age: number;
    hasFamilyArt: false;
    ritualDone: false;
    mentorId: null;
    shimenId: null;
}

export type OrphanAdoptResult =
    | { ok: true; orphan: AdoptedOrphanState }
    | { ok: false; reason: 'INVALID_NAME_LENGTH' | 'DUPLICATE_NAME' | 'MISSING_SURNAME' };

/** 驗證孤兒取名並建立收容狀態（跟家主姓、2～4 字、不可與名冊重名）。 */
export function adoptOrphan(
    id: string,
    houseHeadSurname: string,
    givenName: string,
    existingFullNames: ReadonlySet<string>,
    eventPayload: Readonly<OrphanEventPayload>,
): OrphanAdoptResult {
    const surname = houseHeadSurname.trim();
    if (!surname) {
        return { ok: false, reason: 'MISSING_SURNAME' };
    }
    const cleanGiven = givenName.trim();
    const fullName = `${surname}${cleanGiven}`;
    if (fullName.length < 2 || fullName.length > 4 || cleanGiven.length === 0) {
        return { ok: false, reason: 'INVALID_NAME_LENGTH' };
    }
    if (existingFullNames.has(fullName)) {
        return { ok: false, reason: 'DUPLICATE_NAME' };
    }
    return {
        ok: true,
        orphan: {
            id,
            eventId: eventPayload.eventId,
            surname,
            givenName: cleanGiven,
            fullName,
            gender: eventPayload.gender,
            appearanceId: eventPayload.appearanceId,
            age: eventPayload.initialAge,
            hasFamilyArt: false,
            ritualDone: false,
            mentorId: null,
            shimenId: null,
        },
    };
}
