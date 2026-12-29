// 大事紀「想見誰」挑人（1226-f）：固定值 10 種、共同過濾、多人取好感最高、沒人退回 SELF。
import { TestSuite, assert } from './TestRunner';
import { MILESTONE_WANTS, pickMilestoneCompanion, type MilestonePerson, type MilestonePickSources, type MilestoneWant } from '../assets/scripts/core/life/MilestonePick';
import type { DynamicRelation } from '../assets/scripts/core/systems/KinRelation';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { GameAcademySaveStore } from '../assets/scripts/core/services/GameAcademySaveStore';
import { AcademyAntiSLManager } from '../assets/scripts/core/systems/nurture/AcademyAntiSLManager';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyId } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const ME: MilestonePerson = { id: 'me', age: 30, fatherId: 'dad', motherId: 'mom', nationId: 'wei' };
const PEOPLE: MilestonePerson[] = [
    ME,
    { id: 'wife', age: 28 }, { id: 'kid', fatherId: 'me' }, { id: 'dad' }, { id: 'sis', motherId: 'mom' }, { id: 'cousin' },
    { id: 'bro' }, { id: 'pal', age: 35 }, { id: 'mate' }, { id: 'old-mate' }, { id: 'foe' },
    { id: 'dead', status: 'dead', fatherId: 'me' }, { id: 'jailed', fatherId: 'me', captivity: { nationId: 'wu', sinceSeason: 1 } },
    { id: 'w1', nationId: 'wu' }, { id: 'w2', nationId: 'wu' },
];
const rel = (b: string, type: DynamicRelation['type'], intimacy = 30): DynamicRelation => ({ uidA: 'me', uidB: b, type, intimacy, createdSeason: 1, decayRate: 2 });

function sources(over: Partial<MilestonePickSources> = {}, affinity: Record<string, number> = {}): MilestonePickSources {
    const own = new Set(PEOPLE.map((p) => p.id).filter((id) => id !== 'w1' && id !== 'w2'));
    return {
        people: PEOPLE,
        isOwnSide: (id) => own.has(id),
        affinity: (a, b) => affinity[a === 'me' ? b : a] ?? 0,
        relationsOf: () => [],
        lordId: null,
        spouseIds: () => [],
        swornBrothers: () => [],
        nemeses: () => [],
        historicalType: () => null,
        lifeSpouseOf: () => null,
        ancestorDistance: () => null,
        ...over,
    };
}

export function createMilestonePickSuite(): TestSuite {
    const suite = new TestSuite('MilestonePick (大事紀想見誰)');
    const pick = (want: MilestoneWant, src: MilestonePickSources, me = ME) => pickMilestoneCompanion(want, me, src);

    suite.test('固定值 10 種；SELF、TOWNSFOLK 不挑人；沒人符合退回 SELF', () => {
        assert.equals(10, MILESTONE_WANTS.length);
        assert.equals('TOWNSFOLK', pick('TOWNSFOLK', sources()).want);
        assert.equals(null, pick('SELF', sources()).personId);
        for (const want of ['SPOUSE', 'SWORN', 'FRIEND', 'COMRADE', 'RIVAL'] as const) {
            const out = pick(want, sources());
            assert.equals('SELF', out.want, want);
            assert.equals(null, out.personId, want);
        }
    });

    suite.test('CHILD 看父母欄位；已故與俘虜濾掉；動態親子分不出方向不算', () => {
        assert.equals('kid', pick('CHILD', sources({}, { dead: 100, jailed: 90 })).personId);
        const only = sources({ people: [ME, { id: 'dad' }], relationsOf: () => [rel('dad', 'PARENT_CHILD')] });
        assert.equals('SELF', pick('CHILD', only).want);
    });

    suite.test('FAMILY：配偶、子女、父母、同父或同母手足、三代內血親；多人取好感最高', () => {
        for (const id of ['kid', 'dad', 'sis']) assert.equals(id, pick('FAMILY', sources({}, { [id]: 50 })).personId);
        assert.equals('cousin', pick('FAMILY', sources({ ancestorDistance: (_a, b) => (b === 'cousin' ? 3 : null) }, { cousin: 70 })).personId);
        assert.equals('wife', pick('FAMILY', sources({ relationsOf: () => [rel('wife', 'SPOUSE')] }, { wife: 80 })).personId);
        assert.equals('dad', pick('FAMILY', sources()).personId, '同分取 id 小者');
    });

    suite.test('SPOUSE：動態關係；家主另看 spouseIds（別人不套用）', () => {
        assert.equals('wife', pick('SPOUSE', sources({ relationsOf: () => [rel('wife', 'SPOUSE', 0)] })).personId);
        assert.equals('wife', pick('SPOUSE', sources({ lordId: 'me', spouseIds: () => ['wife'] })).personId);
        assert.equals('SELF', pick('SPOUSE', sources({ lordId: 'pal', spouseIds: () => ['wife'] })).want);
        assert.equals('pal', pick('SPOUSE', sources({ lordId: 'pal', spouseIds: () => ['me'] })).personId, '配偶也找得到家主');
    });

    suite.test('知己結親算配偶：兩人都滿 18 才算；缺年齡不算；FAMILY 也找得到', () => {
        const run = (mine: number | undefined, theirs: number | undefined, want: MilestoneWant = 'SPOUSE') => {
            const me: MilestonePerson = { id: 'me', age: mine };
            const src = sources({ people: [me, { id: 'pal', age: theirs }], lifeSpouseOf: (id) => (id === 'me' ? 'pal' : null) });
            return pick(want, src, me).personId;
        };
        assert.equals('pal', run(18, 18));
        assert.equals('pal', run(30, 25, 'FAMILY'));
        assert.equals(null, run(17, 30));
        assert.equals(null, run(30, 17));
        assert.equals(null, run(30, undefined));
        assert.equals(null, run(undefined, 30));
    });

    suite.test('SWORN、RIVAL 三個來源；FRIEND 門檻 40；COMRADE 親密度歸零不算', () => {
        assert.equals('bro', pick('SWORN', sources({ swornBrothers: () => ['bro'] })).personId);
        assert.equals('bro', pick('SWORN', sources({ relationsOf: () => [rel('bro', 'DYNAMIC_SWORN')] })).personId);
        assert.equals('bro', pick('SWORN', sources({ historicalType: (_a, b) => (b === 'bro' ? 'SWORN' : null) })).personId);
        assert.equals('foe', pick('RIVAL', sources({ nemeses: () => ['foe'] })).personId);
        assert.equals('foe', pick('RIVAL', sources({ historicalType: (_a, b) => (b === 'foe' ? 'RIVAL' : null) })).personId);
        assert.equals('SELF', pick('FRIEND', sources({}, { pal: 39 })).want);
        assert.equals('pal', pick('FRIEND', sources({}, { pal: 40 })).personId);
        const comrades = sources({ relationsOf: () => [rel('old-mate', 'COMRADE', 0), rel('mate', 'COMRADE', 1)] }, { 'old-mate': 90 });
        assert.equals('mate', pick('COMRADE', comrades).personId);
    });

    suite.test('史實表用範本 id 比對（實例 id 不同也認得）', () => {
        const me: MilestonePerson = { id: 'uid-1', templateId: 'liu-bei' };
        const other: MilestonePerson = { id: 'uid-2', templateId: 'guan-yu' };
        const src = sources({ people: [me, other], historicalType: (a, b) => (a === 'liu-bei' && b === 'guan-yu' ? 'SWORN' : null) });
        assert.equals('uid-2', pick('SWORN', src, me).personId);
    });

    suite.test('COLLEAGUE：己方看名冊；他國看 nationId，不混到己方', () => {
        assert.equals('pal', pick('COLLEAGUE', sources({}, { pal: 60, w1: 99 })).personId);
        const theirs = PEOPLE.find((p) => p.id === 'w2')!;
        assert.equals('w1', pick('COLLEAGUE', sources({}, {}), theirs).personId);
        assert.equals('SELF', pick('COLLEAGUE', sources({ people: [theirs, { id: 'pal' }] }), theirs).want);
    });

    suite.test('學府學生查詢口：入學後為 true，別人與結業後為 false', () => {
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore([{ id: 'child-a', name: '少主', age: 16, str: 30, lea: 30, int: 30, pol: 30, cha: 30 } as unknown as GeneralConfig]));
        session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
        assert.isFalse(session.isAcademyStudent('child-a'));
        const snapshot = createAcademySnapshot({
            worldSeed: 'w', clanUuid: 'clan-local', childId: 'child-a', academyId: AcademyId.YINGCHUAN, admissionTurn: 0,
            initialStats: { str: 30, lea: 30, int: 30, pol: 30, cha: 30 },
        }, YINGCHUAN_GIMMICK);
        new AcademyAntiSLManager(new GameAcademySaveStore(session), YINGCHUAN_GIMMICK).begin(snapshot);
        assert.isTrue(session.isAcademyStudent('child-a'));
        assert.isFalse(session.isAcademyStudent('someone-else'));
        const record = session.academyRecord!;
        record.committed.graduated = true;
        session.setAcademyRecord(record);
        assert.isFalse(session.isAcademyStudent('child-a'));
    });

    suite.test('SPOUSE 未成年防線：動態配偶與家主配偶兩條路都要兩人皆滿 18 歲；成年對照仍挑得到', () => {
        const adultMe: MilestonePerson = { ...ME, age: 25 };
        const people: MilestonePerson[] = [adultMe, { id: 'youth', age: 16 }, { id: 'adult', age: 25 }];
        const dyn = (b: string): DynamicRelation => ({ uidA: 'me', uidB: b, type: 'SPOUSE', intimacy: 30, createdSeason: 1, decayRate: 2 });
        const dynamicTo = (b: string) => sources({ people, relationsOf: () => [dyn(b)] });
        assert.equals('SELF', pick('SPOUSE', dynamicTo('youth'), adultMe).want, '動態配偶為未成年不可挑');
        assert.equals('adult', pick('SPOUSE', dynamicTo('adult'), adultMe).personId, '成年對照應挑得到');
        const lordTo = (spouse: string) => sources({ people, lordId: 'me', spouseIds: () => [spouse] });
        assert.equals('SELF', pick('SPOUSE', lordTo('youth'), adultMe).want, '家主配偶為未成年不可挑');
        assert.equals('adult', pick('SPOUSE', lordTo('adult'), adultMe).personId, '家主成年配偶應挑得到');
        const minorMe: MilestonePerson = { ...ME, age: 16 };
        assert.equals('SELF', pick('SPOUSE', dynamicTo('adult'), minorMe).want, '本人未成年，動態配偶也不可挑');
        assert.equals('SELF', pick('SPOUSE', sources({ people, lordId: 'me', spouseIds: () => ['adult'] }), minorMe).want, '本人未成年，家主配偶也不可挑');
    });

    return suite;
}
