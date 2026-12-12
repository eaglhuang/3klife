/**
 * AcademyGimmickRegistry — 學府 ID → 專屬機制外掛（IAcademyGimmickHandler）的登錄表。
 *
 * 只登錄已完成機制的學府；未登錄者丟錯，不退回潁川，避免幽州等存檔被當成潁川解讀。
 */
import { AcademyId, type IAcademyGimmickHandler } from './AcademyTypes';
import { YINGCHUAN_GIMMICK } from './YingchuanAcademy';
import { YOUZHOU_GIMMICK } from './YouzhouGimmick';

const GIMMICK_REGISTRY: Partial<Record<AcademyId, IAcademyGimmickHandler>> = {
    [AcademyId.YINGCHUAN]: YINGCHUAN_GIMMICK,
    [AcademyId.YOUZHOU]: YOUZHOU_GIMMICK,
};

export function academyGimmickFor(academyId: AcademyId): IAcademyGimmickHandler {
    const handler = GIMMICK_REGISTRY[academyId];
    if (!handler) throw new Error(`academyGimmickFor: 學府 ${String(academyId)} 尚未登錄專屬機制`);
    return handler;
}
