/**
 * AcademySaveGrowthCap — 學府存檔無限增長欄位封頂測試（chronicles、outingBondWriteKeys）。
 * 舊存檔超量讀進來要能裁切；重要紀錄保留；待寫的冪等鍵不被修剪。
 */
import { assert, TestSuite } from './TestRunner';
import {
    GameAcademySaveStore,
    normalizeAcademyRecord,
    type AcademyRecordPort,
    type PersistedAcademyRecord,
} from '../assets/scripts/core/services/GameAcademySaveStore';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import type { GameTimeState } from '../assets/scripts/core/systems/GameClock';
import caps from '../assets/resources/data/academy-save-caps.json';

const TIME = { currentYear: 1, currentSeason: 0, totalSeasonsElapsed: 0, currentMode: 'NORMAL' } as unknown as GameTimeState;

function makePort(): AcademyRecordPort & { record: PersistedAcademyRecord | null } {
    const port = {
        record: null as PersistedAcademyRecord | null,
        getAcademyRecord(): PersistedAcademyRecord | null { return port.record; },
        setAcademyRecord(record: PersistedAcademyRecord | null): void { port.record = record; },
        gameTime: TIME,
    };
    return port as AcademyRecordPort & { record: PersistedAcademyRecord | null };
}

function fresh(): AcademyStateSnapshot {
    return createAcademySnapshot({
        worldSeed: 'w-cap', clanUuid: 'clan-local', childId: 'child-a', academyId: AcademyId.YINGCHUAN, admissionTurn: 0,
        initialStats: { str: 30, lea: 30, int: 30, pol: 30, cha: 30 },
    }, YINGCHUAN_GIMMICK);
}

function chron(turn: number, kind: string) {
    return { turn, kind, title: `t${turn}`, description: `d${turn}`, highlightScore: 1 };
}

function bloated(extra: number): Record<string, unknown> {
    const snap = fresh() as unknown as Record<string, unknown>;
    const list: unknown[] = [chron(0, 'LINEAGE_BURST'), chron(1, 'GRADUATION')];
    for (let i = 0; i < caps.chroniclesMax + extra; i++) list.push(chron(i + 2, 'SCHOOL_EVENT'));
    snap.chronicles = list;
    return snap;
}

export function createAcademySaveGrowthCapSuite(): TestSuite {
    const suite = new TestSuite('AcademySaveGrowthCap');

    suite.test('舊存檔 chronicles 超量：讀檔裁到上限，最舊一般紀錄先剔，重要紀錄保留', () => {
        const rec = { committed: bloated(50), before: null, action: null, acknowledged: true, frozenGameTime: TIME };
        const back = normalizeAcademyRecord(rec, TIME)!;
        const list = back.committed.chronicles;
        assert.equals(caps.chroniclesMax, list.length, '裁到上限');
        assert.equals('LINEAGE_BURST', list[0].kind, '最舊但重要的傳承保留');
        assert.equals('GRADUATION', list[1].kind, '結業保留');
        assert.equals(2 + 52, list[2].turn, '一般紀錄從最舊剔除：超量 52 筆都從一般紀錄剔');
        assert.equals(caps.chroniclesMax + 51, list[list.length - 1].turn, '最新保留');
    });

    suite.test('TRAIN_FAILED 受保護：超量裁切後仍留著，flawlessYear 不會誤判', () => {
        const snap = fresh();
        const list: unknown[] = [chron(1, 'TRAIN_FAILED')];
        for (let i = 0; i < caps.chroniclesMax + 20; i++) list.push(chron(2 + i, 'SCHOOL_EVENT'));
        snap.chronicles = list as never;
        const back = normalizeAcademyRecord({ committed: snap, before: null, action: null, acknowledged: true, frozenGameTime: TIME }, TIME)!;
        assert.equals(caps.chroniclesMax, back.committed.chronicles.length);
        assert.equals('TRAIN_FAILED', back.committed.chronicles[0].kind, '最舊的失敗紀錄保留');
    });

    suite.test('chronicles 未超量不動', () => {
        const snap = fresh();
        snap.chronicles = [chron(1, 'SCHOOL_EVENT'), chron(2, 'GRADUATION')] as never;
        const back = normalizeAcademyRecord({ committed: snap, before: null, action: null, acknowledged: true, frozenGameTime: TIME }, TIME)!;
        assert.equals(2, back.committed.chronicles.length, '兩筆不變');
    });

    suite.test('舊存檔沒有 kind：靠中文標題推回重要類別仍保留', () => {
        const snap = bloated(10) as unknown as { chronicles: Array<Record<string, unknown>> };
        delete snap.chronicles[1].kind;
        snap.chronicles[1].title = '大考結業';
        const back = normalizeAcademyRecord({ committed: snap, before: null, action: null, acknowledged: true, frozenGameTime: TIME }, TIME)!;
        assert.equals('大考結業', back.committed.chronicles[1].title, '舊制結業標題保留');
    });

    suite.test('寫檔也封頂', () => {
        const port = makePort();
        new GameAcademySaveStore(port).write({ committed: bloated(30) as unknown as AcademyStateSnapshot, before: null, action: null, acknowledged: true });
        assert.equals(caps.chroniclesMax, port.record!.committed.chronicles.length, '寫入後裁到上限');
    });

    suite.test('outingBondWriteKeys 超量：只留最近上限筆，待寫鍵一定保留', () => {
        const snap = fresh() as unknown as Record<string, unknown>;
        const total = caps.outingBondWriteKeysMax + 40;
        snap.outingBondWriteKeys = Array.from({ length: total }, (_, i) => `k${i}`);
        snap.outingBondFavorWrites = [{ generalId: 'g1', giftValue: 1 }, { generalId: 'g2', giftValue: 1 }];
        const back = normalizeAcademyRecord({ committed: snap, before: null, action: null, acknowledged: true, frozenGameTime: TIME }, TIME)!;
        const keys = back.committed.outingBondWriteKeys!;
        assert.equals(caps.outingBondWriteKeysMax, keys.length, '修剪到上限');
        assert.equals(`k${total - 1}`, keys[keys.length - 1], '尾端待寫鍵還在');
        assert.equals(`k${total - caps.outingBondWriteKeysMax}`, keys[0], '最舊的已套用鍵被剪');
    });

    suite.test('待寫鍵比上限多時不剪待寫鍵', () => {
        const snap = fresh() as unknown as Record<string, unknown>;
        const n = caps.outingBondWriteKeysMax + 5;
        snap.outingBondWriteKeys = Array.from({ length: n + 10 }, (_, i) => `k${i}`);
        snap.outingBondFavorWrites = Array.from({ length: n }, () => ({ generalId: 'g', giftValue: 1 }));
        const back = normalizeAcademyRecord({ committed: snap, before: null, action: null, acknowledged: true, frozenGameTime: TIME }, TIME)!;
        assert.equals(n, back.committed.outingBondWriteKeys!.length, '待寫鍵全留');
    });

    return suite;
}
