// @spec-source → 共用框架總綱規格書 (doc_spec_1182) §5.8；任務服務 IMissionService（PROG-2-9148）；大廳直屏任務鏈 PROG-2-12482
/**
 * MissionPort — 任務的共用 port（只讀查詢＋快照讀寫＋變更通知）。
 *
 * 規則：
 *  - 大廳、任務牆等呼叫端只依賴 IMissionPort，不直接依賴 GameSession 內部的任務服務。
 *  - LocalMissionPort：單機版，包住 OfflineMissionService（IMissionService）。
 *  - RemoteMissionPortStub：伺服器版的薄殼，只保留介面與回傳形狀；本階段不做真遠端，
 *    查詢一律回 NO_EXECUTOR，快照回 null。接 server 時只替換這個實作，呼叫端不動。
 *  - 動作（接取、偵察、派遣、季結算）仍走 IMissionService 的命令路徑，本 port 暫不包。
 */
import type { IMissionService, BoardQuery, MissionChangedEvent, MissionResult, MissionBoardView } from '../mission/service/IMissionService';
import type { MissionDetailView, MissionSyncSnapshot } from '../mission/MissionTypes';

export interface IMissionPort {
    getBoard(q?: BoardQuery): MissionResult<MissionBoardView>;
    getDetail(missionId: string, opts?: { generalId?: string }): MissionResult<MissionDetailView>;
    /** 目前快照（存檔用）；尚未綁定資料時回 null。 */
    getSnapshot(): MissionSyncSnapshot | null;
    loadSnapshot(s: MissionSyncSnapshot): void;
    /** 回傳取消訂閱函式。 */
    onChanged(cb: (e: MissionChangedEvent) => void): () => void;
}

/** 單機版 adapter：直接轉給本機任務服務。 */
export class LocalMissionPort implements IMissionPort {
    constructor(private readonly service: IMissionService) {}

    getBoard(q?: BoardQuery): MissionResult<MissionBoardView> { return this.service.getBoard(q); }
    getDetail(missionId: string, opts?: { generalId?: string }): MissionResult<MissionDetailView> { return this.service.getDetail(missionId, opts); }
    getSnapshot(): MissionSyncSnapshot | null { return this.service.getSnapshot(); }
    loadSnapshot(s: MissionSyncSnapshot): void { this.service.loadSnapshot(s); }
    onChanged(cb: (e: MissionChangedEvent) => void): () => void { return this.service.onChanged(cb); }
}

const REMOTE_NOT_WIRED = 'remote-mission-port-not-wired';

/** 伺服器版薄殼：只留介面與回傳形狀，不做真遠端。 */
export class RemoteMissionPortStub implements IMissionPort {
    getBoard(): MissionResult<MissionBoardView> {
        return { ok: false, code: 'NO_EXECUTOR', text: REMOTE_NOT_WIRED };
    }
    getDetail(_missionId: string, _opts?: { generalId?: string }): MissionResult<MissionDetailView> {
        return { ok: false, code: 'NO_EXECUTOR', text: REMOTE_NOT_WIRED };
    }
    getSnapshot(): MissionSyncSnapshot | null { return null; }
    loadSnapshot(_s: MissionSyncSnapshot): void { /* 尚未接線：忽略 */ }
    onChanged(_cb: (e: MissionChangedEvent) => void): () => void { return () => { /* 尚未接線：沒有事件來源 */ }; }
}
