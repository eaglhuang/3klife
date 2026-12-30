/**
 * DuelSfx — 單挑音效表、鎖定原因鍵、戰報四語鍵（PROG-2-11123）
 */
import * as fs from 'fs';
import * as path from 'path';
import { BATTLE_AUDIO_CUE } from '../assets/scripts/battle/shared/BattleAudio';
import { DUEL_SFX_KINDS, duelHitSfxKind, parseBattleEventSfxConfig, parseDuelSfxConfig } from '../assets/scripts/battle/shared/BattleEventSfx';
import { duelLockLabelKey } from '../assets/scripts/battle/shared/AutoEndTurnHint';
import { EVENT_NAMES } from '../assets/scripts/core/config/Constants';
import { duelEscapeFailedLine } from '../assets/scripts/core/systems/NumericalScriptLines';
import { assert, TestSuite } from './TestRunner';

const RES = path.join(__dirname, '..', 'assets', 'resources');
const readJson = (...parts: string[]): any => JSON.parse(fs.readFileSync(path.join(RES, ...parts), 'utf-8'));

export function createDuelSfxSuite(): TestSuite {
    const suite = new TestSuite('DuelSfx (單挑音效與戰報四語 PROG-2-11123)');

    suite.test('音效表列齊開打、交鋒三類與勝負，cue 都是既有的', () => {
        const raw = readJson('data', 'battle-event-sfx.json');
        const duel = parseDuelSfxConfig(raw);
        for (const kind of DUEL_SFX_KINDS) assert.isDefined(duel[kind], kind);
        assert.equals(BATTLE_AUDIO_CUE.generalDuelStart, parseBattleEventSfxConfig(raw)[EVENT_NAMES.GeneralDuelAccepted].cue);
        assert.equals(0, Object.keys(parseDuelSfxConfig(null)).length);
    });

    suite.test('閃避優先於暴擊', () => {
        assert.equals('dodge', duelHitSfxKind({ dodged: true, crit: true }));
        assert.equals('crit', duelHitSfxKind({ crit: true }));
        assert.equals('hit', duelHitSfxKind({}));
    });

    suite.test('鎖定原因各有按鈕文字鍵；暫時鎖定沿用「鎖定」', () => {
        assert.equals('battle.hud.duel_front_full', duelLockLabelKey('front-blocked'));
        assert.equals('battle.hud.duel_general_dead', duelLockLabelKey('general-dead'));
        assert.equals('battle.hud.duel_deployed', duelLockLabelKey('already-deployed'));
        assert.equals(undefined, duelLockLabelKey('battle-locked'));
    });

    suite.test('戰報沒給翻譯時維持原繁中；單挑新鍵四語齊且不出現 AI／系統', () => {
        assert.equals('e敗逃不及，被p生擒', duelEscapeFailedLine('e', 'p'));
        const zh = readJson('i18n', 'zh-TW.json');
        const keys = Object.keys(zh).filter(k => /^battle\.(duel\.(name|verdict|log|toast)\.|hud\.duel_)/.test(k));
        assert.isTrue(keys.length >= 38, `keys=${keys.length}`);
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const table = readJson('i18n', `${lang}.json`);
            for (const key of keys) {
                assert.isTrue(typeof table[key] === 'string' && table[key].length > 0, `${lang} ${key}`);
                assert.isTrue(!/\bAI\b|系統|系统|システム/.test(table[key]), `${lang} ${key}`);
            }
        }
    });

    return suite;
}
