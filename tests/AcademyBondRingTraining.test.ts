/**
 * AcademyBondRingTraining — 教官羈絆圈（40／60／80）的訓練效果（PROG-2-12620）
 *
 * 1. 旗標預設關：關閉時羈絆圈不影響站位加成，整局結果與「加成為 0」逐位元相同。
 * 2. 圈級與畫面同源：訓練用圈級與 AcademyBondRing 的 bondRingTier 在 0～100 全部一致。
 * 3. 開啟後單圈 < 雙圈；彩圈已亮時不再另疊；彩圈沒亮退回雙圈。
 * 4. 畫面預覽的 +N 等於實際訓練得到的。
 * 5. 同一武將（personId）兩張卡不能同時上場；舊存檔重複的編組只回報不改動。
 * 測試用卡表一律自造，不依賴正式卡表的稀有度。
 */
import { assert, TestSuite } from './TestRunner';
import { bondRingTier, ACADEMY_BOND_RING_CONFIG } from '../assets/scripts/core/systems/nurture/AcademyBondRing';
import {
    ACADEMY_BOND_RING_TRAINING, bondRingTrainPct, parseBondRingTrainingConfig, trainingRingTier,
} from '../assets/scripts/core/systems/nurture/AcademyBondRingTraining';
import { SAME_SCHOOL_BOND_MIN } from '../assets/scripts/core/systems/nurture/AcademySameSchoolTraining';
import { stationAcademyCourses } from '../assets/scripts/core/systems/nurture/AcademyCourseStation';
import { createAcademySnapshot, previewAcademyTrain, resolveAcademyAction } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { ACADEMY_STAT_KEYS, AcademyControlMode, AcademyId, type AcademyStateSnapshot, type AcademyStatKey } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK, YINGCHUAN_MENTOR_CATALOG, assignYingchuanMentors } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import { canAddToDeck, deckBlockedReason, deckKeyToCardId, findDeckDuplicatePersons } from '../assets/scripts/core/systems/nurture/AcademyInstructorDeck';
import { runBondRingGame } from './AcademyBondRingTrainingSim';
import type { InstructorAliasFile, InstructorCardsFile } from '../assets/scripts/core/gacha/InstructorCardCatalog';

const G = YINGCHUAN_GIMMICK;
const GUO = 'guo-jia';

function enrolled(seed: string, bond: number): AcademyStateSnapshot {
    const base = createAcademySnapshot({
        worldSeed: seed, clanUuid: 'clan-ring', childId: 'child-ring', academyId: AcademyId.YINGCHUAN, admissionTurn: 60,
        initialStats: { str: 20, lea: 40, int: 60, pol: 55, cha: 40 }, controlMode: AcademyControlMode.MANUAL,
    }, G);
    const defs = [{ ...YINGCHUAN_MENTOR_CATALOG.find((m) => m.generalId === GUO)!, initialBond: bond }];
    const s = assignYingchuanMentors(base, defs);
    delete (s as { courseResidentBonds?: unknown }).courseResidentBonds; // 只留玩家帶入的教官
    s.currentTurn = 2;
    return s;
}

/** 回合 2 起郭嘉站在有人的那一課 */
function guoStat(s: AcademyStateSnapshot): AcademyStatKey {
    const st = stationAcademyCourses(s);
    return ACADEMY_STAT_KEYS.find((k) => st[k].mentors.length > 0) ?? 'int';
}

function withFlag<T>(on: boolean, fn: () => T): T {
    const before = ACADEMY_BOND_RING_TRAINING.enabled;
    ACADEMY_BOND_RING_TRAINING.enabled = on;
    try { return fn(); } finally { ACADEMY_BOND_RING_TRAINING.enabled = before; }
}

/** 自造卡表：兩張卡同 personId，一張不同人 */
const FAKE_CARDS = {
    schema: 'test',
    cards: [
        { cardId: 'ICARD_T_A1', personId: 'p-a', name: '甲', rarity: 'R' },
        { cardId: 'ICARD_T_A2', personId: 'p-a', name: '甲·另一張', rarity: 'SR' },
        { cardId: 'ICARD_T_B', personId: 'p-b', name: '乙', rarity: 'R' },
        { cardId: 'ICARD_T_N', personId: null, name: '無人', rarity: 'R' },
        { cardId: 'ICARD_T_N2', personId: null, name: '無人二', rarity: 'R' },
    ],
} as unknown as InstructorCardsFile;
const FAKE_ALIASES = {
    cardIdAliases: { SUP_T_A1: 'ICARD_T_A1', SUP_T_A2: 'ICARD_T_A2' },
    mentorGeneralIdToCardId: { 'gen-a': 'ICARD_T_A2', 'gen-b': 'ICARD_T_B' },
} as unknown as InstructorAliasFile;

export function createAcademyBondRingTrainingSuite(): TestSuite {
    const suite = new TestSuite('AcademyBondRingTraining (羈絆圈訓練效果與編組同人檢查 PROG-2-12620)');

    suite.test('旗標預設關；設定壞掉時退回關', () => {
        assert.isFalse(ACADEMY_BOND_RING_TRAINING.enabled);
        assert.isFalse(parseBondRingTrainingConfig(null).enabled);
        assert.equals(0, parseBondRingTrainingConfig({ enabled: true, singlePct: -3, doublePct: 'x' }).singlePct);
    });

    suite.test('圈級與畫面同源：羈絆 0～100 訓練圈級都等於畫面圈級，彩圈門檻等於引擎友情訓練門檻', () => {
        assert.equals(SAME_SCHOOL_BOND_MIN, ACADEMY_BOND_RING_CONFIG.thresholds.rainbow);
        for (let b = 0; b <= 100; b++) assert.equals(bondRingTier(b), trainingRingTier(b), `bond ${b}`);
    });

    suite.test('加成：關閉全 0；開啟後單圈 < 雙圈；彩圈亮不疊、沒亮退回雙圈', () => {
        const on = { enabled: true, singlePct: 5, doublePct: 10 };
        assert.equals(0, bondRingTrainPct(70, false, { ...on, enabled: false }));
        assert.equals(0, bondRingTrainPct(39, false, on));
        assert.equals(5, bondRingTrainPct(40, false, on));
        assert.equals(5, bondRingTrainPct(59, false, on));
        assert.equals(10, bondRingTrainPct(60, false, on));
        assert.equals(10, bondRingTrainPct(79, false, on));
        assert.equals(0, bondRingTrainPct(80, true, on));
        assert.equals(10, bondRingTrainPct(80, false, on));
    });

    suite.test('站位：關閉時各羈絆值的加成不變；開啟後 40／60 比 39／59 高，彩圈亮時與關閉相同', () => {
        const pct = (bond: number, flag: boolean): number => withFlag(flag, () => {
            const s = enrolled('ring-a', bond);
            return stationAcademyCourses(s)[guoStat(s)].bonusPct;
        });
        const off39 = pct(39, false), off59 = pct(59, false);
        // 關閉時羈絆本身會影響稀有度係數（bondFactor），所以拿同羈絆開／關對照
        assert.equals(pct(39, true), off39);
        assert.isTrue(pct(40, true) > pct(40, false), '單圈有加成');
        assert.isTrue(pct(60, true) > pct(60, false), '雙圈有加成');
        assert.isTrue(pct(60, true) - pct(60, false) > pct(59, true) - off59, '雙圈加成大於單圈');
        // 彩圈第一次亮：開關結果相同（不重複疊）
        const s = enrolled('ring-a', 90);
        const stat = guoStat(s);
        if (stationAcademyCourses(s)[stat].rainbowCount > 0) assert.equals(pct(90, false), pct(90, true));
    });

    suite.test('預覽的 +N 等於實際訓練得到的（開啟旗標）', () => {
        withFlag(true, () => {
            for (const bond of [10, 45, 65, 85]) {
                for (let i = 0; i < 6; i++) {
                    const s = enrolled(`ring-prev-${i}`, bond);
                    const stat = guoStat(s);
                    const station = stationAcademyCourses(s)[stat];
                    const preview = previewAcademyTrain(s, stat, station.bonusPct);
                    const after = resolveAcademyAction(s, { actionType: 'TRAIN', targetStat: stat }, G);
                    const fx = after.lastTrainFx;
                    if (!fx || fx.failed || fx.breakthrough) continue; // 失敗與頓悟另有規則，不在預覽範圍
                    assert.equals(preview.gain, after.stats[stat] - s.stats[stat], `bond ${bond} seed ${i}`);
                }
            }
        });
    });

    suite.test('旗標關閉＝加成全為 0：同種子整局結果逐位元相同', () => {
        for (const bond of [0, 50, 70, 90]) {
            for (let i = 0; i < 2; i++) {
                const seed = `ring-bit-${i}`;
                const off = withFlag(false, () => JSON.stringify(runBondRingGame(seed, bond)));
                const zero = (() => { const c = ACADEMY_BOND_RING_TRAINING; const a = [c.singlePct, c.doublePct]; c.singlePct = 0; c.doublePct = 0; try { return withFlag(true, () => JSON.stringify(runBondRingGame(seed, bond))); } finally { c.singlePct = a[0]; c.doublePct = a[1]; } })();
                assert.equals(off, zero, `bond ${bond} seed ${i}`);
            }
        }
    });

    suite.test('同一武將兩張卡不能同時上場（舊 id、武將 id、借用 key 都解得到）', () => {
        assert.equals('ICARD_T_A1', deckKeyToCardId('mentor-supcard-SUP_T_A1', FAKE_CARDS, FAKE_ALIASES));
        assert.equals('ICARD_T_A2', deckKeyToCardId('gen-a', FAKE_CARDS, FAKE_ALIASES));
        assert.equals('ICARD_T_A2', deckKeyToCardId('mentor-gen-a', FAKE_CARDS, FAKE_ALIASES));
        assert.equals('ICARD_T_B', deckKeyToCardId('borrowed:friend-1:gen-b', FAKE_CARDS, FAKE_ALIASES));
        assert.equals(null, deckKeyToCardId('mentor-unknown', FAKE_CARDS, FAKE_ALIASES));
        assert.isFalse(canAddToDeck(['mentor-supcard-SUP_T_A1'], 'gen-a', FAKE_CARDS, FAKE_ALIASES));
        assert.isTrue(canAddToDeck(['mentor-supcard-SUP_T_A1'], 'gen-b', FAKE_CARDS, FAKE_ALIASES));
        assert.isTrue(canAddToDeck(['mentor-supcard-SUP_T_A1'], 'mentor-supcard-SUP_T_A1', FAKE_CARDS, FAKE_ALIASES));
        assert.isTrue(canAddToDeck(['mentor-nobody'], 'mentor-other', FAKE_CARDS, FAKE_ALIASES));
        assert.equals('甲已在編組中', deckBlockedReason(['mentor-supcard-SUP_T_A1'], 'gen-a', FAKE_CARDS, FAKE_ALIASES));
        assert.equals(null, deckBlockedReason([], 'gen-a', FAKE_CARDS, FAKE_ALIASES));
    });

    suite.test('舊存檔已重複的編組：只回報、不丟錯、不改動輸入；沒有 personId 的卡不算重複', () => {
        const deck = ['mentor-supcard-SUP_T_A1', 'gen-a', 'ICARD_T_N', 'ICARD_T_N2', 'junk'];
        const copy = [...deck];
        const dups = findDeckDuplicatePersons(deck, FAKE_CARDS, FAKE_ALIASES);
        assert.equals(1, dups.length);
        assert.equals('p-a', dups[0].personId);
        assert.equals(copy.join(), deck.join());
        assert.equals(0, findDeckDuplicatePersons(['ICARD_T_N', 'ICARD_T_N2'], FAKE_CARDS, FAKE_ALIASES).length);
        // 同一張卡用兩種寫法放進來不算兩張
        assert.equals(0, findDeckDuplicatePersons(['mentor-supcard-SUP_T_A1', 'ICARD_T_A1'], FAKE_CARDS, FAKE_ALIASES).length);
    });

    return suite;
}
