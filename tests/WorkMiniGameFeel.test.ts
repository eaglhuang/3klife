/**
 * WorkMiniGameFeel — 打工小遊戲手感純邏輯測試：判定映射、連擊、大成功、演出參數單調性。
 */
import { TestSuite, assert as A } from './TestRunner';
import {
    BIG_SUCCESS_EVERY, COMBO_SHOW_MIN, WORK_FEEL_PARAMS, createWorkFeelState, judgeFromPoints,
    stepWorkFeel, type WorkFeelJudge, type WorkFeelState,
} from '../assets/scripts/core/life/work/WorkMiniGameFeel';

/** 參數順序：實際值在前、期望值在後 */
const assert = { equals: (actual: unknown, expected: unknown) => A.equals(expected, actual), isTrue: A.isTrue };

/** 依序推進一串判定，回傳每一下的 cue 與最後的 state */
function run(judges: WorkFeelJudge[]) {
    let state: WorkFeelState = createWorkFeelState();
    const cues = judges.map((j) => {
        const r = stepWorkFeel(state, j);
        state = r.state;
        return r.cue;
    });
    return { cues, state };
}

export function createWorkMiniGameFeelSuite(): TestSuite {
    const suite = new TestSuite('WorkMiniGameFeel（打工小遊戲手感）');

    suite.test('0～2 分映射判定：2 完美、1 擦邊、0 沒敲到', () => {
        assert.equals(judgeFromPoints(2), 'perfect');
        assert.equals(judgeFromPoints(1), 'good');
        assert.equals(judgeFromPoints(0), 'miss');
    });

    suite.test('連續完美累加連擊，每 3 連觸發一次大成功', () => {
        assert.equals(BIG_SUCCESS_EVERY, 3);
        const { cues, state } = run(['perfect', 'perfect', 'perfect', 'perfect', 'perfect', 'perfect']);
        assert.equals(state.combo, 6);
        assert.equals(cues.map((c) => c.combo).join(','), '1,2,3,4,5,6');
        assert.equals(cues.map((c) => c.bigSuccess).join(','), 'false,false,true,false,false,true');
    });

    suite.test('擦邊保持連擊不變，沒敲到歸零', () => {
        const { cues, state } = run(['perfect', 'perfect', 'good', 'perfect', 'miss', 'perfect']);
        assert.equals(cues.map((c) => c.combo).join(','), '1,2,2,3,0,1');
        assert.equals(state.combo, 1);
        // 擦邊不觸發大成功；第 4 下完美連擊 3 → 大成功
        assert.equals(cues[2].bigSuccess, false);
        assert.equals(cues[3].bigSuccess, true);
    });

    suite.test('擦邊與沒敲到不會是大成功，即使連擊數是倍數', () => {
        const { cues } = run(['perfect', 'perfect', 'perfect', 'good', 'miss']);
        assert.equals(cues[3].bigSuccess, false);
        assert.equals(cues[4].bigSuccess, false);
    });

    suite.test('演出強度：完美 > 擦邊 > 沒敲到（震動、縮放、停格、粒子）', () => {
        const p = WORK_FEEL_PARAMS.perfect;
        const g = WORK_FEEL_PARAMS.good;
        const m = WORK_FEEL_PARAMS.miss;
        assert.isTrue(p.shakePx > g.shakePx && g.shakePx > m.shakePx);
        assert.isTrue(p.scale > g.scale && g.scale > m.scale);
        assert.isTrue(p.hitStopMs > g.hitStopMs && g.hitStopMs >= m.hitStopMs);
        assert.isTrue(p.particles > g.particles && g.particles > m.particles);
    });

    suite.test('沒敲到不停格、不噴粒子，縮放小於 1（縮小一點表示失手）', () => {
        const { cues } = run(['miss']);
        assert.equals(cues[0].hitStopMs, 0);
        assert.equals(cues[0].particles, 0);
        assert.isTrue(cues[0].scale < 1);
        assert.equals(cues[0].floatTextKey, 'work.mini.feel.miss');
    });

    suite.test('大成功的 cue 加成且使用大成功浮字鍵', () => {
        const { cues } = run(['perfect', 'perfect', 'perfect']);
        const normal = cues[1];
        const big = cues[2];
        assert.isTrue(big.shakePx > normal.shakePx);
        assert.isTrue(big.hitStopMs > normal.hitStopMs);
        assert.isTrue(big.particles > normal.particles);
        assert.isTrue(big.scale > normal.scale);
        assert.equals(big.floatTextKey, 'work.mini.feel.big');
        assert.equals(normal.floatTextKey, 'work.mini.feel.perfect');
    });

    suite.test('連擊提示只在連擊 ≥ COMBO_SHOW_MIN 時出現', () => {
        assert.equals(COMBO_SHOW_MIN, 2);
        const { cues } = run(['perfect', 'perfect', 'good', 'miss']);
        assert.equals(cues[0].comboText, null);
        assert.equals(cues[1].comboText?.key, 'work.mini.feel.combo');
        assert.equals(cues[1].comboText?.arg, 2);
        assert.equals(cues[2].comboText?.arg, 2);
        assert.equals(cues[3].comboText, null);
    });

    suite.test('不改動傳入的 state，同輸入同輸出（無隨機）', () => {
        const s0 = createWorkFeelState();
        const a = stepWorkFeel(s0, 'perfect');
        assert.equals(s0.combo, 0);
        assert.equals(JSON.stringify(stepWorkFeel(s0, 'perfect')), JSON.stringify(a));
    });

    return suite;
}
