/**
 * AcademyOutingPlaces — 學府外出四個去處的唯一對照（純邏輯，不依賴 cc）。
 *
 * 使用者裁定：外出四去處 = 市場、茶館、山丘、庭園。
 * - 選單（AcademyOutingMenuViewModel）、出遊事件挑選（AcademyOutingEventPick）、相遇判定（AcademyOutingEncounter）
 *   都以這裡的四個地點 id 為準；事件池只留這四個地點的事件。
 * - 外出選單去處 id「tutor」（與教官同行）對應庭園 garden。
 * - 舊存檔可能帶的寫法（完整 placeKey、去處 id tutor）都經 canonicalOutingPlaceId 對到四個地點之一。
 */

export const ACADEMY_OUTING_PLACE_IDS = ['market', 'teahouse', 'hill', 'garden'] as const;

export type AcademyOutingPlaceId = (typeof ACADEMY_OUTING_PLACE_IDS)[number];

/** 地點 key 前綴（與 academy-outing-events.json、i18n 同一組） */
export const ACADEMY_OUTING_PLACE_KEY_PREFIX = 'ui.academy.outing.place.';

/** 外出選單去處 id → 地點 id。 */
export const ACADEMY_OUTING_DESTINATION_PLACE: Readonly<Record<string, AcademyOutingPlaceId>> = {
    market: 'market',
    teahouse: 'teahouse',
    hill: 'hill',
    tutor: 'garden',
};

function ownKey<T>(map: Readonly<Record<string, T>>, key: string): T | undefined {
    return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined;
}

/** 地點 id → 完整 placeKey（例如 garden → ui.academy.outing.place.garden）。 */
export function outingPlaceKeyOf(placeId: AcademyOutingPlaceId): string {
    return ACADEMY_OUTING_PLACE_KEY_PREFIX + placeId;
}

/**
 * 把任何寫法（完整 placeKey、地點 id、選單去處 id、舊別名）對成四個地點之一。
 * 不在四個去處內（例如河畔 river、寺廟 temple）回傳 null。
 */
export function canonicalOutingPlaceId(raw: string | null | undefined): AcademyOutingPlaceId | null {
    if (typeof raw !== 'string' || raw.length === 0) return null;
    const bare = raw.indexOf(ACADEMY_OUTING_PLACE_KEY_PREFIX) === 0
        ? raw.slice(ACADEMY_OUTING_PLACE_KEY_PREFIX.length)
        : raw;
    const viaDestination = ownKey(ACADEMY_OUTING_DESTINATION_PLACE, bare);
    if (viaDestination !== undefined) return viaDestination;
    return (ACADEMY_OUTING_PLACE_IDS as readonly string[]).indexOf(bare) >= 0
        ? (bare as AcademyOutingPlaceId)
        : null;
}

/** 這個 placeKey 是否屬於四個外出去處（事件池過濾用）。 */
export function isOutingPlaceKey(placeKey: string | null | undefined): boolean {
    return canonicalOutingPlaceId(placeKey) !== null;
}
