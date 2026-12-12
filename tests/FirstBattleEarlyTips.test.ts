// @spec-source → 開場首戰五路教學戰流程控制器與提示浮窗狀態機規格書；PROG-2-11581 首戰前 3 回合補充提示
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { EVENT_NAMES, Faction } from '../assets/scripts/core/config/Constants';
import { EARLY_TIPS_CONFIG, FirstBattleEarlyTips } from '../assets/scripts/core/systems/FirstBattleEarlyTips';
import { BattleTutorialHint } from '../assets/scripts/battle/views/BattleTutorialHint';

const ROOT = path.resolve(__dirname, '..');
const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'];
const CJK = /[㐀-鿿]/;

function makeCoach() {
    const listeners = new Map<string, (d: unknown) => void>();
    let hint: { message: string; key?: string } | null = null;
    const coach = new BattleTutorialHint(
        { on: (name, fn) => { listeners.set(name, fn); return () => { listeners.delete(name); }; } },
        () => undefined,
        (h) => { hint = h as { message: string; key?: string } | null; },
        () => ({ current: 0, max: 80 }),
    );
    const emit = (name: string, d: unknown): void => listeners.get(name)!(d);
    return { coach, emit, current: () => hint };
}

export function createFirstBattleEarlyTipsSuite(): TestSuite {
    const suite = new TestSuite('FirstBattleEarlyTips (首戰前 3 回合補充提示 PROG-2-11581)');

    suite.test('資料：每條提示有 id、key、後備文字、目標；四語系都有鍵且 ja 不同形於 zh-TW', () => {
        assert.isTrue(EARLY_TIPS_CONFIG.tips.length >= 3);
        const ids = new Set(EARLY_TIPS_CONFIG.tips.map(t => t.id));
        assert.equals(EARLY_TIPS_CONFIG.tips.length, ids.size);
        const locale = (l: string): Record<string, string> => JSON.parse(fs.readFileSync(path.join(ROOT, `assets/resources/i18n/parts/BTLTIPS.${l}.json`), 'utf8'));
        const tw = locale('zh-TW');
        for (const tip of EARLY_TIPS_CONFIG.tips) {
            assert.isTrue(!!tip.message && !!tip.target);
            assert.equals(tip.message, tw[tip.key]);
            for (const l of LANGS) assert.isTrue(!!locale(l)[tip.key], `${l} 缺 ${tip.key}`);
            assert.isTrue(locale('ja')[tip.key] !== tw[tip.key]);
            assert.isTrue(!CJK.test(locale('en')[tip.key]));
            assert.isTrue(/[぀-ヿ]/.test(locale('ja')[tip.key]), 'ja 要有假名');
        }
        const index = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/i18n/parts/index.json'), 'utf8'));
        assert.isTrue(index.parts.includes('BTLTIPS'));
    });

    suite.test('觸發：第 1、2 回合不換掉既有步驟；第 3 回合先出戰法、再出糧草；之後不再出', () => {
        const tips = new FirstBattleEarlyTips();
        assert.isFalse(tips.onTurn(1));
        assert.isFalse(tips.onTurn(2));
        assert.isTrue(tips.onTurn(3));
        assert.equals('tactic', tips.current!.id);
        assert.isTrue(tips.dismiss());
        assert.equals('food', tips.current!.id);
        tips.dismiss();
        assert.isFalse(tips.onTurn(4));
        assert.equals(null, tips.current);
    });

    suite.test('只出一次：同一回合重複通知、已出過的提示不會再排', () => {
        const tips = new FirstBattleEarlyTips();
        tips.onTurn(3); tips.dismiss(); tips.dismiss();
        assert.isFalse(tips.onTurn(3));
        assert.isFalse(tips.onTurn(3));
        assert.equals(null, tips.current);
        assert.isTrue(tips.has('tactic') && tips.has('food'));
    });

    suite.test('精力提示：第 3 回合內下降立即顯示；第 4 回合後不排', () => {
        const late = new FirstBattleEarlyTips();
        assert.isFalse(late.onVitalityDrop(4));
        const tips = new FirstBattleEarlyTips();
        assert.isTrue(tips.onVitalityDrop(1));
        assert.equals('vitality', tips.current!.id);
        tips.dismiss();
        assert.equals(null, tips.current);
        assert.isFalse(tips.onVitalityDrop(2));
    });

    suite.test('同時多條：一次只顯示一條，收掉後才出下一條', () => {
        const tips = new FirstBattleEarlyTips();
        tips.onTurn(3);
        tips.onVitalityDrop(3);
        assert.equals('tactic', tips.current!.id);
        tips.dismiss();
        assert.equals('food', tips.current!.id);
        tips.dismiss();
        assert.equals('vitality', tips.current!.id);
    });

    suite.test('跳過：目前與之後的提示全部消失', () => {
        const tips = new FirstBattleEarlyTips();
        tips.onTurn(3);
        tips.skipAll();
        assert.equals(null, tips.current);
        assert.isFalse(tips.onTurn(3));
        assert.isFalse(tips.onVitalityDrop(2));
    });

    suite.test('接線：第 1 回合精力下降（正式事件）立即跳出精力提示', () => {
        const { coach, emit, current } = makeCoach();
        emit(EVENT_NAMES.TurnPhaseChanged, { turn: 1 });
        emit(EVENT_NAMES.GeneralVitalityChanged, { faction: Faction.Player, vitality: 40, before: 100, maxVitality: 100 });
        assert.equals('battle.guide.early.vitality', current()!.key);
        coach.dispose();
    });

    suite.test('接線：第 3 回合浮窗換成戰法提示，下一頁收掉後回到原步驟；跳過後不再出現', () => {
        const { coach, emit, current } = makeCoach();
        emit(EVENT_NAMES.UnitDeployed, { faction: Faction.Player });
        emit(EVENT_NAMES.TurnPhaseChanged, { turn: 2 });
        assert.isTrue(current()!.key !== 'battle.guide.early.tactic');
        emit(EVENT_NAMES.TurnPhaseChanged, { turn: 3 });
        assert.equals('battle.guide.early.tactic', current()!.key);
        emit('first-battle-guide-next', {});
        assert.isTrue(current()!.key !== 'battle.guide.early.tactic');
        assert.equals('battle.guide.early.food', current()!.key);
        emit('first-battle-guide-skip', {});
        assert.equals(null, current());
        emit(EVENT_NAMES.GeneralVitalityChanged, { faction: Faction.Player, vitality: 10, before: 20, maxVitality: 100 });
        assert.equals(null, current());
        coach.dispose();
    });

    suite.test('非首戰不出現：只有教學戰才建立 BattleTutorialHint（BattleScene 以 battleParams.tutorial 把關）', () => {
        const src = fs.readFileSync(path.join(ROOT, 'assets/scripts/battle/views/BattleScene.ts'), 'utf8');
        assert.isTrue(/if \(battleParams\.tutorial\) \{\s*this\.tutorialHint = new BattleTutorialHint/.test(src));
        const hintSrc = fs.readFileSync(path.join(ROOT, 'assets/scripts/battle/views/BattleTutorialHint.ts'), 'utf8');
        assert.isTrue(!/FirstBattleEarlyTips/.test(src), 'BattleScene 不直接碰提示');
        assert.isTrue(/FirstBattleEarlyTips/.test(hintSrc));
    });

    suite.test('提示只經既有教學浮窗，不新增節點或動畫', () => {
        const src = fs.readFileSync(path.join(ROOT, 'assets/scripts/core/systems/FirstBattleEarlyTips.ts'), 'utf8');
        assert.isTrue(!/tween|Node\b|from 'cc'/.test(src));
    });

    return suite;
}
