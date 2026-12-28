/**
 * RedLetterGameSource — 遊戲端只讀 adapter 測試
 * 涵蓋：旗標預設關、資料缺就不寄、年齡不明只走友情、未滿 18 不走愛慕、
 * 交情夾到 0～100、無當家回 NaN、季節與今天換算、最近互動只取戰役日誌、大事窗口、真 GameSession 讀值。
 * 單檔執行：npx ts-node --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js --project tsconfig.test.json tests/RedLetterGameSource.test.ts
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import {
    composeRedLetterFromSession,
    redLetterDataReady,
    redLetterGameSourceOf,
    redLetterKindsOf,
    type RedLetterSessionPort,
} from '../assets/scripts/core/systems/RedLetterGameSource';
import { RED_LETTER_BRIDGE_ENABLED, majorForLetter } from '../assets/scripts/core/systems/RedLetterGameBridge';
import { makeRedLetterRng, type RedLetterContent } from '../assets/scripts/core/systems/RedLetterComposer';
import type { RedLetterMajorEvent } from '../assets/scripts/core/systems/RedLetterAttitude';
import { ADULT_ONLY_AGE } from '../assets/scripts/shared/rules/AgeGate';

const build = require('../tools_node/red-letter-web/build.js') as { readContent: () => unknown };
const CONTENT = build.readContent() as unknown as RedLetterContent;

interface FakeOpts {
    lead?: string | null;
    affinity?: Record<string, number>;
    ages?: Record<string, number>;
    moods?: Record<string, string>;
    season?: number;
    total?: number;
    journal?: { entryId: string; timestamp: string; relatedGeneralUids: string[] }[];
    major?: RedLetterMajorEvent[] | null;
    /** 主公互動明細（lordDeeds）：送禮、陪練、其他（visit 等不得被讀進來） */
    deeds?: { kind: string; season: number; minute: number }[];
    /** 聊天計數（friendshipActionLog 的 life_grab_talk）；null＝沒有紀錄 */
    chat?: { season: number; count: number; last: number } | null;
}

/** 假的 GameSession 讀取面（只實作 adapter 會用到的欄位） */
function fakeSession(o: FakeOpts = {}): RedLetterSessionPort {
    const season = o.season ?? 2;
    const port = {
        gameTime: { currentYear: 1, currentSeason: season, totalSeasonsElapsed: o.total ?? 5, currentMode: 0 },
        leadGeneralId: o.lead === undefined ? 'lead' : o.lead,
        pairAffinity: (a: string, b: string) => (o.affinity ?? {})[b] ?? 0,
        actualAgeOf: (id: string) => (o.ages ?? {})[id],
        mindMoodOf: (id: string) => (o.moods ?? {})[id],
        queryJournal: () => o.journal ?? [],
        redLetterMajorEvents: () => o.major ?? null,
        lordBondRecent: (_id: string, _n: number, filter?: (r: { kind: string }) => boolean) =>
            (o.deeds ?? []).filter((r) => (filter ? filter(r) : true)),
        friendshipActionCounterOf: () => o.chat ?? null,
    };
    return port as unknown as RedLetterSessionPort;
}

const FULL = { affinity: { hero: 60 }, ages: { lead: 30, hero: 30 }, moods: { hero: 'NORMAL' } };
/** 有段落池的人物（sun_shangxiang）；新增互動測試用 */
const FULL_P = { affinity: { sun_shangxiang: 60 }, ages: { lead: 30, sun_shangxiang: 30 }, moods: { sun_shangxiang: 'NORMAL' } };

export function createRedLetterGameSourceSuite(): TestSuite {
    const suite = new TestSuite('RedLetterGameSource (遊戲端只讀 adapter)');

    suite.test('旗標預設關閉（不拼信）', () => {
        assert.isFalse(RED_LETTER_BRIDGE_ENABLED, 'RED_LETTER_BRIDGE_ENABLED 預設 false');
        const out = composeRedLetterFromSession(fakeSession(FULL), CONTENT, 'hero', 1, [], [], makeRedLetterRng(1));
        assert.isTrue(out === null, '旗標關閉回 null');
    });

    suite.test('資料缺就不寄：無當家、無心情、人物不在名冊都不拼', () => {
        const rng = makeRedLetterRng(7);
        const noLead = fakeSession({ ...FULL, lead: null });
        assert.isTrue(composeRedLetterFromSession(noLead, CONTENT, 'hero', 1, [], [], rng, true) === null, '無當家不寄');
        const noMood = fakeSession({ ...FULL, moods: {} });
        assert.isTrue(composeRedLetterFromSession(noMood, CONTENT, 'hero', 1, [], [], rng, true) === null, '無心情不寄');
        assert.isFalse(redLetterDataReady(redLetterGameSourceOf(noMood), 'hero'), 'dataReady 為 false');
    });

    suite.test('交情：pairAffinity 夾到 0～100；無當家或同一人回 NaN', () => {
        const hi = redLetterGameSourceOf(fakeSession({ affinity: { hero: 250 } }));
        assert.equals(100, hi.friendship('hero'), '超過 100 夾到 100');
        const lo = redLetterGameSourceOf(fakeSession({ affinity: { hero: -40 } }));
        assert.equals(0, lo.friendship('hero'), '負值夾到 0');
        assert.isTrue(Number.isNaN(redLetterGameSourceOf(fakeSession({ lead: null })).friendship('hero')), '無當家 NaN');
        assert.isTrue(Number.isNaN(redLetterGameSourceOf(fakeSession({ lead: 'hero' })).friendship('hero')), '同一人 NaN');
    });

    suite.test('年齡不明只走友情：人物或當家年齡缺就只有普通問候', () => {
        const unknownPerson = redLetterGameSourceOf(fakeSession({ ...FULL, ages: { lead: 30 } }));
        assert.equals('greeting', redLetterKindsOf(unknownPerson, 'hero').join(','), '人物年齡不明只有 greeting');
        const unknownPlayer = redLetterGameSourceOf(fakeSession({ ...FULL, ages: { hero: 30 } }));
        assert.equals('greeting', redLetterKindsOf(unknownPlayer, 'hero').join(','), '當家年齡不明只有 greeting');
    });

    suite.test('未滿 18 不走愛慕（門檻用共用 ADULT_ONLY_AGE）', () => {
        assert.equals(18, ADULT_ONLY_AGE, '共用門檻 18');
        const young = redLetterGameSourceOf(fakeSession({ ...FULL, ages: { lead: 30, hero: ADULT_ONLY_AGE - 1 } }));
        assert.isFalse(redLetterKindsOf(young, 'hero').includes('romance-letter'), '17 歲不走愛慕');
        const adult = redLetterGameSourceOf(fakeSession({ ...FULL, ages: { lead: ADULT_ONLY_AGE, hero: ADULT_ONLY_AGE } }));
        assert.isTrue(redLetterKindsOf(adult, 'hero').includes('romance-letter'), '雙方滿 18 才可');
        const oneSide = redLetterGameSourceOf(fakeSession({ ...FULL, ages: { lead: 15, hero: 30 } }));
        assert.isFalse(redLetterKindsOf(oneSide, 'hero').includes('romance-letter'), '一方未滿不走愛慕');
    });

    suite.test('季節與今天：currentSeason 1～4 對應春夏秋冬；today＝累計季數×90', () => {
        const seasons = [1, 2, 3, 4].map((s) => redLetterGameSourceOf(fakeSession({ season: s })).season());
        assert.equals('spring,summer,autumn,winter', seasons.join(','));
        assert.equals(450, redLetterGameSourceOf(fakeSession({ total: 5 })).today(), '5 季 × 90');
    });

    suite.test('最近互動：只取有相關人物的戰役日誌（BATTLE_WIN／BATTLE_LOSE），其他日誌不算', () => {
        const src = redLetterGameSourceOf(fakeSession({
            season: 3,
            total: 10,
            journal: [
                { entryId: 'BATTLE_WIN-3', timestamp: '0001-03-01T00:00:00', relatedGeneralUids: ['hero'] },
                { entryId: 'BATTLE_LOSE-4', timestamp: '0001-03-01T00:00:00', relatedGeneralUids: ['other'] },
                { entryId: 'GENERAL_BORN-5', timestamp: '0001-03-01T00:00:00', relatedGeneralUids: ['hero'] },
            ],
        }));
        const ints = src.interactions('hero');
        assert.equals(1, ints.length, '只有一筆戰役');
        assert.equals('battle', ints[0].kind);
        assert.equals('BATTLE_WIN-3', ints[0].id ?? '');
        assert.equals(10 * 90, ints[0].day, '同季 → 今季的 day');
    });

    suite.test('大事：majorEvents 直接讀 session.redLetterMajorEvents；窗口只取本季或上季', () => {
        const major: RedLetterMajorEvent[] = [
            { kind: 'funeral', day: 8 * 90 },
            { kind: 'battle-win', day: 3 * 90 },
        ];
        const src = redLetterGameSourceOf(fakeSession({ total: 9, major }));
        const pending = majorForLetter(src, 'hero', src.today(), []);
        assert.isTrue(pending !== null, '上季喪事在窗口內');
        assert.equals('funeral', pending?.kind ?? '', '喪事優先於勝仗');
        const old = redLetterGameSourceOf(fakeSession({ total: 20, major }));
        assert.isTrue(majorForLetter(old, 'hero', old.today(), []) === null, '太舊的大事不提');
    });

    suite.test('送禮接上：lordDeeds 送禮 → 最近互動（gift）；信裡說「前些日子收到你的東西」', () => {
        const session = fakeSession({ ...FULL_P, total: 10, season: 3, deeds: [{ kind: 'gift', season: 10, minute: 5 }] });
        const ints = redLetterGameSourceOf(session).interactions('sun_shangxiang');
        assert.equals('gift', ints[0]?.kind ?? '', '送禮轉成 gift');
        assert.equals(10 * 90, ints[0]?.day ?? -1, '送禮的季→day');
        const out = composeRedLetterFromSession(session, CONTENT, 'sun_shangxiang', 8, [], [], makeRedLetterRng(3), true);
        // 送禮可能以「最近互動句」或「往事（送禮）」出現；同一件事不會同信講兩次（composer 規則）
        assert.isTrue(out !== null && (out.text.indexOf('前些日子收到你的東西') >= 0 || out.usedEvents.includes('gift')), '信裡接送禮（最近互動句或往事）');
    });

    suite.test('陪練接上：lordDeeds 陪練 → 最近互動（practice）；句子只說「你陪我練」，不寫對打', () => {
        const session = fakeSession({ ...FULL_P, total: 10, season: 3, deeds: [{ kind: 'practice', season: 10, minute: 9 }] });
        const ints = redLetterGameSourceOf(session).interactions('sun_shangxiang');
        assert.equals('practice', ints[0]?.kind ?? '', '陪練轉成 practice');
        const out = composeRedLetterFromSession(session, CONTENT, 'sun_shangxiang', 8, [], [], makeRedLetterRng(3), true);
        assert.isTrue(out !== null && out.text.indexOf('前些日子你陪我練') >= 0, '信裡接陪練句');
        assert.isTrue(out === null || !/對打|比武|切磋|比試/.test(out.text), '不寫成兩人對打');
    });

    suite.test('聊天接上：這一季說「這一季常跟你聊」，上一季說「上一季常跟你聊」，更久不寫', () => {
        const now = fakeSession({ ...FULL_P, total: 10, season: 3, chat: { season: 3, count: 2, last: 10 } });
        const outNow = composeRedLetterFromSession(now, CONTENT, 'sun_shangxiang', 8, [], [], makeRedLetterRng(3), true);
        assert.isTrue(outNow !== null && outNow.text.indexOf('這一季常跟你聊') >= 0, '本季說這一季');
        const prev = fakeSession({ ...FULL_P, total: 11, season: 4, chat: { season: 10, count: 2, last: 10 } });
        const outPrev = composeRedLetterFromSession(prev, CONTENT, 'sun_shangxiang', 8, [], [], makeRedLetterRng(3), true);
        assert.isTrue(outPrev !== null && outPrev.text.indexOf('上一季常跟你聊') >= 0, '上一季說上一季');
        const old = fakeSession({ ...FULL_P, total: 13, season: 2, chat: { season: 10, count: 2, last: 10 } });
        const outOld = composeRedLetterFromSession(old, CONTENT, 'sun_shangxiang', 8, [], [], makeRedLetterRng(3), true);
        assert.isTrue(outOld !== null && outOld.text.indexOf('常跟你聊') < 0, '超過一季不寫聊天句');
    });

    suite.test('無紀錄類別擋住：沒有送禮、陪練、聊天紀錄，段落與句子都不出現（逛街、喝茶、相遇、節日、工作、探望亦不產生）', () => {
        const session = fakeSession({ ...FULL_P, total: 10, season: 3, deeds: [{ kind: 'visit', season: 10, minute: 1 }] });
        const src = redLetterGameSourceOf(session);
        assert.equals(0, src.interactions('sun_shangxiang').length, '只有探望（visit）與無日誌時，互動為空');
        for (const seed of [1, 2, 3, 4, 5, 6]) {
            const out = composeRedLetterFromSession(session, CONTENT, 'sun_shangxiang', 8, [], [], makeRedLetterRng(seed), true);
            assert.isTrue(out !== null, `seed ${seed} 可拼`);
            assert.isTrue(out!.lines.every((l) => l.slot !== 'recent'), `seed ${seed} 不接最近互動句`);
            assert.isTrue(!/前些日子收到你的東西|你陪我練|常跟你聊|逛街|喝茶|相遇|過節|節日|打工|差事/.test(out!.text), `seed ${seed} 沒有被禁的互動字眼`);
        }
    });

    suite.test('真 GameSession：停留計時（lordBondVisit）不產生探望；送禮與陪練紀錄會被讀到', () => {
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore([{ id: 'sima-yi', name: '司馬懿', generalRank: 0, age: 30 } as unknown as GeneralConfig]));
        const id = 'sima-yi';
        session.lordBondVisit(id, 120);
        const src = redLetterGameSourceOf(session);
        assert.equals(0, src.interactions(id).length, '只有停留計時，不算探望、不進信');
        session.lordBondRecord(id, { kind: 'gift', result: 'success', season: session.gameTime.totalSeasonsElapsed, atSec: 1 });
        session.lordBondRecord(id, { kind: 'practice', target: 'x', result: 'success', season: session.gameTime.totalSeasonsElapsed, atSec: 2 });
        const kinds = src.interactions(id).map((i) => i.kind).sort().join(',');
        assert.equals('gift,practice', kinds, '送禮、陪練讀到，停留計時仍不算');
    });

    suite.test('真 GameSession：只讀取值，季節與今天與遊戲時鐘一致，且不寫入任何狀態', async () => {
        const session = new GameSession(1);
        await session.advanceSeason();
        const before = JSON.stringify(session.createSnapshot(new Date(0)));
        const src = redLetterGameSourceOf(session);
        const t = session.gameTime;
        assert.equals(t.totalSeasonsElapsed * 90, src.today(), 'today 與時鐘一致');
        assert.isTrue(['spring', 'summer', 'autumn', 'winter'].includes(src.season()), '季節合法');
        if (session.leadGeneralId === null) assert.isTrue(Number.isNaN(src.friendship('nobody')), '無當家交情 NaN');
        if (session.leadGeneralId === null) assert.equals(null, src.playerAge(), '無當家年齡 null');
        src.interactions('nobody');
        src.majorEvents('nobody');
        assert.equals(before, JSON.stringify(session.createSnapshot(new Date(0))), '讀取前後存檔快照相同');
    });

    return suite;
}

if (require.main === module) {
    createRedLetterGameSourceSuite()
        .run()
        .then((results) => {
            const failed = results.filter((r) => !r.passed);
            for (const f of failed) process.stdout.write(`FAIL ${f.caseName}: ${f.error ?? ''}\n`);
            process.stdout.write(`RedLetterGameSource: ${results.length - failed.length}/${results.length} passed\n`);
            process.exit(failed.length === 0 ? 0 : 1);
        });
}
