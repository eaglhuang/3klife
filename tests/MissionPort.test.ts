/**
 * MissionPort — 任務 port 契約測試（大廳直屏任務鏈，PROG-2-12482）
 *
 * 驗證：LocalMissionPort 原樣轉給本機任務服務；RemoteMissionPortStub 只回與本機相同的結果形狀、不做真遠端。
 * 不測任務玩法規則（由 mission 系列測試負責）。
 */
import { assert, TestSuite } from './TestRunner';
import { LocalMissionPort, RemoteMissionPortStub } from '../assets/scripts/core/shared-base/MissionPort';
import type { IMissionService } from '../assets/scripts/core/mission/service/IMissionService';

function fakeService(): { service: IMissionService; calls: string[] } {
    const calls: string[] = [];
    const service = {
        getBoard: () => { calls.push('getBoard'); return { ok: true, value: { revision: 3, season: 1, missions: [] }, revision: 3, ledger: [], events: [] }; },
        getDetail: (id: string) => { calls.push(`getDetail:${id}`); return { ok: false, code: 'NO_MISSION', text: 'none' }; },
        getSnapshot: () => { calls.push('getSnapshot'); return { revision: 3 } as never; },
        loadSnapshot: () => { calls.push('loadSnapshot'); },
        onChanged: () => { calls.push('onChanged'); return () => { calls.push('unsub'); }; },
    };
    return { service: service as unknown as IMissionService, calls };
}

export function createMissionPortSuite(): TestSuite {
    const suite = new TestSuite('MissionPort');

    suite.test('LocalMissionPort：讀取與快照都原樣轉給本機服務', () => {
        const { service, calls } = fakeService();
        const port = new LocalMissionPort(service);
        const board = port.getBoard();
        assert.isTrue(board.ok);
        assert.equals(3, board.ok ? board.value.revision : -1);
        port.getDetail('m1');
        assert.equals(3, port.getSnapshot()?.revision ?? -1);
        port.loadSnapshot({ revision: 3 } as never);
        const unsub = port.onChanged(() => undefined);
        unsub();
        assert.equals('getBoard|getDetail:m1|getSnapshot|loadSnapshot|onChanged|unsub', calls.join('|'));
    });

    suite.test('RemoteMissionPortStub：回與本機相同形狀的失敗結果，不丟例外', () => {
        const port = new RemoteMissionPortStub();
        const board = port.getBoard();
        assert.isFalse(board.ok);
        assert.equals('NO_EXECUTOR', board.ok ? '' : board.code);
        assert.isFalse(port.getDetail('m1').ok);
        assert.equals(null, port.getSnapshot());
        port.loadSnapshot({} as never);
        const unsub = port.onChanged(() => undefined);
        unsub();
    });

    return suite;
}
