/**
 * SeasonStoryChildAudit.test.ts — 「託付孩子旁聽回來」季劇情卡（六張，第 7～9 年的春與秋）
 * 鎖住：資料檔總開關預設關、六列時間正確、只用翻譯鍵（檔內無中文）；旗標關著整段不出也不寫紀錄；
 * 旗標開著時六張照時間出、每季最多一張；沒有任何人入學時也出；名冊沒有孩子、孩子已入學府或已結業就不出；
 * 不看年齡；同季已有沒看過的別張卡就讓位；看過寫進既有 storyMeta、讀檔後不重播、過了那一季不補。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { normalizeStoryConfig } from '../assets/scripts/shared/story/StoryConfig';
import { FIRST_YEAR_ENTRUSTED_CHILD as CHILD } from '../assets/scripts/core/systems/FirstYearFlow';
import { pickChildAuditStory, validateChildAuditStory, type ChildAuditStoryTable } from '../assets/scripts/core/systems/ChildAuditStory';
import { seasonStoryId, type SeasonStoryTable } from '../assets/scripts/core/systems/SeasonStoryEvents';
import { seasonStoryCardModel } from '../assets/scripts/ui/core/SeasonStoryCardModel';

const ROOT = join(__dirname, '..');
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');
const readJson = (name: string): unknown => JSON.parse(read(`assets/resources/data/${name}.json`));
const generals = readJson('generals') as GeneralConfig[];
const shipped = readJson('child-audit-story') as ChildAuditStoryTable;
const enabled: ChildAuditStoryTable = { ...shipped, enabled: true };
/** 第 1 年春起算（0 起算）：第 7 年春＝第 24 季，第 9 年秋＝第 34 季；走 35 季就會看過第 9 年秋 */
const TO_Y7_SPRING = 24;
const TO_Y9_AUTUMN_INCLUSIVE = 35;
const SIX_CARDS = 'audit_child_1@7-1,audit_child_2@7-3,audit_child_3@8-1,audit_child_4@8-3,audit_child_5@9-1,audit_child_6@9-3';
const ROSTER_CHILD = { id: CHILD.id, name: '祖念' };

type Inner = { _roster: InMemoryRosterStore; _storyMeta: { seen: Record<string, unknown> } };
const inner = (session: GameSession): Inner => session as unknown as Inner;

async function newGame(table?: ChildAuditStoryTable, storage = new MemoryStorageAdapter()): Promise<{ session: GameSession; storage: MemoryStorageAdapter }> {
    const save = new PlayerSaveService(storage);
    const session = new GameSession(5);
    session.setRosterStore(new InMemoryRosterStore());
    session.setSaveService(save);
    session.setAutoSave(false);
    session.setRandomSource(() => 0.99);
    session.setGeneralTemplates(generals);
    session.configureFamily(readJson('family-config'));
    if (table) session.setChildAuditStory(table);
    await session.startNewGameWithStarters(5, generals, {});
    return { session, storage };
}

/** 名冊放一位託付孩子（沿用一般武將樣板，只換 id、名字、性別） */
function addChild(session: GameSession): void {
    if (session.roster.some((g) => g.id === CHILD.id)) return;
    const template = generals.find((g) => g.id === 'zhang-fei') as GeneralConfig;
    const child = { ...template, id: CHILD.id, name: '祖念', gender: '男' } as GeneralConfig;
    inner(session)._roster.replaceAll([...session.roster, child]);
}

function removeChild(session: GameSession): void {
    inner(session)._roster.replaceAll(session.roster.filter((g) => g.id !== CHILD.id));
}

/** 一季一季過：每季先確認孩子在名冊上，再看大廳會補出哪些卡，然後過季 */
async function walk(session: GameSession, seasons: number, beforeRead: (s: GameSession) => void = addChild): Promise<string> {
    const shown: string[] = [];
    for (let i = 0; i < seasons; i++) {
        const { currentYear: year, currentSeason: season } = session.gameTime;
        beforeRead(session);
        for (const card of session.pendingSeasonStories()) shown.push(`${card.id}@${year}-${season}`);
        await session.advanceSeason();
    }
    return shown.join(',');
}

/** 綁真的本機命令端，讓按掉小卡的 story.trigger 寫進 storyMeta（同 SeasonStoryEvents 的做法） */
async function markSeen(session: GameSession, storage: MemoryStorageAdapter, storyId: string): Promise<void> {
    const bundle = createLocalApi(new PlayerSaveService(storage), { now: () => 1_000 });
    bundle.setStoryAuthority(session.storyAuthority());
    bundle.setStoryConfig(normalizeStoryConfig(readJson('story-config')));
    await bundle.api.cmd('story.trigger', { storyId, refId: String(session.gameTime.totalSeasonsElapsed) });
}

export function createSeasonStoryChildAuditSuite(): TestSuite {
    const suite = new TestSuite('SeasonStoryChildAudit (託付孩子旁聽回來季卡)');

    suite.test('資料檔合格：總開關預設關、六列時間對（春＝1、秋＝3）、每列都有看過紀錄劇本、沒有年齡欄、檔內只有鍵名沒有中文', () => {
        assert.equals(0, validateChildAuditStory(shipped).length);
        assert.equals(false, shipped.enabled);
        assert.equals(false, (readJson('season-story-events') as SeasonStoryTable).enabled, '不動既有季事件總開關');
        const times = shipped.events.map((e) => `${e.year}-${e.season}`).join(',');
        assert.equals('7-1,7-3,8-1,8-3,9-1,9-3', times);
        assert.isFalse('minAge' in shipped, '不看年齡');
        assert.isFalse('maxAgeExclusive' in shipped, '不看年齡');
        const stories = (readJson('story-config') as { stories: { id: string }[] }).stories.map((s) => s.id);
        for (const event of shipped.events) {
            assert.isTrue(stories.includes(seasonStoryId(event.id)), `缺看過紀錄劇本 ${seasonStoryId(event.id)}`);
        }
        shipped.events.forEach((e, i) => {
            assert.equals(`ui.season_story.audit.${i + 1}.title`, e.titleKey);
            assert.equals(`ui.season_story.audit.${i + 1}.body`, e.bodyKey);
        });
        assert.isFalse(/[\u3400-\u9fff]/.test(read('assets/resources/data/child-audit-story.json').replace(/"_note"[^\n]*\n/, '')), '文字不寫在資料檔');
    });

    suite.test('旗標關著：整段都不出，看過紀錄一筆都不寫', async () => {
        const { session } = await newGame();
        const before = Object.keys(inner(session)._storyMeta.seen).length;
        assert.equals('', await walk(session, TO_Y9_AUTUMN_INCLUSIVE));
        assert.equals(before, Object.keys(inner(session)._storyMeta.seen).length, '旗標關著不寫任何紀錄');
    });

    suite.test('旗標開著：六張照遊戲真正的年季出（七～九年的春與秋），每季最多一張', async () => {
        const { session } = await newGame(enabled);
        assert.equals(SIX_CARDS, await walk(session, TO_Y9_AUTUMN_INCLUSIVE));
    });

    suite.test('沒有任何人入學時也會出現（學府空著，孩子只是在名冊上）', async () => {
        const { session } = await newGame(enabled);
        assert.equals('audit_child_1@7-1', await walk(session, TO_Y7_SPRING + 1, addChild));
    });

    suite.test('不看年齡：名冊孩子年齡多大都照時間出；沒有孩子就不出', async () => {
        const { session } = await newGame(enabled);
        await walk(session, TO_Y7_SPRING, addChild);
        addChild(session);
        const withAge = (age: number): number => {
            inner(session)._roster.replaceAll(session.roster.map((g) => (g.id === CHILD.id ? { ...g, age } : g)));
            return session.pendingSeasonStories().length;
        };
        assert.equals(1, withAge(5), '五歲也出（不看年齡）');
        assert.equals(1, withAge(40), '四十歲也出（不看年齡）');
        removeChild(session);
        assert.equals(0, session.pendingSeasonStories().length, '名冊沒有孩子不出');
        assert.equals(null, pickChildAuditStory(enabled, 7, 1, [], null));
    });

    suite.test('還沒入學府才出：學府正收著他、或已結業，都不出；收的是別人不影響', () => {
        const roster = [ROSTER_CHILD];
        assert.equals('audit_child_1', pickChildAuditStory(enabled, 7, 1, roster, null)!.id, '沒有人入學');
        assert.equals('audit_child_1', pickChildAuditStory(enabled, 7, 1, roster, 'someone-else')!.id, '收的是別人');
        assert.equals(null, pickChildAuditStory(enabled, 7, 1, roster, CHILD.id), '學府正收著他');
        assert.equals(null, pickChildAuditStory(enabled, 7, 1, [{ ...ROSTER_CHILD, academyGradSettled: true }], null), '已結業');
    });

    suite.test('同季已有沒看過的別張季劇情卡就讓位；那張看過後本卡才出', async () => {
        const { session } = await newGame(enabled);
        const other = { ...readJson('season-story-events') as SeasonStoryTable, enabled: true, events: [
            { id: 'other_card', clueId: 'OTHER', year: 7, season: 1, generalIds: [] as string[], titleKey: 'ui.season_story.cl03.title', bodyKey: 'ui.season_story.cl03.body' },
        ] };
        session.setSeasonStoryEvents(other);
        session.setChildAuditStory(enabled);
        await walk(session, TO_Y7_SPRING, addChild);
        addChild(session);
        assert.equals('other_card', session.pendingSeasonStories().map((c) => c.id).join(','), '別張先出，本卡讓位');
        inner(session)._storyMeta = { ...inner(session)._storyMeta, seen: { ...inner(session)._storyMeta.seen, [seasonStoryId('other_card')]: { at: 1, count: 1 } } };
        assert.equals('audit_child_1', session.pendingSeasonStories().map((c) => c.id).join(','));
    });

    suite.test('看過不重播：按掉寫進既有 storyMeta，讀檔後同季不再出，過了那一季也不補', async () => {
        const { session, storage } = await newGame(enabled);
        await walk(session, TO_Y7_SPRING, addChild);
        addChild(session);
        assert.equals('audit_child_1', session.pendingSeasonStories().map((c) => c.id).join(','));
        await markSeen(session, storage, seasonStoryId('audit_child_1'));
        assert.equals('', session.pendingSeasonStories().map((c) => c.id).join(','), '按掉後同季不再出');
        await session.save();

        const save = new PlayerSaveService(storage);
        const reopened = new GameSession(5);
        reopened.setRosterStore(new InMemoryRosterStore());
        reopened.setSaveService(save);
        reopened.setAutoSave(false);
        reopened.setRandomSource(() => 0.99);
        reopened.setGeneralTemplates(generals);
        reopened.configureFamily(readJson('family-config'));
        reopened.setChildAuditStory(enabled);
        assert.isTrue(await reopened.load());
        addChild(reopened);
        assert.equals('', reopened.pendingSeasonStories().map((c) => c.id).join(','), '讀檔後同季不重播');
        await reopened.advanceSeason();
        await reopened.advanceSeason();
        addChild(reopened);
        assert.equals('audit_child_2', reopened.pendingSeasonStories().map((c) => c.id).join(','), '讀檔後照時間往下出（七年秋）');
    });

    suite.test('卡面：只用翻譯鍵；沒有譯文整張不出；有譯文時 {0} 換成孩子名字', () => {
        const card = pickChildAuditStory(enabled, 7, 1, [ROSTER_CHILD])!;
        assert.equals(CHILD.id, card.generalId);
        assert.equals('祖念', card.generalName);
        assert.equals(null, seasonStoryCardModel(card, (_key, zh) => zh), '沒有譯文不出（不露鍵名、不放中文）');
        const model = seasonStoryCardModel(card, (key, zh) => zh || (key.endsWith('.title') ? '標題' : '{0}搬了張小凳。\n當家的，我只聽。'))!;
        assert.equals('標題', model.heading);
        assert.isTrue(model.line.startsWith('祖念搬了張小凳'));
        assert.equals('audit_child_6', pickChildAuditStory(enabled, 9, 3, [ROSTER_CHILD])!.id);
    });

    suite.test('旗標與條件的小關：關著、年季不對、資料不合格都回 null', () => {
        const roster = [ROSTER_CHILD];
        assert.equals(null, pickChildAuditStory(shipped, 7, 1, roster));
        assert.equals(null, pickChildAuditStory(enabled, 7, 2, roster), '夏不出');
        assert.equals(null, pickChildAuditStory(enabled, 7, 4, roster), '冬不出');
        assert.equals(null, pickChildAuditStory(enabled, 10, 1, roster), '第 10 年不出');
        assert.equals(null, pickChildAuditStory({ ...enabled, events: [{ ...enabled.events[0], titleKey: '' }] }, 7, 1, roster), '資料不合格整段不出');
    });

    return suite;
}
