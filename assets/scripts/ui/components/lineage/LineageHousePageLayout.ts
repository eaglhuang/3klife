// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §12 道場頁（原世家頁，12/04 改稱）
/**
 * LineageHousePageLayout — 道場頁的卡位與分頁（純資料、不依賴 cc，方便單元測試）。
 *
 * 三排：父母（上）、本人與配偶（中）、子女（下）。欄位沿用傳承頁的四欄錨點比例與格尺寸
 * （LineageTreeCellLayout），不寫死像素座標。配偶、子女超過一排時分批顯示，節點固定重用。
 */
import type { LineageHouseViewModel } from '../../../core/systems/LineageHouseModel';
import type { LineageTreeGender, LineageTreeText } from '../../../core/systems/LineageTreePageModel';

export const HOUSE_SPOUSES_PER_PAGE = 3;
export const HOUSE_CHILDREN_PER_PAGE = 4;

/** 四欄中心（可排版寬的比例），與傳承頁前輩排一致 */
const COLUMNS = [0.125, 0.375, 0.625, 0.875] as const;
const PARENT_ROW_Y = 0.13;
const SELF_ROW_Y = 0.45;
const CHILD_ROW_Y = 0.77;
/** 換批鈕的列中心（在所屬那一排正下方） */
const SPOUSE_PAGER_Y = 0.61;
const CHILD_PAGER_Y = 0.935;

/** 道場頁固定會用到的卡片節點名；沒用到的由畫面層隱藏 */
export const HOUSE_CARD_NAMES: readonly string[] = [
    'Parent_0', 'Parent_1', 'Self',
    'Spouse_0', 'Spouse_1', 'Spouse_2',
    'Child_0', 'Child_1', 'Child_2', 'Child_3',
];

export interface HouseCard {
    nodeName: string;
    empty: boolean;
    gender: LineageTreeGender;
    name: string;
    /** 卡片上緣的身分字（父母／本人／配偶／親生…）；空格為 null */
    title: LineageTreeText | null;
    /** 空格的說明字；有人時為 null，唯一例外是本人卡上的結業稱號 */
    summary: LineageTreeText | null;
    /** 本人卡上結業稱號下方的師恩行；沒有師恩或其他卡為 null */
    gratitude: LineageTreeText | null;
    xFrac: number;
    yFrac: number;
}

export interface HousePager {
    row: 'spouse' | 'child';
    /** 0 起算 */
    page: number;
    pageCount: number;
    xFrac: number;
    yFrac: number;
}

export interface HousePageLayout {
    cards: readonly HouseCard[];
    /** 只有超過一批的排才有 */
    pagers: readonly HousePager[];
}

/** 超出範圍的頁碼繞回第一批，換人或人數變少時不會停在空白頁 */
function pageOf<T>(items: readonly T[], page: number, size: number): { page: number; pageCount: number; items: readonly T[] } {
    const pageCount = Math.max(1, Math.ceil(items.length / size));
    const safe = Number.isInteger(page) && page >= 0 ? page % pageCount : 0;
    return { page: safe, pageCount, items: items.slice(safe * size, safe * size + size) };
}

function filled(nodeName: string, name: string, gender: LineageTreeGender, titleKey: string, xFrac: number, yFrac: number): HouseCard {
    return { nodeName, empty: false, gender, name, title: { key: titleKey }, summary: null, gratitude: null, xFrac, yFrac };
}

function blank(nodeName: string, summary: LineageTreeText, xFrac: number, yFrac: number): HouseCard {
    return { nodeName, empty: true, gender: 'male', name: '', title: null, summary, gratitude: null, xFrac, yFrac };
}

/**
 * @param selfGraduationTitleKey 本人的學府結業稱號 i18n 鍵；沒有就不在本人卡上畫稱號字
 * @param selfGratitude 本人的師恩行（i18n 鍵加參數）；沒有師恩就為 null，不畫這一行
 */
export function buildHousePageLayout(
    vm: LineageHouseViewModel,
    spousePage: number,
    childPage: number,
    selfGraduationTitleKey: string | null = null,
    selfGratitude: LineageTreeText | null = null,
): HousePageLayout {
    const cards: HouseCard[] = [];
    const pagers: HousePager[] = [];

    vm.parents.forEach((parent, i) => {
        const x = COLUMNS[i + 1];
        cards.push(parent
            ? filled(`Parent_${i}`, parent.name, parent.gender, 'lineage.house.role.parent', x, PARENT_ROW_Y)
            : blank(`Parent_${i}`, { key: 'lineage.house.parentsUnknown' }, x, PARENT_ROW_Y));
    });

    const self = filled('Self', vm.self.name, vm.self.gender, 'lineage.house.role.self', COLUMNS[0], SELF_ROW_Y);
    self.summary = selfGraduationTitleKey ? { key: selfGraduationTitleKey } : null;
    self.gratitude = selfGratitude;
    cards.push(self);

    const spouses = pageOf(vm.spouses, spousePage, HOUSE_SPOUSES_PER_PAGE);
    if (vm.spousesEmpty) cards.push(blank('Spouse_0', vm.spousesEmpty, COLUMNS[1], SELF_ROW_Y));
    spouses.items.forEach((spouse, i) => {
        cards.push(filled(`Spouse_${i}`, spouse.name, spouse.gender, 'lineage.house.role.spouse', COLUMNS[i + 1], SELF_ROW_Y));
    });
    if (spouses.pageCount > 1) {
        pagers.push({ row: 'spouse', page: spouses.page, pageCount: spouses.pageCount, xFrac: COLUMNS[2], yFrac: SPOUSE_PAGER_Y });
    }

    const children = pageOf(vm.children, childPage, HOUSE_CHILDREN_PER_PAGE);
    if (vm.childrenEmpty) cards.push(blank('Child_0', vm.childrenEmpty, 0.5, CHILD_ROW_Y));
    children.items.forEach((child, i) => {
        cards.push(filled(`Child_${i}`, child.name, child.gender, child.kindLabel.key, COLUMNS[i], CHILD_ROW_Y));
    });
    if (children.pageCount > 1) {
        pagers.push({ row: 'child', page: children.page, pageCount: children.pageCount, xFrac: 0.5, yFrac: CHILD_PAGER_Y });
    }

    return { cards, pagers };
}
