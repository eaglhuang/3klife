// @spec-source → 道場總覽（總 PM 12/17 16:00 改版）；資料沿用 SpiritFamilyOverviewSummary 的家族分組
/**
 * DojoOverviewModel — 把收藏的英靈卡整理成「一列一個道場」（純 TS）。
 * 道場＝一個家族；傳承者＝該家主卡的武將；弟子數＝命槽＋陳列室張數；最高稀有度查不到就不顯示。
 * 欄位沒有資料就留空，畫面不顯示，不猜。
 */
import type { SpiritCardEntry } from '../../core/systems/ReadModelValidators';
import { buildSpiritFamilyOverviewRows } from '../core/SpiritFamilyOverviewSummary';
import type { DojoOverviewT, DojoOverviewTextKey } from './DojoOverviewText';

export type DojoRarity = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic';
const RARITY_ORDER: readonly DojoRarity[] = ['common', 'rare', 'epic', 'legendary', 'mythic'];

export interface DojoOverviewSource {
    cards: readonly SpiritCardEntry[];
    nameOf: (templateId: string) => string | undefined;
    /** 武將稀有度；查不到回 undefined */
    rarityOf: (templateId: string) => string | undefined;
    /** 傳承者本人的武將 id（取大頭用）；沒有主卡時用家裡第一張卡 */
}

export interface DojoRow {
    familyKey: string;
    /** 傳承者武將 id，大頭用；空字串＝畫剪影 */
    masterId: string;
    name: string;
    /** 傳承者姓名第一個字；沒有 Q 頭圖時畫在大頭上；查不到名字是空字串 */
    surname: string;
    disciples: number;
    /** 最高稀有度顯示字；查不到是空字串 */
    rarity: string;
    rarityStyle: 'row' | 'rowR' | 'rowSR' | 'rowSSR';
}
export interface DojoOverviewView { rows: DojoRow[] }

export function dojoOverviewView(src: DojoOverviewSource, t: DojoOverviewT): DojoOverviewView {
    const summary = buildSpiritFamilyOverviewRows(src.cards, src.nameOf);
    const rows = summary.map((s): DojoRow => {
        const own = src.cards.filter((c) => c.Spirit_Family_Key === s.familyKey);
        const main = own.find((c) => src.nameOf(c.General_Template_ID) === s.mainName) ?? own[0];
        let top = -1;
        for (const c of own) {
            const idx = RARITY_ORDER.indexOf(src.rarityOf(c.General_Template_ID) as DojoRarity);
            if (idx > top) top = idx;
        }
        const tier = top >= 0 ? RARITY_ORDER[top] : undefined;
        const masterName = main ? src.nameOf(main.General_Template_ID) ?? '' : '';
        return {
            familyKey: s.familyKey,
            masterId: main?.General_Template_ID ?? '',
            name: t('ui.dojo.row.name', s.familyName.replace(/氏$/, '')),
            surname: Array.from(masterName)[0] ?? '',
            disciples: s.destinyCount + s.relicCount,
            rarity: tier ? t('ui.dojo.row.rarity', t(`ui.dojo.rarity.${tier}` as DojoOverviewTextKey)) : '',
            rarityStyle: tier === 'mythic' || tier === 'legendary' ? 'rowSSR' : tier === 'epic' ? 'rowSR' : tier === 'rare' ? 'rowR' : 'row',
        };
    });
    return { rows };
}
