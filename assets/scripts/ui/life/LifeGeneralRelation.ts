/**
 * LifeGeneralRelation.ts — 武將詳情・關係分頁的資料整理（純函式，無 Cocos 依賴，無中文字串）
 * 把某武將的動態關係轉成版面要的列：對方 id、名字、「關係名 · 親密度」。文字由呼叫端給（已翻譯）。
 */
import type { DynamicRelation } from '../../core/systems/KinRelation';
import type { GeneralRelationRow } from '../coreux/GeneralRelationLayout';

export interface GeneralRelationDeps {
    /** 對方武將的名字 */
    nameOf: (uid: string) => string;
    /** 關係類型的顯示名 */
    labelOf: (type: string) => string;
    /** 「關係名 · 親密度」的組合格式 */
    format: (label: string, intimacy: number) => string;
}

/** 與 selfUid 有關的關係 → 列；同一對不同類型各一列，順序沿用關係簿的穩定順序 */
export function generalRelationRows(relations: readonly DynamicRelation[], selfUid: string, deps: GeneralRelationDeps): GeneralRelationRow[] {
    const rows: GeneralRelationRow[] = [];
    for (const r of relations) {
        if (r.uidA !== selfUid && r.uidB !== selfUid) continue;
        const other = r.uidA === selfUid ? r.uidB : r.uidA;
        rows.push({ id: other, name: deps.nameOf(other), relation: deps.format(deps.labelOf(r.type), Math.round(r.intimacy)) });
    }
    return rows;
}
