/**
 * BattleSkillPreview.test.ts — 放招前傷害預覽（PROG-2-11160）
 *
 * 在真實戰場上：先預覽、再真的施放，逐單位比對扣血與擊破；預覽本身不得改狀態、發事件或消耗亂數。
 * Unity 對照：PlayMode 測試比對 dry-run 與實跑。
 */
import { EVENT_NAMES, Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { TroopUnit } from '../assets/scripts/core/models/TroopUnit';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { listBattleSkillProfiles, resolveBattleSkillTargetMode } from '../assets/scripts/core/systems/BattleSkillProfiles';
import { BattleSkillTargetMode, SkillSourceType } from '../shared/skill-runtime';
import { ANCESTRAL_SPIRIT_LOG } from '../assets/scripts/battle/shared/AncestralSpirit';
import { skillPreviewText } from '../assets/scripts/battle/views/SkillPreviewBadges';
import { TestSuite, assert } from './TestRunner';

function general(id: string, faction: Faction, skillId: string): GeneralUnit {
    return new GeneralUnit({
        id, name: id, faction, hp: 1000, maxSp: 100, initialSp: 100, str: 100, int: 90, lea: 90,
        skillId, battlePrimarySkillId: skillId,
    });
}

interface Rig { ctrl: BattleController; enemies: TroopUnit[]; rolls: { count: number } }

function rig(skillId: string, random: number, hp: number): Rig {
    services().initialize();
    const rolls = { count: 0 };
    services().session.setRandomSource(() => { rolls.count += 1; return random; });
    const ctrl = new BattleController();
    const player = general('caster', Faction.Player, skillId);
    const foe = general('foe', Faction.Enemy, skillId);
    ctrl.initBattle(player, foe);
    player.currentSp = player.maxSp;
    foe.currentSp = 0;
    (ctrl as unknown as { turnManager: { enemyFood: number } }).turnManager.enemyFood = 0;
    assert.equals('ok', ctrl.startGeneralDuel());
    assert.isDefined(ctrl.placeGeneralOnBoard(2, 2));
    const enemies = [[2, 3], [2, 4], [1, 3], [3, 3], [1, 4]].map(([lane, depth], index) => {
        const unit = new TroopUnit(`e${index}`, TroopType.Infantry, Faction.Enemy, { hp, attack: 1, defense: 10, moveRange: 1, attackRange: 1 });
        unit.moveTo(lane, depth);
        ctrl.state.addUnit(unit);
        ctrl.state.getCell(lane, depth)!.occupantId = unit.id;
        return unit;
    });
    return { ctrl, enemies, rolls };
}

function snapshot(ctrl: BattleController): string {
    const units = Array.from(ctrl.state.units.values()).map(u => [u.id, u.currentHp, u.shield, u.lane, u.depth, u.morale, u.isShieldWallActive]);
    const cells: unknown[] = [];
    for (let lane = 0; lane < 5; lane++) for (let depth = 0; depth < 8; depth++) cells.push(ctrl.state.getCell(lane, depth)?.occupantId ?? null);
    const g = ctrl.state.playerGeneral!;
    return JSON.stringify({ units, cells, sp: g.currentSp, vitality: g.vitality, tiles: Array.from(ctrl.state.tileEffects.keys()) });
}

/** 先預覽（驗無副作用）再施放，回傳每個單位的預覽與實際扣血 */
function previewThenCast(skillId: string, random: number, hp: number, setup?: (r: Rig) => void) {
    const r = rig(skillId, random, hp);
    setup?.(r);
    const before = snapshot(r.ctrl);
    const rollsBefore = r.rolls.count;
    const bus = services().event;
    const emit = bus.emit.bind(bus);
    let emitted = 0;
    bus.emit = ((...args: Parameters<typeof emit>) => { emitted += 1; return emit(...args); }) as typeof bus.emit;
    const preview = r.ctrl.previewPlayerSkill(skillId, SkillSourceType.SeedTactic);
    const eventsDuringPreview = emitted;
    assert.equals(before, snapshot(r.ctrl), `${skillId} 預覽不得改戰場`);
    assert.equals(rollsBefore, r.rolls.count, `${skillId} 預覽不得消耗亂數`);
    assert.equals(0, eventsDuringPreview, `${skillId} 預覽不得發事件`);

    const dealt = new Map<string, number>();
    const off = bus.on('unit-damaged', (d: { unitId: string; damage: number }) => dealt.set(d.unitId, (dealt.get(d.unitId) ?? 0) + d.damage));
    const ids = r.enemies.map(u => u.id);
    const cast = r.ctrl.triggerPlayerBattleSkill(skillId, SkillSourceType.SeedTactic, {
        targetMode: resolveBattleSkillTargetMode(skillId, BattleSkillTargetMode.EnemyAll),
    });
    off();
    bus.emit = emit;
    const dead = new Set(ids.filter(id => !r.ctrl.state.units.has(id)));
    return { preview, cast, dealt, dead };
}

function assertMatches(skillId: string, run: ReturnType<typeof previewThenCast>): void {
    const entries = run.preview ?? [];
    for (const [unitId, damage] of run.dealt) {
        const entry = entries.find(e => e.unitId === unitId);
        assert.isDefined(entry, `${skillId} ${unitId} 實際受傷但沒有預覽`);
        assert.isTrue(damage >= entry!.min && damage <= entry!.max, `${skillId} ${unitId} 實際 ${damage} 不在 ${entry!.min}~${entry!.max}`);
    }
    for (const entry of entries) {
        if (entry.min > 0) assert.isTrue(run.dealt.has(entry.unitId), `${skillId} ${entry.unitId} 預覽有傷害但沒打到`);
        if (entry.kill === 'yes') assert.isTrue(run.dead.has(entry.unitId), `${skillId} ${entry.unitId} 預覽可擊破但沒死`);
        if (entry.kill === 'no') assert.isFalse(run.dead.has(entry.unitId), `${skillId} ${entry.unitId} 預覽打不死但死了`);
    }
}

const DAMAGE_SKILLS = listBattleSkillProfiles()
    .filter(p => !p.pendingEffect && ['damage', 'push', 'push-fire'].includes(p.effectKind ?? 'damage'));

export function createBattleSkillPreviewSuite(): TestSuite {
    const suite = new TestSuite('BattleSkillPreview（放招前傷害預覽）');

    suite.test('每個直接傷害戰法：預覽與實際扣血、擊破一致（血厚與血薄、擲骰高低），且無副作用', () => {
        let compared = 0;
        for (const profile of DAMAGE_SKILLS) {
            for (const random of [0.99, 0]) {
                for (const hp of [100000, 60]) {
                    const run = previewThenCast(profile.battleSkillId, random, hp);
                    if (run.cast) compared += run.dealt.size;
                    if (run.cast) assertMatches(profile.battleSkillId, run);
                }
            }
        }
        assert.isTrue(compared > 100, `實際比對筆數 ${compared}`);
    });

    suite.test('沒有隨機成分的招式顯示單一數字，與實際相同', () => {
        const run = previewThenCast('guan-yu-slash', 0.99, 100000);
        assert.isTrue(run.cast && run.dealt.size > 0);
        for (const entry of run.preview!) {
            assert.equals(entry.min, entry.max);
            assert.equals(run.dealt.get(entry.unitId), entry.max);
        }
    });

    suite.test('爆擊招式顯示範圍，上下限就是沒爆與爆擊', () => {
        const plain = previewThenCast('tally-hundred-steps', 0.99, 100000);
        const crit = previewThenCast('tally-hundred-steps', 0, 100000);
        const entry = plain.preview!.find(e => e.min > 0)!;
        assert.isTrue(entry.max > entry.min);
        assert.equals(entry.min, plain.dealt.get(entry.unitId));
        assert.equals(entry.max, crit.dealt.get(entry.unitId));
    });

    suite.test('奧義：攻擊基準與英靈附體（兵力劣勢追加一次）也算進預覽', () => {
        const r = rig('guan-yu-slash', 0.99, 100000);
        const context = (r.ctrl as unknown as { skillDispatcher: { context: Record<string, unknown> } }).skillDispatcher.context;
        context.getUltimateDamageDef = () => ({ slot: 1, scalingStat: 'str' });
        context.getUltBasePowerTable = () => ({ '1': 500 });
        const preview = r.ctrl.previewPlayerSkill('guan-yu-slash', SkillSourceType.Ultimate, 'ult-test')!;
        const hpBefore = new Map(r.enemies.map(u => [u.id, u.currentHp]));
        let echoed = false;
        const off = services().event.on(EVENT_NAMES.BattleSkillNotice, (text: string) => { echoed = echoed || text === ANCESTRAL_SPIRIT_LOG; });
        assert.isTrue(r.ctrl.triggerPlayerBattleSkill('guan-yu-slash', SkillSourceType.Ultimate, {
            targetMode: resolveBattleSkillTargetMode('guan-yu-slash', BattleSkillTargetMode.EnemyAll), ultimateId: 'ult-test',
        }));
        off();
        assert.isTrue(echoed, '兵力劣勢應觸發英靈附體');
        const hit = r.enemies.filter(u => u.currentHp < hpBefore.get(u.id)!);
        assert.isTrue(hit.length > 0);
        assert.equals(hit.length, preview.length);
        for (const unit of hit) assert.equals(hpBefore.get(unit.id)! - unit.currentHp, preview.find(e => e.unitId === unit.id)!.max);
        const seed = rig('guan-yu-slash', 0.99, 100000).ctrl.previewPlayerSkill('guan-yu-slash', SkillSourceType.SeedTactic)!;
        assert.isTrue(preview[0].max > seed[0].max, '奧義攻擊基準應反映在預覽');
        // 用過的奧義不再給預覽
        r.ctrl.state.playerGeneral!.currentSp = r.ctrl.state.playerGeneral!.maxSp;
        assert.isTrue(r.ctrl.previewPlayerSkill('guan-yu-slash', SkillSourceType.Ultimate, 'ult-test') === null);
    });

    suite.test('護盾與傷害連結：與實際結算同一套', () => {
        const run = previewThenCast('cao-cao-tactics', 0.99, 80, ({ ctrl, enemies }) => {
            enemies.forEach(u => { u.shield = 30; });
            ctrl.state.setDamageLink({ primaryUnitUid: 'e0', linkedUnitUids: ['e1', 'e2'], shareRatio: 0.5, battleSkillId: 'link-test' });
        });
        assert.isTrue(run.cast);
        assertMatches('cao-cao-tactics', run);
    });

    suite.test('不直接扣血的招式不給預覽', () => {
        const other = listBattleSkillProfiles().find(p => p.effectKind === 'heal' && !p.pendingEffect)!;
        assert.isTrue(rig(other.battleSkillId, 0.5, 100).ctrl.previewPlayerSkill(other.battleSkillId, SkillSourceType.SeedTactic) === null);
    });

    suite.test('標示文字：範圍、可擊破、可能擊破、免傷', () => {
        const tr = (key: string) => key.split('.').pop()!;
        const base = { unitId: 'a', min: 5, max: 5, kill: 'no' as const, blocked: false };
        assert.equals('-5', skillPreviewText(base, tr));
        assert.equals('-5~9\nmaybe_kill', skillPreviewText({ ...base, max: 9, kill: 'maybe' }, tr));
        assert.equals('-5\nkill', skillPreviewText({ ...base, kill: 'yes' }, tr));
        assert.equals('blocked', skillPreviewText({ ...base, blocked: true }, tr));
    });

    return suite;
}
