/**
 * SeasonStoryEvents.test.ts — 一次性季事件（線索劇情小卡）
 * 鎖住：年季正確才出、缺武將跳過、總開關預設關、佔位字、走 GameSession 實際過季只出一次、存讀檔不重演、快進停下、共用彈窗佇列不互卡；
 * 沒看就重開同季補出、按掉才算看過、過季不補。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { pickSeasonStoryEvents, seasonStoryId, validateSeasonStoryEvents, type SeasonStoryTable } from '../assets/scripts/core/systems/SeasonStoryEvents';
import { fastForwardSeasons } from '../assets/scripts/core/systems/SeasonFastForward';
import { EventModalCoordinator, type EventModalJob } from '../assets/scripts/core/systems/EventModalCoordinator';
import { seasonStoryCardModel } from '../assets/scripts/ui/core/SeasonStoryCardModel';
import { GameSession, GAME_SESSION_EVENTS, InMemoryRosterStore, type SeasonAdvancedPayload } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { ServiceLoader } from '../assets/scripts/core/managers/ServiceLoader';
import { FriendshipService } from '../assets/scripts/core/services/FriendshipService';
import { GENERAL_STATUS_DEAD } from '../assets/scripts/core/systems/GeneralAging';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { normalizeStoryConfig } from '../assets/scripts/shared/story/StoryConfig';
import { I18nSystem } from '../assets/scripts/core/systems/I18nSystem';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');

const ROOT = join(__dirname, '..');
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');
const readJson = (name: string): unknown => JSON.parse(read(`assets/resources/data/${name}.json`));
const generals = readJson('generals') as GeneralConfig[];
const shipped = readJson('season-story-events') as SeasonStoryTable;
const enabled: SeasonStoryTable = { ...shipped, enabled: true };
/** 第 1 年春起算，進到 6 年冬要過 23 季 */
const TO_CL03 = 23;

function makeSession(save: PlayerSaveService, table?: SeasonStoryTable): GameSession {
    const session = new GameSession(5);
    session.setRosterStore(new InMemoryRosterStore());
    session.setSaveService(save);
    session.setAutoSave(false);
    session.setRandomSource(() => 0.99);
    session.setGeneralTemplates(generals);
    session.configureFamily(readJson('family-config'));
    if (table) session.setSeasonStoryEvents(table);
    return session;
}

async function newGame(table?: SeasonStoryTable): Promise<{ session: GameSession; save: PlayerSaveService }> {
    const save = new PlayerSaveService(new MemoryStorageAdapter());
    const session = makeSession(save, table);
    await session.startNewGameWithStarters(5, generals, {});
    return { session, save };
}

async function advance(session: GameSession, seasons: number): Promise<string[]> {
    const fired: string[] = [];
    for (let i = 0; i < seasons; i++) {
        const payload = await session.advanceSeason();
        for (const card of payload.storyEvents ?? []) fired.push(`${card.clueId}@${payload.advance.current.currentYear}-${payload.advance.current.currentSeason}`);
    }
    return fired;
}

const cl63 = () => pickSeasonStoryEvents(enabled, 8, 4, new Set(), () => ({ id: 'guan-yu', name: '關羽', female: false }))[0];
const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/** 用真的 LobbyEventModals＋EventModalView 出小卡，只把畫圖換掉；回傳建出的節點名 */
async function buildStoryCard(card: unknown, live?: { services: object; press: boolean }): Promise<string[]> {
    const cc = require('cc');
    const { LobbyEventModals } = require('../assets/scripts/ui/scenes/lobby/LobbyEventModals');
    const { EventModalView } = require('../assets/scripts/ui/components/EventModalView');
    const patched = ['director', 'Director', 'view', 'screen', 'Button'];
    const saved = patched.map((key) => cc[key]);
    const proto = EventModalView.prototype;
    const methods = ['_node', '_plate', '_picture', '_label', '_applySkin', '_write'];
    const originals = methods.map((key) => proto[key]);
    const originalServices = ServiceLoader.getInstance;
    const names: string[] = [];
    const taps = new Map<string, () => void>();
    cc.Director = { EVENT_BEFORE_UPDATE: 'before_update' };
    cc.director = { on: () => undefined, off: () => undefined, once: () => undefined };
    cc.view = { getScaleX: () => 1 };
    cc.screen = { devicePixelRatio: 1 };
    cc.Button = { Transition: { SCALE: 1 } };
    proto._node = (_parent: unknown, name: string) => {
        names.push(name);
        const paint = { rect: () => undefined, fill: () => undefined };
        return { isValid: true, activeInHierarchy: true, addComponent: () => paint, setScale: () => undefined, on: (_type: unknown, tap: () => void) => { taps.set(name, tap); }, destroy: () => undefined };
    };
    proto._plate = () => undefined;
    // 胸像載入在測試替身下會失敗，接住它，免得別的套件跑到一半整個行程中斷
    proto._picture = (_node: unknown, _box: unknown, frame: Promise<unknown>) => { void frame.catch(() => undefined); };
    proto._label = () => ({});
    proto._applySkin = async () => undefined;
    proto._write = () => undefined;
    ServiceLoader.getInstance = (() => ({ i18n: { tr: (key: string, zhTW: string) => zhTW || `譯:${key}` }, ...live?.services })) as never;
    const host = { isValid: true, getComponent: () => null, on: () => undefined, off: () => undefined };
    const modals = new LobbyEventModals({ node: () => host, rewards: () => null, season: () => 1, bringNodeToFront: () => undefined });
    try {
        modals.story([card]);
        assert.equals(false, modals.isIdle(), '小卡要進佇列');
        await tick();
        if (live?.press) {
            taps.get('btnStoryOptionA')!();
            await modals.whenIdle();
        } else if (live) {
            modals.dispose(); // 換場：小卡被收掉
        }
        if (live) for (let i = 0; i < 20; i++) await tick(); // 紀錄與存檔是非同步的
        return names;
    } finally {
        modals.dispose();
        patched.forEach((key, i) => { cc[key] = saved[i]; });
        methods.forEach((key, i) => { proto[key] = originals[i]; });
        ServiceLoader.getInstance = originalServices;
    }
}

/** 同一份本機儲存開一個新 session（等於重開遊戲），綁真的本機命令端 */
async function reopen(storage: MemoryStorageAdapter) {
    const save = new PlayerSaveService(storage);
    const bundle = createLocalApi(save, { now: () => 1_000 });
    const session = makeSession(save, enabled);
    bundle.setStoryAuthority(session.storyAuthority());
    bundle.setStoryConfig(normalizeStoryConfig(readJson('story-config')));
    assert.isTrue(await session.load());
    const resource = { loadJson: () => new Promise(() => undefined) }; // 頭像不在本測試範圍
    const services = { session, resource, api: bundle.api, loadBloodlineRuleTables: async () => undefined };
    return { session, services };
}

const pendingIds = (session: GameSession): string => session.pendingSeasonStories().map((c) => c.clueId).join(',');

/** 走到 CL-03 那一季並存檔，之後就關掉遊戲（小卡沒按） */
async function quitBeforeReading(): Promise<MemoryStorageAdapter> {
    const storage = new MemoryStorageAdapter();
    const session = makeSession(new PlayerSaveService(storage), enabled);
    await session.startNewGameWithStarters(5, generals, {});
    await advance(session, TO_CL03);
    await session.save();
    return storage;
}

/** 呼叫大廳真的快進方法；佇列清空前合一頁不可出場 */
async function fastForwardLobby(storyEvents: unknown[] | undefined) {
    const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
    const log: string[] = [];
    const toasts: string[] = [];
    let idle: () => void = () => undefined;
    const scene = Object.create(LobbyScene.prototype);
    Object.assign(scene, {
        _fastForwarding: false, _advancingSeason: false,
        _epiphanyPending: () => false, _blockedByAcademy: () => false, _isYearEndDefenseDue: () => false,
        _advanceSeasonWithSalaries: async () => ({ unveilings: [], agingEvents: storyEvents ? [] : [{ type: 'died' }], storyEvents, advance: { current: { currentYear: 6, currentSeason: 4, totalSeasonsElapsed: 23 } } }),
        _collectSeasonWrap: () => undefined,
        _seasonReportOf: () => ({}), _fileFastForwardSheets: () => undefined,
        _eventModals: {
            story: (cards: unknown) => { log.push(cards ? 'story' : 'none'); },
            reward: () => undefined,
            whenIdle: () => new Promise<void>((resolve) => { idle = resolve; }),
        },
        _seasonWrap: { enabled: true, show: () => { log.push('wrap'); } },
    });
    for (const name of ['_refreshLobbyHallTopbar', '_refreshHallBoard', '_refreshDomestic', '_openSeasonChronicle', '_syncSeasonEventPopup', '_syncLineagePopup', '_openYearEndCeremony']) scene[name] = () => undefined;
    const original = ServiceLoader.getInstance;
    ServiceLoader.getInstance = (() => ({
        session: { roster: [], gameTime: { currentYear: 6, currentSeason: 4, totalSeasonsElapsed: 23 }, seasonGateStageId: () => null },
        event: { emit: (_name: string, payload: { message: string }) => { toasts.push(payload.message); } },
        // 假的 tr 只回鍵名，但把參數帶出來，斷言才驗得到「停因有傳進快進提示」
        i18n: { t: (key: string) => key, tr: (key: string, _zh: string, ...args: string[]) => `[${key}${args.map((a) => `|${a}`).join('')}]` },
    })) as never;
    try {
        const running = scene._onClickFastForward();
        await tick();
        const beforeIdle = log.join(',');
        idle();
        await running;
        return { beforeIdle, after: log.join(','), toast: toasts[0] };
    } finally {
        ServiceLoader.getInstance = original;
    }
}

export function createSeasonStoryEventsSuite(): TestSuite {
    const suite = new TestSuite('SeasonStoryEvents (一次性季事件)');

    suite.test('資料檔合格、總開關預設關；年季正確才出；缺武將跳過、候補遞補、不需武將照出', () => {
        assert.equals(0, validateSeasonStoryEvents(shipped).length);
        assert.equals(false, shipped.enabled);
        const zhang = new Set(['zhang-fei']);
        assert.equals(0, pickSeasonStoryEvents(shipped, 6, 4, zhang).length);
        assert.equals('CL-03', pickSeasonStoryEvents(enabled, 6, 4, zhang)[0].clueId);
        assert.equals(0, pickSeasonStoryEvents(enabled, 6, 3, zhang).length);
        assert.equals(0, pickSeasonStoryEvents(enabled, 5, 4, zhang).length);
        assert.equals(0, pickSeasonStoryEvents(enabled, 6, 4, new Set()).length);
        assert.equals(0, pickSeasonStoryEvents(enabled, 8, 4, new Set()).length, 'CL-63 找不到人就不出');
        const him = pickSeasonStoryEvents(enabled, 8, 4, new Set(), () => ({ id: 'guan-yu', name: '關羽', female: false }))[0];
        const her = pickSeasonStoryEvents(enabled, 8, 4, new Set(), () => ({ id: 'cai-yan', name: '蔡琰', female: true }))[0];
        const zh = (_key: string, fallback: string) => fallback;
        assert.equals('guan-yu', him.generalId);
        assert.equals('好像請過很多次', seasonStoryCardModel(him, zh)!.heading);
        assert.isTrue(/^關羽說昨晚夢見你：.*他搓搓頭/.test(seasonStoryCardModel(him, zh)!.line));
        assert.equals('ui.season_story.cl63.body_f', her.bodyKey);
        assert.isTrue(/^蔡琰說昨晚夢見你：.*她搓搓頭/.test(seasonStoryCardModel(her, zh)!.line));
        const backup = { ...enabled, events: [{ ...enabled.events[0], generalIds: ['guan-yu', 'zhang-fei'] }] };
        assert.equals('zhang-fei', pickSeasonStoryEvents(backup, 6, 4, zhang)[0].generalId);
    });

    suite.test('小卡內容：沒有文字整張不出、不露鍵名；選項要兩個都給', () => {
        // 換成沒有內建中文的鍵
        const card = { ...cl63(), titleKey: 'x.title', bodyKey: 'x.body' };
        assert.equals(null, seasonStoryCardModel(card, (_key, zhTW) => zhTW));
        const model = seasonStoryCardModel(card, (key, zhTW) => zhTW || `譯:${key}`)!;
        assert.equals(`譯:${card.bodyKey}`, model.line);
        assert.equals(1, model.textOnly);
        assert.equals(2, seasonStoryCardModel({ ...card, optionAKey: 'a.b', optionBKey: 'a.c' }, (key) => key)!.textOnly);
        assert.equals(1, validateSeasonStoryEvents({ ...enabled, events: [{ ...enabled.events[0], optionAKey: 'a.b' }] }).length);
    });

    suite.test('CL-63 出場人：成年、交情最高、不是帶隊主將；只剩未成年就不出', async () => {
        const { session } = await newGame(enabled);
        await advance(session, TO_CL03 + 7);
        const friendship = FriendshipService.getInstance();
        const inner = session as unknown as { _leadGeneralId: string | null; isAdultGeneral: (id: string) => boolean };
        const roster = session.roster as unknown as GeneralConfig[];
        const others = roster.filter((g) => g.id !== inner._leadGeneralId && inner.isAdultGeneral.call(session, g.id));
        const pal = others[others.length - 1];
        friendship.add(pal.id, 50, 'test');
        const fired = (await session.advanceSeason()).storyEvents!;
        assert.equals(pal.id, fired[0].generalId);
        inner.isAdultGeneral = () => false;
        assert.equals(0, session.pendingSeasonStories().length);
        friendship.add(pal.id, -50, 'test');
    });

    suite.test('實際過季：總開關關著整段不出', async () => {
        const { session } = await newGame();
        assert.equals(0, (await advance(session, TO_CL03 + 9)).length);
    });

    suite.test('實際過季：到那一季觸發一次，之後換季不重複', async () => {
        const { session } = await newGame(enabled);
        assert.equals('CL-03@6-4,CL-63@8-4', (await advance(session, TO_CL03 + 12)).join(','));
    });

    suite.test('離隊（離世）的武將不算在名冊：該條跳過', async () => {
        const { session } = await newGame(enabled);
        await advance(session, TO_CL03 - 1);
        const store = (session as unknown as { _roster: InMemoryRosterStore })._roster;
        store.replaceAll(store.getAll().map((g) => (g.id === 'zhang-fei' ? { ...g, status: GENERAL_STATUS_DEAD } : g)));
        assert.equals(0, (await advance(session, 1)).length);
    });

    suite.test('存讀檔不重演：讀檔不發事件、之後換季不再出、存檔沒有新欄位', async () => {
        const { session, save } = await newGame(enabled);
        assert.equals(1, (await advance(session, TO_CL03)).length);
        await session.save();
        const restored = makeSession(save, enabled);
        const seen: SeasonAdvancedPayload[] = [];
        restored.setEventEmitter({ emit: (name: string, payload: unknown) => { if (name === GAME_SESSION_EVENTS.SeasonAdvanced) seen.push(payload as SeasonAdvancedPayload); } });
        assert.isTrue(await restored.load());
        assert.equals(6, restored.gameTime.currentYear);
        assert.equals(4, restored.gameTime.currentSeason);
        assert.equals(0, seen.length);
        assert.equals(0, (await advance(restored, 4)).length);
        assert.isTrue(!/storyEvents|seasonStory|story_cl/.test(JSON.stringify(await save.load())));
    });

    suite.test('快進遇到季事件就停在那一季', async () => {
        const { session } = await newGame(enabled);
        await advance(session, TO_CL03 - 3);
        const result = await fastForwardSeasons(() => session.advanceSeason());
        assert.equals('story', result.reason);
        assert.equals(3, result.seasons);
        assert.equals('CL-03', result.last!.storyEvents![0].clueId);
    });

    suite.test('共用彈窗佇列：排在領獎後、季事件前，一次一個、全部清得完', async () => {
        const order: string[] = [];
        let showing = 0;
        const closers: Array<() => void> = [];
        const coordinator = new EventModalCoordinator<string>({
            jobFor: (_kind, payloads): EventModalJob => ({
                present: () => new Promise<void>((resolve) => { order.push(payloads[0]); showing++; closers.push(() => { showing--; resolve(); }); }),
                isShowing: () => true,
                cancel: () => undefined,
            }),
        });
        void coordinator.enqueue('season-event', 1, 'event');
        void coordinator.enqueue('story-card', 1, 'story');
        void coordinator.enqueue('reward', null, 'reward');
        for (let i = 0; i < 3; i++) {
            await new Promise((resolve) => setTimeout(resolve, 0));
            assert.equals(1, showing);
            closers.shift()!();
        }
        await coordinator.whenIdle();
        assert.equals('reward,story,event', order.join(','));
    });

    suite.test('story() 進佇列並畫出彈窗：單鈕卡只有一個鈕，二選一才兩個', async () => {
        const card = { ...cl63(), generalId: '' };
        const single = await buildStoryCard(card);
        assert.isTrue(single.includes('SeasonStoryHost'));
        assert.equals('btnStoryOptionA', single.filter((n) => n.startsWith('btnStory')).join(','));
        assert.isTrue(!single.includes('Portrait'), '不需武將的卡不放頭像');
        const two = await buildStoryCard({ ...card, optionAKey: 'a.b', optionBKey: 'a.c' });
        assert.equals('btnStoryOptionA,btnStoryOptionB', two.filter((n) => n.startsWith('btnStory')).join(','));
    });

    suite.test('大廳快進：停在小卡時先等佇列清空才出合一頁，停因走翻譯鍵', async () => {
        const stopped = await fastForwardLobby([{}]);
        assert.equals('story', stopped.beforeIdle);
        assert.equals('story,wrap', stopped.after);
        assert.contains(stopped.toast, '[ui.season_story.fast_forward_reason]');
        assert.equals('none,wrap', (await fastForwardLobby(undefined)).beforeIdle);
    });

    suite.test('大廳翻譯鍵帶參數、無譯文時：中文後備照樣代入參數，不露鍵名', () => {
        const i18n = new I18nSystem();
        assert.equals('快轉 3 季，來到第六年：有新的見聞', i18n.tr('ui.lobby.toast.fast_forward', '快轉 {0} 季，來到{1}：{2}', '3', '第六年', '有新的見聞'));
        assert.equals('張飛 突破 ★3 → ★4', i18n.tr('ui.lobby.toast.breakthrough', '{0} 突破 ★{1} → ★{2}', '張飛', '3', '4'));
    });

    suite.test('大廳結束本季也把小卡排進佇列', () => {
        assert.contains(read('assets/scripts/ui/scenes/LobbyScene.ts'), 'this._eventModals.story(storyEvents);');
    });

    suite.test('凡列 SeasonEventHost 的名單也要列 SeasonStoryHost', () => {
        const files: string[] = [];
        const walk = (dir: string): void => {
            for (const entry of fs.readdirSync(join(ROOT, dir), { withFileTypes: true })) {
                const path = `${dir}/${entry.name}`;
                if (entry.isDirectory()) walk(path);
                else if (/\.(ts|json)$/.test(entry.name) && /\bSeasonEventHost\b/.test(read(path))) files.push(path);
            }
        };
        walk('assets/scripts');
        walk('assets/resources/data');
        files.push('tools_node/playtest-online.js');
        assert.isTrue(files.length >= 6, files.join(','));
        for (const path of files) assert.isTrue(/\bSeasonStoryHost\b/.test(read(path)), `${path} 漏列 SeasonStoryHost`);
    });

    suite.test('看卡前關遊戲：同一季重開仍看得到；沒按就被收掉不算看過', async () => {
        const storage = await quitBeforeReading();
        const first = await reopen(storage);
        assert.equals('CL-03', pendingIds(first.session));
        await buildStoryCard(first.session.pendingSeasonStories()[0], { services: first.services, press: false });
        assert.equals('CL-03', pendingIds((await reopen(storage)).session));
    });

    suite.test('按掉才算看過：重開不再出現，存檔只動既有 storyMeta', async () => {
        const storage = await quitBeforeReading();
        const first = await reopen(storage);
        const before = Object.keys(first.session.createSnapshot()).concat('storyMeta');
        await buildStoryCard(first.session.pendingSeasonStories()[0], { services: first.services, press: true });
        assert.equals('', pendingIds(first.session));
        const back = await reopen(storage);
        assert.equals('', pendingIds(back.session));
        assert.equals(1, back.session.storyAuthority().meta().seen[seasonStoryId('story_cl03')]?.count);
        assert.equals(0, back.session.storyAuthority().meta().queue.length);
        const added = Object.keys(back.session.createSnapshot()).filter((k) => !before.includes(k));
        assert.equals('', added.join());
    });

    suite.test('過了那一季不補出', async () => {
        const storage = await quitBeforeReading();
        const first = await reopen(storage);
        await first.session.advanceSeason();
        await first.session.save();
        assert.equals('', pendingIds((await reopen(storage)).session));
    });

    suite.test('每一列小卡都有同名看過紀錄劇本；大廳進場會補出', () => {
        const stories = normalizeStoryConfig(readJson('story-config')).stories;
        for (const event of shipped.events) {
            const story = stories.find((s) => s.id === seasonStoryId(event.id));
            assert.isTrue(!!story && !story.repeatable, `${event.id} 缺看過紀錄劇本`);
        }
        assert.contains(read('assets/scripts/ui/scenes/LobbyScene.ts'), 'this._eventModals.story(services().session.pendingSeasonStories());');
    });

    return suite;
}
