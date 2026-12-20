/**
 * AcademyOwnSupportDeck.test.ts — 支援卡編組自有 5 格存檔欄位（可省略）：
 * 舊存檔可開、存了重開還在、賣掉或沒有的卡自動拿掉，壞資料當成沒編。
 */
import { assert, TestSuite } from './TestRunner';
import { GameAcademySaveStore, normalizeAcademyRecord, type AcademyRecordPort, type PersistedAcademyRecord } from '../assets/scripts/core/services/GameAcademySaveStore';
import { normalizeOwnSupportDeck, pruneOwnSupportDeck, OWN_SUPPORT_DECK_SIZE } from '../assets/scripts/core/systems/nurture/AcademyOwnSupportDeck';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyId } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';

function snapshot() {
    return createAcademySnapshot({
        worldSeed: 'w', clanUuid: 'clan-local', childId: 'child-a', academyId: AcademyId.YINGCHUAN, admissionTurn: 0,
        initialStats: { str: 30, lea: 30, int: 30, pol: 30, cha: 30 },
    }, YINGCHUAN_GIMMICK);
}

function fakePort(initial: PersistedAcademyRecord | null = null): AcademyRecordPort & { current: PersistedAcademyRecord | null } {
    const port = {
        current: initial,
        getAcademyRecord() { return this.current; },
        setAcademyRecord(r: PersistedAcademyRecord | null) { this.current = r; },
        gameTime: { currentYear: 200, currentSeason: 0, totalSeasonsElapsed: 0, currentMode: 'NORMAL' } as never,
    };
    return port;
}

export function createAcademyOwnSupportDeckSuite(): TestSuite {
    const suite = new TestSuite('AcademyOwnSupportDeck (支援卡自有編組存檔欄位)');

    suite.test('舊存檔沒有此欄：normalize 後不帶欄位，照舊行為（沒有編組）', () => {
        const raw = { committed: snapshot(), before: null, action: null, acknowledged: true, frozenGameTime: { currentYear: 200, currentSeason: 0, totalSeasonsElapsed: 0, currentMode: 'NORMAL' } };
        const rec = normalizeAcademyRecord(raw, undefined);
        assert.isTrue(rec !== null);
        assert.isFalse('ownSupportDeck' in (rec as object), '舊存檔不應憑空多出欄位');
        assert.equals(normalizeOwnSupportDeck(undefined), undefined);
    });

    suite.test('壞資料當成沒編：非陣列、長度不是 5 → 整份 undefined；單格壞掉只把那格當空', () => {
        assert.equals(normalizeOwnSupportDeck('abc'), undefined);
        assert.equals(normalizeOwnSupportDeck(['a', 'b']), undefined);
        const cells = normalizeOwnSupportDeck(['mentor-a', 42, '', null, 'mentor-b']);
        assert.equals(cells?.length, OWN_SUPPORT_DECK_SIZE);
        assert.equals(cells?.map((c) => c ?? 'null').join('|'), 'mentor-a|null|null|null|mentor-b');
    });

    suite.test('存了重開還在：write 帶入自有編組後，read 讀回相同', () => {
        const port = fakePort();
        const store = new GameAcademySaveStore(port);
        store.write({ committed: snapshot(), before: null, action: null, acknowledged: true, ownSupportDeck: ['mentor-a', null, 'mentor-b', null, null] });
        const back = new GameAcademySaveStore(port).read();
        assert.equals(back?.ownSupportDeck?.map((c) => c ?? 'null').join('|'), 'mentor-a|null|mentor-b|null|null');
    });

    suite.test('引擎寫入不帶編組時沿用既有紀錄，不洗掉', () => {
        const port = fakePort();
        const store = new GameAcademySaveStore(port);
        store.write({ committed: snapshot(), before: null, action: null, acknowledged: true, ownSupportDeck: ['mentor-a', null, null, null, null] });
        store.write({ committed: snapshot(), before: null, action: null, acknowledged: true });
        assert.equals(store.read()?.ownSupportDeck?.[0], 'mentor-a');
    });

    suite.test('賣掉或沒有的卡自動拿掉：該格變 null，沒有此欄回 undefined', () => {
        const deck = ['mentor-a', 'mentor-sold', null, 'mentor-b', null];
        const owned = new Set(['mentor-a', 'mentor-b']);
        assert.equals(pruneOwnSupportDeck(deck, owned)?.map((c) => c ?? 'null').join('|'), 'mentor-a|null|null|mentor-b|null');
        assert.equals(pruneOwnSupportDeck(undefined, owned), undefined);
        assert.equals(deck[1], 'mentor-sold', '不改輸入');
    });

    return suite;
}
