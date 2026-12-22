/**
 * BuffExpireFeedback.test.ts — 狀態到期與淨化的頭頂回饋（PROG-2-10755，審計 1205）
 *
 * 到期（tickBuff）與淨化（removeBuff）原本沒有任何事件；這裡驗證：
 *   1. BuffSystem 的結算不變，只多回傳到期分組、removeBuff 回報是否真的移除。
 *   2. 頭頂字文字（合併、i18n key）正確。
 *   3. UI 橋接在 CLI 環境的接線測試未收錄（同檔 StatusEffectFloat 的橋接測試本來就在 CLI 失敗），實機由小豆驗。
 *   4. 四語系都有三個新 key。
 */
import * as fs from 'fs';
import * as path from 'path';
import { BuffSystem } from '../assets/scripts/core/systems/BuffSystem';
import { joinStatusLabels, statusEndFloatText, STATUS_END_I18N_KEY } from '../assets/scripts/battle/shared/StatusEndFeedback';
import { statusEffectFloatText } from '../assets/scripts/battle/shared/StatusEffectLabel';
import { StatusEffect } from '../assets/scripts/shared/CommonEnums';
import { TestSuite, assert } from './TestRunner';

export function createBuffExpireFeedbackSuite(): TestSuite {
    const suite = new TestSuite('BuffExpireFeedback (狀態到期與淨化回饋 PROG-2-10755)');

    suite.test('tickBuff：回傳本回合到期的分組，未到期不出現，結算與舊版相同', () => {
        const sys = new BuffSystem();
        sys.applyBuff('u1', StatusEffect.Stun, 1);
        sys.applyBuff('u1', StatusEffect.Slow, 1);
        sys.applyBuff('u1', StatusEffect.Weak, 3);
        sys.applyBuff('u2', StatusEffect.Haste, 2);
        const groups = sys.tickBuff();
        const u1 = groups.find((g) => g.unitId === 'u1');
        assert.isTrue(!!u1);
        assert.equals(2, u1!.effects.length, '同單位兩個狀態同時到期合成一組');
        assert.isTrue(u1!.effects.includes(StatusEffect.Stun) && u1!.effects.includes(StatusEffect.Slow));
        assert.equals(undefined, groups.find((g) => g.unitId === 'u2'), 'u2 還剩 1 回合，不應到期');
        assert.equals(1, sys.getBuffs('u1').length, '未到期的虛弱仍在');
        assert.equals(1, sys.getBuffs('u2').length);
    });

    suite.test('tickBuff：沒有任何狀態回傳空陣列', () => {
        const sys = new BuffSystem();
        assert.equals(0, sys.tickBuff().length);
    });

    suite.test('removeBuff：有該狀態回 true 並移除；沒有回 false 且不動作', () => {
        const sys = new BuffSystem();
        sys.applyBuff('u1', StatusEffect.Stun, 2);
        assert.isTrue(sys.removeBuff('u1', StatusEffect.Stun));
        assert.isFalse(sys.hasBuff('u1', StatusEffect.Stun));
        assert.isFalse(sys.removeBuff('u1', StatusEffect.Stun));
        assert.isFalse(sys.removeBuff('nobody', StatusEffect.Stun));
    });

    suite.test('頭頂字：合併多狀態為一段；未知狀態不產生字', () => {
        assert.equals('暈眩、緩速', joinStatusLabels([statusEffectFloatText(StatusEffect.Stun), statusEffectFloatText(StatusEffect.Slow)]));
        assert.equals('', joinStatusLabels([statusEffectFloatText('unknown')]));
        assert.equals('', statusEndFloatText('', 'expired', (k) => k));
    });

    suite.test('譯文缺漏時 fallback 中文已代入 {0}，不會飄出「{0}解除」', () => {
        const fallbackOnly = (_k: string, zh: string) => zh;
        assert.equals('暈眩解除', statusEndFloatText('暈眩', 'expired', fallbackOnly));
        assert.equals('驅散緩速', statusEndFloatText('緩速', 'dispel', fallbackOnly));
        assert.equals('淨化虛弱', statusEndFloatText('虛弱', 'cleanse', fallbackOnly));
    });

    suite.test('頭頂字：三種解除各自走自己的 i18n key，參數為合併後的狀態名', () => {
        const calls: Array<{ key: string; args: string[] }> = [];
        const t = (key: string, ...args: string[]) => { calls.push({ key, args }); return key; };
        statusEndFloatText('暈眩', 'expired', t);
        statusEndFloatText('緩速', 'dispel', t);
        statusEndFloatText('虛弱', 'cleanse', t);
        assert.equals('ui.battle.status_end.float', calls[0].key);
        assert.equals('ui.battle.status_dispel.float', calls[1].key);
        assert.equals('ui.battle.status_cleanse.float', calls[2].key);
        assert.equals('暈眩', calls[0].args[1]);
        assert.equals(3, Object.keys(STATUS_END_I18N_KEY).length);
    });

    suite.test('i18n：四語系都有三個新 key', () => {
        const dir = path.join(__dirname, '..', 'assets', 'resources', 'i18n');
        const keys = ['ui.battle.status_end.float', 'ui.battle.status_dispel.float', 'ui.battle.status_cleanse.float'];
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const data = JSON.parse(fs.readFileSync(path.join(dir, `${lang}.json`), 'utf-8'));
            for (const key of keys) assert.isTrue(typeof data[key] === 'string' && data[key].includes('{0}'), `${lang} ${key}`);
        }
    });

    return suite;
}
