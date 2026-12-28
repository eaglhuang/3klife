import * as fs from 'fs';
import * as path from 'path';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService, PLAYER_SAVE_KEY } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { assert, TestSuite } from './TestRunner';
import { LIFE_PLACE_CODES, decodeLifeProfile, encodeLifeProfile, type LifeProfile } from '../assets/scripts/shared/LifeProfileCodec';
import {
    ENCOUNTER_LOG_LIMIT, LIFE_TIER_LIMITS, addLifeEvent, readLifeEncounters, recordLifeEncounters, applyLifeDeaths, effectiveStrength, inheritGrudges, lifeTierFor, normalizeLifeProfileSave, nudgeTrait, putRelation,
    noteLifePlace, readLifeProfile, reconcileGrudge, refuseTeamChance, relationBetween, topInteractionIds, updateLifeProfile, type KinContext, type LifeProfileState,
} from '../assets/scripts/shared/LifeProfileStore';
import { encounterAllowed } from '../assets/scripts/shared/LifeSchedule';
import { record } from '../assets/scripts/shared/LordDeedsStore';
import { decodeLordDict, encodeLordDict } from '../assets/scripts/shared/LordDeedsCodec';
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

    suite.test('不認得的大事代碼只略過那一筆，寫回時原片段保留', () => {
        const dict = ['liu-bei', 'cao-cao'];
        const raw = '1|f|B9|general|0*2|cooking|0S28N1|W1,Z2.1,E3,K4.0';
        const p = decodeLifeProfile(raw, dict)!;
        assert.equals('bigWin,kinDeath', p.events.map((e) => e.type).join(','), '認得的照讀');
        assert.equals('Z2.1,E3', p.unknownEvents!.join(','), '未知片段留著');
        assert.equals(1, p.relations.length, '關係完整');
        assert.equals('general', p.job);
        assert.equals(raw, encodeLifeProfile(p, dict), '往返不遺失');
        assert.equals(0, decodeLifeProfile('1|c||||||Z1.9', dict)!.unknownEvents?.length ?? 0, '超出字典的未知片段不留');

        const s: LifeProfileState = {};
        updateLifeProfile(s, 'me', 'fine', (q) => {
            putRelation(q, { target: 'liu-bei', kind: 'sworn', strength: 90, cause: 'N', season: 1 });
            addLifeEvent(q, { type: 'bigWin', season: 1, target: 'liu-bei' });
        });
        s.lifeProfile!.p!.me += ',Z2.0';
        updateLifeProfile(s, 'me', 'fine', (q) => addLifeEvent(q, { type: 'defeat', season: 3, target: 'cao-cao' }));
        assert.isTrue(s.lifeProfile!.p!.me.endsWith('|W1.0,Z2.0,D3.1'), s.lifeProfile!.p!.me);
        const back = readLifeProfile(s, 'me')!;
        assert.equals(2, back.events.length);
        assert.equals(1, back.relations.length);
        assert.equals(undefined, s.lifeProfile!.p!['me~kept1'], '不當成壞檔');
    });

    suite.test('不認得的大事佔筆數名額：先丟輕的認得大事', () => {
        const s: LifeProfileState = {};
        updateLifeProfile(s, 'me', 'coarse', (q) => addLifeEvent(q, { type: 'bigWin', season: 1, target: '' }));
        s.lifeProfile!.p!.me += ',Z2';
        updateLifeProfile(s, 'me', 'coarse', (q) => addLifeEvent(q, { type: 'married', season: 3, target: '' }));
        assert.isTrue(s.lifeProfile!.p!.me.endsWith('|Z2,M3'), s.lifeProfile!.p!.me);
        updateLifeProfile(s, 'me', 'coarse', (q) => addLifeEvent(q, { type: 'childBorn', season: 4, target: '' }));
        assert.isTrue(s.lifeProfile!.p!.me.endsWith('|M3,B4'), s.lifeProfile!.p!.me);
    });

    suite.test('不認得的新版字典：其他欄位沿用，原字串與原字典保留', () => {
        const s: LifeProfileState = {};
        updateLifeProfile(s, 'me', 'fine', (q) => {
            q.job = 'general';
            nudgeTrait(q, 'martial', 9);
            noteLifePlace(q, 'mil_barracks');
            putRelation(q, { target: 'liu-bei', kind: 'sworn', strength: 90, cause: 'N', season: 1 });
            addLifeEvent(q, { type: 'bigWin', season: 1, target: 'liu-bei' });
        });
        const original = s.lifeProfile!.p!.me;
        const newDict = `2${s.lordDict!.slice(1)}`;
        s.lordDict = newDict;
        const read = readLifeProfile(s, 'me')!;
        assert.equals('general', read.job);
        assert.equals(9, read.traits.martial);
        assert.equals('mil_barracks', read.places[0].id);
        assert.equals(original, s.lifeProfile!.p!.me, '只讀不改');
        updateLifeProfile(s, 'me', 'fine', () => undefined);
        assert.equals(original, s.lifeProfile!.p!['me~kept1'], '原字串保留');
        assert.equals(newDict, s.lordDeeds!['lordDict~kept1'], '原字典保留');
        assert.equals('general', readLifeProfile(s, 'me')!.job, '往返後仍在');
    });

    suite.test('守門：共用字典格式與指紋不可改（改了玩家的關係與大事會消失）', () => {
        // 紅燈＝不要改下面的期望值。舊存檔靠這些值認字典；一變就換代，畫面上的關係與帶對象的大事全部清空。
        const why = '改到字典格式／指紋：舊存檔的關係與大事會被清掉。還原改動，或先做舊格式讀取分支並請總 PM 裁定';
        const ids = ['guan-yu', 'a%b|c,d;e', '_', 'liu-bei'];
        const dict = '1|1j9atyk|guan-yu,a%25b%7Cc%2Cd%3Be,%5F,liu-bei';
        assert.equals(dict, encodeLordDict(ids), why);
        assert.equals(ids.join(' '), decodeLordDict(dict).ids.join(' '), why);
        const s: LifeProfileState = { lordDict: dict, lifeProfile: { d: '4.nxvb2g', p: { me: '1|f|||||3S2iN1|W1.3' } } };
        assert.equals('liu-bei', readLifeProfile(s, 'me')!.relations[0]?.target ?? '', why);
        updateLifeProfile(s, 'me', 'fine', (q) => addLifeEvent(q, { type: 'defeat', season: 1, target: 'new-one' }));
        assert.equals('guan-yu a%b|c,d;e _ liu-bei new-one', decodeLordDict(s.lordDict).ids.join(' '), `只能往後加。${why}`);
        assert.equals('5.1gs65jj', s.lifeProfile!.d, why);
        assert.equals(undefined, s.lifeProfile!.p!['me~kept1'], why);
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

    suite.test('v2 種子：無低於 -40 的宿怨；呂布斬董卓可由敵將陣亡偵測', () => {
        assert.equals('', SEEDS.clampedFeuds.join(','), '沒有要夾到 -40 的宿怨');
        assert.equals('', SEEDS.undetectedEvents.join(','), '前提事件都偵測得到');
        assert.isTrue(SEEDS.upgradesFor('dong-zhuo', 'lu-bu').length > 0, '呂布斬董卓會升級');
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
        // LifeBiographyView：人物小傳唯讀資料層，讀 lifeProfile 排出可見欄位；不寫存檔、不進價格促銷（見 LifeBiographyView.test 唯讀守門）
        // SyncServerRoots：只是伺服器欄位名單（'lifeProfile' 一筆），不讀寫資料
        const allowed = /(shared[\\/](LifeProfile\w+|LifeSchedule|HeroRelationSeeds|LordDeedsStore|LifeBiographyView)|GameSession|PlayerSaveService|SyncDeltaDefer|LifeProfileBattle|ServiceLoader|SyncServerRoots|FuMergeMigration)\.ts$/;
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

    suite.test('容量：300 位塞滿含字典不超過 36 KB，重要關係都在，細的最多 100 位', () => {
        const s: LifeProfileState = {};
        const ids = (data('generals.json') as Array<{ id: string }>).map((g) => g.id);
        const all = ids.concat(Array.from({ length: 300 - ids.length }, (_, i) => `life-child-${i}`));
        const traits = ['work', 'martial', 'study', 'social', 'fun', 'family', 'adventure', 'rest'] as const;
        const vital: Array<[string, string]> = [];
        all.forEach((id, i) => {
            updateLifeProfile(s, id, 'fine', (p) => {
                traits.forEach((t, k) => { p.traits[t] = ((i + k) % 40) - 20 || 5; });
                p.job = 'warrior';
                p.places = [0, 1, 2, 3, 4].map((k) => ({ id: LIFE_PLACE_CODES[k], count: 9 }));
                p.skills = ['cooking', 'fishing', 'calligraphy'];
                for (let k = 0; k < 12; k++) p.relations.push({ target: ids[(i * 7 + k * 13 + 1) % ids.length], kind: k === 0 ? 'sworn' : k === 1 ? 'married' : k === 2 ? 'grudge' : 'companion', strength: k === 2 ? -100 : 55, cause: k === 2 ? 'P' : 'N', season: 12 });
                for (let k = 0; k < 16; k++) p.events.push({ type: 'defeat', season: k, target: ids[(i + k * 3 + 2) % ids.length] });
            });
            for (const k of [0, 1, 2]) vital.push([id, ids[(i * 7 + k * 13 + 1) % ids.length]]);
        });
        const size = JSON.stringify(s.lifeProfile).length + s.lordDict!.length;
        assert.isTrue(size <= 36 * 1024, `${size} 位元組`);
        const read = new Map(all.map((id) => [id, readLifeProfile(s, id)!]));
        assert.equals(100, all.filter((id) => read.get(id)!.tier === 'fine').length, '細的上限');
        assert.isTrue(vital.every(([id, target]) => read.get(id)!.relations.some((r) => r.target === target && !r.brief)), '重要關係完整保留');
        // 再塞滿一季的撞上紀錄（多放，超過上限的丟最舊）
        const log = Array.from({ length: 150 }, (_, i) => ({ selfId: all[299 - i], enemyId: all[i], day: 9000 + i, period: 'night' as const, season: 40 }));
        recordLifeEncounters(s, log, 40, 9149);
        const full = JSON.stringify(s.lifeProfile).length + s.lordDict!.length;
        assert.isTrue(full <= 36 * 1024, `${full} 位元組`);
        assert.equals(ENCOUNTER_LOG_LIMIT, readLifeEncounters(s).length, '紀錄都在');
        assert.isTrue(vital.every(([id, target]) => readLifeProfile(s, id)!.relations.some((r) => r.target === target && !r.brief)), '塞紀錄後重要關係仍在');
        updateLifeProfile(s, all[0], 'fine', (p) => { p.job = 'x'; });
        assert.equals(ENCOUNTER_LOG_LIMIT, readLifeEncounters(s).length, '寫檔案不丟紀錄');
        console.log(`[life-capacity] 300 位 ${size}，加 ${ENCOUNTER_LOG_LIMIT} 筆撞上紀錄 ${full}`);
    });

    suite.test('撞上紀錄：存讀往返，節流跨存讀仍生效', async () => {
        const adapter = new MemoryStorageAdapter();
        const first = new GameSession(77);
        first.setSaveService(new PlayerSaveService(adapter));
        first.startNewGame(77);
        const pair = { selfId: 'guan-yu', enemyId: 'lu-meng', period: 'noon' as const, season: 0 };
        first.recordLifeEncounters([{ ...pair, day: 3 }, { ...pair, day: 9 }], 9);
        await first.save();
        const again = new GameSession(78);
        again.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await again.load(), '讀得回');
        const log = again.lifeEncounterLog();
        assert.equals(JSON.stringify(first.lifeEncounterLog()), JSON.stringify(log), '往返一致');
        assert.equals('9x2', log.map((r) => `${r.day}x${r.count}`).join(','), '每對只留最近一筆、帶次數');
        assert.isTrue(!encounterAllowed(log, 'lu-meng', 'guan-yu', 20, 0), '同一對本季已兩次');
        assert.isTrue(!encounterAllowed(log, 'a', 'b', 9, 0), '全城當天已有');
        assert.isTrue(encounterAllowed(log, 'a', 'b', 10, 0), '別對隔天可以');
    });

    suite.test('撞上紀錄：過季清掉，只留還在間隔天數內的；舊檔沒有就是空的', () => {
        const state: LifeProfileState = {};
        assert.equals(0, readLifeEncounters(state).length, '沒有資料');
        recordLifeEncounters(state, [], 0, 1);
        assert.equals(undefined, state.lifeProfile, '沒紀錄不產生欄位');
        assert.equals(0, readLifeEncounters({ lifeProfile: normalizeLifeProfileSave({ d: 'x', p: { a: '1|c||||||' } }) }).length, '舊檔');
        const at = (day: number, season: number) => ({ selfId: 'a', enemyId: 'b', day, season, period: 'evening' as const });
        recordLifeEncounters(state, [at(10, 0)], 0, 10);
        recordLifeEncounters(state, [at(88, 0), at(10, 0)], 0, 88);
        assert.equals('88x2', readLifeEncounters(state).map((r) => `${r.day}x${r.count}`).join(','), '重送舊的不重算');
        recordLifeEncounters(state, [], 1, 91);
        assert.equals('88', readLifeEncounters(state).map((r) => r.day).join(','), '上一季只留近的');
        recordLifeEncounters(state, [], 1, 100);
        assert.equals(undefined, state.lifeProfile, '清完就沒有欄位');
    });

    suite.test('喪親分量：血親與結義 1、好友 0.6、普通朋友 0.3、沒交情 0', () => {
        const state: LifeProfileState = {};
        const ctx = { parentsOf: (id: string) => (id === 'son' ? ['dead'] : []), spouseOf: () => [], swornOf: (id: string) => (id === 'oath' ? ['dead'] : []), bloodlineOf: () => '' };
        for (const [id, strength] of [['pal', 70], ['mate', 20]] as const) {
            updateLifeProfile(state, id, 'mid', (p) => putRelation(p, { target: 'dead', kind: 'companion', strength, cause: 'N', season: 0 }));
        }
        const out = applyLifeDeaths(state, ctx, [{ victimId: 'dead', killerId: '', slain: false }], ['son', 'oath', 'pal', 'mate', 'other'], 0);
        assert.equals('son:1,oath:1,pal:0.6,mate:0.3', out.weights.map((w) => `${w.who}:${w.weight}`).join(','), '分量');
        assert.equals(0, readLifeProfile(state, 'mate')!.events.length, '普通朋友不寫大事');
    });

    suite.test('喪親分量：血親與結義 1、好友 0.6、普通朋友 0.3、沒交情 0', () => {
        const state: LifeProfileState = {};
        const ctx = { parentsOf: (id: string) => (id === 'son' ? ['dead'] : []), spouseOf: () => [], swornOf: (id: string) => (id === 'oath' ? ['dead'] : []), bloodlineOf: () => '' };
        for (const [id, strength] of [['pal', 70], ['mate', 20]] as const) {
            updateLifeProfile(state, id, 'mid', (p) => putRelation(p, { target: 'dead', kind: 'companion', strength, cause: 'N', season: 0 }));
        }
        const out = applyLifeDeaths(state, ctx, [{ victimId: 'dead', killerId: '', slain: false }], ['son', 'oath', 'pal', 'mate', 'other'], 0);
        assert.equals('son:1,oath:1,pal:0.6,mate:0.3', out.weights.map((w) => `${w.who}:${w.weight}`).join(','), '分量');
        assert.equals(0, readLifeProfile(state, 'mate')!.events.length, '普通朋友不寫大事');
    });

    suite.test('沒有 lifeProfile 的舊存檔正常載入，讀得到預設檔案，之後照常寫入', async () => {
        const adapter = new MemoryStorageAdapter();
        const first = new GameSession(75);
        first.setSaveService(new PlayerSaveService(adapter));
        first.startNewGame(75);
        await first.save();
        const old = JSON.parse(JSON.stringify(await adapter.get<unknown>(PLAYER_SAVE_KEY)));
        delete old.lifeProfile;
        await adapter.set(PLAYER_SAVE_KEY, old);
        const session = new GameSession(76);
        session.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await session.load(), '舊存檔載入');
        assert.equals(null, session.lifeProfileOf('guan-yu'), '尚無紀錄');
        assert.equals(0, session.lifeEncounterLog().length, '沒有撞上紀錄');
        const def = session.lifeProfileOrDefaultOf('guan-yu');
        assert.equals(0, def.relations.length + def.events.length, '預設是空的');
        (session as unknown as { _noteLifeOath(ids: string[]): void })._noteLifeOath(['guan-yu', 'liu-bei']);
        assert.equals(1, session.lifeProfileOf('guan-yu')!.events.length, '照常寫入');
    });

    suite.test('GameSession：知己結親寫進雙方關係與大事', () => {
        const session = new GameSession(73);
        session.startNewGame(73);
        const priv = session as unknown as { _noteLifeOath(ids: string[], kind: 'married'): void };
        priv._noteLifeOath(['guan-yu', 'diao-chan'], 'married');
        const p = session.lifeProfileOf('diao-chan')!;
        assert.equals('married', p.relations[0].kind, '關係');
        assert.equals('married', p.events[0].type, '大事');
    });

    suite.test('GameSession：敵將被我方斬殺，只有有親友關係的我方武將記下', () => {
        const session = new GameSession(74);
        session.startNewGame(74);
        session.setLifeRelationSeeds(SEEDS);
        const roster = ['lu-bu', 'liu-bei', 'zhao-yun'].map((id) => ({ id, templateId: id, name: id, faction: 'player', age: 30, status: 'Active' }));
        const priv = session as unknown as { _noteLifeEnemyDeaths(r: unknown, k: Map<string, string>): void };
        priv._noteLifeEnemyDeaths(roster, new Map([['guan-yu', 'lu-bu']]));
        assert.equals('lu-bu', session.lifeProfileOf('liu-bei')!.relations.find((r) => r.strength === -100)!.target, '結義兄弟記仇');
        assert.equals(null, session.lifeProfileOf('zhao-yun'), '沒關係的不記');
        assert.equals(null, session.lifeProfileOf('guan-yu'), '敵將自己不記');
    });

    return suite;
}
