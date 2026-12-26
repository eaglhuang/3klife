// @spec-source → 共用框架總綱規格書 (doc_spec_1182) §5.2 本機 adapter；PROG-2-12xxx 出巡進行中快照
/**
 * OutingInflightStorage — 出巡進行中快照的本機儲存入口（客戶端專用，import cc）。
 *
 * 快照純屬本機偏好（不進遊戲存檔）。取 sys.localStorage 的唯一地方放在 API 層，
 * 大廳場景只拿到 InflightStore 介面，不直接碰 localStorage。鍵名由 OutingInflight.ts 的 OUTING_INFLIGHT_KEY 決定，不變。
 */
import { sys } from 'cc';
import type { InflightStore } from '../../outing/OutingInflight';

/** 出巡快照用的本機儲存（同 sys.localStorage 形狀） */
export function outingInflightStore(): InflightStore {
    return sys.localStorage;
}
