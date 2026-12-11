/**
 * BattleLogEventText — 戰鬥日誌「事件→文字」純邏輯測試（PROG-2-11800）
 *
 * 鎖住：
 *  1. 戰鬥結束各結果值 → 正確的 i18n 鍵與預設繁中。
 *  2. 格子寫法傳給翻譯函式的鍵與參數（lane 從 0 起算，顯示時 +1），佔位符替換正確。
 *  3. 傷害來源：精確代號與前綴代號各自對應正確的鍵；不認得的代號回傳空字串。
 *  4. identityTranslate 的佔位符替換，含缺參數時的行為。
 *  5. battle.log.cell 四語系存在，且佔位符數與 zh-TW 一致。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    battleCellLabel,
    battleDamageSourceLabel,
    battleEndLogLine,
    identityTranslate,
    type BattleLabelTranslate,
} from '../assets/scripts/battle/shared/BattleDamageSourceLabel';

interface Call {
    key: string;
    zh: string;
    args: (string | number)[];
}

/** 記錄每次呼叫的鍵與參數，回傳 [key] 方便斷言 */
function recorder(): { tr: BattleLabelTranslate; calls: Call[] } {
    const calls: Call[] = [];
    const tr: BattleLabelTranslate = (key, zh, ...args) => {
        calls.push({ key, zh, args });
        return `[${key}]`;
    };
    return { tr, calls };
}

const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'];
const readLocale = (lang: string): Record<string, string> =>
    JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets/resources/i18n', `${lang}.json`), 'utf8'));
const placeholders = (text: string): string => (text.match(/\{\d+\}/g) ?? []).sort().join(',');

export function createBattleLogEventTextSuite(): TestSuite {
    const suite = new TestSuite('BattleLogEventText（戰鬥日誌事件→文字，PROG-2-11800）');

    suite.test('戰鬥結束四種結果各自對應正確的鍵與預設繁中，且不帶額外參數', () => {
        const cases: Array<[string | null | undefined, string, string]> = [
            ['player-win', 'battle.log.end.player_win', '戰鬥結束：我方獲勝'],
            ['enemy-win', 'battle.log.end.enemy_win', '戰鬥結束：敵方獲勝'],
            ['draw', 'battle.log.end.draw', '戰鬥結束：平手'],
            [undefined, 'battle.log.end.plain', '戰鬥結束'],
        ];
        for (const [result, key, zh] of cases) {
            const { tr, calls } = recorder();
            assert.equals(`[${key}]`, battleEndLogLine(result, tr));
            assert.equals(1, calls.length, `${String(result)} 應只呼叫一次翻譯`);
            assert.equals(key, calls[0].key);
            assert.equals(zh, calls[0].zh);
            assert.equals(0, calls[0].args.length, `${String(result)} 不應帶參數`);
        }
        // 未知代號與 null 都落到 plain 鍵
        const unknown = recorder();
        battleEndLogLine('some-new-code', unknown.tr);
        assert.equals('battle.log.end.plain', unknown.calls[0].key);
        const nullish = recorder();
        battleEndLogLine(null, nullish.tr);
        assert.equals('battle.log.end.plain', nullish.calls[0].key);
    });

    suite.test('格子寫法把 lane 加 1、depth 原樣傳給翻譯，佔位符替換正確', () => {
        const { tr, calls } = recorder();
        assert.equals('[battle.log.cell]', battleCellLabel(0, 2, tr));
        assert.equals('battle.log.cell', calls[0].key);
        assert.equals('第 {0} 路第 {1} 格', calls[0].zh);
        assert.equals(1, calls[0].args[0]);
        assert.equals(2, calls[0].args[1]);

        assert.equals('第 5 路第 0 格', battleCellLabel(4, 0));
        assert.equals('第 1 路第 10 格', battleCellLabel(0, 10));
        assert.equals('第 3 路第 1 格', battleCellLabel(2, 1));
    });

    suite.test('傷害來源精確代號各自對應正確的鍵，且回傳翻譯結果', () => {
        const exact: Array<[string, string]> = [
            ['night-raid-opening-strike', 'battle.damage_source.night_raid'],
            ['troop-counter', 'battle.damage_source.troop_counter'],
            ['tally-splash', 'battle.damage_source.tally_splash'],
            ['tally-guard', 'battle.damage_source.tally_guard'],
            ['kin-rescue', 'battle.damage_source.kin_rescue'],
            ['naval-combined-attack', 'battle.damage_source.naval_combined'],
            ['kin-combo-attack', 'battle.damage_source.kin_combo'],
            ['mass-debuff-dot', 'battle.damage_source.mass_debuff_dot'],
            ['poison', 'battle.status.poison'],
            ['burn', 'battle.status.burn'],
            ['hazard-fire', 'battle.damage_source.hazard_fire'],
            ['hazard-rock', 'battle.damage_source.hazard_rock'],
            ['river-current', 'battle.damage_source.river_current'],
        ];
        for (const [source, key] of exact) {
            const { tr, calls } = recorder();
            assert.equals(`[${key}]`, battleDamageSourceLabel(source, tr), `${source} 結果錯`);
            assert.equals(key, calls[0].key, `${source} 鍵錯`);
            assert.isTrue(calls[0].zh.length > 0, `${source} 缺預設繁中`);
        }
    });

    suite.test('傷害來源前綴代號對應正確的鍵；前綴後面的編號不傳給翻譯', () => {
        const prefixed: Array<[string, string]> = [
            ['river-current:7', 'battle.damage_source.river_current'],
            ['linked-share:skill-01', 'battle.damage_source.linked_share'],
            ['counter:troop-counter', 'battle.damage_source.counter'],
        ];
        for (const [source, key] of prefixed) {
            const { tr, calls } = recorder();
            assert.equals(`[${key}]`, battleDamageSourceLabel(source, tr), `${source} 結果錯`);
            assert.equals(key, calls[0].key);
            assert.equals(0, calls[0].args.length, `${source} 不應把編號當參數`);
        }
    });

    suite.test('不認得、空白或沒有來源的代號回傳空字串，且不呼叫翻譯', () => {
        for (const source of ['', null, undefined, 'counter', 'linked-share', 'unknown-source', 'troop-counter-x']) {
            const { tr, calls } = recorder();
            assert.equals('', battleDamageSourceLabel(source, tr), `${String(source)} 應為空字串`);
            assert.equals(0, calls.length, `${String(source)} 不應呼叫翻譯`);
        }
    });

    suite.test('identityTranslate 代入 {0}{1} 佔位符；缺少的參數代入空字串', () => {
        assert.equals('第 1 路第 2 格', identityTranslate('k', '第 {0} 路第 {1} 格', 1, 2));
        assert.equals('a1b', identityTranslate('k', 'a{0}b{1}', 1));
        assert.equals('no placeholders', identityTranslate('k', 'no placeholders', 9));
        assert.equals('x', identityTranslate('k', '{0}', 'x'));
    });

    suite.test('battle.log.cell 四語系都有譯文，且佔位符與 zh-TW 一致', () => {
        const base = readLocale('zh-TW')['battle.log.cell'];
        assert.isTrue(typeof base === 'string' && base.length > 0, 'zh-TW 缺 battle.log.cell');
        for (const lang of LANGS) {
            const text = readLocale(lang)['battle.log.cell'];
            assert.isTrue(typeof text === 'string' && text.length > 0, `${lang} 缺 battle.log.cell`);
            assert.equals(placeholders(base), placeholders(text), `${lang} battle.log.cell 佔位符不一致`);
        }
    });

    return suite;
}
