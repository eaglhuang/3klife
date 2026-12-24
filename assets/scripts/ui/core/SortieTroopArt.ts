// @spec-source → 出征編制視窗重新設計規格書 (doc_spec_1603)
/**
 * SortieTroopArt — 出戰卡組槽的兵種卡圖挑選（純邏輯）。
 * 自己沒有卡圖的兵種，借現有的同類兵種圖（弓／盾／騎／槍）。
 */
const CARD_ART = 'ui/tiger-tally/card-art/talisman';

const TYPE_ART = {
    bow: `${CARD_ART}/16`,
    shield: `${CARD_ART}/15`,
    cavalry: `${CARD_ART}/05`,
    spear: `${CARD_ART}/24`,
} as const;

/** 沒有自己卡圖的兵種 → 借哪一類 */
export const SORTIE_TROOP_SUBSTITUTES: Readonly<Record<string, keyof typeof TYPE_ART>> = {
    虎豹騎: 'cavalry', 曹魏虎豹騎: 'cavalry', 逍遙精騎: 'cavalry', 烈火騎: 'cavalry', 南蠻豹騎: 'cavalry',
    連弩手: 'bow', 巾幗軍: 'bow', 冥影衛: 'bow', 機關營: 'bow',
    藤甲兵: 'shield',
    大戟士: 'spear', 南蠻勇士: 'spear',
};

/** 兵種自己的卡圖優先；沒有就借同類圖；兩者都沒有回空字串（槽位只寫名字）。 */
export function sortieTroopArtPath(troopName: string, ownArt: ReadonlyMap<string, string>): string {
    const own = ownArt.get(troopName);
    if (own) return own;
    const type = SORTIE_TROOP_SUBSTITUTES[troopName];
    return type ? TYPE_ART[type] : '';
}
