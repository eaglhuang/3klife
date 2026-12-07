// PROG-2-11101：敵方回合看得懂（焦點環批次、戰報陣營色、敵方增益戰報、出兵路線提示）
import {
    BATTLE_LOG_MAX_RUNS, battleLogRuns, battleLogSideOf, enemyBuffLogLines, enemyLaneHintText, ENEMY_FOCUS, nextFocusMarks,
    type FocusMark, type ReadabilityTranslate,
} from '../assets/scripts/battle/shared/EnemyReadability';
import { attachEnemyTurnNotices, type EnemyTurnNoticeHost } from '../assets/scripts/battle/views/EnemyTurnNotices';
import { EVENT_NAMES, Faction } from '../assets/scripts/core/config/Constants';
import { StatusEffect } from '../assets/scripts/shared/CommonEnums';
import zhTW from '../assets/resources/i18n/zh-TW.json';
import zhCN from '../assets/resources/i18n/zh-CN.json';
import en from '../assets/resources/i18n/en.json';
import ja from '../assets/resources/i18n/ja.json';
import { TestSuite, assert } from './TestRunner';

const zh: ReadabilityTranslate = (_key, text, ...args) => text.replace(/\{(\d+)\}/g, (_m, i) => String(args[Number(i)]));
const mark = (kind: 'actor' | 'target', x: number): FocusMark => ({ kind, x, y: 0, radius: 10 });

function harness(tutorial = false) {
    const handlers = new Map<string, (data: any) => void>();
    const logs: string[] = [];
    const toasts: string[] = [];
    const lanes: number[][] = [];
    const pending: Array<() => void> = [];
    const units: Record<string, { faction: Faction; name: string }> = {
        e1: { faction: Faction.Enemy, name: '步兵' },
        e2: { faction: Faction.Enemy, name: '弓兵' },
        p1: { faction: Faction.Player, name: '盾兵' },
    };
    const host: EnemyTurnNoticeHost = {
        on: (event, handler) => { handlers.set(event, handler); return () => { handlers.delete(event); }; },
        translate: zh,
        unitOf: (id) => units[id],
        isTutorialBattle: () => tutorial,
        appendLog: (line) => logs.push(line),
        showToast: (text) => toasts.push(text),
        showLanes: (l) => lanes.push(l),
    };
    const unsubs = attachEnemyTurnNotices(host, (run) => pending.push(run));
    return {
        logs, toasts, lanes, unsubs, handlers,
        emit: (event: string, data: unknown) => handlers.get(event)?.(data),
        flush: () => { while (pending.length) pending.shift()!(); },
    };
}

export function createEnemyReadabilitySuite(): TestSuite {
    const suite = new TestSuite('EnemyReadability');

    suite.test('焦點環：停留時間內的移動圈一起留著，逾時只剩新的', () => {
        const first = nextFocusMarks([], Number.POSITIVE_INFINITY, [mark('actor', 1)], 'move');
        assert.equals(2, nextFocusMarks(first, 0, [mark('actor', 2)], 'move').length);
        assert.equals(1, nextFocusMarks(first, ENEMY_FOCUS.holdSec, [mark('actor', 2)], 'move').length);
    });

    suite.test('焦點環：攻擊只留這一次的出手者與目標，圈數有上限', () => {
        const attack = nextFocusMarks([mark('actor', 1)], 0, [mark('actor', 2), mark('target', 3)], 'attack');
        assert.equals(2, attack.length);
        let marks: FocusMark[] = [];
        for (let i = 0; i < ENEMY_FOCUS.maxMarks + 5; i++) marks = nextFocusMarks(marks, 0, [mark('actor', i)], 'move');
        assert.equals(ENEMY_FOCUS.maxMarks, marks.length);
    });

    suite.test('戰報陣營：依句首判斷，看不出來是中性', () => {
        assert.equals('enemy', battleLogSideOf('敵方部署 步兵（路線 1）'));
        assert.equals('enemy', battleLogSideOf('危急！敵將 呂布 發動奧義'));
        assert.equals('enemy', battleLogSideOf('Enemy gains Haste: Archers'));
        assert.equals('player', battleLogSideOf('我方步兵 前進到 3-2'));
        assert.equals('player', battleLogSideOf('我方堡壘遭敵軍工兵攻擊，剩餘 10'));
        assert.equals('neutral', battleLogSideOf('回合更新：第 2 回合'));
        assert.equals('neutral', battleLogSideOf('工兵攻城：敵方堡壘受損，剩餘 10'));
    });

    suite.test('戰報陣營：四語實際字串（battle.self_burst.line 套陣營詞）句首都認得', () => {
        // 句首陣營詞取自四語 battle.log.side.*（en 的 ours 與 enemy 來自 battle-i18n-batch3-1207 分支，master 尚未有）；句型套 battle.self_burst.line
        const cases: Array<[string, string]> = [
            ['Ours enters burst: Lu Bu (2 turns)', 'player'],            // en: 我方標籤 "Ours"
            ['Our army holds the pass', 'player'],                      // en: battle.log.side.our_army
            ['Enemy enters burst: Lu Bu (2 turns)', 'enemy'],           // en: 敵方標籤 "Enemy"
            ['Enemy army advances to lane 2', 'enemy'],                 // en: battle.log.side.enemy_army
            ['我方進入爆發：呂布（2 回合）', 'player'],                    // zh-TW
            ['我方进入爆发：吕布（2 回合）', 'player'],                    // zh-CN
            ['味方が爆発状態に：呂布（2ターン）', 'player'],                // ja
            ['敵方進入爆發：呂布（2 回合）', 'enemy'],                     // zh-TW 敵方
            ['敌方进入爆发：吕布（2 回合）', 'enemy'],                     // zh-CN 敌方
            ['敵方が爆発状態に：呂布（2ターン）', 'enemy'],                 // ja 敵方
        ];
        for (const [line, side] of cases) assert.equals(side, battleLogSideOf(line), line);
    });

    suite.test('戰報分段：相鄰同陣營合併，超過上限時最舊的併成原色一段且不掉行', () => {
        const runs = battleLogRuns(['我方A', '我方B', '敵方C']);
        assert.equals(2, runs.length);
        assert.equals('我方A\n我方B', runs[0].text);
        const lines = Array.from({ length: 80 }, (_, i) => `${i % 2 ? '敵方' : '我方'}${i}`);
        const capped = battleLogRuns(lines);
        assert.equals(BATTLE_LOG_MAX_RUNS, capped.length);
        assert.equals('neutral', capped[0].side);
        assert.equals(lines.join('\n'), capped.map((r) => r.text).join('\n'));
    });

    suite.test('敵方增益戰報：同名合併、隊名最多三個', () => {
        const entries = ['a', 'b', 'c', 'd', 'a'].map((id) => ({ label: '疾行', unitId: id, unitName: id }));
        const lines = enemyBuffLogLines(entries, zh);
        assert.equals(1, lines.length);
        assert.equals('敵方獲得「疾行」：a、b、c 等 4 隊', lines[0]);
    });

    suite.test('出兵路線文字：1 起算、排序去重；沒有路線回空字串', () => {
        assert.equals('敵軍從第 2、5 路來襲', enemyLaneHintText([4, 1, 4], zh));
        assert.equals('', enemyLaneHintText([], zh));
    });

    suite.test('接線：只記敵方的增益，同一拍合併成一行', () => {
        const h = harness();
        h.emit(EVENT_NAMES.BuffApplied, { unitId: 'e1', effect: StatusEffect.Haste });
        h.emit(EVENT_NAMES.BuffApplied, { unitId: 'e2', effect: StatusEffect.Haste });
        h.emit(EVENT_NAMES.BuffApplied, { unitId: 'p1', effect: StatusEffect.Haste });
        h.emit(EVENT_NAMES.BuffApplied, { unitId: 'e1', effect: StatusEffect.Stun });
        h.flush();
        assert.equals(1, h.logs.length);
        assert.equals('敵方獲得「疾行」：步兵、弓兵', h.logs[0]);
    });

    suite.test('接線：一般戰敵軍出兵提示一次並標路線；我方部署不提示', () => {
        const h = harness();
        h.emit(EVENT_NAMES.UnitDeployed, { faction: Faction.Enemy, lane: 3 });
        h.emit(EVENT_NAMES.UnitDeployed, { faction: Faction.Enemy, lane: 0 });
        h.emit(EVENT_NAMES.UnitDeployed, { faction: Faction.Player, lane: 2 });
        h.flush();
        assert.equals(1, h.toasts.length);
        assert.equals('敵軍從第 1、4 路來襲', h.toasts[0]);
        assert.equals('0,3', h.lanes[0].join(','));
    });

    suite.test('接線：教學戰不重複提示；退訂後排隊中的內容不再送出', () => {
        const tutorial = harness(true);
        tutorial.emit(EVENT_NAMES.UnitDeployed, { faction: Faction.Enemy, lane: 1 });
        tutorial.flush();
        assert.equals(0, tutorial.toasts.length);
        const h = harness();
        h.emit(EVENT_NAMES.UnitDeployed, { faction: Faction.Enemy, lane: 1 });
        h.unsubs.forEach((off) => off());
        h.flush();
        assert.equals(0, h.toasts.length);
        assert.equals(0, h.handlers.size);
    });

    suite.test('四語系都有鍵，且不出現「AI」「系統」', () => {
        for (const table of [zhTW, zhCN, en, ja] as Array<Record<string, string>>) {
            for (const key of ['lane_hint', 'buff_log', 'buff_more', 'list_sep']) {
                const text = table[`battle.enemy_turn.${key}`];
                assert.isTrue(typeof text === 'string' && text.length > 0);
                assert.isTrue(!/\bAI\b|系統|系统|システム|system/i.test(text));
            }
        }
    });

    return suite;
}
