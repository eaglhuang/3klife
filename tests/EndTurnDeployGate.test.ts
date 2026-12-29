/**
 * EndTurnDeployGate.test.ts — 一般戰「結束回合」部署閘門
 * 場上沒有存活我方單位時擋下並提示請先部署；已有存活我方單位（含武將）照常推進。
 */
import { TestSuite, assert } from './TestRunner';
import { endTurnNeedsDeploy, endTurnShouldConfirm, needDeployHintVisible } from '../assets/scripts/battle/shared/EndTurnDeployGate';
import { BATTLE_BANNER_LAYOUT } from '../assets/scripts/core/data/BattleBannerLayoutData';
import { readFileSync } from 'fs';
import { join } from 'path';

type F = 'player' | 'enemy';

/** ui-spec 的 widget／寬度可為設計像素（數字）或百分比字串（相對可視寬），換成設計像素 */
function specPx(v: unknown, visibleWidth: number): number {
    return typeof v === 'string' && v.endsWith('%') ? (parseFloat(v) / 100) * visibleWidth : Number(v);
}

export function createEndTurnDeployGateSuite(): TestSuite {
    const suite = new TestSuite('EndTurnDeployGate (結束回合需先部署)');

    suite.test('場上沒有任何單位：擋下（需先部署）', () => {
        assert.isTrue(endTurnNeedsDeploy<F>([], 'player'));
    });

    suite.test('只有敵方單位：擋下，敵方不算我方部署', () => {
        assert.isTrue(endTurnNeedsDeploy<F>([{ faction: 'enemy', currentHp: 100 }], 'player'));
    });

    suite.test('我方單位已全滅（血量 0）：擋下', () => {
        assert.isTrue(endTurnNeedsDeploy<F>([{ faction: 'player', currentHp: 0 }, { faction: 'enemy', currentHp: 50 }], 'player'));
    });

    suite.test('已部署一名存活我方單位：放行（行為不變）', () => {
        assert.isFalse(endTurnNeedsDeploy<F>([{ faction: 'player', currentHp: 1 }], 'player'));
        assert.isFalse(endTurnNeedsDeploy<F>([{ faction: 'enemy', currentHp: 9 }, { faction: 'player', currentHp: 30 }], 'player'));
    });

    suite.test('回歸（PROG-2-12502 裁決）：沒派兵上場時第一次按不出確認提示，直接走紅字擋下', () => {
        const none = [{ faction: 'player', currentHp: 0 }];
        // 沒有存活我方單位：即使還有可做的事，也不要求確認
        assert.isFalse(endTurnShouldConfirm(true, [], 'player'));
        assert.isFalse(endTurnShouldConfirm(true, none, 'player'));
        // 已派兵且還有可做的事：要求確認
        assert.isTrue(endTurnShouldConfirm(true, [{ faction: 'player', currentHp: 50 }], 'player'));
        // 沒有可做的事：不確認
        assert.isFalse(endTurnShouldConfirm(false, [{ faction: 'player', currentHp: 50 }], 'player'));
    });

    suite.test('接受任何可迭代來源（Map.values()）', () => {
        const units = new Map<string, { faction: F; currentHp: number }>([['u1', { faction: 'player', currentHp: 5 }]]);
        assert.isFalse(endTurnNeedsDeploy<F>(units.values(), 'player'));
    });

    suite.test('TurnFlowManager 在自動代打與閘門之間接上提示，且提示走 i18n 鍵', () => {
        const src = readFileSync(join(__dirname, '../assets/scripts/battle/views/TurnFlowManager.ts'), 'utf8');
        assert.contains(src, 'endTurnNeedsDeploy(units.values(), Faction.Player)');
        assert.contains(src, "services().i18n.t('ui.battle.end_turn.need_deploy')");
        assert.contains(src, '!this.bridge.isAutoPlayActive && units');
    });

    suite.test('常駐提示：我方全滅且規劃中才顯示；自動代打、戰鬥結束、推進中不顯示（PROG-2-10812）', () => {
        const idle = { autoPlay: false, battleEnded: false, advancing: false };
        assert.isTrue(needDeployHintVisible<F>([], 'player', idle));
        assert.isTrue(needDeployHintVisible<F>([{ faction: 'player', currentHp: 0 }, { faction: 'enemy', currentHp: 9 }], 'player', idle));
        assert.isFalse(needDeployHintVisible<F>([{ faction: 'player', currentHp: 5 }], 'player', idle));
        assert.isFalse(needDeployHintVisible<F>([], 'player', { ...idle, autoPlay: true }));
        assert.isFalse(needDeployHintVisible<F>([], 'player', { ...idle, battleEnded: true }));
        assert.isFalse(needDeployHintVisible<F>([], 'player', { ...idle, advancing: true }));
    });

    suite.test('TurnFlowManager：結束回合被擋時閃兵種卡；推進開始、規劃階段、部署後同步常駐提示（PROG-2-10812）', () => {
        const src = readFileSync(join(__dirname, '../assets/scripts/battle/views/TurnFlowManager.ts'), 'utf8');
        assert.contains(src, 'c.battleScenePanel?.flashTroopCards?.();');
        assert.contains(src, 'needDeployHintVisible(units ? units.values() : [], Faction.Player');
        assert.contains(src, 'c.deployRuntime?.setNeedDeployHintVisible?.(visible);');
        assert.contains(src, "if (visible) c.battleLogPanel?.append(services().i18n.t('ui.battle.end_turn.need_deploy'));");
        // 接線點：onEndTurn 被擋、onEndTurn 推進開始、finalizeAdvance、onPlayerDeployed、武將出陣（doDeployRaycast）、規劃階段開始（onPlanningStart）各一次；守城引導卡開合變化（syncNeedDeployHint，issue 5462）一次
        assert.equals(7, src.split('this._syncNeedDeployHint();').length - 1);
        // 被擋分支（閃卡之後、return 之前）必須同步常駐提示，否則全滅後第一次按結束回合不會更新提示
        const flashAt = src.indexOf('c.battleScenePanel?.flashTroopCards?.();');
        const returnAt = src.indexOf('return;', flashAt);
        assert.isTrue(flashAt > 0 && returnAt > flashAt, '找不到被擋分支');
        assert.contains(src.slice(flashAt, returnAt), 'this._syncNeedDeployHint();');
        // 規劃階段開始：BattleScene.start() 在開場橫幅後呼叫 onPlanningStart
        assert.contains(src, 'public onPlanningStart(): void {\n    this._syncNeedDeployHint();\n  }');
        const bsrc = readFileSync(join(__dirname, '../assets/scripts/battle/views/BattleScene.ts'), 'utf8');
        assert.contains(bsrc, 'this.playTurnBanner(Faction.Player);\n      this.turnFlowManager?.onPlanningStart();');
        // 門檻不動：仍是同一個 endTurnNeedsDeploy 分支與自動代打豁免
        assert.contains(src, '!this.bridge.isAutoPlayActive && units && endTurnNeedsDeploy(units.values(), Faction.Player)');
    });

    suite.test('need-deploy-hint-main.json 避開保留區（可視寬 1920／1937／2339，PROG-2-10812）', () => {
        const root = JSON.parse(readFileSync(join(__dirname, '../assets/resources/ui-spec/layouts/need-deploy-hint-main.json'), 'utf8')).root;
        const DESIGN_H = 1080;
        const t = root.widget.top;
        const b = t + root.height;
        for (const vw of [1920, 1937, 2339]) {
            const l = specPx(root.widget.left, vw);
            const r = l + root.width;
            for (const [name, z] of Object.entries(BATTLE_BANNER_LAYOUT.reserved)) {
                const zl = z.x * vw;
                const zr = (z.x + z.width) * vw;
                const zt = z.y * DESIGN_H;
                const zb = (z.y + z.height) * DESIGN_H;
                const hit = l < zr && r > zl && t < zb && b > zt;
                assert.isFalse(hit, `可視寬 ${vw} 壓到保留區 ${name}`);
            }
        }
    });

    suite.test('need-deploy-hint 不蓋左側虎符卡欄（寬螢幕卡欄按比例變寬，提示也要跟著右移）', () => {
        const hint = JSON.parse(readFileSync(join(__dirname, '../assets/resources/ui-spec/layouts/need-deploy-hint-main.json'), 'utf8')).root;
        const tally = JSON.parse(readFileSync(join(__dirname, '../assets/resources/ui-spec/layouts/tiger-tally-main.json'), 'utf8')).root;
        for (const vw of [1920, 2133, 2400, 2560]) {
            const tallyRight = specPx(tally.widget.left, vw) + specPx(tally.width, vw);
            const hintLeft = specPx(hint.widget.left, vw);
            assert.isTrue(hintLeft >= tallyRight + 8, `可視寬 ${vw} 提示 ${hintLeft} 蓋到虎符卡欄（右緣 ${tallyRight}）`);
        }
    });

    suite.test('四語系都有 ui.battle.end_turn.need_deploy 且非空', () => {
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const dict = JSON.parse(readFileSync(join(__dirname, `../assets/resources/i18n/${lang}.json`), 'utf8'));
            const text = dict['ui.battle.end_turn.need_deploy'];
            assert.isTrue(typeof text === 'string' && text.trim().length > 0, `${lang} 缺少提示`);
        }
    });

    return suite;
}
