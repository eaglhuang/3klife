/**
 * NextGenerationE2E — 「下一代走到戰場」整條鏈（真的服務層，不點畫面）。
 * 出戰規則：滿 15 歲且學府結業。
 * 親生子：新檔 → 結緣 → 生子 → 開獎 → 宿命 → 長到 15 → 教官 → 培育 → 畢業 → 學府 → 可出戰 → 打一場。
 * 開局少主：長到 15 → 學府 → 打一場。
 * 學府的 36 回合沒有在這裡逐回合打（AcademyFlowController 的測試在管），這裡給一份已結業的修業紀錄走正式結業。
 * 哪一步斷掉，失敗訊息會寫「斷在第幾步」。畫面（按鈕、彈窗、版面）不在這條測試範圍內。
 */
import { Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { ServiceLoader, services } from '../assets/scripts/core/managers/ServiceLoader';
import { BloodlineGraph } from '../assets/scripts/core/services/BloodlineGraph';
import { LocalGachaService } from '../assets/scripts/core/services/LocalGachaService';
import { STARTER_CORE_GENERAL_ID } from '../assets/scripts/core/services/StarterRosterService';
import { getStarterSeedlingConfig } from '../assets/scripts/core/services/StarterSeedlingService';
import { isGuestMentorCard } from '../assets/scripts/core/systems/LineageMilestones';
import { MENTOR_POOL_ID, parseSupportCatalog } from '../assets/scripts/core/systems/MentorSupportCatalog';
import { NurtureFlowController } from '../assets/scripts/ui/core/NurtureFlowController';
import { AcademyFlowController } from '../assets/scripts/ui/core/AcademyFlowController';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyId } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { createGeneral } from '../assets/scripts/battle/views/BattleSceneLoader';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { TestSuite, assert } from './TestRunner';

const fs = require('fs') as typeof import('fs');
const path = require('path') as typeof import('path');
const data = (name: string): any => JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/resources/data', name), 'utf8'));
const MOTHER = 'diao-chan';

/** 換一套全新的正式服務（存檔與名冊都在記憶體），跑完還原，不影響其他測試 */
async function withFreshGame(run: (s: ReturnType<typeof services>, generals: GeneralConfig[]) => Promise<void>): Promise<void> {
    const holder = ServiceLoader as unknown as { instance: ServiceLoader | null };
    const previous = holder.instance;
    holder.instance = null;
    BloodlineGraph.getInstance().clear();
    try {
        const s = services();
        s.useEphemeralStorage();
        s.initialize();
        let seed = 5;
        s.session.setRandomSource(() => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; });
        const generals = data('generals.json') as GeneralConfig[];
        await s.session.startNewGameWithStarters(5, generals, { beautyGeneralId: MOTHER });
        await run(s, generals);
    } finally {
        holder.instance = previous;
        BloodlineGraph.getInstance().clear();
    }
}

/** 任何一步丟錯或斷言失敗，都標明斷在哪一步 */
async function step<T>(label: string, run: () => T | Promise<T>): Promise<T> {
    try {
        return await run();
    } catch (error) {
        throw new Error(`斷在「${label}」：${error instanceof Error ? error.message : String(error)}`);
    }
}

const find = (s: ReturnType<typeof services>, id: string): any => s.session.roster.find((g) => g.id === id);

/** 學府入學名單與資格照大廳的接法；通過後以已結業的修業紀錄走正式結業 */
async function attendAcademy(s: ReturnType<typeof services>, childId: string): Promise<void> {
    const academy = new AcademyFlowController({
        roster: () => s.session.roster,
        nurtureBlockReasons: (id: string) => s.nurture.checkStart(id).reasons,
    } as any);
    const candidate = academy.enrollChildren().find((g) => g.id === childId);
    assert.isTrue(!!candidate, '學府入學名單上沒有這個孩子');
    const eligibility = academy.eligibility(candidate!);
    assert.equals(0, eligibility.yearsShort, '學府說年齡不足');
    assert.isFalse(eligibility.blocked, `學府擋入學：${s.nurture.checkStart(childId).reasons.join(',')}`);
    const general = find(s, childId);
    const fresh = createAcademySnapshot({
        worldSeed: 'w', clanUuid: s.session.clanUuid, childId, academyId: AcademyId.YINGCHUAN, admissionTurn: 0,
        initialStats: { str: general.str, lea: general.lea, int: general.int, pol: general.pol, cha: general.cha },
    }, YINGCHUAN_GIMMICK);
    const done = { ...fresh, graduated: true, stats: { str: 210, lea: 180, int: 150, pol: 120, cha: 140 } };
    s.session.setAcademyRecord({ committed: done, before: null, action: null, acknowledged: true } as any);
    assert.isTrue(!!(await s.session.graduateFromAcademy(childId, done)), '學府結業沒有成功');
}

async function growTo(s: ReturnType<typeof services>, id: string, age: number): Promise<void> {
    for (let season = 0; season < 60 && (find(s, id)?.age ?? 0) < age; season++) await s.session.advanceSeason(200000 + season);
    assert.isTrue((find(s, id)?.age ?? 0) >= age, `長不到 ${age} 歲（現在 ${find(s, id)?.age}）`);
}

async function leadAndFight(s: ReturnType<typeof services>, childId: string): Promise<void> {
    await step('可出戰並設為主將', async () => {
        const check = s.session.checkDeployable(childId);
        assert.isTrue(check.eligible, `不可出戰：${check.reasons.join(',')}`);
        assert.isTrue(await s.session.setLeadGeneral(childId), '設不了主將');
        assert.equals(childId, s.session.resolveLeadGeneralId('zhang-fei'));
    });

        await step('打一場', async () => {
            const hero = await createGeneral(childId, Faction.Player); // 戰場場景建主將的同一支函式
            assert.equals(childId, hero.id, '戰場上的主將不是這個孩子');
            const enemy = await createGeneral('cao-cao', Faction.Enemy);
            const ctrl = new BattleController();
            ctrl.initBattle(hero, enemy);
            assert.equals(childId, ctrl.state.playerGeneral?.id, '戰場上的主將不是這個孩子');
            let result: string = 'ongoing';
            let turns = 0;
            let deployed = 0;
            while (result === 'ongoing' && turns < 200) {
                if (ctrl.tryDeployTroop(TroopType.Infantry, turns % 5).ok) deployed++;
                result = ctrl.resolvePlayerTurn();
                if (result === 'ongoing') result = ctrl.resolveEnemyTurn();
                if (result === 'ongoing') result = ctrl.finalizeEnemyTurn();
                turns++;
            }
            assert.isTrue(deployed > 0, '一隊兵都派不出去');
            assert.isTrue(result !== 'ongoing', `${turns} 回合還分不出勝負`);
            await s.session.recordBattle([], result as any, { stageId: 'next-generation-e2e' } as any);
            await s.session.save();
            assert.isTrue(!!find(s, childId), '戰後孩子不見了');
            console.log(`      下一代出戰：${turns} 回合，${result}，派兵 ${deployed} 隊`);
        });
}

export function createNextGenerationE2ESuite(): TestSuite {
    const suite = new TestSuite('NextGenerationE2E (下一代走到戰場)');

    const chain = (drawMentors: boolean) => () => withFreshGame(async (s, generals) => {
        const childId = await step('1 結緣', () => {
            const check = s.breeding.checkEligibility(STARTER_CORE_GENERAL_ID, MOTHER);
            assert.isTrue(check.ok, `不能結緣：${check.reasons.join(',')}`);
            const result: any = s.breeding.breed(STARTER_CORE_GENERAL_ID, MOTHER);
            assert.equals('conceived', result.outcome);
            return result.child.id as string;
        });

        await step('2 生子與長大', async () => {
            assert.isTrue(!!find(s, childId), '孩子沒進名冊');
            for (let season = 1; season <= 20; season++) await s.session.advanceSeason(season * 1000);
            assert.equals(0, find(s, MOTHER)?.pregnancySeasonsLeft ?? 0, '母親待產沒結束');
            assert.isTrue((find(s, childId)?.age ?? 0) >= 5, `20 季後孩子只有 ${find(s, childId)?.age} 歲`);
        });

        await step('3 開獎', () => {
            assert.isTrue(!!find(s, childId).fate, '滿 5 歲沒有開獎');
        });

        const mentorCards = async () => (await s.legacy!.getMentorCards());
        const flow = new NurtureFlowController({
            roster: { getAll: () => s.session.roster },
            unveiling: s.unveiling,
            nurture: s.nurture,
            familyStudy: s.nurture,
            loadMentorCards: mentorCards,
            persist: async () => { await s.session.save(); },
        } as any);

        await step('4 選宿命', async () => {
            flow.select(childId);
            await flow.chooseFate('accept');
            assert.equals('accept', find(s, childId).fate.choice);
        });

        await step('滿 15 歲前不能培育也不能出戰', () => {
            assert.isTrue(s.nurture.checkStart(childId).reasons.includes('child-underage'), '5 歲竟然能培育');
            assert.isFalse(s.session.checkDeployable(childId).eligible);
        });
        await step('長到 15 歲', () => growTo(s, childId, 15));

        if (drawMentors) await step('5 取得教官（開局教官券抽支援卡）', async () => {
            const catalog = parseSupportCatalog(data('mentor-support-cards.json'));
            // 轉蛋存讀與入冊照大廳的接法（LobbyScene._localGachaService／_applyGachaMentorJournal）
            const gacha = new LocalGachaService({
                readPity: () => s.session.gachaPityBook,
                writePity: (book) => s.session.setGachaPityBook(book),
                readWallet: () => s.session.gachaWalletSave,
                writeWallet: (wallet) => s.session.setGachaWalletSave(wallet),
                revision: () => s.session.gachaRevision,
                enroll: (results) => {
                    s.session.queueGachaMentorDraw({ drawn: results.map((r) => r.general), time: { ...s.session.gameTime }, poolId: results[0].poolId });
                    return { added: [], duplicates: [], rebirths: [] } as any;
                },
            }, s.session.randomSource);
            const supportIds = new Set(data('mentor-support-cards.json').map((c: any) => c.General_ID));
            await gacha.performSupportCardSummon(MENTOR_POOL_ID, 10, generals.filter((g) => supportIds.has(g.id)));
            for (const entry of s.session.gachaMentorJournal) {
                await s.legacy!.addGachaMentors(entry.drawn, catalog, entry.time, entry.poolId);
                s.session.completeGachaMentorDraw(entry.id);
            }
            assert.isTrue((await mentorCards()).length >= 1, '10 抽後沒有任何教官卡，培育開場鈕不會亮');
        });

        await step('6 入學培育', async () => {
            // 培育只能在培育季開始（每 3 季一次）
            for (let wait = 0; wait < 3 && !s.nurture.checkStart(childId).eligible; wait++) await s.session.advanceSeason(100000 + wait);
            const check = s.nurture.checkStart(childId);
            assert.isTrue(check.eligible, `不能入學：${check.reasons.join(',')}`);
            flow.select(childId);
            await flow.loadDeck();
            assert.isTrue(flow.getView().enabled.btnStartNurture, '入學鈕不亮');
            await flow.startNurture();
            if (!drawMentors) assert.isTrue(isGuestMentorCard({ uid: flow.deck[0] ?? '' }), '沒有教官卡時不是客卿任教');
            assert.isTrue(!!s.nurture.getSession(childId), `按入學後沒有開始：${flow.getView().texts.flowNotice}`);
        });

        await step('7 訓練與畢業', async () => {
            const kinds = ['str', 'int', 'lea', 'pol', 'cha'] as const;
            for (let turn = 0; turn < 80 && s.nurture.getSession(childId)?.status === 'active'; turn++) {
                const vigor = s.nurture.getSession(childId)!.vigor;
                await flow.train(vigor < 30 ? 'rest' : (kinds[turn % kinds.length] as any));
            }
            assert.equals('completed', s.nurture.getSession(childId)?.status, '培育沒有走到完成');
            await flow.graduate();
            assert.isTrue(!!find(s, childId).graduationRating, '畢業後沒有評等');
        });

        await step('8 培育畢業還不能出戰', () => {
            assert.equals('not-graduated', s.session.checkDeployable(childId).reasons.join(','));
        });
        await step('9 學府結業', () => attendAcademy(s, childId));
        await leadAndFight(s, childId);
    });

    suite.test('親生子：新檔到打完一場', chain(true));
    suite.test('親生子：沒有任何教官卡也走得通（客卿名儒任教）', chain(false));

    suite.test('開局 7 歲少主：15 歲入學府、結業、出戰', () => withFreshGame(async (s) => {
        const id = getStarterSeedlingConfig().childId;
        await step('少主在名冊、開局不能出戰', () => {
            assert.equals(7, find(s, id)?.age);
            assert.isFalse(s.session.checkDeployable(id).eligible);
        });
        await step('長到 15 歲', () => growTo(s, id, 15));
        await step('及冠入學彈窗排到少主', () => {
            assert.equals('coming-of-age', s.session.pendingLineageMilestone?.kind);
            assert.equals(id, s.session.pendingLineageMilestone?.generalId);
        });
        await step('沒念學府仍不能出戰', () => assert.equals('not-graduated', s.session.checkDeployable(id).reasons.join(',')));
        const childhoodHp = find(s, id)!.hp;
        await step('學府結業', () => attendAcademy(s, id));
        await step('血量照結業後能力重算，不帶童年值', () => assert.isTrue(find(s, id)!.hp > childhoodHp, `${childhoodHp} → ${find(s, id)!.hp}`));
        await leadAndFight(s, id);
    }));

    return suite;
}
