/** 當家未成年（或年齡不明）：所有成親／提親／說親／聯姻入口不成立，扣款前就擋、狀態不變 */
import { setAffection } from './AffectionRig';
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { configureFirstYearFlow } from '../assets/scripts/core/systems/FirstYearFlow';
import type { MarriageProposal } from '../assets/scripts/core/systems/MarriageProposal';
import { HOUSEHOLD_MINOR_TEXT, HOUSEHOLD_UNSET_TEXT, isLineBlockedFor, setHouseholdAdultSource } from '../assets/scripts/core/systems/AdultGate';
import { pickStartingLead } from '../assets/scripts/core/services/StarterRosterService';
import { regionCardsFor, OUTING_REGIONS } from '../assets/scripts/core/outing/OutingRegionEvents';
import { weddingGuestActions } from '../assets/scripts/ui/coreux/WeddingGuestLayout';
import { OathHallController } from '../assets/scripts/ui/core/OathHallController';
import { DEFAULT_OATH_CONFIG } from '../assets/scripts/core/systems/OathConfig';
import { setLifeBondsEnabled } from '../assets/scripts/core/life/LifeBonds';
import { MarriageProposalPopupController } from '../assets/scripts/ui/core/MarriageProposalPopupController';
import { isApiFail } from '../assets/scripts/shared/api/ApiProtocol';

const read = (name: string): any => JSON.parse(readFileSync(join(__dirname, '..', 'assets/resources/data', `${name}.json`), 'utf8'));
const generals = read('generals') as GeneralConfig[];
const GIRL = 'diao-chan';

async function newSession(rework = false, gift = true): Promise<GameSession> {
    configureFirstYearFlow({ firstYearRework: rework });
    const session = new GameSession(5);
    session.setRosterStore(new InMemoryRosterStore());
    session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    session.setAutoSave(false);
    session.setRandomSource(() => 0.5);
    session.setGeneralTemplates(generals);
    session.configureFamily({ ...read('family-config'), spouseCapByHallLevel: { '1': 9, '2': 9, '3': 9, '4': 9, '5': 9 } });
    session.configureOccupancyMatrix(read('occupancy-matrix'));
    await session.startNewGameWithStarters(5, generals, {});
    session.enrollGenerals([generals.find((g) => g.id === GIRL) as GeneralConfig]);
    if (gift) setAffection(session, GIRL, 100);
    const rivals = session as unknown as { _rivals: { nations: Array<{ id: string; relation: number }> } };
    rivals._rivals = { nations: rivals._rivals.nations.map((n) => (n.id === 'shu' ? { ...n, relation: 50 } : n)) };
    return session;
}

/** 名冊上那一位改年齡（當家的實際年齡看名冊） */
function setLead(session: GameSession, age: number | undefined | null): void {
    const inner = session as unknown as { _leadGeneralId: string | null; _roster: { getAll(): GeneralConfig[]; replaceAll(r: GeneralConfig[]): void } };
    if (age === null) { inner._leadGeneralId = null; return; }
    const id = inner._leadGeneralId as string;
    inner._roster.replaceAll(inner._roster.getAll().map((g) => (g.id === id ? { ...g, age } as GeneralConfig : g)));
}

const proposal = (): MarriageProposal => ({
    id: 'suitor-t', family: '王', targetId: GIRL, targetName: '貂蟬', giftGold: 500,
    suitor: { name: '王小姐', gender: '女', age: 20, stats: { str: 50, int: 50, lea: 50, pol: 50, cha: 50 } },
} as unknown as MarriageProposal);

const snapshot = (s: GameSession): string => JSON.stringify([
    s.roster.map((g) => g.id), s.spouseIds(), s.silverLedger.silverBalance(), s.marriageProposal?.id ?? null,
    s.rivals.nations.map((n) => n.relation), s.year1Goals.completed,
]);

type Entry = readonly [string, (s: GameSession) => Promise<boolean>];

async function command(session: GameSession, args: Record<string, unknown>): Promise<boolean> {
    const bundle = createLocalApi(new PlayerSaveService(new MemoryStorageAdapter()), { now: () => 1_000 });
    bundle.setFamilyHost(session.spouseHost);
    return !isApiFail(await bundle.api.cmd('family.enrollSpouse', args, { idemKey: `ah:${JSON.stringify(args)}` }));
}

const ENTRIES: readonly Entry[] = [
    ['enrollSpouse', async (s) => s.enrollSpouse({ ...generals.find((g) => g.id === GIRL), id: 'spouse-x' } as GeneralConfig).ok],
    ['enrollGeneratedSpouse', async (s) => s.enrollGeneratedSpouse('first-child').ok],
    ['enrollBondSpouse', async (s) => s.enrollBondSpouse(GIRL).ok],
    ['enrollDiplomaticSpouse', async (s) => s.enrollDiplomaticSpouse('shu').ok],
    ['enrollMatchmakerSpouse', async (s) => s.enrollMatchmakerSpouse(0).ok],
    ['enrollClanProposalSpouse', async (s) => { (s as any)._marriageProposal = proposal(); return s.enrollClanProposalSpouse('suitor-t').ok; }],
    ['respondMarriageProposal', async (s) => {
        (s as any)._marriageProposal = proposal();
        let gold = 0;
        const out = await s.respondMarriageProposal(true, (n) => { gold += n; });
        assert.equals(out.ok ? 500 : 0, gold, '聘禮只在成立時給');
        return out.ok;
    }],
    ['命令 first-child', (s) => command(s, { source: 'first-child' })],
    ['命令 bond', (s) => command(s, { source: 'bond', generalId: GIRL })],
    ['命令 diplomatic', (s) => command(s, { source: 'diplomatic', nationId: 'shu' })],
    ['命令 matchmaker', (s) => command(s, { source: 'matchmaker', pick: 0 })],
    ['提親門檻', async (s) => s.bondMarriageThreshold(GIRL) !== null],
    ['媒人開張', async (s) => s.matchmakerOffer().open],
];

async function restoring(run: () => Promise<void>): Promise<void> {
    try { await run(); } finally { configureFirstYearFlow(null); }
}

export function createAdultHouseholdSuite(): TestSuite {
    const suite = new TestSuite('AdultHousehold（當家成年才談婚事）');

    const cases: ReadonlyArray<readonly [string, number | null | undefined, boolean]> = [
        ['17 歲', 17, false], ['年齡不明', undefined, false], ['沒有主將', null, false], ['18 歲', 18, true],
    ];
    for (const [label, age, ok] of cases) {
        suite.test(`當家${label}：每個入口${ok ? '照舊' : '擋下且狀態不變'}`, () => restoring(async () => {
            for (const [name, enter] of ENTRIES) {
                const session = await newSession();
                setLead(session, age);
                // 扣禮金要在判定之後：不能先扣再退
                const family = (session as any)._family;
                const spend = family.trySpendSilver.bind(family);
                family.trySpendSilver = (...args: unknown[]) => { assert.isTrue(ok, `${label} ${name} 不可扣款`); return spend(...args); };
                const before = snapshot(session);
                // 提親類入口自己會放一筆待回覆提親，比對時補上
                const expected = /Proposal/.test(name) ? before.replace(',null,[', ',"suitor-t",[') : before;
                assert.equals(ok, await enter(session), `${label} ${name}`);
                if (!ok) assert.equals(expected, snapshot(session), `${label} ${name} 不改狀態`);
            }
        }));
    }

    suite.test('第一年改造存檔：少年當家擋；換成年人帶隊、隔年少年未滿 18 也一樣', () => restoring(async () => {
        const session = await newSession(true);
        assert.isTrue(session.isCivilianYear());
        const before = snapshot(session);
        for (const [name, enter] of ENTRIES) if (!/Proposal/.test(name)) assert.equals(false, await enter(session), name);
        assert.equals(before, snapshot(session));
        (session as any)._leadGeneralId = GIRL;
        assert.equals(false, session.isAdultHousehold(), '百姓年不因換人帶隊放行');
        // 劇情關當作已打贏（沒打贏換不了季，另由 FirstYearAutumnGate 測）
        (session as any)._clearedStageIds.push('yellow-turban-outskirts', 'first-year-winter-raid');
        for (let i = 0; i < 4; i++) await session.advanceSeason();
        assert.equals(2, session.gameTime.currentYear);
        (session as any)._leadGeneralId = GIRL;
        assert.equals(true, session.isAdultHousehold(), '隔年起看帶隊主將');
        (session as any)._leadGeneralId = 'zhao-yun';
        assert.equals(false, session.isAdultHousehold(), '少年帶隊仍擋');
    }));

    suite.test('名門求親彈窗：未成年當家顯示原因，仍可婉拒', () => restoring(async () => {
        const session = await newSession();
        setLead(session, 15);
        (session as any)._marriageProposal = proposal();
        const popup = new MarriageProposalPopupController({ session, grantGold: () => assert.isTrue(false, '不可給聘禮') } as never);
        assert.equals(HOUSEHOLD_MINOR_TEXT, popup.getView().texts.mpNotice);
        assert.equals(false, await popup.respond(true));
        assert.equals(true, await popup.respond(false));
    }));

    suite.test('舊存檔已成的婚事不動：當家變未成年後存讀檔，配偶與紀錄照舊', () => restoring(async () => {
        const session = await newSession();
        assert.isTrue(session.enrollBondSpouse(GIRL).ok);
        setLead(session, 15);
        const store = new PlayerSaveService(new MemoryStorageAdapter());
        session.setSaveService(store);
        await session.save();
        const loaded = await newSession(false, false);
        loaded.setSaveService(store);
        await loaded.load();
        assert.equals(false, loaded.isAdultHousehold());
        assert.equals(GIRL, loaded.spouseIds().join());
        assert.isTrue(loaded.roster.some((g) => g.id === GIRL));
        await loaded.advanceSeason();
        assert.isTrue(loaded.isSpouse(GIRL), '換季也不解除');
    }));

    suite.test('沒有帶隊主將：說中性句，不說未滿 18；有少年當家才說', () => restoring(async () => {
        const session = await newSession();
        setLead(session, null);
        assert.equals(HOUSEHOLD_UNSET_TEXT, session.householdMarriageNotice().text);
        assert.equals(HOUSEHOLD_UNSET_TEXT, session.matchmakerOffer().notice);
        (session as any)._marriageProposal = proposal();
        const popup = new MarriageProposalPopupController({ session, grantGold: () => undefined } as never);
        assert.equals(HOUSEHOLD_UNSET_TEXT, popup.getView().texts.mpNotice);
        const young = await newSession();
        setLead(young, 15);
        assert.equals(HOUSEHOLD_MINOR_TEXT, young.householdMarriageNotice().text);
    }));

    suite.test('知己結親：當家未成年擋下', () => restoring(async () => {
        const session = await newSession();
        setLead(session, 15);
        setLifeBondsEnabled(true);
        // 其他條件都過（知己、好感足、成年男女），只剩當家這一關
        const inner = session as unknown as { _lifeBonds: unknown[]; pairAffinity(a: string, b: string): number };
        const a = { ...generals.find((g) => g.id === 'zhang-fei')!, id: 'bond-a', gender: '男', age: 25 } as unknown as GeneralConfig;
        const b = { ...generals.find((g) => g.id === GIRL)!, id: 'bond-b', gender: '女', age: 25 } as unknown as GeneralConfig;
        session.enrollGenerals([a, b]);
        inner._lifeBonds = [{ a: 'bond-a', b: 'bond-b', kind: 'confidant', seasonIndex: 0 }];
        inner.pairAffinity = () => 100;
        try { assert.equals('underage', session.marryLifeConfidants('bond-a', 'bond-b').reason as string); } finally { setLifeBondsEnabled(null); }
    }));

    suite.test('敬酒、邀舞、邀酒：當家未成年連鈕和選項都不出現', () => {
        const buttons = [{ action: 'bless' }, { action: 'toast' }, { action: 'chat' }];
        assert.equals('bless,chat', weddingGuestActions(buttons, false).map((a) => a.action).join());
        assert.equals(3, weddingGuestActions(buttons, true).length);
        const region = OUTING_REGIONS.find((r) => r.events.some((e) => e.options.some((o) => o.adultOnly)))!;
        const options = (adult: boolean): number => regionCardsFor(region.placeName, adult).reduce((n, c) => n + c.options.length, 0);
        assert.equals(options(true) - 1, options(false));
        const invite = '難得高興，要不要陪我喝一杯？';
        setHouseholdAdultSource(() => false);
        try { assert.isTrue(isLineBlockedFor('guan-yu', invite)); } finally { setHouseholdAdultSource(null); }
        for (const adult of [false, true]) {
            const view = new OathHallController({
                lead: () => 'a', nameOf: (id: string) => id, candidates: () => [], affinity: () => 0, itemCount: () => 1,
                sworn: () => ({ pacts: [], severedPairs: [] }), isAdult: () => true, householdAdult: () => adult,
                config: () => DEFAULT_OATH_CONFIG,
            } as never).getView();
            assert.equals(adult, view.actives.btnOathBanquet);
            assert.equals(adult, view.actives.btnOathWine);
        }
    });

    suite.test('接任與挑主將：先成年人，沒有成年人才是少年', () => {
        const g = (id: string, age: number, lea: number): GeneralConfig => ({ id, age, lea } as unknown as GeneralConfig);
        assert.equals('old', pickStartingLead([g('zhang-fei', 15, 99), g('old', 30, 10)])?.id);
        assert.equals('zhang-fei', pickStartingLead([g('zhang-fei', 15, 1), g('kid', 15, 90)])?.id);
        assert.equals('kid', pickStartingLead([g('kid', 15, 90), g('old', 30, 10)], 'kid')?.id);
    });

    return suite;
}
