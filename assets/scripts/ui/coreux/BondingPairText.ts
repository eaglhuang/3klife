// @spec-source → 結緣新畫面（PROG-2-12476）
/** BondingPairText — 結緣頁自己的標籤。數值、評語、說明句都來自 BondingSetupController.getView()，不在這裡。 */
import { uxText, type UxLookup, type UxT } from './UxText';

export const BONDING_PAIR_TEXT = {
    'ui.bondpair.close': '關閉',
    'ui.bondpair.title': '結緣配置',
    'ui.bondpair.tabDetail': '細看',
    'ui.bondpair.tabAncestors': '看祖先',
    'ui.bondpair.tabPotential': '看潛力',
    'ui.bondpair.confirm': '確認結緣',
    'ui.bondpair.confirmTitle': '確認結緣',
    'ui.bondpair.confirmNo': '再想想',
    'ui.bondpair.confirmYes': '確認結緣',
    'ui.bondpair.oracle': '名士占卜',
    'ui.bondpair.factors': '因子',
    'ui.bondpair.lineage': '血緣',
    'ui.bondpair.sage': '名士說',
    'ui.bondpair.probe': '查驗',
    'ui.bondpair.compact': '合譜',
    'ui.bondpair.odds': '提親機率',
    'ui.bondpair.eval': '評價',
    'ui.bondpair.sideFather': '父方祖先',
    'ui.bondpair.sideMother': '母方祖先',
    'ui.bondpair.potential': '潛力',
    'ui.bondpair.prev': '上一頁',
    'ui.bondpair.next': '下一頁',
    'ui.bondpair.pageOf': '第 {0} 頁，共 {1} 頁',
} as const;
export type BondingPairTextKey = keyof typeof BONDING_PAIR_TEXT;
export type BondingPairT = UxT<BondingPairTextKey>;

export const bondingPairText = (lookup?: UxLookup): BondingPairT => uxText(BONDING_PAIR_TEXT, lookup);
