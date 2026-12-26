// Daily-jade reward screen for new players waits for the opening, the opening letter and the tutorial.
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { ONBOARDING_SEGMENTS } from '../assets/scripts/core/systems/OnboardingTutorial';
import { shouldPresentDailyJade, holdDailyJadeNotice, peekDailyJadeNotice, releaseDailyJadeNotice } from '../assets/scripts/ui/core/DailyJadePopupGate';
import { rewardNotice } from '../assets/scripts/core/reward/RewardScreenLogic';

const DONE = { nextIndex: ONBOARDING_SEGMENTS.length };
const FRESH = { nextIndex: 0 };
const LETTER_SEEN = { seen: true };
const LETTER_UNSEEN = { seen: false };

function ctx(over: Partial<Parameters<typeof shouldPresentDailyJade>[0]> = {}) {
    return { pending: true, openingUiReady: true, openingInProgress: false, onboarding: DONE, openingLetter: LETTER_SEEN, ...over };
}

export function createDailyJadePopupGateSuite(): TestSuite {
    const suite = new TestSuite('DailyJadePopupGate');
    suite.test('開場與導覽都結束、大廳掛好後才跳靈玉畫面', () => {
        assert.isTrue(shouldPresentDailyJade(ctx()));
    });
    suite.test('沒有待顯示的靈玉畫面就不跳', () => {
        assert.isFalse(shouldPresentDailyJade(ctx({ pending: false })));
    });
    suite.test('大廳還沒掛完不跳', () => {
        assert.isFalse(shouldPresentDailyJade(ctx({ openingUiReady: false })));
    });
    suite.test('開場第一畫面還在進行時不跳（不疊在「你是在哪裡醒來的」上）', () => {
        assert.isFalse(shouldPresentDailyJade(ctx({ openingInProgress: true })));
    });
    suite.test('開場信還沒讀完不跳，讀完才跳', () => {
        assert.isFalse(shouldPresentDailyJade(ctx({ openingLetter: LETTER_UNSEEN })));
        assert.isTrue(shouldPresentDailyJade(ctx({ openingLetter: LETTER_SEEN })));
    });
    suite.test('新手導覽還沒走完不跳', () => {
        assert.isFalse(shouldPresentDailyJade(ctx({ onboarding: FRESH })));
    });
    suite.test('待顯示的靈玉畫面可存入、讀回、釋放；釋放後為空（只開一次）', () => {
        releaseDailyJadeNotice();
        const notice = rewardNotice('daily_jade', { gems: 300 }, [], 'town')!;
        holdDailyJadeNotice(notice);
        assert.equals(notice, peekDailyJadeNotice()!);
        releaseDailyJadeNotice();
        assert.equals(null, peekDailyJadeNotice());
    });
    suite.test('場景接線：新玩家靈玉先存起來，由 _flushPendingDailyJade 依閘門決定何時開', () => {
        const scene = readFileSync(join(__dirname, '../assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8').replace(/\r\n/g, '\n');
        assert.contains(scene, 'if (this._isNewPlayer || this._isOpeningInProgress()) {');
        assert.contains(scene, 'holdDailyJadeNotice(notice);');
        assert.contains(scene, 'private _refreshPopupAvailability(): void {\n        this._claimDailySubsidy();');
        assert.contains(scene, 'this._flushPendingDailyJade();');
        const flush = scene.slice(scene.indexOf('private _flushPendingDailyJade(): void'));
        assert.isTrue(flush.indexOf('releaseDailyJadeNotice();') < flush.indexOf('this._eventModals.reward(notice);'), '先釋放再開，避免重複開');
    });
    return suite;
}
