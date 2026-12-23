import * as fs from 'fs';
import * as path from 'path';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService, PLAYER_SAVE_KEY } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { assert, TestSuite } from './TestRunner';
import { LIFE_PLACE_CODES, decodeLifeProfile, encodeLifeProfile, type LifeProfile } from '../assets/scripts/shared/LifeProfileCodec';
import {
    LIFE_TIER_LIMITS, addLifeEvent, applyLifeDeaths, effectiveStrength, inheritGrudges, lifeTierFor, normalizeLifeProfileSave, nudgeTrait, putRelation,
    readLifeProfile, reconcileGrudge, refuseTeamChance, relationBetween, topInteractionIds, updateLifeProfile, type KinContext, type LifeProfileState,
} from '../assets/scripts/shared/LifeProfileStore';
import { record } from '../assets/scripts/shared/LordDeedsStore';
import { adaptRelationSeeds } from '../assets/scripts/shared/HeroRelationSeeds';
import { NEW_SAVE_ROOTS, expandDeferredRoots } from '../assets/scripts/core/systems/SyncDeltaDefer';
import { lifeKillersOfBattle } from '../assets/scripts/core/systems/LifeProfileBattle';
import { Faction } from '../assets/scripts/core/config/Constants';

const data = (name: string) => JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/resources/data', name), 'utf8'));
const SEEDS = adaptRelationSeeds(data('hero-relationship-seeds-v1.json'), data('historical-relations.json'));

const ctx = (over: Partial<KinContext> = {}): KinContext => ({
    parentsOf: (id) => SEEDS.parentsOf(id),
    spouseOf: (id) => SEEDS.spousesOf(id),
    swornOf: (id) => SEEDS.swornOf(id),
    bloodlineOf: () => '',
    ...over,
});

export function createLifeProfileStoreSuite(): TestSuite {
    const suite = new TestSuite('LifeProfile 資料層、關係、大事與仇恨（PROG-2-12774）');

    suite.test('編解碼往返；壞字串回 null', () => {
        const p: LifeProfile = {
            tier: 'fine', traits: { work: -50, martial: 7, rest: 50 }, job: 'general',
            places: [{ id: LIFE_PLACE_CODES[11], count: 40 }, { id: 'new_place', count: 2 }], skills: ['cook', 'ride'],
            relations: [{ target: 'b', kind: 'grudge', strength: -100, cause: 'O', season: 41 }],
            events: [{ type: 'kinDeath', season: 41, target: 'a' }, { type: 'defeat', season: 2, target: '' }],
        };
        const text = encodeLifeProfile(p, ['a', 'b']);
        assert.equals(JSON.stringify(p), JSON.stringify(decodeLifeProfile(text, ['a', 'b'])), '往返一致');
        assert.equals(null, decodeLifeProfile('1|f|zz', ['a', 'b']), '壞字串');
        assert.equals(null, decodeLifeProfile(text, ['a']), '編號超出字典');
    });

    suite.test('字典壞掉換代後，對象不會指到別人，原字串保留', () => {
        const s: LifeProfileState = {};
        updateLifeProfile(s, 'me', 'mid', (p) => {
            nudgeTrait(p, 'martial', 9);
            putRelation(p, { target: 'enemy-one', kind: 'grudge', strength: -100, cause: 'P', season: 1 });
        });
        const original = s.lifeProfile!.p!.me;
        s.lordDict = 'broken';
        record(s, 'x', { kind: 'gift', target: 'someone-else', season: 1, atSec: 100 });
        const read = readLifeProfile(s, 'me')!;
        assert.equals(0, read.relations.length, '舊編號作廢，不指到 someone-else');
        assert.equals(9, read.traits.martial, '傾向沿用');
        updateLifeProfile(s, 'me', 'mid', (p) => addLifeEvent(p, { type: 'defeat', season: 2, target: 'third' }));
        assert.equals(original, s.lifeProfile!.p!['me~kept1'], '原字串保留');
        assert.equals('third', readLifeProfile(s, 'me')!.events[0].target, '新資料用新字典');
    });

    suite.test('字典只增不改時，互動底層續寫不影響檔案', () => {
        const s: LifeProfileState = {};
        updateLifeProfile(s, 'me', 'mid', (p) => putRelation(p, { target: 't1', kind: 'companion', strength: 30, cause: 'N', season: 1 }));
        record(s, 'me', { kind: 'gift', target: 't2', season: 1, atSec: 100 });
        assert.equals('t1', readLifeProfile(s, 'me')!.relations[0].target, '仍指向 t1');
    });

    suite.test('等級上限、只升不降、永久仇恨不被裁掉', () => {
        const s: LifeProfileState = {};
        updateLifeProfile(s, 'me', 'coarse', (p) => {
            putRelation(p, { target: 'killer', kind: 'grudge', strength: -100, cause: 'P', season: 0 });
            for (let i = 0; i < 9; i++) putRelation(p, { target: `f${i}`, kind: 'companion', strength: 10 + i, cause: 'N', season: 0 });
            for (let i = 0; i < 5; i++) addLifeEvent(p, { type: 'defeat', season: i, target: '' });
        });
        const coarse = readLifeProfile(s, 'me')!;
        assert.equals(LIFE_TIER_LIMITS.coarse.relations, coarse.relations.length, '粗 3 段');
        assert.equals(LIFE_TIER_LIMITS.coarse.events, coarse.events.length, '粗 2 件');
        assert.isTrue(coarse.relations.some((r) => r.target === 'killer'), '深仇保留');
        updateLifeProfile(s, 'me', 'fine', () => undefined);
        updateLifeProfile(s, 'me', 'coarse', () => undefined);
        assert.equals('fine', readLifeProfile(s, 'me')!.tier, '只升不降');
        assert.equals('fine', lifeTierFor({ famed: false, married: false, owned: false }, true), '常互動升細');
        for (let i = 0; i < 25; i++) for (let k = 0; k <= (i < 20 ? 1 : 0); k++) record(s, `g${i}`, { kind: 'gift', season: k, atSec: 100 });
        assert.equals(20, topInteractionIds(s).length, '前 20');
        assert.isFalse(topInteractionIds(s).includes('g24'), '少互動的不在內');
    });

    suite.test('親人被殺：強度依親疏；查不到兇手不產生仇人；病故只記大事', () => {
        const s: LifeProfileState = {};
        const family = ctx({ parentsOf: (id) => (id === 'kid' || id === 'sib' ? (id === 'kid' ? ['dad'] : ['grandpa']) : id === 'dad' ? ['grandpa'] : []), spouseOf: () => [], swornOf: () => [] });
        const out = applyLifeDeaths(s, family, [{ victimId: 'dad', killerId: 'foe', slain: true }], ['kid', 'sib', 'stranger'], 4);
        assert.equals(2, out.grudges.length, '子女與手足');
        assert.equals(-100, readLifeProfile(s, 'kid')!.relations[0].strength, '子女 -100');
        assert.equals(-80, readLifeProfile(s, 'sib')!.relations[0].strength, '手足 -80');
        const unknown = applyLifeDeaths(s, family, [{ victimId: 'dad', killerId: '', slain: true }], ['kid'], 5);
        assert.equals('dad', unknown.missingKiller[0], '回報查不到兇手');
        const s2: LifeProfileState = {};
        applyLifeDeaths(s2, family, [{ victimId: 'dad', killerId: '', slain: false }], ['kid'], 5);
        assert.equals(0, readLifeProfile(s2, 'kid')!.relations.length, '病故沒有仇人');
        assert.equals('kinDeath', readLifeProfile(s2, 'kid')!.events[0].type, '記親人過世');
    });

    suite.test('深仇不淡不可和解；手足會淡；子女繼承對折會淡', () => {
        const s: LifeProfileState = {};
        updateLifeProfile(s, 'mum', 'mid', (p) => {
            putRelation(p, { target: 'a', kind: 'grudge', strength: -100, cause: 'R', season: 0 });
            putRelation(p, { target: 'b', kind: 'grudge', strength: -80, cause: 'B', season: 0 });
        });
        const [a, b] = readLifeProfile(s, 'mum')!.relations;
        assert.equals(-100, effectiveStrength(a, 400), '百年不淡');
        assert.equals(-60, effectiveStrength(b, 40), '手足十年淡 20');
        assert.isFalse(reconcileGrudge(s, 'mum', 'a'), '深仇不可化解');
        assert.equals(2, inheritGrudges(s, 'baby', ['mum'], 0), '繼承兩件');
        const baby = readLifeProfile(s, 'baby')!.relations;
        assert.equals(-50, baby[0].strength, '對折');
        assert.equals(-20, effectiveStrength(baby[0], 40), '繼承的會淡');
        assert.isTrue(reconcileGrudge(s, 'baby', 'a'), '繼承的可和解');
    });

    suite.test('五步推導：血緣先於其他；朋友推一層', () => {
        const s: LifeProfileState = {};
        updateLifeProfile(s, 'a', 'fine', (p) => putRelation(p, { target: 'pal', kind: 'companion', strength: 80, cause: 'N', season: 0 }));
        updateLifeProfile(s, 'pal', 'fine', (p) => putRelation(p, { target: 'foe', kind: 'grudge', strength: -60, cause: 'N', season: 0 }));
        const none = ctx({ parentsOf: () => [], spouseOf: () => [], swornOf: () => [] });
        const two = relationBetween(s, none, 'a', 'foe', 0)!;
        assert.equals(5, two.step, '第五步');
        assert.equals('enemyOfFriend', two.kind, '朋友的仇人');
        assert.equals(1, relationBetween(s, SEEDS && ctx(), 'guan-yin-ping', 'guan-yu', 0, SEEDS)!.step, '血緣第一步');
    });

    suite.test('關羽還在：劉備不拒絕孫權，只是宿怨', () => {
        const s: LifeProfileState = {};
        assert.equals(0, refuseTeamChance(s, ctx(), 'liu-bei', 'sun-quan', 0, SEEDS), '不拒絕同隊');
        const r = relationBetween(s, ctx(), 'liu-bei', 'sun-quan', 0, SEEDS)!;
        assert.equals(-20, r.strength, '宿怨照 v2 baseIntensity -20（不低於 -40）');
        assert.isTrue(relationBetween(s, ctx(), 'liu-bei', 'sun-quan', 16, SEEDS)!.strength > -40, '會淡');
        assert.equals(undefined, s.lifeProfile, '底稿不進存檔');
    });

    suite.test('關羽被孫權方殺死後：劉備、張飛深仇，多年不淡', () => {
        for (const killer of ['sun-quan', 'lu-meng']) {
            const s: LifeProfileState = {};
            applyLifeDeaths(s, ctx(), [{ victimId: 'guan-yu', killerId: killer, slain: true }], ['liu-bei', 'zhang-fei', 'sun-quan', 'guan-yin-ping'], 8, () => 'fine', SEEDS);
            for (const who of ['liu-bei', 'zhang-fei', 'guan-yin-ping']) {
                assert.equals(1, refuseTeamChance(s, ctx(), who, 'sun-quan', 8, SEEDS), `${who} 拒絕孫權（${killer}）`);
                assert.equals(1, refuseTeamChance(s, ctx(), who, 'sun-quan', 408, SEEDS), `${who} 百年後仍拒絕`);
            }
            assert.isFalse(reconcileGrudge(s, 'liu-bei', 'sun-quan'), '不可化解');
        }
        const other: LifeProfileState = {};
        applyLifeDeaths(other, ctx(), [{ victimId: 'guan-yu', killerId: 'cao-cao', slain: true }], ['liu-bei'], 8, () => 'fine', SEEDS);
        assert.equals(0, refuseTeamChance(other, ctx(), 'liu-bei', 'sun-quan', 8, SEEDS), '別人殺的不算孫權頭上');
    });

    suite.test('v2 種子：無低於 -40 的宿怨；呂布斬董卓偵測不到，保持宿怨', () => {
        assert.equals('', SEEDS.clampedFeuds.join(','), '沒有要夾到 -40 的宿怨');
        assert.equals('REL_056:EVT_LU_BU_SLAYS_DONG', SEEDS.undetectedEvents.join(','), '列出偵測不到的前提事件');
    });

    suite.test('種子與既有史實檔沒有衝突；衝突時以既有檔為準', () => {
        assert.equals('', SEEDS.conflicts.join(';'), '目前無衝突');
        const t = adaptRelationSeeds({ seeds: [{ id: 'X', fromId: 'a', toId: 'b', type: '仇', baseIntensity: -90 }] }, { relations: [{ templateA: 'b', templateB: 'a', type: 'SWORN' }] });
        assert.equals(1, t.conflicts.length, '列出衝突');
        assert.equals(0, t.feelingsOf('a').length, '不採用');
    });

    suite.test('兇手推斷：單挑勝方、斬首者為君主', () => {
        const k = lifeKillersOfBattle(
            [{ winner: Faction.Enemy, loser: Faction.Player, winnerGeneralId: 'lu-bu', loserGeneralId: 'me', killed: true, fled: false, tutorial: false }],
            [],
        );
        assert.equals('lu-bu', k.get('me'), '單挑');
        assert.equals(0, lifeKillersOfBattle([], []).size, '沒資料');
    });

    suite.test('存檔整理與舊伺服器延後：lifeProfile 被拒只延後自己', () => {
        assert.equals(undefined, normalizeLifeProfileSave({ p: { a: 1 } }), '非字串丟掉');
        assert.isTrue(NEW_SAVE_ROOTS.includes('lifeProfile'), '在新欄位清單');
        assert.equals('lifeProfile', expandDeferredRoots(['lifeProfile']).join(','), '不連坐字典');
    });

    suite.test('守門：喜愛度與 profile 不進價格、促銷；profile 只在白名單檔案引用', () => {
        const root = path.join(__dirname, '../assets/scripts');
        const files: string[] = [];
        const walk = (dir: string): void => {
            for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
                const full = path.join(dir, e.name);
                if (e.isDirectory()) walk(full);
                else if (e.name.endsWith('.ts')) files.push(full);
            }
        };
        walk(root);
        const allowed = /(shared[\\/](LifeProfile\w+|LifeSchedule|HeroRelationSeeds|LordDeedsStore)|GameSession|PlayerSaveService|SyncDeltaDefer|LifeProfileBattle|ServiceLoader)\.ts$/;
        const users = files.filter((f) => /LifeProfile(Store|Codec)|\blifeProfile\b|lifeProfileOf/.test(fs.readFileSync(f, 'utf8'))).filter((f) => !allowed.test(f));
        assert.equals('', users.join(','), '白名單外引用');
        const money = files.filter((f) => /[\\/]economy[\\/]|Price|Shop|Offer|Market|Promo|Trade|Payment|Gacha/i.test(f));
        assert.isTrue(money.length > 10, '掃到價格相關檔');
        assert.equals('', money.filter((f) => /LifeProfile|lifeProfile|lordBondSummary/.test(fs.readFileSync(f, 'utf8'))).join(','), '價格促銷不讀');
    });

    suite.test('GameSession：陣亡結算產生深仇，存讀往返保留且不改名冊結果', async () => {
        const adapter = new MemoryStorageAdapter();
        const session = new GameSession(71);
        session.setSaveService(new PlayerSaveService(adapter));
        session.startNewGame(71);
        session.setLifeRelationSeeds(SEEDS);
        const g = (id: string, status: string) => ({ id, templateId: id, name: id, faction: 'player', age: 30, status });
        const before = [g('guan-yu', 'Active'), g('liu-bei', 'Active')];
        const after = [g('guan-yu', 'dead'), g('liu-bei', 'Active')];
        const priv = session as unknown as { _settleDeaths(b: unknown, a: unknown, season: number, killers?: Map<string, string>): void };
        priv._settleDeaths(before, after, 3, new Map([['guan-yu', 'lu-meng']]));
        assert.equals('dead', after[0].status, '原結果不改');
        const targets = session.lifeProfileOf('liu-bei')!.relations.map((r) => r.target).sort().join(',');
        assert.equals('lu-meng,sun-quan', targets, '下手的人與主使者');
        await session.save();
        const raw = JSON.parse(JSON.stringify(await adapter.get<unknown>(PLAYER_SAVE_KEY)));
        assert.isTrue(!!raw.lifeProfile?.p?.['liu-bei'], '有寫進存檔');
        const again = new GameSession(72);
        again.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await again.load(), '讀得回');
        assert.equals(targets, again.lifeProfileOf('liu-bei')!.relations.map((r) => r.target).sort().join(','), '往返一致');
    });

    return suite;
}
