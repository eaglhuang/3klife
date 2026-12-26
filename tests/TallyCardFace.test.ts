/**
 * TallyCardFace — 虎符卡面與卡圖備援（doc_spec_0355；PROG-2-2041）
 */
import { BASIC_TROOP_FLAGS, BASIC_UNIT_TROOP_COST } from '../assets/scripts/core/systems/BasicTroopRules';
import { assert, TestSuite } from './TestRunner';
import {
    TALLY_CARD_ART_FALLBACK, buildTallyCardFace, findIncompleteTallyCardConfigs, resolveTallyCardArt, tallyResonancePercent,
    tallyTroopLabelOf,
} from '../assets/scripts/core/systems/TallyCardFace';
import { getDeployCost, MILITIA_TROOP_COST, UNIT_TROOP_COST } from '../assets/scripts/core/systems/SortieDeploy';

export function createTallyCardFaceSuite(): TestSuite {
    const suite = new TestSuite('TallyCardFace (虎符卡面 doc_spec_0355 PROG-2-2041)');

    suite.test('§2 缺圖回退：專屬 → troops → 純色底板，不拋例外', () => {
        const has = new Set(['ui/tiger-tally/card-art/troops_baier', TALLY_CARD_ART_FALLBACK]);
        assert.equals('specific', resolveTallyCardArt('BaiEr', (p) => has.has(p)).source);
        const miss = resolveTallyCardArt('unknown', (p) => has.has(p));
        assert.equals(TALLY_CARD_ART_FALLBACK, miss.path);
        assert.isTrue(miss.warning !== null);
        const none = resolveTallyCardArt('unknown', () => false);
        assert.equals('solid', none.source);
        assert.equals(null, none.path);
    });

    suite.test('§1 四欄與星級共鳴', () => {
        assert.equals('0,50,100', [1, 3, 5].map(tallyResonancePercent).join(','));
        const face = buildTallyCardFace({ campId: 'baier', campName: '白毦兵', troopType: 'engineer', star: 3, tacticName: '白毦護主' });
        assert.equals(BASIC_TROOP_FLAGS.deployCost ? `投入兵力 ${BASIC_UNIT_TROOP_COST.SIEGE.toLocaleString('en-US')}` : '投入兵力 1,500', face.troopLabel);
        assert.equals('糧耗 30 斛/次', face.grainLabel);
        assert.equals('共鳴倍率 +50%', face.resonanceLabel);
        assert.equals('全場限調遣 1 隊', face.limitLabel);
    });

    suite.test('投入兵力＝實際扣兵值：依兵種表、民兵依民兵值，與 getDeployCost 一致（PROG-2-11133）', () => {
        const label = (troopType: string, militia?: boolean) => buildTallyCardFace({ campId: 'c', campName: 'C', troopType, militia, star: 1, tacticName: 'T' }).troopLabel;
        assert.equals(`投入兵力 ${BASIC_TROOP_FLAGS.deployCost ? BASIC_UNIT_TROOP_COST.INFANTRY : UNIT_TROOP_COST.INFANTRY}`, label('infantry'));
        assert.equals(BASIC_TROOP_FLAGS.deployCost ? `投入兵力 ${BASIC_UNIT_TROOP_COST.CAVALRY.toLocaleString('en-US')}` : '投入兵力 1,200', label('cavalry'));
        assert.equals(`投入兵力 ${BASIC_TROOP_FLAGS.deployCost ? 1 : MILITIA_TROOP_COST}`, label('cavalry', true));
        for (const troopType of ['infantry', 'archer', 'pikeman', 'shield', 'cavalry', 'navy', 'engineer', 'medic']) {
            assert.equals(`投入兵力 ${getDeployCost({ troopType }, BASIC_TROOP_FLAGS.deployCost).troopCost.toLocaleString('en-US')}`, tallyTroopLabelOf(troopType));
        }
    });

    suite.test('沒有兵種代號不自創數值，投入兵力顯示「—」', () => {
        assert.equals('投入兵力 —', tallyTroopLabelOf(''));
    });

    suite.test('§4-3 卡面設定缺欄位會被列出', () => {
        const bad = findIncompleteTallyCardConfigs([
            { campId: 'a', campName: 'A', star: 1, troopType: 'infantry' },
            { campId: 'b', campName: 'B', star: 1 },
        ]);
        assert.equals('b', bad.join(','));
    });

    return suite;
}
