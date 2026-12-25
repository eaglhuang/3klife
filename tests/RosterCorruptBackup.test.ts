/**
 * RosterCorruptBackup.test.ts - 名冊快取解析失敗：原始字串要先另存，之後才可覆寫。
 */
import { sys } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { PlayerRosterService, setRosterKeyPrefix } from '../assets/scripts/core/services/PlayerRosterService';

const KEY = 'ucuf.player-roster';
const COPY = 'ucuf.player-roster.corrupt';
const BAD = '[{"id":"G001"';

/** 放一份壞快取並丟掉記憶體快取 */
function corrupt(raw: string): void {
    sys.localStorage.removeItem(COPY);
    sys.localStorage.setItem(KEY, raw);
    setRosterKeyPrefix('');
}

export function createRosterCorruptBackupSuite(): TestSuite {
    const suite = new TestSuite('RosterCorruptBackup');
    const clean = (): void => { sys.localStorage.removeItem(COPY); sys.localStorage.removeItem(KEY); setRosterKeyPrefix(''); };

    suite.test('unparsable text is copied before the roster is used as empty', () => {
        corrupt(BAD);
        assert.equals(0, PlayerRosterService.getCount());
        assert.equals(BAD, sys.localStorage.getItem(COPY));
        clean();
    });

    suite.test('valid JSON that is not a list is copied too', () => {
        corrupt('{"a":1}');
        assert.equals(0, PlayerRosterService.getCount());
        assert.equals('{"a":1}', sys.localStorage.getItem(COPY));
        clean();
    });

    suite.test('replaceAll and clear without an earlier read still copy first', () => {
        for (const job of [() => PlayerRosterService.replaceAll([]), () => PlayerRosterService.clear()]) {
            corrupt(BAD);
            job();
            assert.equals(BAD, sys.localStorage.getItem(COPY));
            assert.equals('[]', sys.localStorage.getItem(KEY));
        }
        clean();
    });

    suite.test('when the copy cannot be written the original is not overwritten', () => {
        corrupt(BAD);
        const original = sys.localStorage.setItem;
        sys.localStorage.setItem = function (this: typeof sys.localStorage, key: string, value: string): void {
            if (key === COPY) throw new Error('quota');
            original.call(this, key, value);
        };
        try {
            PlayerRosterService.replaceAll([]);
            assert.equals(BAD, sys.localStorage.getItem(KEY));
        } finally {
            sys.localStorage.setItem = original;
        }
        PlayerRosterService.replaceAll([]);
        assert.equals(BAD, sys.localStorage.getItem(COPY));
        assert.equals('[]', sys.localStorage.getItem(KEY));
        clean();
    });

    return suite;
}
