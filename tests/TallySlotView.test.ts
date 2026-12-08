// @spec-source → 武將人物介面規格書.md (doc_ui_0012) §9；兵種（虎符）系統.md (doc_spec_0012) §G；UI-2-0170
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import type { TigerTallyCard } from '../assets/scripts/core/models/TigerTallyCard';
import {
    buildTallySlotCardView, buildTallySlotDetailText, resolveTallyName, tallyEquipLine, tallyHintHeight,
    tallyLoyaltyDropLine, tallySlotButtons, tallyUnequipLine,
} from '../assets/scripts/core/systems/TallySlotView';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { buildTallyCardFace, tallyTroopLabelOf } from '../assets/scripts/core/systems/TallyCardFace';
import { buildTallyPeek, formatTallyNumber } from '../assets/scripts/core/systems/TallyCardPeek';
import { tallyDeployLine } from '../assets/scripts/ui/core/SpiritTallyDetailView';
import type { TallyCardData } from '../assets/scripts/shared/TallyCardContract';
import { buildTallyCardCatalog } from '../assets/scripts/core/config/TallyCardCatalog';
import { getFieldDeployFoodCost } from '../assets/scripts/core/systems/SortieDeploy';

const CARD: TigerTallyCard = {
    uid: 't1', templateId: 'guan-yu', sourceGeneralUid: 'guan-yu', quality: 'SSR', score: 70,
    source: 'death', producedSeason: 1, troopType: 'CAVALRY', stars: 3,
};
const noName = (): null => null;

/** 實際跑一次戰場部署（帶虎符），回傳出征帳本扣了多少兵與糧 */
function actualDeduction(troopType: TroopType, militia: boolean): { troops: number; food: number } {
    services().initialize();
    const ctrl = new BattleController();
    const unitOf = (id: string, faction: Faction) => new GeneralUnit({ id, name: id, faction, hp: 1000 });
    ctrl.initBattle(unitOf('p', Faction.Player), unitOf('e', Faction.Enemy));
    ctrl.configureSortie({ commandCapacity: 9000, cityTroops: 10000, food: 500 });
    const { poolCurrent, food } = ctrl.getSortieState()!;
    const outcome = ctrl.tryDeployTroop(troopType, 0, undefined, { militia, tally: { cardUid: 't1', templateId: 'tiger-tally-xian-zhen' } });
    assert.isTrue(outcome.ok, `${troopType} 部署成功`);
    const after = ctrl.getSortieState()!;
    return { troops: poolCurrent - after.poolCurrent, food: food - after.food };
}

export function createTallySlotViewSuite(): TestSuite {
    const suite = new TestSuite('TallySlotView');

    suite.test('虎符名稱：規格名優先，其次來源武將，最後兵種', () => {
        assert.equals('虎符：白馬', resolveTallyName({ ...CARD, templateId: 'tiger-tally-bai-ma-yi-cong' }, noName));
        assert.equals('虎符：關羽', resolveTallyName(CARD, (id) => (id === 'guan-yu' ? '關羽' : null)));
        assert.isTrue(resolveTallyName(CARD, noName).startsWith('虎符：'));
        assert.equals('虎符', resolveTallyName({ ...CARD, troopType: undefined }, noName));
    });

    suite.test('卡片摘要帶出品質、星級、投入兵力與虎符分', () => {
        const view = buildTallySlotCardView(CARD, '虎符：關羽');
        assert.equals('SSR', view.quality);
        assert.equals(3, view.stars);
        assert.equals('1,200', view.forceText);
        assert.equals('虎符分 70', view.scoreText);
        assert.isTrue(Number(view.grainText) > 0);
    });

    suite.test('投入兵力依兵種、與品質無關；沒有兵種顯示「—」（PROG-2-11133）', () => {
        for (const quality of ['R', 'UR'] as const) {
            assert.equals('500', buildTallySlotCardView({ ...CARD, quality, troopType: 'infantry' }, 'x').forceText);
        }
        assert.equals('—', buildTallySlotCardView({ ...CARD, troopType: undefined }, 'x').forceText);
    });

    suite.test('虎符槽、詳情、卡面顯示的投入兵力＝戰場帶虎符部署實扣（含民兵）', () => {
        const types = [TroopType.Infantry, TroopType.Archer, TroopType.Pikeman, TroopType.Shield,
            TroopType.Cavalry, TroopType.Navy, TroopType.Engineer, TroopType.Medic];
        for (const troopType of types) {
            const spent = actualDeduction(troopType, false).troops;
            const card: TigerTallyCard = { ...CARD, quality: 'UR', troopType };
            assert.equals(formatTallyNumber(spent), buildTallySlotCardView(card, 'x').forceText, `${troopType} 虎符槽`);
            assert.contains(buildTallySlotDetailText(card), `投入兵力 ${formatTallyNumber(spent)}｜`, `${troopType} 虎符槽詳情`);
            const data = { unitType: troopType, rarityLabel: 'UR', stars: '★', cost: 10 } as unknown as TallyCardData;
            assert.contains(tallyDeployLine(data), `投入兵力 ${spent}｜`, `${troopType} 虎符詳情頁`);
            assert.equals(`投入兵力 ${spent.toLocaleString('en-US')}`, tallyTroopLabelOf(troopType), `${troopType} 卡面`);
        }
        assert.equals(`投入兵力 ${actualDeduction(TroopType.Cavalry, true).troops}`, tallyTroopLabelOf(TroopType.Cavalry, true), '民兵');
    });

    suite.test('虎符各畫面顯示的糧耗＝戰場帶虎符部署實扣（含民兵）', () => {
        const types = [TroopType.Infantry, TroopType.Archer, TroopType.Pikeman, TroopType.Shield,
            TroopType.Cavalry, TroopType.Navy, TroopType.Engineer, TroopType.Medic];
        const faceOf = (troopType: string, militia = false) => buildTallyCardFace({ campId: 'c', campName: 'C', troopType, militia, star: 1, tacticName: 'T' }).grainLabel;
        for (const troopType of types) {
            const { food } = actualDeduction(troopType, false);
            const card: TigerTallyCard = { ...CARD, quality: 'UR', troopType };
            assert.equals(String(food), buildTallySlotCardView(card, 'x').grainText, `${troopType} 虎符槽`);
            assert.contains(buildTallySlotDetailText(card), `糧耗 ${food}｜`, `${troopType} 虎符槽詳情`);
            const peek = buildTallyPeek({ name: 'x', unitType: troopType, tier: 'UR', starLevel: 5, shortfall: null, effectText: '', pending: false }, (k, ...a) => `${k}:${a.join(',')}`);
            assert.equals(`ui.tally.peek.food:${food}`, peek.lines[1], `${troopType} 快覽`);
            assert.equals(`糧耗 ${food} 斛/次`, faceOf(troopType), `${troopType} 卡面`);
        }
        assert.equals(`糧耗 ${actualDeduction(TroopType.Cavalry, true).food} 斛/次`, faceOf('cavalry', true), '民兵');
        // 戰場手牌卡面費用、虎符詳情頁的糧耗都讀目錄卡的 cost
        for (const data of Array.from(buildTallyCardCatalog().values())) {
            assert.equals(getFieldDeployFoodCost(data.unitType), data.cost, `${data.unitName} 目錄卡費用`);
            assert.contains(tallyDeployLine(data), `糧耗 ${data.cost}｜`);
        }
    });

    suite.test('舊存檔沒有星級時視為 1 星', () => {
        assert.equals(1, buildTallySlotCardView({ ...CARD, stars: undefined }, 'x').stars);
    });

    suite.test('詳情：規格虎符含效果，都有出陣行', () => {
        assert.isTrue(buildTallySlotDetailText(CARD).startsWith('出陣：投入兵力 1,200'));
        const spec = buildTallySlotDetailText({ ...CARD, templateId: 'tiger-tally-bai-ma-yi-cong' });
        assert.isTrue(spec.startsWith('騎射合一'));
        assert.isTrue(spec.includes('\n出陣：'));
    });

    suite.test('按鈕依模式切換', () => {
        const labels = (mode: Parameters<typeof tallySlotButtons>[0], has: boolean, n: number): string => {
            const b = tallySlotButtons(mode, has, n);
            return [b.primary, b.secondary, b.detail].join('|');
        };
        assert.equals('更換虎符|卸下虎符|查看詳情', labels('view', true, 0));
        assert.equals('裝備虎符||', labels('view', false, 0));
        assert.equals('下一張|確定|取消', labels('picking', true, 2));
        assert.equals('|確定|取消', labels('picking', true, 1));
        assert.equals('|確認卸下|取消', labels('confirm-unequip', true, 0));
        assert.equals('|確認沒收|取消', labels('confirm-confiscate', true, 0));
    });

    suite.test('§G 句子', () => {
        assert.equals('趙雲 裝備了【虎符：白馬】，現可指揮 騎兵！', tallyEquipLine('趙雲', '虎符：白馬', '騎兵'));
        assert.equals('趙雲 卸下了【虎符：白馬】。', tallyUnequipLine('趙雲', '虎符：白馬'));
        assert.equals('趙雲 對被拔除虎符一事感到不滿，忠誠度下降。', tallyLoyaltyDropLine('趙雲'));
    });

    suite.test('提示列高度隨行數變動，空字串不佔位', () => {
        assert.equals(0, tallyHintHeight(''));
        assert.equals(20, tallyHintHeight('短句'));
        assert.equals(40, tallyHintHeight('一\n二'));
        assert.equals(40, tallyHintHeight('字'.repeat(37)));
    });

    suite.test('兵分頁不再隱藏虎符卡，也不再建沒有定位的插卡按鈕', () => {
        const source = fs.readFileSync(path.resolve(__dirname, '../assets/scripts/ui/components/character-ds3/CharacterDs3AptitudeChild.ts'), 'utf8');
        assert.isFalse(source.includes("'AptitudeTally_card', false"));
        assert.isFalse(source.includes('BtnInsertCycle'));
        assert.isTrue(source.includes('AptitudeTally_btn_primary'));
    });

    return suite;
}
