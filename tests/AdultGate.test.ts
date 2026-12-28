/** 戀愛、結親、喝酒只給成年人：每個入口各驗 17 歲擋、18 歲過、年齡不明擋 */
import { readFileSync, readdirSync, statSync } from 'fs';
import { join, relative } from 'path';
import { assert, TestSuite } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { isAdultAge } from '../assets/scripts/core/systems/AdultGate';
import { PairDialogueService } from '../assets/scripts/core/dialogue/PairDialogueService';
import { DRINKING_BEHAVIORS, pickOfflineBehavior } from '../assets/scripts/core/systems/OfflinePersonalityBehavior';
import { DRINKING_EVENTS, rollSeasonPersonalityEvents } from '../assets/scripts/core/systems/SeasonPersonalityEvents';
import { normalizeLifeStoryRules, planLifeStory } from '../assets/scripts/core/life/LifeStoryPlanner';
import { LifeHappeningLog } from '../assets/scripts/core/life/LifeHappening';
import { assignVenueDoings } from '../assets/scripts/ui/life/LifeVenueDoings';
import { activityOf } from '../assets/scripts/ui/life/LifeStreetModel';
import { routineAgeOf } from '../assets/scripts/core/life/LifeRoutine';
import { formulaScheduleProvider, zeroTraits } from '../assets/scripts/shared/LifeSchedule';
import { adaptHeroScheduleTable } from '../assets/scripts/shared/HeroScheduleTable';
import { isApiFail } from '../assets/scripts/shared/api/ApiProtocol';
import worksData from '../assets/resources/data/life-skill-works.json';

const ROOT = join(__dirname, '..');
const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8');
const generals = JSON.parse(read('assets/resources/data/generals.json')) as GeneralConfig[];
const json = (name: string): Record<string, unknown> => JSON.parse(read(`assets/resources/data/${name}.json`)) as Record<string, unknown>;

/** 17 擋、18 過、不明擋 */
const AGES: ReadonlyArray<readonly [number | undefined, boolean]> = [[17, false], [18, true], [undefined, false]];
/** 提親與所有婚配雙方滿 18：17 擋、18 過、不明擋（使用者 12/28 21:04，PROG-2-12717） */
const ROMANCE_AGES: ReadonlyArray<readonly [number | undefined, boolean]> = [[17, false], [18, true], [undefined, false]];

const GIRL = 'diao-chan';

async function newSession(girlAge: number | undefined) {
    const session = new GameSession(5);
    session.setRosterStore(new InMemoryRosterStore());
    session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    session.setAutoSave(false);
    session.setRandomSource(() => 0.5);
    const templates = generals.map((g) => (g.id === GIRL ? { ...g, age: girlAge } as GeneralConfig : g));
    session.setGeneralTemplates(templates);
    session.configureFamily({ ...json('family-config'), spouseCapByHallLevel: { '1': 4, '2': 4, '3': 4, '4': 4, '5': 4 } });
    session.configureOccupancyMatrix(json('occupancy-matrix'));
    await session.startNewGameWithStarters(5, templates, {});
    const holder = session as unknown as { _rivals: { nations: Array<{ id: string; officerRoster?: unknown }> } };
    holder._rivals = { nations: holder._rivals.nations.map((n) => (n.id === 'wei' ? { ...n, officerRoster: { officers: [{ generalId: GIRL }], tallies: [] } } : n)) };
    session.giftFemale(GIRL, 100);
    return session;
}

function tsFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
        const full = join(dir, name);
        return statSync(full).isDirectory() ? tsFiles(full) : full.endsWith('.ts') ? [full] : [];
    });
}

export function createAdultGateSuite(): TestSuite {
    const suite = new TestSuite('AdultGate（戀愛與喝酒只給成年人）');

    suite.test('共用判定：未滿 18 與年齡不明都不放行', () => {
        for (const [age, ok] of AGES) assert.equals(ok, isAdultAge(age), String(age));
        assert.equals(false, isAdultAge(Number.NaN));
        assert.equals(false, isAdultAge('30'));
    });

    suite.test('提親門檻、結緣納配偶、本機命令（滿 18）', async () => {
        for (const [age, ok] of ROMANCE_AGES) {
            const session = await newSession(age);
            assert.equals(ok, session.bondMarriageThreshold(GIRL) !== null, `門檻 ${age}`);
            const bundle = createLocalApi(new PlayerSaveService(new MemoryStorageAdapter()), { now: () => 1_000 });
            bundle.setFamilyHost(session.spouseHost);
            const out = await bundle.api.cmd('family.enrollSpouse', { source: 'bond', generalId: GIRL }, { idemKey: `ag:${age}` });
            assert.equals(ok, !isApiFail(out), `命令 ${age}`);
            const direct = (await newSession(age)).enrollBondSpouse(GIRL);
            assert.equals(ok, direct.ok, `執行端 ${age}`);
        }
    });

    suite.test('生成型／求親配偶的寫入點 enrollSpouse（滿 18，使用者 12/28 21:04）', async () => {
        for (const [age, ok] of ROMANCE_AGES) {
            const session = await newSession(30);
            const spouse = { ...(generals.find((g) => g.id === GIRL) as GeneralConfig), id: `spouse-${age}`, age } as GeneralConfig;
            assert.equals(ok, session.enrollSpouse(spouse).ok, String(age));
        }
    });

    suite.test('實際年齡以名冊為準，不讀成年模板', async () => {
        const session = await newSession(30);
        const template = generals.find((g) => (g.age ?? 0) >= 25 && !session.actualAgeOf(g.id + '-none') && !(session as unknown as { _roster: { getAll(): GeneralConfig[] } })._roster.getAll().some((r) => r.id === g.id)) as GeneralConfig;
        assert.equals(template.age, session.actualAgeOf(template.id), '不在名冊用模板');
        session.enrollGenerals([{ ...template, age: 15 } as GeneralConfig]);
        assert.equals(15, session.actualAgeOf(template.id), '在名冊用名冊那筆（少年版）');
        assert.equals(false, session.isAdultGeneral(template.id));
        assert.equals(false, session.isAdultGeneral('no-such-person'));
    });

    suite.test('名酒宴飲：任一方未成年回 underage', async () => {
        for (const [age, ok] of AGES) {
            const session = await newSession(age);
            const adult = generals.find((g) => (g.age ?? 0) >= 18 && g.id !== GIRL) as GeneralConfig;
            const out = await session.holdWineBanquet('no-wine-here', adult.id, GIRL);
            assert.equals(ok, !(out.ok === false && out.reason === 'underage'), String(age));
        }
    });

    suite.test('含酒的作品不能送未成年，作品留著', async () => {
        const skills = (worksData as unknown as { skills: Record<string, unknown> }).skills;
        const wine = Object.keys(skills).find((k) => JSON.stringify(skills[k]).includes('tag_wine')) as string;
        for (const [age, ok] of AGES) {
            const session = await newSession(age);
            let taken = 0;
            (session as unknown as { _lifeWorks: unknown })._lifeWorks = {
                work: () => ({ uid: 'w', heirloom: false, quality: 1, recipeId: 'r', makers: [{ skillId: wine }] }),
                take: () => { taken += 1; },
            };
            const out = await session.giftLifeWork(GIRL, 'w');
            assert.equals(ok, out !== null, String(age));
            assert.equals(ok ? 1 : 0, taken);
        }
    });

    suite.test('配對閒聊整組（夫妻、約喝酒）不給未成年', async () => {
        for (const [age, ok] of AGES) {
            const svc = new PairDialogueService({
                loader: { load: async () => ({ 'a__b': { relation: '夫妻', lines: [{ A: '喝一杯', B: '好' }] } }), release: () => undefined },
                locale: () => 'zh-TW',
                isAdult: (id) => isAdultAge(id === 'a' ? 30 : age),
            });
            await svc.ensure();
            assert.equals(ok, svc.hasPair('a', 'b'), String(age));
            assert.equals(ok, svc.pick('b', 'a') !== null);
            assert.equals(ok, svc.relationOf('a', 'b') !== null);
        }
    });

    suite.test('離線行為：抽不到喝酒', () => {
        for (const [age, ok] of AGES) {
            const seen = new Set<string>();
            for (const p of ['Loyal', 'Brave', 'Wise', 'Playful'] as const) {
                for (let i = 0; i < 20; i++) seen.add(pickOfflineBehavior(p, () => i / 20, isAdultAge(age)));
            }
            assert.equals(ok, DRINKING_BEHAVIORS.some((d) => seen.has(d)), String(age));
        }
    });

    suite.test('季節索酒、熱酒：抽不到未成年頭上', () => {
        const brave = generals.find((g) => g.id === 'zhang-fei') as GeneralConfig;
        for (const [age, ok] of AGES) {
            let drank = false;
            for (let season = 0; season < 40; season++) {
                let n = season;
                const state = rollSeasonPersonalityEvents([{ ...brave, age, status: 'Active' } as never], season, () => ((n = (n * 37 + 11) % 101) / 101));
                drank = drank || state.pending.some((e) => DRINKING_EVENTS.includes(e.eventId));
            }
            // 年齡不明沿用舊行為可被抽到非酒類事件，但酒類一律不行
            assert.equals(ok, drank, String(age));
        }
    });

    suite.test('作息：未成年排不到喝酒', () => {
        const table = adaptHeroScheduleTable(JSON.parse(read('assets/resources/data/hero-daily-schedule-spring.json')));
        for (const [age, ok] of AGES) {
            let drank = false;
            for (let seed = 0; seed < 12 && !drank; seed++) {
                const out = formulaScheduleProvider.plan({
                    seed: `ag${seed}`, startDay: 1, days: 30, season: 0, table, events: [],
                    subject: { id: 'x', name: 'x', age: age as number, persona: 'P_BOLD', role: 'warrior', married: false, sociability: 60, innate: zeroTraits(), delta: {} },
                });
                drank = out.slots.some((s) => s.activity.startsWith('drink'));
            }
            assert.equals(ok, drank, String(age));
        }
        assert.equals('少年', routineAgeOf(undefined));
    });

    suite.test('畫面：未成年不分到喝酒動作、街景不冒喝酒符號', () => {
        for (const [age, ok] of AGES) {
            const adult = () => isAdultAge(age);
            assert.equals(ok, assignVenueDoings('mkt_tavern', ['a'], {}, adult).a === 'drink', `閒著 ${age}`);
            assert.equals(ok, assignVenueDoings('mkt_tavern', ['a'], { a: 'drink' }, adult).a === 'drink', `行程 ${age}`);
            const many = assignVenueDoings('mkt_tavern', ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], {}, adult);
            assert.equals(ok, Object.values(many).includes('drink'), `多人 ${age}`);
            const cfg = { sleepScenes: [], sleepSlots: [], activityByScene: { mkt_tavern: 'drink' }, defaultActivity: 'stroll' } as never;
            assert.equals(ok ? 'drink' : 'stroll', activityOf(cfg, 'mkt_tavern', 1, adult()));
        }
    });

    suite.test('大街故事：酒、醉、吃醋不演未成年', () => {
        const rules = normalizeLifeStoryRules(json('life-story-rules') as never);
        const sensitive = rules.rules.filter((r) => r.kind === 'drink' || r.kind === 'drunk' || r.kind === 'jealous').map((r) => r.id);
        for (const [age, ok] of AGES) {
            const only = { ...rules, rules: rules.rules.filter((r) => r.id === 'drink_tavern') };
            const ctx = {
                actors: [{ id: 'a', personality: 'Playful', mood: 0, needs: { hunger: 50, sleep: 50, fun: 50, social: 0 }, sceneId: 'mkt_tavern', busy: false, short: false }],
                affinityOf: () => 0, openScenes: ['mkt_tavern'], season: 1, slotSeq: 1, atSec: 0,
                pairBlocked: () => false, actorBlocked: () => false, isAdult: () => isAdultAge(age),
            } as never;
            const plan = planLifeStory('small', ctx, new LifeHappeningLog(), only, () => 0);
            assert.equals(ok, plan !== null, String(age));
        }
        assert.isTrue(sensitive.includes('drink_tavern') && sensitive.includes('jealous_after_gift'));
    });

    suite.test('劇場與美女大會只給成年人', () => {
        assert.isTrue(read('assets/scripts/ui/life/cocos/LifeStoryHost.ts').includes('isAdultId(a.realId) && !a.busy'));
        const session = read('assets/scripts/core/managers/GameSession.ts');
        assert.isTrue(session.includes('.filter((o) => this.isAdultGeneral(o.generalId))'));
        assert.isTrue(session.includes("g.gender === '女' && isAdultAge(g.age)"));
    });

    suite.test('配偶寫入點都在過了判定的方法裡（新增提親入口沒過判定就紅）', () => {
        const scripts = join(ROOT, 'assets/scripts');
        const bad: string[] = [];
        let found = 0;
        for (const file of tsFiles(scripts)) {
            const source = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
            const rel = relative(scripts, file).replace(/\\/g, '/');
            for (let at = source.indexOf('.addSpouse('); at >= 0; at = source.indexOf('.addSpouse(', at + 1)) {
                found += 1;
                const start = Math.max(source.lastIndexOf('\n    public ', at), source.lastIndexOf('\n    private ', at));
                if (rel !== 'core/managers/GameSession.ts' || !/isAdultAge\(|isAdultGeneral\(|isRomanceAge\(|isRomanceAgeGeneral\(/.test(source.slice(start, at))) bad.push(`${rel}@${at}`);
            }
        }
        assert.isTrue(found >= 2, '找不到寫入點，掃描條件失效');
        assert.equals('', bad.join());
    });

    suite.test('畫面端入口有接上判定', () => {
        const must: ReadonlyArray<readonly [string, string]> = [
            ['ui/life/cocos/LifeProtoScene.ts', 'if (!session.isRomanceAgeGeneral(realId)) return;'],
            ['ui/life/cocos/LifeProtoScene.ts', 'session.actualAgeOf(realId)'],
            ['ui/scenes/LobbyScene.ts', 'if (!session.isRomanceAgeGeneral(targetId))'],
            ['ui/scenes/LobbyScene.ts', 'isAdult: (id) => session().isAdultGeneral(id)'],
            ['ui/core/OathHallController.ts', 'members.every((id) => this.deps.isAdult(id))'],
            ['ui/core/HallPairTalkRunner.ts', 'isAdultId(a) && isAdultId(b)'],
            ['ui/life/cocos/LifeStoryHost.ts', "s.sceneId !== 'mkt_tavern' || isAdultId(s.realId)"],
        ];
        for (const [file, text] of must) assert.isTrue(read(`assets/scripts/${file}`).includes(text), `${file}：${text}`);
        const rules = (json('life-story-rules') as { rules: Array<{ kind: string; scenes: string[] }> }).rules;
        for (const r of rules.filter((x) => x.kind === 'drink' || x.kind === 'drunk')) assert.equals('mkt_tavern', r.scenes.join());
    });

    return suite;
}
