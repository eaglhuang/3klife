// @spec-source → PROG-2-11204 每場小戰功目標
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    FEAT_REWARD_SOURCE, FeatTracker, featGrantKey, featLayoutZoneConflicts, NEED_DEPLOY_HINT_ZONE, parseFeatConfig, pickFeats, settleFeats, type FeatDef,
} from '../assets/scripts/core/systems/BattleFeats';
import { findBundle, normalizeRewardConfig } from '../assets/scripts/shared/reward/RewardConfig';
import { BattleFeatsDirector } from '../assets/scripts/battle/views/BattleFeatsDirector';
import { EVENT_NAMES, Faction } from '../assets/scripts/core/config/Constants';

const ROOT = path.resolve(__dirname, '..');
const readJson = (p: string): any => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const config = parseFeatConfig(readJson('assets/resources/data/battle-feats.json'));
const defOf = (id: string): FeatDef => config.feats.find((f) => f.id === id)!;
const WON = { wonByPlay: true, turn: 8, generalHpRatio: 0.8 };
const LOST = { wonByPlay: false, turn: 8, generalHpRatio: 0.8 };

export function createBattleFeatsSuite(): TestSuite {
    const suite = new TestSuite('BattleFeats (每場小戰功目標 PROG-2-11204)');

    suite.test('每場出三項；同一種子固定；守城戰不出速勝；沒戰法不出施放項', () => {
        assert.equals(9, config.feats.length);
        for (let i = 0; i < 40; i++) {
            const ctx = { seed: `e${i}:1-SPRING`, battleKind: 'defense', hasSkill: false };
            const a = pickFeats(config, ctx);
            assert.equals(4, a.length);
            assert.equals(a.map((f) => f.id).join(), pickFeats(config, ctx).map((f) => f.id).join());
            assert.isFalse(a.some((f) => f.id === 'swift' || f.id === 'castSkill'));
        }
        assert.equals(0, pickFeats(parseFeatConfig(null), { seed: 's', battleKind: 'field', hasSkill: true }).length);
    });

    suite.test('累計型：戰中達成就打勾，敗戰也算達成', () => {
        const t = new FeatTracker();
        for (let i = 0; i < 5; i++) t.observeDeath(false);
        assert.isTrue(t.achievedNow(defOf('kills')) && t.achievedAtEnd(defOf('kills'), LOST));
        ['infantry', 'infantry', 'archer'].forEach((type) => t.observeDeploy(true, type));
        t.observeDeploy(false, 'cavalry');
        assert.isFalse(t.achievedNow(defOf('mixed')));
        t.observeDeploy(true, 'cavalry');
        assert.isTrue(t.achievedNow(defOf('mixed')));
        t.observePlayerSkill();
        assert.isTrue(t.achievedNow(defOf('castSkill')));
        t.reset();
        assert.isFalse(t.achievedNow(defOf('kills')));
    });

    suite.test('取勝型：要自己打贏；回合、折損、中路、主將生命各自判定', () => {
        const t = new FeatTracker();
        for (const id of ['swift', 'fewLosses', 'holdCenter', 'healthy']) {
            assert.isFalse(t.achievedNow(defOf(id)));
            assert.isTrue(t.achievedAtEnd(defOf(id), WON), id);
            assert.isFalse(t.achievedAtEnd(defOf(id), LOST), id);
        }
        assert.isFalse(t.achievedAtEnd(defOf('swift'), { ...WON, turn: 13 }));
        assert.isFalse(t.achievedAtEnd(defOf('healthy'), { ...WON, generalHpRatio: 0.5 }));
        for (let i = 0; i < 3; i++) t.observeDeath(true);
        assert.isFalse(t.achievedAtEnd(defOf('fewLosses'), WON));
        t.observeEnemyAt(0, 0);
        t.observeEnemyAt(2, 2);
        assert.isTrue(t.achievedAtEnd(defOf('holdCenter'), WON));
        t.observeEnemyAt(2, 1);
        assert.isFalse(t.achievedAtEnd(defOf('holdCenter'), WON));
    });

    suite.test('結算：打勝發賞、本季已領、敗戰與預覽不發', () => {
        const t = new FeatTracker();
        for (let i = 0; i < 5; i++) t.observeDeath(false);
        const feats = [defOf('swift'), defOf('kills')];
        const base = { encounterKey: 'encounter-001', seasonKey: '1-SPRING', claimedKeys: new Set<string>(), payable: true };
        assert.equals('rewarded,rewarded', settleFeats(feats, t, WON, base).map((r) => r.status).join());
        assert.equals('missed,needWin', settleFeats(feats, t, LOST, base).map((r) => r.status).join());
        assert.equals('needWin,needWin', settleFeats(feats, t, WON, { ...base, payable: false }).map((r) => r.status).join());
        const claimed = new Set([featGrantKey('encounter-001', '1-SPRING', 'kills')]);
        assert.equals('claimed', settleFeats(feats, t, WON, { ...base, claimedKeys: claimed })[1].status);
    });

    suite.test('賞銀套件存在、金額與來源和獎勵設定一致', () => {
        const rewards = normalizeRewardConfig(readJson('assets/resources/data/reward-config.json'));
        for (const def of config.feats.filter((f) => f.silver > 0)) {
            const bundle = findBundle(rewards, def.bundleId);
            assert.isTrue(!!bundle, def.bundleId);
            assert.isTrue(bundle!.sources.includes(FEAT_REWARD_SOURCE));
            assert.equals(def.silver, (bundle!.effects[0] as unknown as { amount: number }).amount);
        }
    });

    suite.test('四語系都有每一項名稱與畫面字串，且不出現「AI」「系統」', () => {
        const keys = [...config.feats.map((f) => f.id), 'title', 'chip', 'done', 'miss', 'item', 'claimed', 'nowin', 'failed', 'note', 'reward', 'aimKey', 'aimHit', 'aimMiss', 'aimBroken'];
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const dict = readJson(`assets/resources/i18n/${lang}.json`);
            for (const key of keys) {
                const text = dict[`ui.feat.${key}`];
                assert.isTrue(typeof text === 'string' && text.length > 0, `${lang} ${key}`);
                assert.isFalse(/系統|系统|\bAI\b/.test(text), `${lang} ${key}`);
            }
        }
    });

    suite.test('戰功標籤與清單避開左側虎符卡欄與需部署提示（812x375 修正）', () => {
        assert.lengthEquals(0, featLayoutZoneConflicts(config.layout, 5));
        const oldLayout = { ...config.layout, chip: { x: 0.22, y: 0.13, width: 0.13, height: 0.05 }, panel: { x: 0.22, y: 0.3, width: 0.28, rowHeight: 0.055 } };
        assert.isTrue(featLayoutZoneConflicts(oldLayout, 3).length > 0);
    });

    suite.test('戰功標籤讓位到部署提示下方；812x375 的 48px 熱區不往上壓、不壓到清單', () => {
        const { chip, panel } = config.layout;
        const half = Math.max(chip.height * 1080, 48 / (375 / 1080)) / 2 / 1080;
        assert.isTrue(chip.y - half >= NEED_DEPLOY_HINT_ZONE.bottom, '熱區壓到部署提示');
        assert.isTrue(panel.y - (5 * panel.rowHeight) / 2 >= chip.y + half, '清單壓到戰功標籤熱區');
    });

    suite.test('主將出陣的部署事件不算部署數與兵種數', () => {
        const general = {};
        const ctx = { hud: null, ctrl: { playerGeneralUnitId: 'player-general-1', state: { getGeneral: () => general } } };
        const director = new BattleFeatsDirector(ctx as never, {} as never);
        const handlers = new Map<string, (data: unknown) => void>();
        director.attach((event, handler) => { handlers.set(event, handler); return () => {}; });
        // 直接放進「本場已出題」狀態，只驗事件到統計的接線
        const inner = director as unknown as { battleOwner: unknown; feats: FeatDef[]; tracker: FeatTracker };
        inner.battleOwner = general;
        inner.feats = [defOf('deployMany'), defOf('mixed')];
        const deploy = (unitId: string, type: string) => handlers.get(EVENT_NAMES.UnitDeployed)!({ unitId, faction: Faction.Player, type, lane: 0 });
        deploy('u1', 'archer');
        deploy('u2', 'cavalry');
        deploy('player-general-1', 'infantry');
        for (let i = 3; i <= 6; i++) deploy(`u${i}`, 'archer');
        assert.isTrue(inner.tracker.achievedNow(defOf('deployMany')));
        assert.isFalse(inner.tracker.achievedNow(defOf('mixed')));
        assert.isFalse(inner.tracker.achievedNow({ ...defOf('deployMany'), value: 7 }));
    });

    suite.test('第二目標：主將陣亡才破功，小兵陣亡與未取勝不算達成；silver 0 不發賞', () => {
        const aim = defOf('noGeneralLost');
        assert.equals('feat-aim', aim.group);
        assert.equals(0, aim.silver);
        assert.isTrue(parseFeatConfig({ feats: [{ ...aim, rule: 'unknownRule' }] }).feats.length === 0);
        const t = new FeatTracker();
        assert.isFalse(t.failedNow(aim));
        assert.isTrue(t.achievedAtEnd(aim, WON));
        assert.isFalse(t.achievedAtEnd(aim, LOST));
        t.observeDeath(true, false);
        t.observeDeath(false, true);
        assert.isFalse(t.failedNow(aim));
        assert.isTrue(t.achievedAtEnd(aim, WON));
        t.observeDeath(true, true);
        assert.isTrue(t.failedNow(aim));
        assert.isFalse(t.achievedAtEnd(aim, WON));
        t.reset();
        assert.isFalse(t.failedNow(aim));
        const base = { encounterKey: 'e1', seasonKey: '1-SPRING', claimedKeys: new Set<string>(), payable: true };
        assert.equals('achieved', settleFeats([aim], t, WON, base)[0].status);
        assert.equals('missed', settleFeats([aim], t, LOST, base)[0].status);
    });

    suite.test('第二目標：每場最多一項，守城戰也會出', () => {
        const picks = pickFeats(config, { seed: 'x:1-SPRING', battleKind: 'defense', hasSkill: true });
        assert.equals(1, picks.filter((f) => f.group === 'feat-aim').length);
    });

    suite.test('第二目標：事件接線只把主將陣亡算破功', () => {
        const general = {};
        const ctx = { hud: null, ctrl: { playerGeneralUnitId: 'pg', state: { getGeneral: () => general } } };
        const director = new BattleFeatsDirector(ctx as never, {} as never);
        const handlers = new Map<string, (data: unknown) => void>();
        director.attach((event, handler) => { handlers.set(event, handler); return () => {}; });
        const inner = director as unknown as { battleOwner: unknown; feats: FeatDef[]; tracker: FeatTracker };
        inner.battleOwner = general;
        inner.feats = [defOf('noGeneralLost')];
        const die = (unitId: string, faction: Faction) => handlers.get(EVENT_NAMES.UnitDied)!({ unitId, faction });
        die('u1', Faction.Player);
        die('enemy-general', Faction.Enemy);
        assert.isFalse(inner.tracker.failedNow(defOf('noGeneralLost')));
        die('pg', Faction.Player);
        assert.isTrue(inner.tracker.failedNow(defOf('noGeneralLost')));
    });

    return suite;
}
