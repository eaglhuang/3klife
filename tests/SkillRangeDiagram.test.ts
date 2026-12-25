/**
 * SkillRangeDiagram — 招式解說卡的範圍資料。
 * 文字效果奧義的宣告（OUGI_RANGES）必須與實際施放影響到的部隊一致，改效果沒改宣告就會失敗。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { OUGI_LITERAL_EFFECTS } from '../assets/scripts/battle/runtime/OugiLiteralEffects';
import { OUGI_TEXT_EFFECTS } from '../assets/scripts/battle/runtime/OugiTextEffects';
import { OUGI_RANGES } from '../assets/scripts/battle/shared/OugiRanges';
import { explainTactic, explainUltimate } from '../assets/scripts/battle/shared/SkillExplainBuilder';
import { ultimateAttackOf } from '../assets/scripts/core/systems/UltimateDamage';
import { EXAMPLE_UNITS, FALLEN_UNITS, ougiRoleTargets, skillRangeDiagram } from '../assets/scripts/battle/shared/SkillRangeDiagram';
import { resolveBattleSkillProfile } from '../assets/scripts/battle/skills/BattleSkillProfiles';
import { seedUltimateDataForHeadless } from '../assets/scripts/battle/views/BattleSceneLoader';
import { Faction, StatusEffect, TroopType } from '../assets/scripts/core/config/Constants';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { GeneralUnit, type GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { TroopUnit } from '../assets/scripts/core/models/TroopUnit';
import { SkillSourceType, type CanonicalTacticDefinition, type CanonicalUltimateDefinition } from '../assets/scripts/shared/SkillRuntimeContract';

const load = <T>(file: string): T[] => (JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', 'master', file), 'utf-8')) as { data: T[] }).data;
const ULTIMATES = load<CanonicalUltimateDefinition>('ultimate-definitions.json');
const TACTICS = load<CanonicalTacticDefinition>('tactic-library.json');

function general(id: string, faction: Faction, cha: number): GeneralUnit {
    return new GeneralUnit({
        id, name: id, faction, hp: 100000, maxSp: 100, initialSp: 0, str: 90, int: 80, lea: 70, cha,
        skillId: 'none', battlePrimarySkillId: 'none', tacticSlots: [],
    } as unknown as GeneralConfig);
}

/** 把示範盤面搬成真的戰場 */
function exampleBattle(ally = TroopType.Infantry): { ctrl: BattleController; units: Map<string, TroopUnit> } {
    services().initialize();
    services().session.setRandomSource(() => 0);
    seedUltimateDataForHeadless(ULTIMATES, {});
    const ctrl = new BattleController();
    ctrl.initBattle(general('p', Faction.Player, 90), general('e', Faction.Enemy, 60));
    const mine = ctrl.state.playerGeneral!;
    mine.currentSp = mine.maxSp;
    ctrl.state.enemyGeneral!.vitality = ctrl.state.enemyGeneral!.maxVitality;
    const units = new Map<string, TroopUnit>();
    const add = (id: string, faction: Faction, lane: number, depth: number, attack: number): TroopUnit => {
        const u = new TroopUnit(id, faction === Faction.Player ? ally : TroopType.Infantry, faction, { hp: 1000, attack, defense: 0, moveRange: 0, attackRange: 1 });
        u.moveTo(lane, depth);
        ctrl.state.addUnit(u);
        units.set(id, u);
        return u;
    };
    for (const f of FALLEN_UNITS) {
        const u = add(f.id, Faction.Player, f.lane, f.depth, 100);
        u.currentHp = 0;
        ctrl.state.removeUnit(u.id);
    }
    for (const e of EXAMPLE_UNITS) {
        const u = add(e.id, e.side === 'ally' ? Faction.Player : Faction.Enemy, e.lane, e.depth, e.attack);
        u.currentHp = Math.floor(1000 * e.hpRatio);
        if (e.buffed) u.shield = 50;
    }
    const internals = ctrl as unknown as { playerGeneralUnitId: string | null; enemyGeneralUnitId: string | null };
    internals.playerGeneralUnitId = 'me';
    internals.enemyGeneralUnitId = 'boss';
    return { ctrl, units };
}

const sorted = (ids: Iterable<string>): string => Array.from(new Set(ids)).sort().join(',');

export function createSkillRangeDiagramSuite(): TestSuite {
    const suite = new TestSuite('SkillRangeDiagram (招式解說卡範圍)');

    suite.test('每個文字效果奧義都有範圍宣告，不多不少', () => {
        assert.equals(sorted([...Object.keys(OUGI_TEXT_EFFECTS), ...Object.keys(OUGI_LITERAL_EFFECTS), 'ult-cao-cao-4']), sorted(Object.keys(OUGI_RANGES)));
    });

    /** 對全隊生效、不改個別部隊狀態的效果：看戰場旗標 */
    const TEAM_FLAG: Readonly<Record<string, (ctrl: BattleController) => boolean>> = {
        'ult-sun-quan-5': (c) => c.state.ougi.riverPlainBoost.has(Faction.Player),
        'ult-zhuge-liang-2': (c) => c.state.ougi.absorbRanged.has(Faction.Player),
        'ult-guo-jia-1': (c) => c.state.enemyGeneral!.vitality < c.state.enemyGeneral!.maxVitality,
    };
    const aura = (c: BattleController): boolean => !!c.state.getTeamAura(Faction.Player);
    const burst = (c: BattleController): boolean => !!c.state.getSelfBurst(Faction.Player);
    /** 整隊或主將自己的加成：不改個別部隊狀態，圖上宣告的對象不列入逐支比對 */
    const TEAM_ONLY: Readonly<Record<string, (ctrl: BattleController) => boolean>> = {
        'ult-cao-cao-1': aura, 'ult-guan-yu-4': aura, 'ult-zhao-yun-4': aura, 'ult-sima-yi-5': aura, 'ult-sun-quan-2': aura, 'ult-liu-bei-2': aura,
        'ult-zhang-fei-2': burst, 'ult-zhao-yun-1': burst,
        'ult-zhuge-liang-3': (c) => c.state.ougi.fireproof.has(Faction.Player),
        'ult-diao-chan-3': (c) => !!c.state.getMassDebuff(Faction.Enemy),
        'ult-cao-zhi-3': () => true,
    };
    /** 主要效果（hit）實際落在誰身上 */
    const stunned = (u: TroopUnit): boolean => services().buff.hasBuff(u.id, StatusEffect.Stun);
    const HIT_SIGN: Readonly<Record<string, (u: TroopUnit, ctrl: BattleController) => boolean>> = {
        'ult-lu-bu-5': (u) => u.id.startsWith('f') && !u.id.startsWith('fallen') && u.currentHp < 300,
        'ult-sima-yi-1': (u, c) => c.state.ougi.marks.has(u.id),
        'ult-sima-yi-3': (u) => u.id.startsWith('f') && !u.id.startsWith('fallen') && u.faction === Faction.Player,
        'ult-zhao-yun-2': (u) => u.id.startsWith('a') && u.currentHp === 1000,
        'ult-diao-chan-1': stunned,
        'ult-cao-zhi-2': stunned,
        'ult-zhuge-liang-1': (u) => u.isDead() && !u.id.startsWith('fallen'),
        'ult-diao-chan-4': (u) => u.isDead() && !u.id.startsWith('fallen'),
    };

    for (const [id, range] of Object.entries(OUGI_RANGES)) {
        suite.test(`${id}：宣告的對象＝實際施放影響到的部隊`, () => {
            // 坐斷東南的圖畫的是弓兵射擊
            const { ctrl, units } = exampleBattle(id === 'ult-sun-quan-2' ? TroopType.Archer : undefined);
            const buffs = services().buff;
            const shot = (u: TroopUnit): string => JSON.stringify([
                u.currentHp, u.shield, u.lane, u.depth, u.faction, u.morale,
                buffs.getBuffs(u.id).map((b) => b.effect).sort(), ctrl.state.ougi.marks.has(u.id), ctrl.state.ougi.charmed.has(u.id),
                ctrl.state.ougi.shocks.has(u.id), ctrl.state.ougi.dodge.has(u.id),
                Array.from(ctrl.state.ougi.stealth.values()).some((s) => s.unitId === u.id),
            ]);
            const before = new Map(Array.from(units, ([key, u]) => [key, shot(u)]));
            const def = ULTIMATES.find((u) => u.id === id)!;
            assert.isTrue(ctrl.triggerPlayerBattleSkill(def.battleSkillId as string, SkillSourceType.Ultimate, { targetMode: def.targetMode as never, ultimateId: id }), '應施放成功');

            const roles = range.affect ? [range.hit, range.affect] : [range.hit];
            const flagged = TEAM_FLAG[id];
            if (id in TEAM_FLAG) assert.isTrue(flagged(ctrl), '全隊效果應生效');
            if (id in TEAM_ONLY) assert.isTrue(TEAM_ONLY[id](ctrl), '整隊加成應生效');
            const declared = roles.filter((r) => !(id in TEAM_ONLY && r.pick !== 'minions' && r.pick !== 'nearest-foe') && !(id in TEAM_FLAG && (r.pick === 'foe-general' || (r.pick === 'allies' && id !== 'ult-guo-jia-1'))))
                .flatMap((r) => ougiRoleTargets(r).units.map((u) => u.id));
            const touched = Array.from(units).filter(([key, u]) => shot(u) !== before.get(key)).map(([key]) => key);
            // 自身附帶得到的好處不畫在圖上：張飛的震源、孫權搶來的護盾、曹植的閃避；昭烈仁政施放時主將本來就滿血
            const extra = ['ult-zhang-fei-5', 'ult-sun-quan-3', 'ult-cao-zhi-2', 'ult-liu-bei-3'].indexOf(id) >= 0 ? ['me'] : [];
            assert.equals(sorted([...declared, ...extra]), sorted([...touched, ...extra]));

            const sign = HIT_SIGN[id];
            if (id in HIT_SIGN) assert.equals(sorted(ougiRoleTargets(range.hit).units.map((u) => u.id)), sorted(Array.from(units.values()).filter((u) => sign(u, ctrl)).map((u) => u.id)));
            const gate = roles.some((r) => r.pick === 'foe-gate');
            assert.equals(gate, ctrl.state.ougi.reinforceLimit.has(Faction.Enemy), '限增援要與宣告一致');
            assert.equals(roles.some((r) => r.pick === 'whole-board'), ctrl.state.ougi.water !== null, '水域要與宣告一致');
        });
    }

    suite.test('全部奧義與戰法都組得出解說卡：有施放者、有命中格、文字不空', () => {
        const cards = [
            ...ULTIMATES.map((u) => [u.id, explainUltimate(u)] as const),
            ...TACTICS.map((t) => [t.id, explainTactic(t, '說明一句。第二句')] as const),
        ];
        const bad = cards.filter(([, c]) => !c || !c.name || !c.line || !c.power.zh || !c.cost.zh || !c.diagram.cells.some((cell) => cell.role === 'hit')).map(([id]) => id);
        assert.equals('', bad.join(','));
    });

    suite.test('武力、智力型奧義的威力百分比，要等於戰場上的奧義攻擊基準', () => {
        const table = { '1': 200, '2': 300, '3': 400, '4': 500, '5': 700 };
        const bad: string[] = [];
        let checked = 0;
        for (const u of ULTIMATES) {
            const card = explainUltimate(u, { basePower: table, level: 2 });
            const real = ultimateAttackOf(u.slot ?? 0, table, u.scalingStat, { str: 1000, int: 1000 }, 2);
            const shown = /^battle\.explain\.power\.(str|int)(_hits)?$/.exec(card?.power.key ?? '');
            if (!shown || real === null) continue;
            checked += 1;
            const stages = resolveBattleSkillProfile(u.battleSkillId as string)!.hitStageMultipliers ?? [1];
            const total = real * stages.reduce((sum, n) => sum + n, 0);
            if (shown[1] !== u.scalingStat || Math.abs(Number(card!.power.args![0]) * 10 - total) > 6) bad.push(`${u.id}:${card!.power.args![0]}`);
        }
        assert.isTrue(checked > 20, `只比到 ${checked} 招`);
        assert.equals('', bad.join(','));
    });

    suite.test('直線、扇形、範圍照 profile 畫；擊退招附箭頭', () => {
        const cellsOf = (id: string): number => skillRangeDiagram(resolveBattleSkillProfile(id))!.cells.filter((c) => c.role === 'hit').length;
        assert.equals(2, cellsOf('guan-yu-slash'));
        assert.equals(9, cellsOf('zhuge-liang-storm'));
        const push = TACTICS.map((t) => resolveBattleSkillProfile(t.battleSkillId as string)).find((p) => p?.effectKind === 'push')!;
        assert.isTrue(skillRangeDiagram(push)!.moves.length > 0);
    });

    return suite;
}
