import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { parsePreBattleWeights, type PreBattleTallyCandidate, type PreBattleWeights } from '../assets/scripts/core/systems/PreBattleRecommend';
import {
    buildBestSortieLineup,
    buildSortieRosterView,
    computeSortieCounterScore,
    SORTIE_BLOCK_REASON_KEYS,
    type SortieCounterTable,
    type SortieEnemyProfile,
    type SortieLineupInput,
    type SortieRosterRecord,
} from '../assets/scripts/core/systems/SortieBestLineup';
import type { DeployCheck, DeployBlockReason } from '../assets/scripts/core/systems/BattleRoster';

const TABLE: SortieCounterTable = { cavalry: 'shield', shield: 'archer', archer: 'infantry', infantry: 'pikeman', pikeman: 'cavalry' };

function loadWeights(): PreBattleWeights {
    const file = path.resolve(__dirname, '../assets/resources/data/prebattle-recommend-weights.json');
    return parsePreBattleWeights(JSON.parse(fs.readFileSync(file, 'utf8')));
}

function ok(): DeployCheck {
    return { eligible: true, reasons: [] };
}

function blocked(...reasons: DeployBlockReason[]): DeployCheck {
    return { eligible: false, reasons };
}

function rec(id: string, stats: Partial<Pick<SortieRosterRecord, 'str' | 'int' | 'lea' | 'pol' | 'bloodlineId' | 'enrollSeq' | 'units' | 'skillTags' | 'isNew'>> = {}, check: DeployCheck = ok()): SortieRosterRecord {
    return { id, str: 50, int: 50, lea: 50, pol: 50, units: [], skillTags: [], isNew: false, deployCheck: check, ...stats };
}

/** 敵方全是騎兵（主力），敵將有 'fire' 技能標籤 */
const CAVALRY_ENEMY: SortieEnemyProfile = { unitShare: { cavalry: 0.8, archer: 0.1 }, skillTags: ['fire'] };

function baseInput(roster: SortieRosterRecord[], extra: Partial<SortieLineupInput> = {}): SortieLineupInput {
    const tallies: PreBattleTallyCandidate[] = [];
    return { roster, tallies, enemy: CAVALRY_ENEMY, counterTable: TABLE, ...extra };
}

export function createSortieBestLineupSuite(): TestSuite {
    const suite = new TestSuite('SortieBestLineup (出征候選與一鍵最佳陣容 PROG-2-11468)');

    suite.test('候選視圖：可出戰 NEW 置頂，不可出戰附原因，dead 不列出', () => {
        const view = buildSortieRosterView([
            rec('old-ok', { enrollSeq: 1 }),
            rec('new-ok', { enrollSeq: 5, isNew: true }),
            rec('busy', { enrollSeq: 9 }, blocked('occupied', 'low-vitality')),
            rec('new-busy', { enrollSeq: 7, isNew: true }, blocked('in-nurture')),
            rec('gone', { enrollSeq: 8 }, blocked('dead')),
        ]);
        assert.equals('new-ok', view[0].id);
        assert.equals('old-ok', view[1].id);
        assert.equals('new-busy', view[2].id);
        assert.equals('busy', view[3].id);
        assert.lengthEquals(4, view);
        assert.isFalse(view.some((v) => v.id === 'gone'));
    });

    suite.test('候選視圖：多個原因時格上顯示最容易解決的一項', () => {
        const [entry] = buildSortieRosterView([rec('x', {}, blocked('captive', 'low-vitality', 'occupied'))]);
        assert.equals('low-vitality', entry.primaryReason);
        assert.equals(SORTIE_BLOCK_REASON_KEYS['low-vitality'], entry.primaryReasonKey);
        assert.lengthEquals(3, entry.reasons);
    });

    suite.test('候選視圖：可出戰者沒有原因與文案 key', () => {
        const [entry] = buildSortieRosterView([rec('ok')]);
        assert.isTrue(entry.eligible);
        assert.equals(null, entry.primaryReason);
        assert.equals(null, entry.primaryReasonKey);
    });

    suite.test('剋制分：兵種剋制敵方主力時加分 = unitWeight × 占比；非剋制或非主力為 0', () => {
        const w = loadWeights();
        // 表為 key 剋 value：archer 剋 infantry；敵方主力只有 cavalry → 0
        const archer = computeSortieCounterScore({ units: ['archer'], skillTags: [] }, CAVALRY_ENEMY, TABLE, w.counter);
        assert.equals(0, archer.unitPart);
        assert.lengthEquals(0, archer.mainTargets);
        // cavalry 剋 shield；敵方 shield 占比 0.5 為主力 → unitWeight × 0.5
        const shieldEnemy: SortieEnemyProfile = { unitShare: { shield: 0.5 }, skillTags: [] };
        const cav = computeSortieCounterScore({ units: ['cavalry'], skillTags: [] }, shieldEnemy, TABLE, w.counter);
        assert.equals(w.counter.unitWeight * 0.5, cav.unitPart);
        assert.equals('shield', cav.mainTargets[0]);
    });

    suite.test('剋制分：技能標籤命中敵將技能只加一次；非主力兵種不計', () => {
        const w = loadWeights();
        const minor: SortieEnemyProfile = { unitShare: { shield: 0.05 }, skillTags: ['fire', 'ice'] };
        const b = computeSortieCounterScore({ units: ['cavalry'], skillTags: ['fire', 'ice'] }, minor, TABLE, w.counter);
        assert.equals(0, b.unitPart);
        assert.equals(w.counter.skillWeight, b.skillPart);
    });

    suite.test('一鍵：敵方可剋制者優先於戰力更高者', () => {
        const w = loadWeights();
        const strong = rec('strong', { str: 90, lea: 90 });
        const counterer = rec('counterer', { str: 40, lea: 40, units: ['archer'] });
        // 敵方騎兵主力；此測試表使 archer 剋 cavalry
        const table: SortieCounterTable = { archer: 'cavalry' };
        const input = baseInput([strong, counterer], { counterTable: table });
        const res = buildBestSortieLineup(input, w);
        assert.isTrue(res.ok);
        assert.equals('counterer', res.commander!.id);
        assert.equals('prebattle.reason.counter.unit', res.commander!.reasonKey);
        assert.isTrue(res.commander!.counterScore > 0);
    });

    suite.test('一鍵：無人可剋制時派戰力最高者', () => {
        const w = loadWeights();
        const input = baseInput([rec('a', { str: 60, lea: 60 }), rec('b', { str: 80, lea: 80 }), rec('c', { str: 70, lea: 70 })]);
        const res = buildBestSortieLineup(input, w);
        assert.equals('b', res.commander!.id);
        assert.equals('prebattle.reason.fallback.power', res.commander!.reasonKey);
    });

    suite.test('一鍵：玩家鎖定主將可出戰時直接採用，不再排序', () => {
        const w = loadWeights();
        const input = baseInput([rec('strong', { str: 90, lea: 90 }), rec('locked', { str: 10, lea: 10 })], { lockedCommanderId: 'locked' });
        const res = buildBestSortieLineup(input, w);
        assert.equals('locked', res.commander!.id);
        assert.equals('prebattle.reason.commander.encounterFixed', res.commander!.reasonKey);
        assert.isFalse(res.issues.includes('LOCKED_COMMANDER_UNAVAILABLE'));
    });

    suite.test('一鍵：鎖定主將不可出戰時標記並改走一般排序', () => {
        const w = loadWeights();
        const input = baseInput([rec('strong', { str: 90, lea: 90 }), rec('locked', {}, blocked('in-nurture'))], { lockedCommanderId: 'locked' });
        const res = buildBestSortieLineup(input, w);
        assert.equals('strong', res.commander!.id);
        assert.isTrue(res.issues.includes('LOCKED_COMMANDER_UNAVAILABLE'));
    });

    suite.test('一鍵：不可出戰者絕不入選（即使戰力最高）', () => {
        const w = loadWeights();
        const input = baseInput([rec('best', { str: 99, lea: 99 }, blocked('low-vitality')), rec('ok', { str: 30, lea: 30 })]);
        const res = buildBestSortieLineup(input, w);
        assert.equals('ok', res.commander!.id);
    });

    suite.test('一鍵：同分時新入名冊較新者優先，再依 id', () => {
        const w = loadWeights();
        const oldOne = rec('aaa', { str: 60, lea: 60, enrollSeq: 1 });
        const newOne = rec('zzz', { str: 60, lea: 60, enrollSeq: 9, isNew: true });
        const res = buildBestSortieLineup(baseInput([oldOne, newOne]), w);
        assert.equals('zzz', res.commander!.id);
        const tie = buildBestSortieLineup(baseInput([rec('bbb', { str: 60, lea: 60 }), rec('aaa2', { str: 60, lea: 60 })]), w);
        assert.equals('aaa2', tie.commander!.id);
    });

    suite.test('一鍵：同血統衝突時換次佳，不整個清空', () => {
        const w = loadWeights();
        const input = baseInput([
            rec('cmd', { str: 90, lea: 90, bloodlineId: 'bl-1' }),
            rec('st-same', { int: 99, pol: 99, bloodlineId: 'bl-1' }),
            rec('st-other', { int: 40, pol: 40 }),
        ]);
        const res = buildBestSortieLineup(input, w);
        assert.equals('cmd', res.commander!.id);
        assert.equals('st-other', res.strategist!.id);
        assert.isTrue(res.ok);
    });

    suite.test('一鍵：新將可出戰即納入候選；沒上則列出原因', () => {
        const w = loadWeights();
        const input = baseInput([
            rec('vet', { str: 90, lea: 90 }),
            rec('staff', { int: 90, pol: 90 }),
            rec('aide', { lea: 90, pol: 90 }),
            rec('newbie', { str: 20, lea: 20, int: 20, pol: 20, isNew: true }),
        ]);
        const res = buildBestSortieLineup(input, w);
        assert.equals('vet', res.commander!.id);
        const left = res.newNotPicked.find((n) => n.id === 'newbie');
        assert.equals('no-counter', left!.reason);
    });

    suite.test('一鍵：新將剋制但戰力不及時原因為 power', () => {
        const w = loadWeights();
        const table: SortieCounterTable = { archer: 'cavalry' };
        const input = baseInput(
            [
                rec('vet', { str: 90, lea: 90, units: ['archer'] }),
                rec('staff', { int: 90, pol: 90 }),
                rec('aide', { lea: 90, pol: 90 }),
                rec('newbie', { str: 20, lea: 20, int: 20, pol: 20, isNew: true, units: ['archer'] }),
            ],
            { counterTable: table },
        );
        const res = buildBestSortieLineup(input, w);
        assert.equals('vet', res.commander!.id);
        assert.equals('power', res.newNotPicked.find((n) => n.id === 'newbie')!.reason);
    });

    suite.test('一鍵：虎符只用持有者，剋制主力兵種的虎符優先', () => {
        const w = loadWeights();
        const table: SortieCounterTable = { archer: 'cavalry' };
        const tallies: PreBattleTallyCandidate[] = [
            { cardId: 't-cav', unitType: 'cavalry', rarity: 'mythic' },
            { cardId: 't-arch', unitType: 'archer', rarity: 'normal' },
            { cardId: 't-inf', unitType: 'infantry', rarity: 'legendary' },
        ];
        const res = buildBestSortieLineup(baseInput([rec('c', { str: 60, lea: 60 })], { tallies, counterTable: table }), w);
        assert.equals('t-arch', res.tallyCards[0].cardId);
        assert.isTrue(res.tallyCards[0].counter);
        assert.equals(3, res.tallyCards.length);
        assert.equals(1, res.tallyShortfall);
        assert.isTrue(res.issues.includes('TALLY_SHORTAGE'));
    });

    suite.test('一鍵：候選為空時 ok=false 且不回傳半套陣容', () => {
        const w = loadWeights();
        const res = buildBestSortieLineup(baseInput([rec('captive-one', {}, blocked('captive'))]), w);
        assert.isFalse(res.ok);
        assert.equals(null, res.commander);
        assert.equals(null, res.strategist);
        assert.isTrue(res.issues.includes('NO_COMMANDER'));
    });

    suite.test('一鍵：教學戰覆寫可跳過參謀與後勤', () => {
        const w = loadWeights();
        const input = baseInput([rec('a', { str: 60, lea: 60 }), rec('b', { int: 60, pol: 60 })], { override: { skipStrategist: true, skipDeputy: true } });
        const res = buildBestSortieLineup(input, w);
        assert.isTrue(res.ok);
        assert.equals(null, res.strategist);
        assert.equals(null, res.deputy);
        assert.isFalse(res.issues.includes('NO_STRATEGIST'));
    });

    suite.test('一鍵：同輸入兩次結果完全相同且不改動入參', () => {
        const w = loadWeights();
        const roster = [rec('b', { str: 60, lea: 60 }), rec('a', { str: 60, lea: 60 }), rec('c', { int: 70, pol: 70 })];
        const snapshot = JSON.stringify(roster);
        const first = buildBestSortieLineup(baseInput(roster), w);
        const second = buildBestSortieLineup(baseInput(roster), w);
        assert.equals(JSON.stringify(first), JSON.stringify(second));
        assert.equals(snapshot, JSON.stringify(roster));
    });

    suite.test('權重 JSON version 2 含 counter 區段，缺少時拋錯', () => {
        const w = loadWeights();
        assert.isTrue(w.counter.unitWeight > 0);
        assert.isTrue(w.counter.mainShareThreshold > 0 && w.counter.mainShareThreshold <= 1);
        const good = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../assets/resources/data/prebattle-recommend-weights.json'), 'utf8'));
        assert.throws(() => parsePreBattleWeights({ ...good, counter: undefined }));
    });

    return suite;
}
