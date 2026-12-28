/**
 * HeirArts — 子嗣傳承奧義三項（預覽開關 ?heirArts=1）：
 * ③啟用後的家學奧義進戰場、出征提示、武將頁；④學府結業擲覺醒；⑤結業贈送家傳奧義。開關關閉時與原行為相同。
 */
import { assert, TestSuite } from './TestRunner';
import { sessionAcademyRig } from './AcademyApiRig';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import type { PersistedAcademyRecord } from '../assets/scripts/core/services/GameAcademySaveStore';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { heirArtsEnabled, setHeirArtsOverride } from '../assets/scripts/core/config/HeirArtsSwitch';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { academyAwakenProbability, academyHeirArts, HEIR_ARTS_RULES } from '../assets/scripts/core/systems/HeirArts';
import { recordNewbornFamilyArts } from '../assets/scripts/core/systems/LineageBirthArtWiring';
import { activateFamilyArt } from '../assets/scripts/core/systems/LineageFamilyArtRecord';
import { SHARED_BASE_SAVE_KEYS } from '../assets/scripts/core/shared-base/SharedBaseTypes';
import { GeneralUnit, type GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { Faction } from '../assets/scripts/shared/CommonEnums';
import { sortieSkillHintOf } from '../assets/scripts/ui/core/SortieSkillHint';
import { buildSkills } from '../assets/scripts/ui/general-detail/GeneralDetailModel';
import { heirArtsNotice } from '../assets/scripts/ui/core/HeirArtsNotice';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyId } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';

const DAD = {
    id: 'dad', name: '父', age: 45, str: 80, lea: 70, int: 40, pol: 30, cha: 40,
    ultimateSlots: [1, 2].map((slot) => ({ slot, ultimateId: `ult-zhang-fei-${slot}`, unlockReincarnation: slot, isExclusive: true })),
} as unknown as GeneralConfig;
const KID = {
    id: 'child-a', name: '少主', age: 16, fatherId: 'dad', motherId: 'mom', str: 30, lea: 30, int: 30, pol: 30, cha: 30, hp: 500,
    genes: [{ id: 'gene_shout', type: 'green', level: 5 }],
} as unknown as GeneralConfig;

function snapshot(str: number) {
    const s = createAcademySnapshot({
        worldSeed: 'w', clanUuid: 'clan', childId: 'child-a', academyId: AcademyId.YINGCHUAN, admissionTurn: 0,
        initialStats: { str: 30, lea: 30, int: 30, pol: 30, cha: 30 },
    }, YINGCHUAN_GIMMICK);
    return { ...s, graduated: true, stats: { str, lea: str, int: str, pol: str, cha: str }, learnedTactics: [] };
}

async function graduate(flag: boolean, str = 600, roster: GeneralConfig[] = [DAD, KID]) {
    let draws = 0;
    const session = new GameSession(1);
    session.setRosterStore(new InMemoryRosterStore(roster.map((g) => ({ ...g }))));
    session.setRandomSource(() => { draws += 1; return 0.4; });
    setHeirArtsOverride(flag);
    try {
        const result = await session.graduateFromAcademy('child-a', snapshot(str));
        return { session, result: result!, draws, kid: session.roster.find((g) => g.id === 'child-a')! };
    } finally {
        setHeirArtsOverride(null);
    }
}

function withArt(activated: boolean): GameSession {
    const session = new GameSession(1);
    const kid = { ...KID, age: 20, genes: [], pol: 90, graduationRating: 'B', graduatedSeason: 0 } as unknown as GeneralConfig;
    session.setRosterStore(new InMemoryRosterStore([DAD, kid]));
    let slice = recordNewbornFamilyArts(undefined, [DAD, { ...kid, age: 0 }], ['mom'], 1);
    if (activated) slice = activateFamilyArt(slice, 'child-a');
    session.lineageSlicePort.write(SHARED_BASE_SAVE_KEYS.lineage, slice);
    return session;
}

const ids = (list: readonly { ultimateId: string }[] | undefined): string => (list ?? []).map((u) => u.ultimateId).join(',');

export function createHeirArtsSuite(): TestSuite {
    const suite = new TestSuite('HeirArts (子嗣傳承奧義 ?heirArts=1)');

    suite.test('預設關；只有預覽版帶 heirArts=1 才開', () => {
        const g = globalThis as { location?: unknown };
        const before = g.location;
        try {
            g.location = { search: '?heirArts=1' };
            setPreviewUrlSwitches(false);
            assert.isFalse(heirArtsEnabled());
            setPreviewUrlSwitches(true);
            assert.isTrue(heirArtsEnabled());
            g.location = { search: '' };
            assert.isFalse(heirArtsEnabled());
        } finally {
            setPreviewUrlSwitches(false);
            g.location = before;
        }
    });

    suite.test('③ 啟用的家學奧義進戰場、出征提示、武將頁；不寫回名冊', () => {
        const session = withArt(true);
        const kid = session.roster.find((g) => g.id === 'child-a')!;
        setHeirArtsOverride(true);
        try {
            const config = session.getBattleConfig('child-a', Faction.Player)!;
            assert.equals('ult-zhang-fei-1', ids(config.inheritedUltimates));
            assert.equals('ult-zhang-fei-1', new GeneralUnit(config).ultimateSlots.map((s) => s.ultimateId).join(','));
            const merged = session.withHeirArt(kid);
            assert.equals('ult-zhang-fei-1', sortieSkillHintOf(merged).ultimateIds.join(','));
            const view = buildSkills({ general: merged, ultimates: new Map(), tactics: new Map(), lookup: (k: string) => k } as never);
            assert.lengthEquals(1, view.ultimates);
            assert.isTrue(kid.inheritedUltimates === undefined);
        } finally {
            setHeirArtsOverride(null);
        }
    });

    suite.test('③ 未啟用或開關關閉時戰場設定不帶', () => {
        setHeirArtsOverride(true);
        try {
            assert.isTrue(withArt(false).getBattleConfig('child-a', Faction.Player)!.inheritedUltimates === undefined);
        } finally {
            setHeirArtsOverride(null);
        }
        assert.isTrue(withArt(true).getBattleConfig('child-a', Faction.Player)!.inheritedUltimates === undefined);
    });

    suite.test('④⑤ 沒培育過直接進學府：A 級以上必得父母一招，覺醒依因子擲', async () => {
        const { kid, result } = await graduate(true);
        assert.isTrue(result.grade === 'S' || result.grade === 'A', result.grade);
        const heir = (result as unknown as { heirArts: { giftUltimateId: string; awakened: unknown[] } }).heirArts;
        assert.isTrue(!!heir.giftUltimateId);
        assert.equals(ids(kid.inheritedUltimates), ids(result.general.inheritedUltimates));
        assert.isTrue(ids(kid.inheritedUltimates).includes(heir.giftUltimateId));
        const toasts: string[] = [];
        heirArtsNotice(result, (m) => toasts.push(m), (k) => k);
        assert.isTrue(toasts[0].includes('家傳奧義：'));
    });

    suite.test('⑤ 畫面走的 academy.graduate 命令出口帶回 heirArts', async () => {
        const session = new GameSession(1);
        session.setRosterStore(new InMemoryRosterStore([{ ...DAD }, { ...KID }]));
        session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
        const rig = sessionAcademyRig(session, createLocalApi(new PlayerSaveService(new MemoryStorageAdapter()), { now: () => 1_000 }));
        session.setAcademyRecord({ committed: snapshot(600), before: null, action: null, acknowledged: true } as unknown as PersistedAcademyRecord);
        setHeirArtsOverride(true);
        try {
            const out = await rig.api.graduate('child-a') as unknown as { heirArts?: { giftUltimateId: string | null } };
            assert.equals('ult-zhang-fei-2', out.heirArts?.giftUltimateId ?? '');
        } finally {
            setHeirArtsOverride(null);
        }
    });

    suite.test('④ 覺醒機率讀資料檔；低評級只擲覺醒不贈送；沒有父母奧義什麼都不給', () => {
        const t = HEIR_ARTS_RULES.academyAwaken;
        assert.equals(Math.min(t.cap, t.baseRate + 5 * t.perGreenLevel), academyAwakenProbability(5));
        let hit = 0;
        for (let i = 0; i < 2000; i++) {
            const out = academyHeirArts({ ...KID, id: `k${i}` }, [DAD], 'C');
            assert.isTrue(out.giftUltimateId === null);
            hit += out.awakened.length;
        }
        const rate = hit / 2000;
        assert.isTrue(Math.abs(rate - academyAwakenProbability(5)) < 0.04, `實測 ${rate}`);
        assert.equals(0, academyHeirArts(KID, [], 'S').inheritedUltimates.length);
    });

    suite.test('開關關閉：結業名冊與亂數抽取次數不受影響', async () => {
        const off = await graduate(false);
        const on = await graduate(true);
        assert.isTrue(off.kid.inheritedUltimates === undefined);
        assert.isFalse('heirArts' in off.result);
        assert.equals(on.draws, off.draws);
        const strip = (g: GeneralConfig) => JSON.stringify({ ...g, inheritedUltimates: undefined }).replace(/"at":\d+/g, '"at":0');
        assert.equals(strip(off.kid), strip(on.kid));
    });

    return suite;
}
