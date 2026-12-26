/**
 * WorkMiniGameFx — 音效與震動事件對應測試：判定到事件、連擊附加、音效 key 都在 ui-audio.json。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert as A } from './TestRunner';
import { WORK_FX_SFX_KEY, WORK_FX_VIBRATE, workFxEvents, type WorkFxCueLike } from '../assets/scripts/core/life/work/WorkMiniGameFx';

const assert = { equals: (actual: unknown, expected: unknown) => A.equals(expected, actual), isTrue: A.isTrue };
const ROOT = path.join(__dirname, '..');

function cue(judge: WorkFxCueLike['judge'], bigSuccess = false, combo = false): WorkFxCueLike {
    return { judge, bigSuccess, comboText: combo ? { key: 'work.mini.feel.combo', arg: 2 } : null };
}

export function createWorkMiniGameFxSuite(): TestSuite {
    const suite = new TestSuite('WorkMiniGameFx（打工音效與震動事件）');

    suite.test('失誤只響 miss，不響成功', () => {
        assert.equals(JSON.stringify(workFxEvents(cue('miss'))), JSON.stringify(['miss']));
    });

    suite.test('擦邊與正中都算成功；大成功取代一般成功（不疊響）', () => {
        assert.equals(JSON.stringify(workFxEvents(cue('good'))), JSON.stringify(['success']));
        assert.equals(JSON.stringify(workFxEvents(cue('perfect'))), JSON.stringify(['success']));
        assert.equals(JSON.stringify(workFxEvents(cue('perfect', true))), JSON.stringify(['bigSuccess']));
    });

    suite.test('連擊附加在成功之後；失誤不附連擊', () => {
        assert.equals(JSON.stringify(workFxEvents(cue('perfect', false, true))), JSON.stringify(['success', 'combo']));
        assert.equals(JSON.stringify(workFxEvents(cue('miss', false, true))), JSON.stringify(['miss']));
    });

    suite.test('每個事件都有音效 key 與震動樣式', () => {
        for (const ev of ['success', 'bigSuccess', 'miss', 'combo'] as const) {
            assert.isTrue(typeof WORK_FX_SFX_KEY[ev] === 'string' && WORK_FX_SFX_KEY[ev].length > 0);
            assert.isTrue(WORK_FX_VIBRATE[ev] !== undefined);
        }
    });

    suite.test('音效 key 都登記在 ui-audio.json（沒有音檔就 clip 留空，靜默）', () => {
        const json = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/data/ui-audio.json'), 'utf8')) as { sfx: Record<string, unknown> };
        for (const key of Object.values(WORK_FX_SFX_KEY)) {
            if (!json.sfx[key]) throw new Error(`ui-audio.json 缺 key：${key}`);
        }
        assert.isTrue(true);
    });

    return suite;
}
