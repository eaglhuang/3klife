/**
 * 虎符 40 張：說明寫的效果要嘛真的接上（數字對得上），要嘛標「效果待補」。
 */
import { assert, TestSuite } from './TestRunner';
import { buildTallyCardCatalog } from '../assets/scripts/core/config/TallyCardCatalog';
import { TALLY_PASSIVE_BY_TEMPLATE, RESILIENCE_CONTROL_RESIST_CHANCE } from '../assets/scripts/battle/shared/TallyPassive';
import { resolveBattleSkillProfile } from '../assets/scripts/core/systems/BattleSkillProfiles';
import { isTallyCardEffectMissing } from '../assets/scripts/ui/shared/TallyPendingEffect';
import { spiritTallyDetailOfTally } from '../assets/scripts/ui/core/SpiritTallyDetailView';

/** 被動或特性有效的卡：說明必須逐字如下（改效果或改字都要回來看） */
const WORKS: Record<string, string> = {
    'bai-ma': '騎兵的機動加上弓兵的射程，遠近皆能施壓。',
    'dan-yang': '山地特化：山地移動 +2、攻擊 +20%',
    'tie-qi': '恐懼衝鋒：攻擊時周圍 1 格敵軍士氣 -20',
    'changshan-nu': '迴避 +30%、治療友軍能力',
    'teng-jia': '物理減傷 50%，但火攻 ×3',
    'xian-deng': '攻城傷害 ×2、免疫恐懼',
    'jie-fan': '突擊步兵：移動 +2、攻擊 +20%',
    'da-qiao': '士氣不降；己方回合開始，無士氣計時的部隊士氣 +20',
    'wu-guo': '水域特化：水域移動 +2、攻擊 +20%',
    'jin-fan': '恐懼光環：周圍 1 格敵軍攻擊力下降；水上移動力與傷害增加',
    'bai-er': '精銳護衛：剋制弓兵，替主將承傷，斷後時防禦 ×2',
    'yuan-rong': '連弩齊射：範圍傷害＋連擊，壓制步兵效率極高',
    'nan-man': '巨型踐踏：無視輕型步兵阻擋，攻擊附帶濺射傷害',
    'long-dan': '七進七出：移動可穿過敵軍，閃避後反擊',
    'du-du-fu': '火燒連營：普攻引燃目標及周圍 1 格',
    'hu-chi-fu': '裸衣決鬥：防禦減半，攻擊力翻倍',
    'e-lai-fu': '捨命護主：替周圍友軍承傷，血低防高',
    'zhi-ti-fu': '突襲止啼：對敵方後排兩列傷害 +50%',
    'feng-xiao-fu': '遺計定遼：陣亡時全場敵軍暈眩 1 回合',
    'lang-gu-fu': '鷹視狼顧：每回合隨機使一名血量 30% 以下的敵軍叛變',
    'xiao-ji-fu': '主將為男性時，部隊推進到敵陣最後一排，每次攻擊次數 +1。',
    'shen-wei-fu': '強擊突刺：衝鋒每格增加傷害，無視地形',
    'gong-jia-fu': '工甲連弩：連擊時傷害提升，可穿透防禦',
};

export function createTallyTextMatchesEffectSuite(): TestSuite {
    const suite = new TestSuite('TallyTextMatchesEffect（虎符說明與實際效果）');
    const cards = [...buildTallyCardCatalog().values()];
    const slug = (id: string) => id.replace('tiger-tally-', '');
    const card = (s: string) => cards.find((c) => slug(c.tacticId!) === s)!;
    const summary = (c: (typeof cards)[number]) => spiritTallyDetailOfTally(c).texts.SummaryText ?? '';

    suite.test('目錄逐張：有效的照表寫且不標，沒效果的都標「效果待補」', () => {
        const wrong: string[] = [];
        for (const c of cards) {
            const s = slug(c.tacticId!);
            if (s in WORKS) {
                if (c.desc !== WORKS[s]) wrong.push(`${s} 說明：${c.desc}`);
                if (isTallyCardEffectMissing(c) || summary(c).includes('效果待補')) wrong.push(`${s} 不該標`);
            } else if (!['infantry-wall', 'nan-man-yong-shi', 'nan-man-bao-qi'].includes(s)) {
                if (!isTallyCardEffectMissing(c) || !summary(c).includes('效果待補')) wrong.push(`${s} 該標`);
            }
        }
        assert.equals('', wrong.join('\n'));
        for (const s of Object.keys(WORKS)) assert.isTrue(!!card(s), `${s} 在目錄`);
    });

    suite.test('改過的句子：數字和被動、主動招資料一致', () => {
        const p = (s: string) => TALLY_PASSIVE_BY_TEMPLATE[`tiger-tally-${s}`];
        assert.equals(1, p('tie-qi').fearCharge!.radius);
        assert.equals(20, p('tie-qi').fearCharge!.moralePenalty);
        assert.equals(20, p('da-qiao').teamMoraleAura);
        assert.isTrue(p('da-qiao').moraleNoDecrease === true);
        assert.isTrue(p('long-dan').ghostMove === true && !!p('long-dan').evadeCounter);
        assert.equals(1, p('feng-xiao-fu').deathConfusion!.turns);
        assert.equals(0.3, p('lang-gu-fu').defectEachTurn!.hpRatioMax);
        assert.equals(1, p('xiao-ji-fu').extraHitWhenAdjacentMale);
        assert.equals(0.5, RESILIENCE_CONTROL_RESIST_CHANCE);
        assert.equals(2, resolveBattleSkillProfile('tally-wei-zhen-hua-xia')!.firstTurnDamageMultiplier);
        assert.isTrue(resolveBattleSkillProfile('tally-wei-zhen-hua-xia')!.resetSelfOnKill === true);
        assert.equals(1, resolveBattleSkillProfile('tally-changban-root')!.rootTurns);
        assert.equals(2, resolveBattleSkillProfile('tally-hundred-steps')!.rangeBonus);
        assert.equals(0.5, resolveBattleSkillProfile('tally-hundred-steps')!.critRateBonus);
        const link = resolveBattleSkillProfile('tally-link')!;
        assert.equals('0.5,1,2', [link.linkShareRatio, link.linkRadius, link.linkMaxTargets].join());
    });

    suite.test('張數：目錄 40 張', () => assert.equals(40, cards.length));
    return suite;
}
