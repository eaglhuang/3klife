/** 當家未成年（或年齡不明）：宴飲、送酒、名酒結義、結緣生子、生活圈生子、大街情愛動作都要擋，成年照舊 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import type { MercenaryState } from '../assets/scripts/core/systems/MercenaryBond';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { BreedingService } from '../assets/scripts/core/services/BreedingService';
import { BloodlineGraph } from '../assets/scripts/core/services/BloodlineGraph';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { BondingSetupController } from '../assets/scripts/ui/core/BondingSetupController';
import { OathHallController } from '../assets/scripts/ui/core/OathHallController';
import { MercenaryPanelController } from '../assets/scripts/ui/core/MercenaryPanelController';
import { DEFAULT_OATH_CONFIG } from '../assets/scripts/core/systems/OathConfig';
import { buildOathRitual } from '../assets/scripts/core/systems/MercenaryOath';
import { createStreetRelationSource } from '../assets/scripts/core/dialogue/StreetTalkGameAdapter';
import { streetActionsOf, streetGiftAllowed } from '../assets/scripts/core/dialogue/StreetTalkService';
import { settleLifeGift } from '../assets/scripts/ui/life/LifeGiftSettle';
import { setLifeBondsEnabled, LIFE_BONDS_CONFIG, type LifeBond } from '../assets/scripts/core/life/LifeBonds';
import { GUEST_WINE_TEXT, HOUSEHOLD_BREED_TEXT, HOUSEHOLD_WINE_KEY, HOUSEHOLD_WINE_TEXT } from '../assets/scripts/core/systems/AdultGate';
import { slowSaveRig } from './helpers/slowSaveRig';
import worksData from '../assets/resources/data/life-skill-works.json';

const WINE_ITEM = 'ITEM_WINE_DUKANG';
const person = (id: string, gender: '男' | '女', age: number | undefined): GeneralConfig => ({
    id, name: id, faction: 'shu', gender, age, hp: 1000, vitality: 100, maxVitality: 100,
    str: 80, int: 60, lea: 70, pol: 50, cha: 60, luk: 40,
} as unknown as GeneralConfig);

/** 當家年齡：數字／undefined＝名冊缺年齡；null＝沒有主將。名冊另有成年男女各一、少年一 */
function setHead(session: GameSession, age: number | undefined | null): void {
    const inner = session as unknown as { _leadGeneralId: string | null; _roster: { replaceAll(r: GeneralConfig[]): void } };
    inner._roster.replaceAll([person('head', '男', age ?? 30), person('man', '男', 30), person('woman', '女', 30), person('kid', '女', 15)]
        .map((g) => (g.id === 'head' && age === undefined ? { ...g, age: undefined } as GeneralConfig : g)));
    inner._leadGeneralId = age === null ? null : 'head';
}

function newSession(age: number | undefined | null): GameSession {
    const session = new GameSession(5);
    session.setRosterStore(new InMemoryRosterStore());
    session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    session.setAutoSave(false);
    setHead(session, age);
    return session;
}

const HEADS: ReadonlyArray<readonly [string, number | undefined | null, boolean]> = [
    ['17 歲', 17, false], ['年齡不明', undefined, false], ['沒有主將', null, false], ['18 歲', 18, true],
];

const wineSkill = (): string => {
    const skills = (worksData as unknown as { skills: Record<string, unknown> }).skills;
    return Object.keys(skills).find((k) => JSON.stringify(skills[k]).includes('tag_wine')) as string;
};

function stubWork(session: GameSession, skillId: string): { taken: number } {
    const seen = { taken: 0 };
    (session as unknown as { _lifeWorks: unknown })._lifeWorks = {
        work: () => ({ uid: 'w', heirloom: false, quality: 1, recipeId: 'r', makers: [{ skillId }] }),
        take: () => { seen.taken += 1; },
    };
    return seen;
}

export function createAdultPathsSuite(): TestSuite {
    const suite = new TestSuite('AdultPaths（當家年齡：喝酒、生子、大街）');

    for (const [label, age, ok] of HEADS) {
        suite.test(`當家${label}：宴飲（主人不是當家也一樣）`, async () => {
            const session = newSession(age);
            const out = await session.holdWineBanquet('no-wine-here', 'man', 'woman');
            assert.equals(ok, !(out.ok === false && out.reason === 'underage'), label);
        });

        suite.test(`當家${label}：送含酒作品；不含酒照送`, async () => {
            const session = newSession(age);
            const seen = stubWork(session, wineSkill());
            assert.equals(ok, (await session.giftLifeWork('woman', 'w')) !== null);
            assert.equals(ok ? 1 : 0, seen.taken, '送不成作品留著');
            assert.equals(ok ? null : 'household', session.wineGiftRefusal('woman', 'w'));
            const plain = stubWork(session, 'no-such-skill');
            assert.isTrue((await session.giftLifeWork('woman', 'w')) !== null, '一般作品不受影響');
            assert.equals(1, plain.taken);
            assert.equals(null, session.wineGiftRefusal('woman', 'w'));
        });

        suite.test(`當家${label}：大街夫妻專屬動作與酒禮`, () => {
            const session = newSession(age);
            const facts = createStreetRelationSource({
                familyHost: { service: { members: () => [{ personId: 'woman', kind: 'spouse' }] } },
                isAdultGeneral: (id) => session.isAdultGeneral(id),
                isAdultHousehold: () => session.isAdultHousehold(),
            }, () => 80)('woman');
            assert.equals(ok, streetActionsOf(facts).includes('special'));
            assert.equals(ok, streetGiftAllowed(facts, { tag: 'tag_wine' }));
            assert.isTrue(streetActionsOf(facts).includes('talk'), '友誼動作照舊');
            assert.equals(ok, streetActionsOf(facts).includes('hug'), '當家未成年不給擁抱');
        });
    }

    suite.test('對方未成年：原因是對方', () => {
        const session = newSession(30);
        assert.equals('guest', session.wineRefusal('kid'));
        assert.equals(null, session.wineRefusal('woman'));
    });

    suite.test('名酒結義：當家未成年不扣酒、不改傭兵；點數結義照舊', async () => {
        const template = { id: 'h-wine', name: '名酒客', gender: '男', age: 30, rarityTier: 'epic', str: 70, int: 60, hp: 100 } as unknown as GeneralConfig;
        for (const [label, age, ok] of HEADS) {
            for (const points of [0, 9999]) {
                const rig = slowSaveRig();
                rig.session.startNewGame(7);
                await rig.api.cmd('item.grant', { itemId: WINE_ITEM, qty: 2, source: 'REWARD' });
                setHead(rig.session, age);
                rig.session.setGeneralTemplates([template]);
                const merc: MercenaryState = { uid: 'merc-1', daysLeft: 0, bond: 6, affection: 60, status: 'Trial', generalId: template.id };
                const s = rig.session as any;
                s._mercenaries = { ...s._mercenaries, mercenaries: [merc] };
                s._bondPoints = points;
                let prompts = 0;
                const panel = new MercenaryPanelController({
                    mercenaries: () => rig.session.mercenaries.mercenaries,
                    info: () => ({ originalOwnerName: '舊主', generalName: template.name!, rarity: 'SSR' }),
                    bondPoints: () => rig.session.bondPoints,
                    payment: () => ({ plan: rig.session.bondPaymentPlan(template), wineName: '杜康佳釀' }),
                    confirmWine: async () => { prompts += 1; return true; },
                    wineRefusal: (id) => rig.session.wineRefusal(id),
                    bond: async (uid, allowWine) => (await rig.session.bondMercenaryToRoster(uid, template, allowWine)).ok,
                });
                const wine = points === 0;
                const done = !wine || ok;
                if (wine && !ok) {
                    const direct = await rig.session.bondMercenaryToRoster('merc-1', template, true);
                    assert.equals('underage', direct.reason, label);
                }
                assert.equals(done ? true : null, await panel.bondSelected(), `${label} ${points}`);
                assert.equals(wine && ok ? 1 : 0, prompts, '未成年不跳酒的確認窗');
                assert.equals(wine && ok ? 0 : 2, rig.session.itemCount(WINE_ITEM), `${label} 酒`);
                assert.equals(done ? 'Bonded' : 'Trial', rig.session.mercenaries.mercenaries[0].status);
            }
        }
    });

    suite.test('結義儀式：不給酒時拿掉對飲，其他照演', () => {
        const all = buildOathRitual('甲', '乙').map((x) => x.text);
        const dry = buildOathRitual('甲', '乙', undefined, false).map((x) => x.text);
        assert.equals(4, all.length);
        assert.equals([all[0], all[2], all[3]].join('|'), dry.join('|'));
        assert.isFalse(dry.join('').includes('酒'));
    });

    suite.test('結義堂：未成年在確認與扣酒前就說原因', async () => {
        for (const [minor, expected] of [['head', HOUSEHOLD_WINE_TEXT], ['b', GUEST_WINE_TEXT], ['', '']] as const) {
            let drinks = 0;
            let now = 0;
            const hall = new OathHallController({
                now: () => (now += 900), lead: () => 'head', nameOf: (id) => id, candidates: () => [{ id: 'b', name: 'b' }],
                affinity: () => 0, sworn: () => ({ pacts: [], severedPairs: [] }), config: () => DEFAULT_OATH_CONFIG,
                itemCount: () => 3, isAdult: (id) => id !== minor,
                formPact: async () => ({ ok: false, reason: 'member-count' }) as never,
                sever: async () => ({ ok: false, reason: 'not-sworn' }) as never,
                banquet: async (wine) => { drinks += 1; return { ok: true, wineId: wine, itemId: 'x', affinityGain: 1, affinityAfter: 1 }; },
            });
            hall.select(0);
            await hall.banquet();
            if (expected) assert.equals(expected, hall.lastNotice);
            await hall.banquet();
            assert.equals(expected ? 0 : 1, drinks, minor);
        }
    });

    suite.test('結緣生子：當家未成年擋下，精力、名冊、道具標記不動', () => {
        for (const [label, age, ok] of HEADS) {
            const session = newSession(age);
            const roster = new InMemoryRosterStore([person('dad', '男', 30), person('mom', '女', 30)]);
            let armedCleared = 0;
            const service = new BreedingService(roster, new BloodlineGraph(), {
                random: () => 0.01, isAdultHousehold: () => session.isAdultHousehold(), onBreedPerformed: () => { armedCleared += 1; },
            });
            const before = JSON.stringify(roster.getAll());
            assert.equals(ok, service.checkEligibility('dad', 'mom').ok, label);
            const out = service.breed('dad', 'mom');
            assert.equals(ok, out.outcome !== 'blocked', label);
            assert.equals(ok ? 1 : 0, armedCleared);
            if (!ok) assert.equals(before, JSON.stringify(roster.getAll()), `${label} 名冊不變`);
        }
    });

    suite.test('結緣畫面顯示原因；遊戲服務有接上當家判定', async () => {
        const roster = new InMemoryRosterStore([person('dad', '男', 30), person('mom', '女', 30)]);
        const service = new BreedingService(roster, new BloodlineGraph(), { random: () => 0.01, isAdultHousehold: () => false });
        const flow = new BondingSetupController({ roster, breeding: service, persist: async () => assert.isTrue(false, '不可存檔'), spendLifespan: () => { throw new Error('不可扣壽命'); } });
        const result = await flow.confirm();
        assert.equals('blocked', result.outcome);
        assert.isTrue((flow as unknown as { _notice: string })._notice.includes(HOUSEHOLD_BREED_TEXT));

        const loader = services();
        const real = loader.session.isAdultHousehold;
        const options = (loader.breeding as unknown as { _options: { isAdultHousehold?: () => boolean } })._options;
        try {
            loader.session.isAdultHousehold = () => false;
            assert.equals(false, options.isAdultHousehold?.());
            loader.session.isAdultHousehold = () => true;
            assert.equals(true, options.isAdultHousehold?.());
        } finally { loader.session.isAdultHousehold = real; }
    });

    suite.test('生活圈生子：雙親含未成年或年齡不明的當家不生，成年照生', () => {
        setLifeBondsEnabled(true);
        try {
            for (const [label, age, ok] of HEADS) {
                if (age === null) continue; // 生子看雙親本人，與有沒有選主將無關
                const session = newSession(age);
                const priv = session as unknown as { _lifeBonds: LifeBond[]; _settleLifeBondBirths(n: number): void };
                priv._lifeBonds = [{ a: 'head', b: 'woman', kind: 'married', seasonIndex: 0 }];
                const due = LIFE_BONDS_CONFIG.firstChildMinSeasonsMarried;
                priv._settleLifeBondBirths(due);
                assert.equals(ok ? 1 : 0, session.lifeDojoCandidates().length, label);
            }
        } finally { setLifeBondsEnabled(null); }
    });

    suite.test('送酒失敗的畫面原因走翻譯表', async () => {
        const i18n = services().i18n as any;
        const session = newSession(15);
        stubWork(session, wineSkill());
        const port = {
            gift: (id: string, uid: string) => session.giftLifeWork(id, uid),
            reaction: async () => null,
            t: (k: string) => k,
            refusal: (id: string, uid: string) => (session.wineGiftRefusal(id, uid) ? i18n.tr(HOUSEHOLD_WINE_KEY, HOUSEHOLD_WINE_TEXT) : null),
        };
        assert.equals(HOUSEHOLD_WINE_TEXT, (await settleLifeGift(port, 'woman', 'w')).line);
        const saved = new Map(i18n.cache);
        try {
            i18n.cache.set(i18n.currentLocale, { strings: { [HOUSEHOLD_WINE_KEY]: '翻譯句' } });
            assert.equals('翻譯句', (await settleLifeGift(port, 'woman', 'w')).line);
        } finally {
            i18n.cache.clear();
            saved.forEach((v, k) => i18n.cache.set(k, v));
        }
    });

    suite.test('畫面接線：送禮窗、作品頁、傭兵結義都帶原因', () => {
        const read = (rel: string): string => readFileSync(join(__dirname, '..', 'assets/scripts', rel), 'utf8');
        assert.isTrue(read('ui/life/cocos/LifeGiftWindow.ts').includes('refusal: wineGiftRefusalText'));
        assert.isTrue(read('ui/life/cocos/LifeProtoScene.ts').includes('refusal: wineGiftRefusalText'));
        assert.isTrue(read('ui/life/cocos/LifeWorksPanel.ts').includes('this.host.refusal?.('));
        assert.isTrue(read('ui/scenes/LobbyScene.ts').includes('wineRefusal: (generalId)'));
    });

    return suite;
}
