import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { battleResultView } from '../assets/scripts/ui/coreux/BattleResultModel';
import { battleResultScreen } from '../assets/scripts/ui/coreux/BattleResultLayout';
import { battleResultText } from '../assets/scripts/ui/coreux/BattleResultText';
import { battleResultInputOf, type WireSources } from '../assets/scripts/ui/coreux/BattleResultWire';

/** 戰果頁「一句主因」「下一步按鈕」規則（PROG-2-12455）；各主因選擇、資料不足退路、贏輸按鈕 */
const t = battleResultText();
const noVictory: WireSources['victory'] = null;
const src = (show: WireSources['show'], extra: Partial<WireSources> = {}): WireSources => ({
    show, verdict: '', nextStep: null, victory: noVictory, highlights: null, replayAllowed: true, ...extra,
});
const whyOf = (s: WireSources): string => battleResultInputOf(s).report.why;
const buttonLabel = (name: string, s: WireSources): string | undefined => {
    const input = battleResultInputOf(s);
    const screen = battleResultScreen(390, 844, battleResultView(input, 'main', t), t);
    const found = screen.items.find((d) => d.k === 'button' && d.name === name);
    return found && found.k === 'button' ? found.label : undefined;
};

export function createBattleResultReasonSuite(): TestSuite {
    const suite = new TestSuite('BattleResultReason（戰果頁主因與下一步按鈕 PROG-2-12455）');

    suite.test('主因（打贏）：敵將被擊破、城寨被破、奪營、守滿回合、極速決戰各取一句', () => {
        assert.equals('敵將被擊破，這場打贏了。', whyOf(src({ result: 'player-win', cause: 'general' })));
        assert.equals('我軍攻破敵方城寨，這場打贏了。', whyOf(src({ result: 'player-win', cause: 'fortress' })));
        assert.equals('我軍奪下敵營，敵軍不戰自潰。', whyOf(src({ result: 'player-win', cause: 'camp' })));
        assert.equals('守滿回合，敵軍鳴金退兵。', whyOf(src({ result: 'player-win', cause: 'time-up' })));
        assert.equals('極速決戰：敵軍潰散，我軍大獲全勝。', whyOf(src({ result: 'player-win', cause: 'auto' })));
    });

    suite.test('主因（打輸）：主將倒下、城寨被攻破、時限到、主動撤退各取一句；只講一句', () => {
        const lose = (s: WireSources['show']) => battleResultInputOf(src(s, { verdict: '' }));
        assert.equals('主將倒下，我軍潰敗。', lose({ result: 'enemy-win', cause: 'general' }).whereLost.join('|'));
        assert.equals('敵軍攻破我方城寨。', lose({ result: 'enemy-win', cause: 'fortress' }).whereLost.join('|'));
        assert.equals('時限到仍未破敵，鳴金撤兵。', lose({ result: 'enemy-win', cause: 'time-up', retreated: true }).whereLost.join('|'));
        assert.equals('我軍主動撤退，先保住兵力。', lose({ result: 'enemy-win', retreated: true }).whereLost.join('|'));
        assert.equals(1, lose({ result: 'enemy-win', cause: 'general' }).whereLost.length);
    });

    suite.test('平手：有一句說明，不留空白', () => {
        assert.equals(t('ui.bresult.fallback.draw'), battleResultInputOf(src({ result: 'draw' })).whereLost.join('|'));
    });

    suite.test('多語：主因與整頁文字都走翻譯查詢', () => {
        const lookup = (key: string): string => `EN:${key}`;
        const input = battleResultInputOf(src({ result: 'enemy-win', cause: 'general' }, { lookup }));
        assert.equals('EN:ui.bresult.reason.lose.general', input.whereLost.join('|'));
        const popup = readFileSync(join(__dirname, '../assets/scripts/ui/components/ResultPopupComposite.ts'), 'utf8');
        assert.isTrue(/battleResultInputOf\(\{\s*lookup,/.test(popup) && popup.includes('}, lookup);'), '結算窗要把翻譯查詢傳給轉接與頁面');
    });

    suite.test('主句優先：結算窗已算好的說明（援兵救場等）照用，不被結構化主因蓋掉', () => {
        const input = battleResultInputOf(src({ result: 'player-win', cause: 'general' }, { verdict: '援兵及時趕到，解圍取勝。' }));
        assert.equals('援兵及時趕到，解圍取勝。', input.report.why);
    });

    suite.test('資料不足：沒有原因時用中性句，不編「突破防線」', () => {
        const lose = battleResultInputOf(src({ result: 'enemy-win' }));
        assert.equals(t('ui.bresult.fallback.lose'), lose.whereLost.join('|'));
        assert.equals(false, lose.whereLost.join('|').includes('突破防線'));
        const win = battleResultInputOf(src({ result: 'player-win' }));
        assert.equals(t('ui.bresult.fallback.win'), battleResultView(win, 'report', t).why);
    });

    suite.test('打贏沒有首功武將，主頁仍有一句勝因卡（不靠首功才出現）', () => {
        const input = battleResultInputOf(src({ result: 'player-win', cause: 'general' }, { victory: { starsFilled: [true, true, true], heroGeneralId: null, heroName: null, exp: [], loot: [] } }));
        const view = battleResultView(input, 'main', t);
        assert.equals(t('ui.bresult.reason.head'), view.cardHead);
        assert.equals('敵將被擊破，這場打贏了。', view.cardLine);
        const screen = battleResultScreen(390, 844, view, t);
        assert.equals(true, screen.items.some((d) => d.k === 'text' && d.text === '敵將被擊破，這場打贏了。'));
    });

    suite.test('按鈕：打贏的主按鈕是「繼續」（回大廳，既有導航）；打輸是「回大廳整備」，再打一次仍在', () => {
        assert.equals('繼續', buttonLabel('BtnResultLobby', src({ result: 'player-win', cause: 'general' })));
        assert.equals('繼續', buttonLabel('BtnResultLobby', src({ result: 'player-win' }, { replayAllowed: false })));
        assert.equals('回大廳整備', buttonLabel('BtnResultLobby', src({ result: 'enemy-win', cause: 'general' })));
        assert.equals('再打一場', buttonLabel('BtnResultRetry', src({ result: 'enemy-win' })));
    });

    return suite;
}
