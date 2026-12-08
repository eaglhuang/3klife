/**
 * AcademyTalentAwaken 單元測試：天賦覺醒的機率計算、上限、已覺醒後不再擲、同種子同結果、
 * 非法輸入丟錯、存檔讀回壞值回初始狀態。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_TALENT_AWAKEN_RULES,
    createTalentAwakenState,
    readTalentAwakenState,
    rollTalentAwaken,
    talentAwakenChancePct,
    type TalentAwakenState,
} from '../assets/scripts/core/systems/nurture/AcademyTalentAwaken';

export function createAcademyTalentAwakenSuite(): TestSuite {
    const suite = new TestSuite('AcademyTalentAwaken');

    /** 找第一個在給定回合數下覺醒成功的種子（確定性：同一份設定永遠得到同一個種子）。 */
    function findAwakeningSeed(turns: number): number {
        for (let seed = 0; seed < 10000; seed++) {
            if (rollTalentAwaken(createTalentAwakenState(), { trainingTurnsThisSeason: turns, seed }).awakened) {
                return seed;
            }
        }
        throw new Error('測試前置失敗：10000 個種子內找不到覺醒成功者');
    }

    suite.test('初始狀態：尚未覺醒、覺醒次數 0', () => {
        const s = createTalentAwakenState();
        assert.isFalse(s.awakened, '初始 awakened=false');
        assert.equals(0, s.awakenings, '初始覺醒次數 0');
    });

    suite.test('機率計算：base 5 ＋ 每回合 1，本季 0／3／10 回合分別為 5／8／15', () => {
        assert.equals(5, ACADEMY_TALENT_AWAKEN_RULES.baseChancePct, '設定 baseChancePct 預設 5');
        assert.equals(5, talentAwakenChancePct(0), '0 回合 5%');
        assert.equals(8, talentAwakenChancePct(3), '3 回合 8%');
        assert.equals(15, talentAwakenChancePct(10), '10 回合 15%');
    });

    suite.test('上限：回合數很多時機率封頂於 capPct（25）', () => {
        assert.equals(25, ACADEMY_TALENT_AWAKEN_RULES.capPct, '設定 capPct 預設 25');
        assert.equals(25, talentAwakenChancePct(20), '20 回合剛好 25%');
        assert.equals(25, talentAwakenChancePct(1000), '1000 回合仍封頂 25%');
        const r = rollTalentAwaken(createTalentAwakenState(), { trainingTurnsThisSeason: 1000, seed: 1 });
        assert.equals(25, r.chancePct, 'rollTalentAwaken 回報的 chancePct 同樣封頂');
    });

    suite.test('已覺醒後不再擲：awakened=false、chancePct=0，狀態原樣回傳', () => {
        const done: TalentAwakenState = { awakened: true, awakenings: 1 };
        const r = rollTalentAwaken(done, { trainingTurnsThisSeason: 1000, seed: findAwakeningSeed(1000) });
        assert.isFalse(r.awakened, '已覺醒不會再覺醒');
        assert.equals(0, r.chancePct, '已覺醒時 chancePct=0');
        assert.isTrue(r.state === done, '狀態物件原樣回傳');
    });

    suite.test('同種子同結果：相同輸入反覆擲骰，結果完全一致', () => {
        const input = { trainingTurnsThisSeason: 7, seed: 12345 };
        const a = rollTalentAwaken(createTalentAwakenState(), input);
        const b = rollTalentAwaken(createTalentAwakenState(), input);
        assert.equals(a.awakened, b.awakened, '覺醒結果相同');
        assert.equals(a.chancePct, b.chancePct, '機率相同');
        assert.equals(a.state.awakenings, b.state.awakenings, '新狀態相同');
    });

    suite.test('覺醒成功：次數 +1、awakened=true，且不改動傳入的狀態', () => {
        const before = createTalentAwakenState();
        const seed = findAwakeningSeed(1000);
        const r = rollTalentAwaken(before, { trainingTurnsThisSeason: 1000, seed });
        assert.isTrue(r.awakened, '指定種子應覺醒');
        assert.isTrue(r.state.awakened, '新狀態 awakened=true');
        assert.equals(1, r.state.awakenings, '覺醒次數 1');
        assert.equals(0, before.awakenings, '傳入狀態不被改動');
    });

    suite.test('命中率粗檢：本季 0 回合（5%）擲 2000 個種子，命中數落在 60～140', () => {
        let hits = 0;
        for (let seed = 0; seed < 2000; seed++) {
            if (rollTalentAwaken(createTalentAwakenState(), { trainingTurnsThisSeason: 0, seed }).awakened) {
                hits++;
            }
        }
        assert.inRange(hits, 60, 140, `期望約 100 次，實際 ${hits}`);
    });

    suite.test('非法輸入丟錯：回合數為負、NaN、無限大或非整數；種子為負或非整數', () => {
        const state = createTalentAwakenState();
        for (const turns of [-1, NaN, Infinity, -Infinity, 1.5]) {
            assert.throws(() => rollTalentAwaken(state, { trainingTurnsThisSeason: turns, seed: 1 }), `回合數 ${turns} 應丟錯`);
            assert.throws(() => talentAwakenChancePct(turns), `talentAwakenChancePct(${turns}) 應丟錯`);
        }
        for (const seed of [-1, 1.5, NaN]) {
            assert.throws(() => rollTalentAwaken(state, { trainingTurnsThisSeason: 0, seed }), `種子 ${seed} 應丟錯`);
        }
    });

    suite.test('讀檔：合法值還原；缺欄、型別錯、負數、超過上限一律回初始狀態', () => {
        const ok = readTalentAwakenState({ awakenings: 1 });
        assert.isTrue(ok.awakened, '合法 awakenings=1 還原為已覺醒');
        assert.equals(1, ok.awakenings, '覺醒次數 1');

        const initial = createTalentAwakenState();
        const bad: unknown[] = [undefined, null, 'x', 42, {}, { awakenings: '1' }, { awakenings: -1 }, { awakenings: 0.5 }];
        for (const raw of bad) {
            const s = readTalentAwakenState(raw);
            assert.isFalse(s.awakened, `壞值 ${JSON.stringify(raw)} 應回未覺醒`);
            assert.equals(initial.awakenings, s.awakenings, `壞值 ${JSON.stringify(raw)} 應回覺醒次數 0`);
        }
    });

    suite.test('讀檔超過上限：夾到 maxAwakenings，視為已用滿，不重新開放覺醒', () => {
        const max = ACADEMY_TALENT_AWAKEN_RULES.maxAwakenings;
        const s = readTalentAwakenState({ awakenings: max + 4 });
        assert.equals(max, s.awakenings, '超過上限夾到 maxAwakenings');
        assert.isTrue(s.awakened, '夾到上限後仍視為已覺醒');
        const r = rollTalentAwaken(s, { trainingTurnsThisSeason: 1000, seed: findAwakeningSeed(1000) });
        assert.isFalse(r.awakened, '已用滿的存檔讀回後不會再覺醒');
        assert.equals(0, r.chancePct, '已用滿時 chancePct=0');
    });

    suite.test('往返：狀態經 JSON 存取後讀回數值不變', () => {
        const seed = findAwakeningSeed(1000);
        const r = rollTalentAwaken(createTalentAwakenState(), { trainingTurnsThisSeason: 1000, seed });
        const restored = readTalentAwakenState(JSON.parse(JSON.stringify(r.state)));
        assert.equals(r.state.awakened, restored.awakened, 'awakened 往返一致');
        assert.equals(r.state.awakenings, restored.awakenings, 'awakenings 往返一致');
    });

    return suite;
}
