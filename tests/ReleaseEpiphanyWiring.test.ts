/**
 * 釋放敵將頓悟接線（LVL-13，PROG-2-1996）：門檻 >= 10、優先學未學會的教官專屬戰法、學完改升既有戰法 1 級，
 * 並接進 GameSession.resolvePrisoner 的「放走」流程（軍資 = 傳入黃金，花費併入 goldSpent）。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { TestSuite, assert } from './TestRunner';
import {
    pickEpiphanyGain,
    resolveReleaseEpiphanyWithTactic,
    type EpiphanyCandidate,
} from '../assets/scripts/core/systems/ReleaseEpiphany';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { acceptEpiphanyYes, EPIPHANY_ARM_MS } from '../assets/scripts/ui/coreux/EpiphanyCardGuard';
import { PrisonerDisposalController } from '../assets/scripts/ui/core/PrisonerDisposalController';
import { settleEpiphanyOffer } from '../assets/scripts/ui/core/PrisonerEpiphanyAsk';
import { epiphanyCardScreen } from '../assets/scripts/ui/coreux/EpiphanyCardLayout';
import { EPIPHANY_CARD_TEXT, epiphanyCardText } from '../assets/scripts/ui/coreux/EpiphanyCardText';

const cand = (id: string, learned: string[] = [], exp: Record<string, number> = {}): EpiphanyCandidate => ({ id, learned, exp });
const many = (n: number): EpiphanyCandidate[] => Array.from({ length: n }, (_, i) => cand(`g${i}`));

function general(id: string, extra: Record<string, unknown> = {}): GeneralConfig {
    return { id, name: id, faction: 'wei', str: 50, int: 50, lea: 50, pol: 50, cha: 50, luk: 50, hp: 1000, currentHp: 1000, rarityTier: 'rare', ...extra } as unknown as GeneralConfig;
}

export function createReleaseEpiphanyWiringSuite(): TestSuite {
    const suite = new TestSuite('釋放敵將頓悟接線（LVL-13，PROG-2-1996）');

    suite.test('門檻 count >= 10：9 人不觸發、10 人觸發', () => {
        assert.equals('roster-too-small', resolveReleaseEpiphanyWithTactic({ candidates: many(9), mentorExclusive: ['TAC_A'], supplies: 999, rng: () => 0 }).reason);
        const r = resolveReleaseEpiphanyWithTactic({ candidates: many(10), mentorExclusive: ['TAC_A'], supplies: 999, rng: () => 0 });
        assert.isTrue(r.triggered);
        assert.equals(500, r.suppliesSpent);
    });

    suite.test('有未學會的教官專屬戰法：優先習得（不是升級）', () => {
        const gain = pickEpiphanyGain(cand('g', ['TAC_A'], { 'tactic-x': 0 }), ['TAC_A', 'TAC_B'], () => 0);
        assert.equals(JSON.stringify({ kind: 'learn', tacticId: 'TAC_B' }), JSON.stringify(gain));
    });

    suite.test('專屬戰法全部學會：既有戰法 Level +1（經驗 +100），滿級的不選', () => {
        const gain = pickEpiphanyGain(cand('g', ['TAC_A', 'TAC_B'], { TAC_A: 400, TAC_B: 100 }), ['TAC_A', 'TAC_B'], () => 0);
        assert.equals(JSON.stringify({ kind: 'level-up', tacticId: 'TAC_B', expAfter: 200 }), JSON.stringify(gain));
        assert.equals(null, pickEpiphanyGain(cand('g', ['TAC_A'], { TAC_A: 400 }), ['TAC_A'], () => 0), '全部滿級沒有收穫');
    });

    suite.test('沒有收穫時視為不觸發、不扣軍資', () => {
        const r = resolveReleaseEpiphanyWithTactic({ candidates: many(10), mentorExclusive: [], supplies: 999, rng: () => 0 });
        assert.isFalse(r.triggered);
        assert.equals('no-tactic-gain', r.reason);
        assert.equals(0, r.suppliesSpent);
        assert.equals(999, r.suppliesAfter);
    });

    suite.test('GameSession 放走俘虜：10 名武將＋教官卡專屬戰法 → 抽到者習得，軍資 500 併入 goldSpent', async () => {
        const session = new GameSession(3);
        const roster = Array.from({ length: 10 }, (_, i) => general(`g${i}`));
        roster.push(general('old-master', { isMentorCard: true, learnedTactics: ['TAC_FIRE_ATTACK'] }));
        session.setRosterStore(new InMemoryRosterStore(roster));
        session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
        await session.capturePrisoner(general('foe', { name: '敵將', rarityTier: 'legendary' }));
        const resolution = await session.resolvePrisoner('foe', 'release', { gold: 800 });
        assert.isTrue(!!resolution?.released);
        assert.isTrue(!!resolution?.epiphany?.triggered, '頓悟觸發');
        assert.equals(500, resolution?.goldSpent);
        const winnerId = resolution!.epiphany!.winnerId!;
        const winner = session.roster.find((g) => g.id === winnerId)!;
        assert.isTrue((winner.learnedTactics ?? []).includes('TAC_FIRE_ATTACK'), '抽到的武將習得教官專屬戰法');
    });

    const askSession = async () => {
        const session = new GameSession(3);
        const roster = Array.from({ length: 10 }, (_, i) => general(`g${i}`));
        roster.push(general('old-master', { isMentorCard: true, learnedTactics: ['TAC_FIRE_ATTACK'] }));
        session.setRosterStore(new InMemoryRosterStore(roster));
        session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
        await session.capturePrisoner(general('foe', { name: '敵將', rarityTier: 'legendary' }));
        return session;
    };
    const tacticsOf = (s: GameSession): string => JSON.stringify(s.roster.map((g) => [g.learnedTactics ?? [], g.tacticExp ?? {}]));

    suite.test('先問再扣：放走本身不扣錢也不頓悟，只回提議（500）', async () => {
        const session = await askSession();
        const before = tacticsOf(session);
        const resolution = await session.resolvePrisoner('foe', 'release', { gold: 800, askEpiphany: true });
        assert.isTrue(!!resolution?.released);
        assert.equals(0, resolution?.goldSpent);
        assert.equals(500, resolution?.epiphanyOffer?.cost);
        assert.isTrue(!resolution?.epiphany, '還沒頓悟');
        assert.equals(before, tacticsOf(session));
    });

    suite.test('先問再扣：按「學」才扣 500 並學會；按「先不要」不扣不學', async () => {
        const yes = await askSession();
        const spent: number[] = [];
        const r1 = await yes.resolvePrisoner('foe', 'release', { gold: 800, askEpiphany: true });
        const learned = await settleEpiphanyOffer({ session: yes, wallet: { gold: () => 800, spendGold: (n) => { spent.push(n); return true; } }, askEpiphany: async () => true }, r1?.epiphanyOffer);
        assert.isTrue(learned);
        assert.equals('500', spent.join(','));
        assert.isTrue(yes.roster.some((g) => (g.learnedTactics ?? []).includes('TAC_FIRE_ATTACK')), '學會教官專屬戰法');

        const no = await askSession();
        const before = tacticsOf(no);
        const spentNo: number[] = [];
        const r2 = await no.resolvePrisoner('foe', 'release', { gold: 800, askEpiphany: true });
        const learnedNo = await settleEpiphanyOffer({ session: no, wallet: { gold: () => 800, spendGold: (n) => { spentNo.push(n); return true; } }, askEpiphany: async () => false }, r2?.epiphanyOffer);
        assert.isTrue(!learnedNo);
        assert.equals(0, spentNo.length);
        assert.equals(before, tacticsOf(no));
    });

    suite.test('先問再扣：黃金不足或人數不足時不跳小卡（沒有提議）', async () => {
        const poor = await askSession();
        const r = await poor.resolvePrisoner('foe', 'release', { gold: 300, askEpiphany: true });
        assert.isTrue(!!r?.released);
        assert.isTrue(!r?.epiphanyOffer);
        const few = new GameSession(3);
        few.setRosterStore(new InMemoryRosterStore([general('a')]));
        few.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
        await few.capturePrisoner(general('foe', { name: '敵將' }));
        const r2 = await few.resolvePrisoner('foe', 'release', { gold: 800, askEpiphany: true });
        assert.isTrue(!r2?.epiphanyOffer);
    });

    suite.test('按「學」卻沒學到：提示沒有新領悟、不扣錢', async () => {
        let notified = 0; const spent: number[] = [];
        const learned = await settleEpiphanyOffer({
            session: { acceptReleaseEpiphany: async () => null },
            wallet: { gold: () => 800, spendGold: (n) => { spent.push(n); return true; } },
            askEpiphany: async () => true,
            onEpiphanyNothing: () => { notified++; },
        }, { cost: 500 });
        assert.isTrue(!learned);
        assert.equals(1, notified);
        assert.equals(0, spent.length);
    });

    suite.test('頓悟小卡：橫直屏都有「先不要」「學」兩鈕與標題，字不小於下限', () => {
        const t = epiphanyCardText();
        for (const [w, h] of [[1920, 886], [390, 844]]) {
            const { items } = epiphanyCardScreen(w, h, { cost: 500, gold: 800 }, t);
            const texts = items.filter((i) => i.k === 'text').map((i) => (i as { text: string }).text);
            assert.contains(texts.join('|'), '花 500 黃金學這招？');
            const btn = items.filter((i) => i.k === 'button') as { action: string; label: string; w: number; h: number }[];
            assert.equals('no,yes', btn.map((b) => b.action).join(','));
            assert.isTrue(btn.every((b) => b.h >= 44), '按鈕高度夠點');
        }
    });

    suite.test('第一行照來路：放走俘虜維持原句，打贏用新句；沒翻譯的語系退回繁中、不露鍵名', () => {
        const first = (from: 'win' | undefined, t = epiphanyCardText()): string =>
            epiphanyCardScreen(390, 844, { cost: 500, gold: 800, from }, t).items.filter((i) => i.k === 'text').map((i) => (i as { text: string }).text).join('|');
        assert.contains(first(undefined), '放走俘虜，你有了新領悟。');
        assert.isFalse(first(undefined).includes('打贏這一仗'));
        assert.contains(first('win'), '打贏這一仗，你有了新領悟。');
        assert.isFalse(first('win').includes('俘虜'));
        assert.contains(first('win', epiphanyCardText((key) => key)), '打贏這一仗，你有了新領悟。');
    });

    suite.test('大廳只有打贏那條路帶 from win；申請檔與備援表同字', () => {
        const lobby = readFileSync(join(process.cwd(), 'assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        assert.equals(1, lobby.split("from: 'win'").length - 1);
        assert.contains(lobby.slice(lobby.indexOf('private _askVictoryEpiphanyIfPending'), lobby.indexOf('private async _mountPrisonerPopup')), "from: 'win'");
        const request = JSON.parse(readFileSync(join(process.cwd(), 'i18n-requests/epiphany-win-line-1226f.json'), 'utf8')) as { requests: Array<{ key: string; zhTW: string }> };
        assert.equals(EPIPHANY_CARD_TEXT['ui.epiphany.line1_win'], request.requests.find((r) => r.key === 'ui.epiphany.line1_win')!.zhTW);
    });

    suite.test('放走後先出結果頁：詢問窗沒回答時 confirm 已完成、沒扣錢；回「學」才扣一次', async () => {
        const session = await askSession();
        const spent: number[] = [];
        let answer: (learn: boolean) => void = () => undefined;
        const controller = new PrisonerDisposalController({
            session,
            wallet: { gold: () => 800, spendGold: (n) => { spent.push(n); return true; } },
            askEpiphany: () => new Promise<boolean>((resolve) => { answer = resolve; }),
        });
        controller.open();
        controller.select('release');
        const resolution = await controller.confirm();
        assert.isTrue(!!resolution?.released);
        assert.equals('result', controller.phase);
        assert.equals(0, spent.length);
        answer(true);
        await controller.whenEpiphanySettled();
        assert.equals('500', spent.join(','));
    });

    suite.test('防誤扣：小卡沒開、剛跳出、被蓋住時按「學」不算', () => {
        assert.isFalse(acceptEpiphanyYes(null, 5000, true));
        assert.isFalse(acceptEpiphanyYes(1000, 1000 + EPIPHANY_ARM_MS - 1, true));
        assert.isFalse(acceptEpiphanyYes(1000, 9000, false));
        assert.isTrue(acceptEpiphanyYes(1000, 1000 + EPIPHANY_ARM_MS, true));
        const fs = require('fs'); const path = require('path');
        const page = fs.readFileSync(path.resolve(__dirname, '../assets/scripts/ui/coreux/EpiphanyCardPage.ts'), 'utf8');
        assert.contains(page, 'acceptEpiphanyYes(this._shownAt, Date.now(), this._onTop())');
        assert.contains(page, 'director.on(Director.EVENT_BEFORE_DRAW, this._raise, this)');
    });

    suite.test('LobbyScene 接了頓悟小卡：放走流程傳 askEpiphany', () => {
        const fs = require('fs'); const path = require('path');
        const src = fs.readFileSync(path.resolve(__dirname, '../assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        assert.contains(src, 'askEpiphany: (offer)');
        assert.contains(src, 'EpiphanyCardPage');
        assert.contains(src, 'onEpiphanyNothing');
    });

    suite.test('GameSession 放走俘虜：軍資不足或人數不足不觸發', async () => {
        const make = async (n: number) => {
            const session = new GameSession(3);
            const roster = Array.from({ length: n }, (_, i) => general(`g${i}`));
            roster.push(general('old-master', { isMentorCard: true, learnedTactics: ['TAC_FIRE_ATTACK'] }));
            session.setRosterStore(new InMemoryRosterStore(roster));
            session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
            await session.capturePrisoner(general('foe', { name: '敵將', rarityTier: 'legendary' }));
            return session;
        };
        const poor = await (await make(10)).resolvePrisoner('foe', 'release', { gold: 100 });
        assert.equals(undefined, poor?.epiphany);
        assert.equals(0, poor?.goldSpent);
        const small = await (await make(9)).resolvePrisoner('foe', 'release', { gold: 9999 });
        assert.equals(undefined, small?.epiphany);
    });

    suite.test('LobbyScene：頓悟回答完會重畫俘虜頁', () => {
        const fs = require('fs'); const path = require('path');
        const src = fs.readFileSync(path.resolve(__dirname, '../assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        assert.contains(src, 'void prisoner.whenEpiphanySettled().then(() => this._refreshPrisonerPopup());');
    });

    return suite;
}
