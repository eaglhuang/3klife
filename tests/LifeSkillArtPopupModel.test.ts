import { TestSuite, assert } from './TestRunner';
import { buildSkillArtPopup, shouldShowSkillArtPopup } from '../assets/scripts/ui/life/LifeSkillArtPopupModel';

export function createLifeSkillArtPopupModelSuite(): TestSuite {
    const suite = new TestSuite('LifeSkillArtPopupModel (PROG-2-11915)');
    suite.test('有圖技能走 life/skill-art/popups 路徑，不是新路徑', () => {
        const v = buildSkillArtPopup({ skillId: 'fishing', name: '垂釣', category: 'nature', leveledUp: false });
        assert.equals('life/skill-art/popups/fishing', v.artPath);
        assert.equals(null, v.subtitleKey);
        assert.equals('垂', v.badge.initial);
    });
    suite.test('缺圖清單技能 artPath 為 null 走徽章；升級有副標', () => {
        const v = buildSkillArtPopup({ skillId: 'chess_art', name: '弈棋書畫', category: 'letters', leveledUp: true });
        assert.equals(null, v.artPath);
        assert.equals('life.practice.result.levelUp', v.subtitleKey);
        assert.equals('life.skill.chess_art', v.nameKey);
    });
    suite.test('只有成功存檔才彈', () => {
        assert.isTrue(shouldShowSkillArtPopup({ ok: true }));
        assert.isFalse(shouldShowSkillArtPopup({ ok: false }));
    });
    return suite;
}
