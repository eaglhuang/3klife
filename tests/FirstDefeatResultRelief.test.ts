/**
 * FirstDefeatResultRelief.test.ts — 首敗援兵結算彈窗呈現與「演出中斷後重播」不重複發獎（PROG-2-10601）
 *
 * 中斷模擬走真實的 GameSession、轉蛋錢包服務與劇情命令，順序同戰場橋接層：
 * story.trigger（旗標只寫記憶體）→ 約 12 秒演出 → recordBattle（獎勵入帳並存檔）。
 * 「中斷」＝丟掉整個 session，用磁碟上最後一份存檔開新的。
 *
 * Unity 對照：PlayMode 測試在 Coroutine 中途殺掉程序，再讀 PlayerPrefs 驗獎勵只發一次。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { LocalGachaService } from '../assets/scripts/core/services/LocalGachaService';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { BattleHighlightTracker, buildBattleHighlights } from '../assets/scripts/core/systems/BattleHighlights';
import { FIRST_DEFEAT_FLAG_KEY, FIRST_DEFEAT_STORY_ID } from '../assets/scripts/core/systems/FirstDefeatReinforcement';
import { normalizeStoryConfig } from '../assets/scripts/shared/story/StoryConfig';
import { isApiFail } from '../assets/scripts/shared/api/ApiProtocol';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { realBundle } from './mission/missionTestKit';

const { ResultPopupComposite } = require('../assets/scripts/ui/components/ResultPopupComposite');

const ROOT = path.join(__dirname, '..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/** 記下每一次落盤的整份內容，用來檢查「任何一份存檔」的狀態，也能回到某一份模擬當下被殺掉 */
class RecordingStorage extends MemoryStorageAdapter {
    readonly writes: Array<{ key: string; json: string }> = [];

    override async set<T>(key: string, value: T): Promise<void> {
        this.writes.push({ key, json: JSON.stringify(value) });
        await super.set(key, value);
    }
}

function general(id: string): GeneralConfig {
    return {
        id, name: id, faction: 'shu', gender: '男', age: 30, hp: 1000, vitality: 100, maxVitality: 100,
        str: 85, int: 60, lea: 85, pol: 50, cha: 50, luk: 40,
    } as unknown as GeneralConfig;
}

/** 開一個「遊戲程序」：全新 session、全新 adapter；錢包接法同大廳（入帳當下就順手存檔） */
function openGame(adapter: MemoryStorageAdapter) {
    const store = new PlayerSaveService(adapter);
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(store);
    session.setAutoSave(true);
    const walletSaves: Array<Promise<unknown>> = [];
    const gacha = new LocalGachaService({
        readPity: () => session.gachaPityBook,
        writePity: (book) => session.setGachaPityBook(book),
        readWallet: () => session.gachaWalletSave,
        writeWallet: (wallet) => { session.setGachaWalletSave(wallet); walletSaves.push(session.save()); },
        revision: () => session.gachaRevision,
    }, () => 0.5);
    const bundle = createLocalApi(store, { now: () => 9_000 });
    const raw = JSON.parse(read('assets/resources/data/story-config.json')) as { stories: Array<{ id?: string }> };
    bundle.setStoryAuthority(session.storyAuthority());
    bundle.setStoryConfig(normalizeStoryConfig({ stories: raw.stories.filter((s) => s.id === FIRST_DEFEAT_STORY_ID) }));
    const bindWallet = (): void => {
        session.bindMissionData(realBundle(), {
            gold: () => gacha.getCurrencyAmount('gold'),
            spend: (n) => gacha.spendCurrency('gold', n),
            grant: (n) => { gacha.grantCurrency('gold', n); },
        });
    };
    return {
        session, api: bundle.api, bindWallet,
        gold: (): number => gacha.getCurrencyAmount('gold'),
        flag: (): boolean => session.storyAuthority().meta().flags[FIRST_DEFEAT_FLAG_KEY] === true,
        flush: async (): Promise<void> => { await Promise.all(walletSaves); },
    };
}

async function newGame(adapter: MemoryStorageAdapter) {
    const game = openGame(adapter);
    game.session.startNewGame(7);
    game.session.addGenerals([general('lead-1')]);
    game.bindWallet();
    await game.session.save();
    await game.flush();
    return game;
}

async function reopen(adapter: MemoryStorageAdapter) {
    const game = openGame(adapter);
    await game.session.load();
    game.bindWallet();
    await game.flush();
    return game;
}

type Game = ReturnType<typeof openGame>;
const trigger = (game: Game, refId: string) => game.api.cmd('story.trigger', { storyId: FIRST_DEFEAT_STORY_ID, refId });

async function settleReinforcedWin(game: Game): Promise<void> {
    await game.session.recordBattle(['lead-1'], 'player-win', { stageId: 'encounter-first-defeat' });
    await game.flush();
}

/** 結算後會變動的帳：黃金、糧草、武將那筆紀錄（名聲、戰績都在裡面） */
function ledger(game: Game): string {
    return JSON.stringify({ gold: game.gold(), food: game.session.military.food, roster: game.session.roster });
}

export function createFirstDefeatResultReliefSuite(): TestSuite {
    const suite = new TestSuite('FirstDefeatResultRelief (首敗援兵結算呈現與中斷重播 PROG-2-10601)');

    suite.test('演出中斷（結算前沒有任何存檔）重開：旗標與獎勵都沒落盤，重播後只入帳一次', async () => {
        const adapter = new MemoryStorageAdapter();
        const first = await newGame(adapter);
        const baseline = ledger(first);
        assert.isFalse(isApiFail(await trigger(first, 'first-defeat')));
        assert.isTrue(first.flag(), '觸發當下記憶體已有旗標');
        // 演出中被關掉：不呼叫 recordBattle
        const second = await reopen(adapter);
        assert.isFalse(second.flag(), '旗標還沒落盤');
        assert.equals(baseline, ledger(second), '沒有任何戰果或獎勵落盤');
        assert.isFalse(isApiFail(await trigger(second, 'first-defeat')), '重播可以再觸發');
        await settleReinforcedWin(second);
        const settled = ledger(second);
        assert.isTrue(settled !== baseline, '結算確實入帳');
        const third = await reopen(adapter);
        assert.isTrue(third.flag(), '結算存檔帶旗標');
        assert.equals(settled, ledger(third), '獎勵只有一份');
        assert.isTrue(isApiFail(await trigger(third, 'first-defeat-2')), '之後不再觸發');
    });

    suite.test('演出中途被別的流程存檔後中斷：重開只剩旗標、不能再觸發，獎勵不會多發', async () => {
        const adapter = new MemoryStorageAdapter();
        const first = await newGame(adapter);
        const baseline = ledger(first);
        await trigger(first, 'first-defeat');
        await first.session.save();
        const second = await reopen(adapter);
        assert.isTrue(second.flag());
        assert.equals(baseline, ledger(second));
        assert.isTrue(isApiFail(await trigger(second, 'first-defeat-2')));
    });

    suite.test('結算寫入途中的每一份存檔：只要含任何獎勵就一定帶旗標（任一刻被殺都不會重複發放）', async () => {
        const adapter = new RecordingStorage();
        const game = await newGame(adapter);
        const baseline = ledger(game);
        await trigger(game, 'first-defeat');
        const from = adapter.writes.length;
        await settleReinforcedWin(game);
        assert.isTrue(adapter.writes.length > from, '結算期間有落盤');
        // 磁碟依序重放到第 i 次寫入＝程序在那一刻被殺掉時留下的樣子
        const copy = new MemoryStorageAdapter();
        let rewarded = 0;
        for (let i = 0; i < adapter.writes.length; i++) {
            await copy.set(adapter.writes[i].key, JSON.parse(adapter.writes[i].json));
            if (i < from) continue;
            const restored = await reopen(copy);
            if (ledger(restored) === baseline) continue;
            rewarded++;
            assert.isTrue(restored.flag(), `第 ${i} 次寫入含獎勵但缺旗標（key=${adapter.writes[i].key}）`);
        }
        assert.isTrue(rewarded > 0, '至少一份存檔含獎勵');
    });

    suite.test('橋接層順序：先 await story.trigger 寫旗標，之後才結算戰果', () => {
        const bridge = read('assets/scripts/battle/views/BattleUIBridge.ts');
        const triggerAt = bridge.indexOf("cmd<StoryTriggerResult>('story.trigger', { storyId: FIRST_DEFEAT_STORY_ID");
        const playAt = bridge.indexOf('await player2.play(res.result)');
        assert.isTrue(triggerAt > 0 && playAt > triggerAt);
        assert.isTrue(bridge.includes("this._presentBattleEnded({ ...data, result: 'player-win' }, relief)"), '演出完才進結算');
        assert.isTrue(bridge.includes('setRelief?.(relief)'));
    });

    suite.test('援兵結算：標題與說明換成解圍文案；清掉後一般勝利維持原樣', async () => {
        const shown: Array<{ title: string; description: string }> = [];
        const popup = new ResultPopupComposite() as unknown as {
            show: (r: { title: string; description: string }) => Promise<void>;
            _applyGeneralAvatar: () => Promise<void>;
            setRelief: (r: unknown) => void;
            showResult: (result: string, details?: string, generalId?: string, retreated?: boolean, cause?: string) => Promise<void>;
        };
        popup.show = async (r) => { shown.push(r); };
        popup._applyGeneralAvatar = async () => undefined;
        popup.setRelief({ title: '援軍解圍', summary: '援軍及時趕到，我軍反敗為勝。', causeHeading: '這場差點輸掉的原因', causes: ['甲'] });
        await popup.showResult('player-win', undefined, undefined, false, 'fortress');
        popup.setRelief(null);
        await popup.showResult('player-win', undefined, undefined, false, 'fortress');
        assert.equals('援軍解圍', shown[0].title);
        assert.equals('援軍及時趕到，我軍反敗為勝。', shown[0].description);
        assert.equals('我軍攻破敵方城寨，取得大勝！', shown[1].description);
        assert.isTrue(shown[1].title !== '援軍解圍');
    });

    suite.test('援兵結算的戰報重點不列勝因；一般勝利仍有三列', () => {
        const tracker = new BattleHighlightTracker();
        const perf = { damageDealt: 10, damageTaken: 90, kills: 1 } as unknown as Parameters<typeof buildBattleHighlights>[1];
        const tr = (_key: string, fallback: string): string => fallback;
        assert.equals('首功,最強技能,勝因', buildBattleHighlights(tracker, perf, 'victory', false, tr).map((r) => r.key).join(','));
        assert.equals('首功,最強技能', buildBattleHighlights(tracker, perf, 'victory', false, tr, true).map((r) => r.key).join(','));
    });

    suite.test('解圍標題四語系齊全且不是「大勝」', () => {
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const table = JSON.parse(read(`assets/resources/i18n/${lang}.json`)) as Record<string, string>;
            const title = table['ui.result.relief.title'];
            assert.isTrue(!!title && title.length > 0, lang);
            assert.isTrue(title !== table['ui.result.victory'], lang);
        }
    });

    return suite;
}
