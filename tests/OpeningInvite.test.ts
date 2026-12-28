/**
 * OpeningInvite.test.ts — 開場版豆腐（TofuPlay openingVersion）（PROG-2-12792）
 * 驗收：預設版壓過頭仍失敗；開場版壓過頭不失敗且出台詞；開場版時間到為成功；結果形狀與預設相同（獎勵直通）。
 */
import { TestSuite, assert } from './TestRunner';
import { makeRng } from '../assets/scripts/core/life/LifeSeedRng';
import { TofuInstance, TOFU_GREEN, TOFU_OPENING_LINE_KEY } from '../assets/scripts/core/life/skillplay/games/TofuPlay';
import type { PartState, PlayResult, SkillPlayInstance } from '../assets/scripts/core/life/skillplay/SkillPlayTypes';
import { withPlayFallback } from '../assets/scripts/core/life/skillplay/SkillPlayZhFallback';

const DT = 0.02;

function part(inst: SkillPlayInstance, id: string): PartState {
    return inst.view().parts.find((p) => p.id === id)!;
}
/** 逐格推進：每格先讓 bot 操作一次再 tick；到達上限秒數仍未結束就回傳 null */
function run(inst: SkillPlayInstance, bot: (i: SkillPlayInstance) => void, dt = DT, maxSec = 40): PlayResult | null {
    for (let t = 0; t < maxSec && !inst.finished(); t += dt) { bot(inst); inst.tick(dt); }
    return inst.result();
}
/** 一直按住壓板，直到出現台詞或結束 */
function holdUntilLine(inst: SkillPlayInstance): boolean {
    let seen = false;
    for (let k = 0; k < 2000 && !seen && !inst.finished(); k++) {
        inst.press('press', true);
        inst.tick(DT);
        seen = inst.view().statusKey === TOFU_OPENING_LINE_KEY;
    }
    return seen;
}
/** 與既有豆腐測試相同的腳本玩家：水量到綠區就成型 */
const tofuBot = (i: SkillPlayInstance): void => {
    const w = part(i, 'water').value!;
    if (w >= TOFU_GREEN[0] && w <= TOFU_GREEN[1]) i.press('set', true);
    else i.press('press', w < TOFU_GREEN[0]);
};

export function createOpeningInviteSuite(): TestSuite {
    const suite = new TestSuite('OpeningInvite 開場版豆腐 (PROG-2-12792)');

    suite.test('預設版：壓過頭仍是崩碎失敗（不受開場版影響）', () => {
        const inst = new TofuInstance(makeRng('op-a'));
        holdUntilLine(inst);
        assert.isTrue(inst.finished(), '預設版壓過頭會結束');
        assert.equals('fail', inst.result()!.outcome, '預設版壓過頭為失敗');
        assert.equals('crushed', inst.result()!.endedBy, '預設版壓過頭為崩碎');
    });

    suite.test('開場版：壓過頭不失敗、出現台詞並回填，遊戲繼續', () => {
        const inst = new TofuInstance(makeRng('op-b'), true);
        assert.isTrue(holdUntilLine(inst), '壓過頭時出現台詞');
        assert.isFalse(inst.finished(), '壓過頭不結束');
        assert.isTrue(part(inst, 'water').value! < TOFU_GREEN[1], '水量已回填');
    });

    suite.test('開場版：時間到一律成功（timeout 結果為 success）', () => {
        const res = run(new TofuInstance(makeRng('op-c'), true), () => undefined);
        assert.equals('success', res!.outcome, '開場版時間到為成功');
        assert.equals('timeout', res!.endedBy, '結束原因仍是 timeout');
    });

    suite.test('開場版：結果形狀與預設相同，成型獎勵直通不變', () => {
        const dflt = run(new TofuInstance(makeRng('op-d')), tofuBot)!;
        const open = run(new TofuInstance(makeRng('op-d'), true), tofuBot)!;
        assert.equals(JSON.stringify(Object.keys(dflt).sort()), JSON.stringify(Object.keys(open).sort()), '結果欄位相同');
        assert.equals(JSON.stringify(dflt), JSON.stringify(open), '同種子綠區成型結果完全相同');
        const timeoutOpen = run(new TofuInstance(makeRng('op-e'), true), () => undefined)!;
        const timeoutDflt = run(new TofuInstance(makeRng('op-e')), () => undefined)!;
        assert.equals(JSON.stringify(Object.keys(timeoutDflt).sort()), JSON.stringify(Object.keys(timeoutOpen).sort()), '逾時結果欄位相同');
    });

    suite.test('開場版台詞鍵在中文備援表有正確文字（缺漏即失敗）', () => {
        const zh = withPlayFallback((k) => k)(TOFU_OPENING_LINE_KEY);
        assert.equals('哎呀，水太多，快變成豆花了！', zh, '台詞鍵備援中文');
    });

    return suite;
}
