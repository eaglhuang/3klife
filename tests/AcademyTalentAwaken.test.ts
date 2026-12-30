/**
 * AcademyTalentAwaken 單元測試：天賦覺醒的機率計算、上限、已覺醒後不再擲、同種子同結果、
 * 非法輸入丟錯、存檔讀回壞值回初始狀態。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_TALENT_AWAKEN_RULES,
    createTalentAwakenState,
    raiseTalentLevel,
    readTalentAwakenState,
    rollFamilyRareTalent,
    rollTalentAwaken,
    talentAwakenChancePct,
    talentLevelBonusPct,
    talentModifierBreakdown,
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
        assert.equals(r.state.level, restored.level, 'level 往返一致');
    });

    suite.test('天賦等級：起始 Lv1，覺醒成功 +1 到 Lv2，且不超過 Lv2', () => {
        const start = createTalentAwakenState();
        assert.equals(1, start.level, '起始 Lv1');
        assert.equals(1, ACADEMY_TALENT_AWAKEN_RULES.startLevel, '設定 startLevel 為 1');
        assert.equals(2, ACADEMY_TALENT_AWAKEN_RULES.maxLevel, '設定 maxLevel 為 2');

        const seed = findAwakeningSeed(1000);
        const r = rollTalentAwaken(start, { trainingTurnsThisSeason: 1000, seed });
        assert.equals(2, r.state.level, '覺醒成功後 Lv2');
        assert.equals(1, start.level, '傳入狀態的等級不被改動');

        const leveledUp = raiseTalentLevel(r.state);
        assert.equals(2, leveledUp.level, '已達 Lv2 再 +1 仍為 Lv2（上限）');
        assert.isTrue(leveledUp === r.state, '已達上限時回傳同一物件');
    });

    suite.test('天賦等級：raiseTalentLevel 純函式，從 Lv1 +1 得 Lv2 且不改動傳入物件', () => {
        const lv1 = createTalentAwakenState();
        const lv2 = raiseTalentLevel(lv1);
        assert.equals(2, lv2.level, 'Lv1 +1 為 Lv2');
        assert.equals(1, lv1.level, '傳入物件的等級仍為 1');
    });

    suite.test('等級加成：每級 +5%，Lv1 為 5%、Lv2 為 10%', () => {
        assert.equals(5, ACADEMY_TALENT_AWAKEN_RULES.levelBonusPct, '設定 levelBonusPct 為 5');
        assert.equals(5, talentLevelBonusPct(1), 'Lv1 加成 5%');
        assert.equals(10, talentLevelBonusPct(2), 'Lv2 加成 10%');
        assert.throws(() => talentLevelBonusPct(0), 'Lv0 應丟錯');
        assert.throws(() => talentLevelBonusPct(3), '超過上限 Lv3 應丟錯');
        assert.throws(() => talentLevelBonusPct(1.5), '非整數等級應丟錯');
    });

    suite.test('第二次覺醒被擋：已覺醒後等級維持 Lv2，不再擲骰、不再升級', () => {
        const awakened = rollTalentAwaken(createTalentAwakenState(), {
            trainingTurnsThisSeason: 1000,
            seed: findAwakeningSeed(1000),
        }).state;
        assert.equals(2, awakened.level, '第一次覺醒後 Lv2');
        const second = rollTalentAwaken(awakened, { trainingTurnsThisSeason: 1000, seed: 1 });
        assert.isFalse(second.awakened, '第二次覺醒被擋');
        assert.equals(2, second.state.level, '等級維持 Lv2');
        assert.equals(1, second.state.awakenings, '覺醒次數仍為 1');
    });

    suite.test('讀檔等級：缺 level 的舊存檔依覺醒次數推得；超過上限夾到 Lv2', () => {
        assert.equals(1, readTalentAwakenState({ awakenings: 0 }).level, '無覺醒舊存檔 Lv1');
        assert.equals(2, readTalentAwakenState({ awakenings: 1 }).level, '已覺醒舊存檔推得 Lv2');
        assert.equals(2, readTalentAwakenState({ awakenings: 1, level: 9 }).level, '存檔等級超過上限夾到 Lv2');
        assert.equals(1, readTalentAwakenState({ awakenings: 0, level: 0 }).level, '存檔等級低於起始夾到 Lv1');
    });

    suite.test('家族稀有天賦：獨立判定，同 seed 結果穩定，命中率約 15%', () => {
        const a = rollFamilyRareTalent(42);
        const b = rollFamilyRareTalent(42);
        assert.equals(a.owned, b.owned, '同 seed 結果相同');
        assert.equals(15, a.chancePct, '機率 15%');

        let hits = 0;
        for (let seed = 0; seed < 2000; seed++) {
            if (rollFamilyRareTalent(seed).owned) hits++;
        }
        assert.inRange(hits, 240, 360, `期望約 300 次，實際 ${hits}`);
    });

    suite.test('獨立判定：天賦覺醒與家族稀有天賦可同時成立，且稀有天賦不改變覺醒結果', () => {
        const turns = 1000;
        let bothSeed = -1;
        for (let seed = 0; seed < 10000; seed++) {
            const awaken = rollTalentAwaken(createTalentAwakenState(), { trainingTurnsThisSeason: turns, seed }).awakened;
            if (awaken && rollFamilyRareTalent(seed).owned) {
                bothSeed = seed;
                break;
            }
        }
        assert.isTrue(bothSeed >= 0, '測試前置：應找到兩者同時成立的種子');
        const r = rollTalentAwaken(createTalentAwakenState(), { trainingTurnsThisSeason: turns, seed: bothSeed });
        assert.isTrue(r.awakened, '覺醒結果不受稀有天賦影響');
        assert.isTrue(rollFamilyRareTalent(bothSeed).owned, '稀有天賦同時成立');
    });

    suite.test('相加：家族稀有天賦固定 +15% 與等級加成相加，合計上限 50%（12/08 PM 裁定）', () => {
        const lv1: TalentAwakenState = { awakened: false, awakenings: 0, level: 1 };
        const lv2: TalentAwakenState = { awakened: true, awakenings: 1, level: 2 };
        const lv1None = talentModifierBreakdown(lv1, false);
        assert.equals(5, lv1None.talentLevelBonusPct, 'Lv1 等級加成 5%');
        assert.equals(0, lv1None.familyRareBonusPct, '未擁有稀有天賦時加成為 0');
        assert.equals(5, lv1None.totalPct, 'Lv1 未擁有稀有天賦合計 5%');
        const lv1Rare = talentModifierBreakdown(lv1, true);
        assert.equals(15, lv1Rare.familyRareBonusPct, '稀有天賦固定 +15%');
        assert.equals(20, lv1Rare.totalPct, 'Lv1 + 稀有天賦 = 5 + 15 = 20%');
        const lv2Rare = talentModifierBreakdown(lv2, true);
        assert.equals(10, lv2Rare.talentLevelBonusPct, 'Lv2 等級加成 10%');
        assert.equals(25, lv2Rare.totalPct, 'Lv2 + 稀有天賦 = 10 + 15 = 25%');
        assert.isTrue(lv2Rare.familyRareOwned, '擁有稀有天賦標記');
    });

    suite.test('上限：天賦修正合計不超過 modifierCapPct（50%）', () => {
        const lv2: TalentAwakenState = { awakened: true, awakenings: 1, level: 2 };
        const b = talentModifierBreakdown(lv2, true);
        assert.isTrue(b.totalPct <= 50, '合計不超過上限 50%');
    });

    return suite;
}
