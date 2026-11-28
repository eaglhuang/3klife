/**
 * AmiDefeatTutor.test.ts — 阿米敗戰小教學（PROG-2-10322，doc_spec_1508）
 *
 * 覆蓋：輸因判定與優先序、只觸發一次（含存檔往返）、免費重打券（一張、不重複送、戰敗不扣資源）、
 *       台詞資料與四語系 i18n 齊全且玩家文案不含「AI」「系統」。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import {
    AMI_TUTOR_CONFIG,
    EMPTY_AMI_TUTOR_SAVE,
    buildAmiCard,
    consumeFreeRetry,
    counterOfTroop,
    grantAmiTutor,
    hasFreeRetry,
    judgeAmiCause,
    normalizeAmiTutorSave,
    pickAmiLine,
    shouldShowAmiTutor,
    skipSettlementForFreeRetry,
    AmiFreeRetryRunner,
    restartBattleStarted,
    type AmiTutorSave,
    type AmiDefeatInput,
    type AmiDeployRecord,
} from '../assets/scripts/core/systems/AmiDefeatTutor';
import { BATTLE_AFTERMATH_TUNING } from '../assets/scripts/core/systems/BattleAftermath';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';

const ROOT = path.join(__dirname, '..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const rec = (type: string, lane: number): AmiDeployRecord => ({ type, lane });

/** 勢均力敵、每路都有人、兵種沒有相剋壓力的一場 */
function even(over: Partial<AmiDefeatInput> = {}): AmiDefeatInput {
    return {
        playerDeploys: [rec('infantry', 0), rec('infantry', 1), rec('infantry', 2), rec('infantry', 3), rec('infantry', 4)],
        enemyDeploys: [rec('infantry', 0), rec('infantry', 1), rec('infantry', 2)],
        playerGeneralStats: 240, enemyGeneralStats: 240, playerRank: 1, enemyRank: 1,
        enemyGeneralName: '呂布', ...over,
    };
}

export function createAmiDefeatTutorSuite(): TestSuite {
    const suite = new TestSuite('AmiDefeatTutor (阿米敗戰小教學 PROG-2-10322)');

    // ── 輸因判定 ─────────────────────────────────────────

    suite.test('兵種相剋：我方盾兵被敵方騎兵剋，點名我方盾兵、敵方騎兵與能剋騎兵的槍兵', () => {
        const judged = judgeAmiCause(even({
            playerDeploys: [rec('shield', 0), rec('shield', 1), rec('shield', 2), rec('shield', 3)],
            enemyDeploys: [rec('cavalry', 0), rec('cavalry', 1), rec('cavalry', 2), rec('cavalry', 3)],
        }));
        assert.equals('counter', judged.cause);
        assert.equals('shield', judged.params[0]);
        assert.equals('cavalry', judged.params[1]);
        assert.equals('pikeman', judged.params[2]);
        assert.equals('pikeman', counterOfTroop('cavalry') ?? '');
    });

    suite.test('兵種相剋：我方也剋敵方就互相抵銷，淨吃虧不夠不判相剋', () => {
        // 騎兵剋盾、盾剋弓：敵方 2 騎＋2 弓，我方 4 盾 → 被剋 8 對、剋人 8 對，淨 0
        const judged = judgeAmiCause(even({
            playerDeploys: [rec('shield', 0), rec('shield', 1), rec('shield', 2), rec('shield', 3)],
            enemyDeploys: [rec('cavalry', 0), rec('cavalry', 1), rec('archer', 2), rec('archer', 3)],
        }));
        assert.isTrue(judged.cause !== 'counter', `不該判相剋：${judged.cause}`);
    });

    suite.test('兵種相剋：我方部署不到 3 隊不判（樣本太少）', () => {
        const judged = judgeAmiCause(even({
            playerDeploys: [rec('shield', 0), rec('shield', 1)],
            enemyDeploys: [rec('cavalry', 0), rec('cavalry', 1), rec('cavalry', 2)],
        }));
        assert.isTrue(judged.cause !== 'counter');
    });

    suite.test('等級差：三圍比 ≥ 1.5 判嚴重等級差並帶敵將名；排在相剋前面', () => {
        const judged = judgeAmiCause(even({
            enemyGeneralStats: 360,
            playerDeploys: [rec('shield', 0), rec('shield', 1), rec('shield', 2), rec('shield', 3)],
            enemyDeploys: [rec('cavalry', 0), rec('cavalry', 1), rec('cavalry', 2), rec('cavalry', 3)],
        }));
        assert.equals('level', judged.cause);
        assert.equals('呂布', judged.params[0]);
    });

    suite.test('等級差：將階差 ≥ 3 也算嚴重；將階差 2 或三圍比 1.25 是輕度，排在五路布陣後面', () => {
        assert.equals('level', judgeAmiCause(even({ enemyRank: 4, playerRank: 1 })).cause);
        assert.equals('level', judgeAmiCause(even({ enemyRank: 3, playerRank: 1 })).cause);
        assert.equals('level', judgeAmiCause(even({ enemyGeneralStats: 300 })).cause);
        // 輕度等級差＋空路 2 路：先講五路布陣
        const both = judgeAmiCause(even({
            enemyGeneralStats: 300,
            playerDeploys: [rec('infantry', 0), rec('infantry', 1), rec('infantry', 2)],
            enemyDeploys: [rec('infantry', 0), rec('infantry', 3), rec('infantry', 4)],
        }));
        assert.equals('formation', both.cause);
        // 門檻邊界：三圍比 1.24 不算
        assert.equals('steady', judgeAmiCause(even({ enemyGeneralStats: 297 })).cause);
    });

    suite.test('五路布陣：敵軍有部署、我方沒派的空路 ≥ 2 才判；只空 1 路不判', () => {
        const two = judgeAmiCause(even({
            playerDeploys: [rec('infantry', 0), rec('infantry', 1), rec('infantry', 1)],
            enemyDeploys: [rec('infantry', 0), rec('infantry', 3), rec('infantry', 4)],
        }));
        assert.equals('formation', two.cause);
        assert.equals('2', two.params[0]);
        const one = judgeAmiCause(even({
            playerDeploys: [rec('infantry', 0), rec('infantry', 1), rec('infantry', 3)],
            enemyDeploys: [rec('infantry', 0), rec('infantry', 3), rec('infantry', 4)],
        }));
        assert.equals('steady', one.cause);
    });

    suite.test('沒有明顯主因：落到 steady，只回一個輸因', () => {
        const judged = judgeAmiCause(even());
        assert.equals('steady', judged.cause);
        assert.equals(0, judged.params.length);
    });

    // ── 台詞挑選 ─────────────────────────────────────────

    suite.test('台詞：同種子結果固定、每種輸因至少 3 句變體、性別過濾退回全部', () => {
        for (const cause of ['level', 'counter', 'formation', 'steady'] as const) {
            assert.isTrue(AMI_TUTOR_CONFIG.causes[cause].lines.length >= 3, `${cause} 變體不足`);
            assert.equals(pickAmiLine(cause, 'any', 7).key, pickAmiLine(cause, 'any', 7).key);
        }
        const keys = new Set([0, 1, 2].map((seed) => pickAmiLine('counter', 'female', seed).key));
        assert.equals(3, keys.size, 'any 變體對女性玩家也要能輪到');
        assert.isTrue(pickAmiLine('level', 'male', -1).key.startsWith('ui.guide.defeat.level.'));
    });

    suite.test('buildAmiCard：標籤與台詞鍵對得上判定結果', () => {
        const card = buildAmiCard(even({ enemyGeneralStats: 400 }), 'any', 0);
        assert.equals('level', card.cause);
        assert.equals('ui.guide.defeat.tag.level', card.tagKey);
        assert.isTrue(card.lineKey.startsWith('ui.guide.defeat.level.'));
    });

    // ── 只觸發一次 ───────────────────────────────────────

    suite.test('觸發：首敗才跳；打贏、平手、主動撤退、極速決戰、守城、預覽都不跳；回合用盡照跳', () => {
        const base = { result: 'enemy-win', isDefenseBattle: false } as const;
        assert.isTrue(shouldShowAmiTutor({ ...base }, EMPTY_AMI_TUTOR_SAVE));
        assert.isTrue(shouldShowAmiTutor({ ...base, cause: 'general' }, EMPTY_AMI_TUTOR_SAVE));
        assert.isTrue(shouldShowAmiTutor({ ...base, retreated: true, cause: 'time-up' }, EMPTY_AMI_TUTOR_SAVE));
        assert.isFalse(shouldShowAmiTutor({ ...base, result: 'player-win' }, EMPTY_AMI_TUTOR_SAVE));
        assert.isFalse(shouldShowAmiTutor({ ...base, result: 'draw' }, EMPTY_AMI_TUTOR_SAVE));
        assert.isFalse(shouldShowAmiTutor({ ...base, retreated: true }, EMPTY_AMI_TUTOR_SAVE));
        assert.isFalse(shouldShowAmiTutor({ ...base, cause: 'auto' }, EMPTY_AMI_TUTOR_SAVE));
        assert.isFalse(shouldShowAmiTutor({ ...base, isDefenseBattle: true }, EMPTY_AMI_TUTOR_SAVE));
        assert.isFalse(shouldShowAmiTutor({ ...base, isPreview: true }, EMPTY_AMI_TUTOR_SAVE));
    });

    suite.test('只觸發一次：跳出後 shown=true，第二次、第三次戰敗都不再跳', () => {
        let save = { ...EMPTY_AMI_TUTOR_SAVE };
        const ctx = { result: 'enemy-win', isDefenseBattle: false } as const;
        let shown = 0;
        for (let i = 0; i < 4; i++) {
            if (shouldShowAmiTutor(ctx, save)) { shown += 1; save = grantAmiTutor(save); }
        }
        assert.equals(1, shown);
    });

    suite.test('存檔往返：首敗旗標與券狀態寫進存檔、讀回、新局重置；舊檔缺欄位視為沒出過', async () => {
        const session = new GameSession(5);
        session.setRosterStore(new InMemoryRosterStore());
        const saveService = new PlayerSaveService(new MemoryStorageAdapter());
        session.setSaveService(saveService);
        session.setAutoSave(false);
        assert.isFalse(session.amiTutor.shown);
        session.setAmiTutor(grantAmiTutor(session.amiTutor));
        const snapshot = session.createSnapshot();
        assert.isTrue(snapshot.amiTutor?.shown === true && snapshot.amiTutor?.retryGranted === true, '快照應含 amiTutor');
        await session.save();
        const loaded = await saveService.load();
        assert.isTrue(loaded?.amiTutor?.shown === true, '讀回應保留首敗旗標');
        const fresh = new GameSession(5);
        fresh.setRosterStore(new InMemoryRosterStore());
        assert.isFalse(fresh.amiTutor.shown, '新工作階段預設沒出過');
        assert.isTrue(fresh.createSnapshot().amiTutor === undefined, '全空時不寫欄位，舊檔相容');
        assert.isFalse(normalizeAmiTutorSave({ shown: 'yes' }).shown, '型別不對視為沒出過');
        assert.isFalse(normalizeAmiTutorSave(undefined).shown);
    });

    // ── 免費重打 ─────────────────────────────────────────

    suite.test('免費重打：只有一張券，用掉後再要不給，重打後再敗不重複送', () => {
        let save = grantAmiTutor(EMPTY_AMI_TUTOR_SAVE);
        assert.isTrue(hasFreeRetry(save));
        const first = consumeFreeRetry(save);
        assert.isTrue(first.granted);
        save = first.save;
        assert.isFalse(hasFreeRetry(save));
        const second = consumeFreeRetry(save);
        assert.isFalse(second.granted);
        assert.isTrue(second.save.retryUsed);
        // 重打後再敗：shown 已是 true，不再跳卡也不再送券
        assert.isFalse(shouldShowAmiTutor({ result: 'enemy-win', isDefenseBattle: false }, save));
        assert.isFalse(hasFreeRetry(grantAmiTutor(save)) && !save.retryUsed);
        assert.isFalse(consumeFreeRetry(EMPTY_AMI_TUTOR_SAVE).granted, '沒送過券就不能用');
    });

    suite.test('免費重打不扣資源：重打戰敗整筆略過結算；重打打贏與一般戰鬥照常結算', () => {
        assert.isTrue(skipSettlementForFreeRetry(true, 'enemy-win'));
        assert.isFalse(skipSettlementForFreeRetry(true, 'player-win'), '打贏要照常入帳獎勵');
        assert.isFalse(skipSettlementForFreeRetry(true, 'draw'));
        assert.isFalse(skipSettlementForFreeRetry(false, 'enemy-win'), '非免費重打的戰敗照常結算');
        assert.isFalse(AMI_TUTOR_CONFIG.freeRetry.chargeStamina);
        assert.isFalse(AMI_TUTOR_CONFIG.freeRetry.chargeResources);
        assert.isTrue(AMI_TUTOR_CONFIG.freeRetry.keepSettlementRewards);
        assert.equals(1, AMI_TUTOR_CONFIG.freeRetry.count);
        // 戰場橋接層確實在結算前套用略過，且戰後清掉旗標
        const bridge = read('assets/scripts/battle/views/BattleUIBridge.ts');
        assert.isTrue(bridge.includes('skipSettlementForFreeRetry(this._freeRetryActive, result)'), '結算入口要套用略過');
        assert.isTrue(bridge.includes('this._freeRetryActive = false;'), '每場結束要清旗標');
        assert.isTrue(bridge.includes("'amiRetry'"), '免費重打事件要接線');
    });

    // ── 文案與資料 ───────────────────────────────────────

    suite.test('i18n 四語系齊全：名稱單一變數、台詞與標籤鍵都在，玩家文案不含 AI／系統', () => {
        const keys: string[] = ['ui.guide.name', 'ui.guide.defeat.title', 'ui.guide.defeat.retry'];
        for (const cause of Object.values(AMI_TUTOR_CONFIG.causes)) {
            keys.push(cause.tagKey, ...cause.lines.map((l) => l.key));
        }
        for (const locale of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const dict = JSON.parse(read(`assets/resources/i18n/${locale}.json`)) as Record<string, string>;
            for (const key of keys) {
                assert.isTrue(typeof dict[key] === 'string' && dict[key].length > 0, `${locale} 缺 ${key}`);
                if (key !== 'ui.guide.name') {
                    assert.isFalse(/\bAI\b|系統|系统/.test(dict[key]), `${locale} ${key} 不可出現 AI／系統：${dict[key]}`);
                }
            }
            const lineKeys = keys.filter((k) => /^ui\.guide\.defeat\.(level|counter|formation|steady)\.\d$/.test(k));
            for (const key of lineKeys) assert.isTrue(dict[key].includes('{0}'), `${locale} ${key} 要用 {0} 帶阿米名字，不寫死`);
            assert.isTrue(dict['ui.guide.name'].length <= 4);
        }
        const zh = JSON.parse(read('assets/resources/i18n/zh-TW.json')) as Record<string, string>;
        assert.equals('阿米', zh['ui.guide.name']);
    });

    suite.test('資料檔：優先序固定、門檻與規格一致、版面節點存在於結算窗規格', () => {
        assert.equals('levelSevere,counter,formation,levelMild', AMI_TUTOR_CONFIG.priority.join(','));
        assert.equals(1.5, AMI_TUTOR_CONFIG.thresholds.levelSevereStatRatio);
        assert.equals(2, AMI_TUTOR_CONFIG.thresholds.formationEmptyLanes);
        const layout = read('assets/resources/ui-spec/layouts/result-popup-main.json');
        for (const name of ['AmiCard', 'AmiAvatar', 'AmiBubble', 'AmiTagLabel', 'AmiSpeechLabel', 'BtnAmiRetry']) {
            assert.isTrue(layout.includes(`"name": "${name}"`), `版面缺 ${name}`);
        }
    });

    // ── 免費重打流程（先確認券、載入成功才用券）──────────────────────────────

    const makeRunner = (init: AmiTutorSave, opts: { load?: () => Promise<void>; commitFails?: boolean } = {}) => {
        const state = { save: init, loads: 0, commits: 0, started: 0 };
        const runner = new AmiFreeRetryRunner({
            getSave: () => state.save,
            load: async () => { state.loads++; if (opts.load) await opts.load(); return true; },
            commit: (next) => { state.commits++; state.save = next; if (opts.commitFails) throw new Error('save failed'); },
            onStarted: () => { state.started++; },
        });
        return { state, runner };
    };
    const granted: AmiTutorSave = { shown: true, retryGranted: true, retryUsed: false };

    suite.test('免費重打：載入成功才用券並存檔，順序是 確認券 → 載入 → 用券 → 開始', async () => {
        const order: string[] = [];
        const state = { save: granted };
        const runner = new AmiFreeRetryRunner({
            getSave: () => state.save,
            load: async () => { order.push(`load(used=${state.save.retryUsed})`); return true; },
            commit: (s) => { order.push('commit'); state.save = s; },
            onStarted: () => { order.push('started'); },
        });
        assert.equals('started', await runner.run());
        assert.equals('load(used=false),started,commit', order.join(','), '載入當下券仍未用；載入成功後才用券');
        assert.isTrue(state.save.retryUsed);
    });

    suite.test('免費重打：載入失敗不扣券、不標記免費重打，可再試一次', async () => {
        let fail = true;
        const { state, runner } = makeRunner(granted, { load: async () => { if (fail) throw new Error('load failed'); } });
        assert.equals('load-failed', await runner.run());
        assert.isFalse(state.save.retryUsed, '券沒動');
        assert.equals(0, state.started);
        assert.equals(0, state.commits);
        assert.isFalse(runner.busy, '失敗後可再按');
        fail = false;
        assert.equals('started', await runner.run());
        assert.isTrue(state.save.retryUsed);
        assert.equals(1, state.started);
    });

    suite.test('免費重打：快速連點只載入並開始一次', async () => {
        let release: () => void = () => undefined;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        const { state, runner } = makeRunner(granted, { load: () => gate });
        const first = runner.run();
        const second = await runner.run();
        const third = await runner.run();
        assert.equals('busy', second);
        assert.equals('busy', third);
        release();
        assert.equals('started', await first);
        assert.equals(1, state.loads);
        assert.equals(1, state.started);
        assert.equals(1, state.commits);
    });

    suite.test('免費重打：用券被拒（沒券／已用過）不載入、不走成一般重打', async () => {
        const none = makeRunner({ shown: true, retryGranted: false, retryUsed: false });
        assert.equals('rejected', await none.runner.run());
        assert.equals(0, none.state.loads, '被拒不可載入（不能變成一般重打）');
        assert.equals(0, none.state.started);
        const used = makeRunner({ shown: true, retryGranted: true, retryUsed: true });
        assert.equals('rejected', await used.runner.run());
        assert.equals(0, used.state.loads);
    });

    suite.test('免費重打：重讀存檔不會重複扣券（用過的券讀回仍是已用）', async () => {
        const { state, runner } = makeRunner(granted);
        assert.equals('started', await runner.run());
        const reloaded = normalizeAmiTutorSave(JSON.parse(JSON.stringify(state.save)));
        const again = makeRunner(reloaded);
        assert.equals('rejected', await again.runner.run());
        assert.equals(0, again.state.loads);
    });

    suite.test('免費重打：存檔寫入失敗不影響已開始的戰鬥', async () => {
        const { state, runner } = makeRunner(granted, { commitFails: true });
        assert.equals('started', await runner.run());
        assert.equals(1, state.started);
    });

    suite.test('結算：首敗照常結算、免費重打再敗整筆略過、重打打贏正常發獎', () => {
        assert.isFalse(skipSettlementForFreeRetry(false, 'enemy-win'), '首敗正常結算');
        assert.isTrue(skipSettlementForFreeRetry(true, 'enemy-win'), '免費重打再敗不結算');
        assert.isFalse(skipSettlementForFreeRetry(true, 'player-win'), '免費重打打贏正常發獎');
    });

    suite.test('橋接層接線：阿米重打走 AmiFreeRetryRunner，不再直接呼叫一般重打', () => {
        const bridge = read('assets/scripts/battle/views/BattleUIBridge.ts');
        const start = bridge.indexOf("'amiRetry'");
        const block = bridge.slice(start, start + 400);
        assert.isTrue(bridge.includes('new AmiFreeRetryRunner('));
        assert.isFalse(block.includes('externalHandlers.onReplay()'), '用券被拒不可落入一般重打');
        assert.isFalse(bridge.includes('consumeFreeRetry('), '用券只能在 runner 載入成功後');
        const scene = read('assets/scripts/battle/views/BattleScene.ts');
        assert.isTrue(scene.includes('onReplayAsync: () => this.restartBattle()'));
    });


    const adultGeneral = (id: string): GeneralConfig => ({
        id, name: id, faction: 'shu', gender: '男', age: 30, hp: 1000,
        vitality: 100, maxVitality: 100,
        str: 90, int: 50, lea: 85, pol: 40, cha: 50, luk: 40,
    }) as unknown as GeneralConfig;

    suite.test('免費重打勝利發獎：存檔欄位有差異（糧草獎賞、勝場、用券旗標）且重讀仍在、券不重複扣', async () => {
        const adapter = new MemoryStorageAdapter();
        const session = new GameSession(7);
        session.setRosterStore(new InMemoryRosterStore([adultGeneral('g')]));
        session.setSaveService(new PlayerSaveService(adapter));
        // 首敗：照常結算並送券
        // 首敗出征耗糧 300：讓兵糧明顯低於上限，之後勝利獎賞才看得出數字差（滿上限會被截掉）
        await session.recordBattle(['g'], 'enemy-win', { sortie: { lostTroops: 0, foodSpent: 300 } });
        assert.isTrue(session.military.food + BATTLE_AFTERMATH_TUNING.rewards.win.food < session.military.foodCap, '兵糧未滿，獎賞不會被上限截掉');
        session.setAmiTutor(grantAmiTutor(session.amiTutor));
        const foodBefore = session.military.food;
        const winsBefore = ((session.roster[0] as { battleRecord?: { wins?: number } }).battleRecord?.wins) ?? 0;
        // 免費重打：載入成功後才用券並存檔
        const runner = new AmiFreeRetryRunner({
            getSave: () => session.amiTutor,
            load: async () => true,
            commit: async (next) => { session.setAmiTutor(next); await session.save(); },
            onStarted: () => undefined,
        });
        assert.equals('started', await runner.run());
        // 重打打贏：照常發獎（skipSettlementForFreeRetry 對勝利為 false，才會走到 recordBattle）
        assert.isFalse(skipSettlementForFreeRetry(true, 'player-win'));
        await session.recordBattle(['g'], 'player-win', { sortie: { lostTroops: 0, foodSpent: 0 } });
        assert.equals(foodBefore + BATTLE_AFTERMATH_TUNING.rewards.win.food, session.military.food, '勝利獎賞糧草入帳');
        const winsAfter = ((session.roster[0] as { battleRecord?: { wins?: number } }).battleRecord?.wins) ?? 0;
        assert.equals(winsBefore + 1, winsAfter, '勝場 +1');
        // 重讀：獎勵與用券旗標都在，再按免費重打被拒（不重複扣券、不載入）
        const restored = new GameSession(7);
        restored.setRosterStore(new InMemoryRosterStore());
        restored.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await restored.load());
        assert.equals(foodBefore + BATTLE_AFTERMATH_TUNING.rewards.win.food, restored.military.food, '重讀後獎勵仍在');
        assert.isTrue(restored.amiTutor.retryUsed, '重讀後用券旗標仍在');
        let loads = 0;
        const again = new AmiFreeRetryRunner({
            getSave: () => restored.amiTutor,
            load: async () => { loads++; return true; },
            commit: () => undefined,
            onStarted: () => undefined,
        });
        assert.equals('rejected', await again.run());
        assert.equals(0, loads);
    });

    suite.test('免費重打戰敗：存檔糧草與戰績都不變（整筆略過結算）', async () => {
        const adapter = new MemoryStorageAdapter();
        const session = new GameSession(7);
        session.setRosterStore(new InMemoryRosterStore([adultGeneral('g')]));
        session.setSaveService(new PlayerSaveService(adapter));
        await session.save();
        const before = JSON.stringify({ m: session.military, r: session.roster });
        // 結算入口被略過就不會呼叫 recordBattle：存檔內容與重打前完全相同
        if (!skipSettlementForFreeRetry(true, 'enemy-win')) await session.recordBattle(['g'], 'enemy-win');
        assert.equals(before, JSON.stringify({ m: session.military, r: session.roster }));
    });


    // ── 重啟是否真的開戰（小豆核對：sceneFlow 不存在／無控制器不可當成開戰成功）──────────

    const runWithFlow = async (flow: { restartBattle(): Promise<boolean> } | null) => {
        const state = { save: granted, commits: 0, started: 0 };
        const runner = new AmiFreeRetryRunner({
            getSave: () => state.save,
            load: () => restartBattleStarted(flow),
            commit: (next) => { state.commits++; state.save = next; },
            onStarted: () => { state.started++; },
        });
        const outcome = await runner.run();
        return { state, outcome, runner };
    };

    suite.test('重啟判定：sceneFlow 不存在 → 未開戰，不扣券、不標記、結算窗不關（done(false)），可重試', async () => {
        const r = await runWithFlow(null);
        assert.equals('not-started', r.outcome);
        assert.isFalse(r.state.save.retryUsed);
        assert.equals(0, r.state.commits);
        assert.equals(0, r.state.started);
        assert.isFalse(r.runner.busy, '失敗後可再按');
    });

    suite.test('重啟判定：BattleSceneFlow 沒有戰場控制器 → restartBattle 回 false，不扣券', async () => {
        // 動態載入：BattleSceneFlow 會牽出整個戰場視圖樹，不放進 tsconfig.test 的靜態匯入
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { BattleSceneFlow } = require('../assets/scripts/battle/views/BattleSceneFlow') as { BattleSceneFlow: new (ctx: unknown) => { restartBattle(): Promise<boolean> } };
        const flow = new BattleSceneFlow({ getCtrl: () => null });
        assert.isFalse(await flow.restartBattle());
        const r = await runWithFlow(flow);
        assert.equals('not-started', r.outcome);
        assert.isFalse(r.state.save.retryUsed);
        assert.equals(0, r.state.commits);
    });

    suite.test('重啟判定：正常開戰 → started，只用一張券；再按被拒不再開戰', async () => {
        let restarts = 0;
        const flow = { restartBattle: async () => { restarts++; return true; } };
        const r = await runWithFlow(flow);
        assert.equals('started', r.outcome);
        assert.isTrue(r.state.save.retryUsed);
        assert.equals(1, r.state.commits);
        assert.equals(1, r.state.started);
        assert.equals(1, restarts);
        const again = new AmiFreeRetryRunner({
            getSave: () => r.state.save,
            load: () => restartBattleStarted(flow),
            commit: () => undefined,
            onStarted: () => undefined,
        });
        assert.equals('rejected', await again.run());
        assert.equals(1, restarts, '券已用，不會再重啟');
    });

    suite.test('結算窗：只有開戰成功才關窗（done(started) 接線）', () => {
        const bridge = read('assets/scripts/battle/views/BattleUIBridge.ts');
        assert.isTrue(bridge.includes("done?.(outcome === 'started')"));
        const popup = read('assets/scripts/ui/components/ResultPopupComposite.ts');
        assert.isTrue(popup.includes('if (started) this.hide()'));
    });


    // ── 結算窗深金風：底色來源與對比（總 PM：三個元件都要對得上，至少 4.5:1）──────────

    const hex = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    const blend = (fg: [number, number, number], bg: [number, number, number], alpha: number): [number, number, number] =>
        [0, 1, 2].map((i) => Math.round(fg[i] * alpha + bg[i] * (1 - alpha))) as [number, number, number];
    const lum = (c: readonly number[]): number => {
        const f = c.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); });
        return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
    };
    const contrast = (a: readonly number[], b: readonly number[]): number => {
        const [hi, lo] = lum(a) >= lum(b) ? [lum(a), lum(b)] : [lum(b), lum(a)];
        return (hi + 0.05) / (lo + 0.05);
    };
    const sourceColor = (src: string, key: string): [number, number, number] => {
        const m = new RegExp(`${key}: new Color\\((\\d+), (\\d+), (\\d+),`).exec(src);
        assert.isTrue(!!m, `找不到 ${key}`);
        return [Number(m![1]), Number(m![2]), Number(m![3])];
    };

    suite.test('結算窗底色：主題家族不再把 popup.detail.bg 綁回米色 inset，皮膚的深色底才會生效', () => {
        const registry = read('assets/resources/ui-spec/themes/theme-registry.json');
        assert.isFalse(/"popup\.detail\.bg"\s*:/.test(registry), 'theme-registry 的 settle 家族不可綁 popup.detail.bg（會蓋成 #F6E7C1 米色）');
        const skin = JSON.parse(read('assets/resources/ui-spec/skins/result-popup-default.json')).slots;
        assert.equals('#241810', skin['popup.detail.bg'].color);
        assert.equals('#160F09', skin['popup.card.bg'].color);
    });

    suite.test('結算窗對比：阿米氣泡、戰報面板、標題與明細字對底色 ≥ 4.5:1', () => {
        const skin = JSON.parse(read('assets/resources/ui-spec/skins/result-popup-default.json')).slots;
        const card = hex(skin['popup.card.bg'].color);
        const bubble = blend(hex(skin['popup.detail.bg'].color), card, skin['popup.detail.bg'].alpha / 255);
        const src = read('assets/scripts/ui/components/ResultPopupComposite.ts');
        const rows: Array<[string, readonly number[], readonly number[]]> = [
            ['氣泡/戰報 標籤(header)', sourceColor(src, 'headerColor'), bubble],
            ['氣泡/戰報 欄名(key)', sourceColor(src, 'keyColor'), bubble],
            ['氣泡/戰報 內文(value)', sourceColor(src, 'valueColor'), bubble],
            ['阿米名字', [232, 190, 96], hex(skin['popup.avatar.ring'].color)],
        ];
        const tones = read('assets/scripts/shared/ResultPopupTone.ts');
        for (const [name, key] of [['勝利標題', 'victory'], ['失敗標題', 'defeat'], ['平手標題', 'stalemate']] as const) {
            const m = new RegExp(`${key}: \\{ titleColor: \\[(\\d+), (\\d+), (\\d+)\\]`).exec(tones);
            rows.push([name, [Number(m![1]), Number(m![2]), Number(m![3])], card]);
        }
        for (const [name, fg, bg] of rows) {
            const ratio = contrast(fg, bg);
            assert.isTrue(ratio >= 4.5, `${name} 對比 ${ratio.toFixed(2)} 不足 4.5`);
        }
    });


    return suite;
}
