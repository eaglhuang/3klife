/**
 * CityUpgradeFailureHint — 大廳劇情卡「升級」失敗時要跳一句原因（不再靜默 return）
 *
 * 鎖住：可操作或資源不足的失敗（經驗、產業值、未選大城類型、不是玩家的城）會經 announce 跳字；
 * 功能未開（flag_off）、已是都城（max_tier）與成功都不跳；接線：LobbyScene 的 _upgradeStoryCity 呼叫同一個 helper。
 */
import * as fs from 'fs';
import * as path from 'path';
import type { CityUpgradeResult } from '../assets/scripts/core/systems/CityContract';
import { announceCityUpgradeFailure, cityUpgradeFailHint } from '../assets/scripts/ui/scenes/lobby/LobbyCityUpgradeHint';
import { assert, TestSuite } from './TestRunner';

/** 測試用翻譯：照 zhTW 套 {0}{1}… */
const tr = (_key: string, zhTW: string, ...args: string[]): string => zhTW.replace(/\{(\d+)\}/g, (_m, i: string) => args[Number(i)] ?? '');

const failOf = (code: string): CityUpgradeResult => ({ ok: false, success: false, code: code as never, reason: '（規則原因）' });

export function createCityUpgradeFailureHintSuite(): TestSuite {
    const suite = new TestSuite('CityUpgradeFailureHint (大廳升級失敗要說原因)');

    suite.test('經驗不足、產業值不足、未選大城類型、不是玩家的城：各跳一句', () => {
        for (const code of ['exp', 'item', 'large_type_not_chosen', 'not_player_city']) {
            const said: string[] = [];
            const shown = announceCityUpgradeFailure(failOf(code), (m) => said.push(m), tr);
            assert.isTrue(shown);
            assert.equals(1, said.length);
            assert.isTrue(said[0].length > 0);
            assert.isFalse(said[0].includes('失敗'));
        }
    });

    suite.test('經驗不足與產業值不足的文字不同（玩家能分辨要補哪一項）', () => {
        const exp = cityUpgradeFailHint(failOf('exp'));
        const item = cityUpgradeFailHint(failOf('item'));
        assert.isTrue(exp !== null && item !== null);
        assert.isTrue(exp!.key !== item!.key);
    });

    suite.test('功能未開（flag_off）與已是都城（max_tier）不跳；成功不跳', () => {
        for (const code of ['flag_off', 'max_tier']) {
            const said: string[] = [];
            assert.isFalse(announceCityUpgradeFailure(failOf(code), (m) => said.push(m), tr));
            assert.equals(0, said.length);
        }
        const said: string[] = [];
        const ok: CityUpgradeResult = { ok: true, success: true, scale: 'large' as never, largeType: null };
        assert.isFalse(announceCityUpgradeFailure(ok, (m) => said.push(m), tr));
        assert.equals(0, said.length);
    });

    suite.test('沒有 code 的失敗不跳（不猜原因）', () => {
        const said: string[] = [];
        const bare = { ok: false, success: false, reason: '未知' } as CityUpgradeResult;
        assert.isFalse(announceCityUpgradeFailure(bare, (m) => said.push(m), tr));
        assert.equals(0, said.length);
    });

    suite.test('新文字的鍵都帶 _r45 後綴（申請檔用）', () => {
        for (const code of ['exp', 'item', 'large_type_not_chosen', 'not_player_city']) {
            const hint = cityUpgradeFailHint(failOf(code));
            assert.isTrue(hint !== null);
            assert.isTrue(hint!.key.endsWith('_r45'));
        }
    });

    suite.test('接線：LobbyScene 的 _upgradeStoryCity 失敗時呼叫 announceCityUpgradeFailure（不再只 return）', () => {
        const src = fs.readFileSync(path.resolve(__dirname, '../assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        const start = src.indexOf('private async _upgradeStoryCity');
        assert.isTrue(start >= 0);
        const body = src.slice(start, src.indexOf('\n    }', start));
        assert.isTrue(body.includes('announceCityUpgradeFailure'));
        assert.isTrue(src.includes("from './lobby/LobbyCityUpgradeHint'"));
    });

    return suite;
}
