/** 籠統錯誤與內部代碼：能用現成文字講原因的就講原因，不把例外字串／代碼丟給玩家 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { academyFlowBugRig } from './AcademyFlowBugRig';
import { AcademyActionError } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { playerErrorText } from '../assets/scripts/ui/core/PlayerErrorText';

type FailText = (err: unknown, key: 'sess.err.action' | 'enroll.err.failed') => string;

export function createPlayerErrorTextSuite(): TestSuite {
    const suite = new TestSuite('PlayerErrorText（錯誤訊息給玩家看的部分）');
    suite.test('白話原因照原句；代碼、英文鍵名、標籤不露出', () => {
        assert.equals('張飛 已故，不能退役', playerErrorText(new Error('張飛 已故，不能退役'), 'X'));
        assert.equals('限定池目前未開放。', playerErrorText(new Error('[LocalGachaService] 限定池目前未開放。'), 'X'));
        assert.equals('黃金不足，還差 500', playerErrorText(new Error('黃金不足，還差 500'), 'X'));
        for (const raw of ['child-3 不能進入培育：child-dead', '名冊中找不到 gen_001', 'E330 x 已被 dispatch 占用', "Cannot read properties of undefined", '[A] limited 召喚紀錄寫入失敗。']) {
            assert.equals('X', playerErrorText(new Error(raw), 'X'), raw);
        }
    });
    const failTextOf = async (): Promise<FailText> => {
        const h = await academyFlowBugRig();
        const c = h.ctrl as unknown as { _failText: FailText };
        return (err, key) => c._failText.call(h.ctrl, err, key);
    };
    suite.test('學府：打斷點未處理、內部代號、占用（修業中）', async () => {
        const fail = await failTextOf();
        const blocked = fail(new AcademyActionError('須先完成學府專屬互動 EVENT'), 'sess.err.action');
        assert.equals(blocked, fail(new AcademyActionError('尚有待處理的打斷點 TERM_EXAM'), 'sess.err.action'));
        const coded = fail(new AcademyActionError('校內事件 school_evt_01 不存在'), 'sess.err.action');
        assert.equals(-1, coded.indexOf('school_evt'), coded);
        const busy = fail(new Error('E330 x 已被 dispatch（j1）占用'), 'sess.err.action');
        assert.isTrue(busy.indexOf('忙別的事') >= 0 || busy.indexOf('occupied') >= 0, busy);
    });
    suite.test('學府入學被擋：講培育畫面同一句原因，不顯示 child-captive', async () => {
        const h = await academyFlowBugRig();
        const c = h.ctrl as unknown as { _deps: { nurtureBlockReasons(id: string): string[] }; _notice: string };
        c._deps.nurtureBlockReasons = () => ['child-captive'];
        assert.isFalse(await h.ctrl.enroll());
        assert.isTrue(c._notice.indexOf('被敵國關押中') >= 0, c._notice);
        assert.equals(-1, c._notice.indexOf('child-captive'), c._notice);
    });
    suite.test('大廳各入口的提示不直接吐 error.message', () => {
        const src = readFileSync(join(__dirname, '../assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        assert.equals(0, (src.match(/error instanceof Error \? error\.message : '/g) ?? []).length);
    });
    return suite;
}
