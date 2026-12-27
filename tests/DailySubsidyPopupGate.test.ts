import { RewardHold } from '../assets/scripts/core/reward/RewardScreenLogic';
// Daily-supply reward screen waits for the opening letter, the tutorial and the state pick; one popup at a time.
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { ONBOARDING_SEGMENTS } from '../assets/scripts/core/systems/OnboardingTutorial';
import { shouldPresentDailySubsidy, holdDailySubsidyNotice, peekDailySubsidyNotice, releaseDailySubsidyNotice } from '../assets/scripts/ui/core/DailySubsidyPopupGate';
import { rewardNotice } from '../assets/scripts/core/reward/RewardScreenLogic';

const DONE = { nextIndex: ONBOARDING_SEGMENTS.length };
const FRESH = { nextIndex: 0 };
const LETTER_SEEN = { seen: true };
const LETTER_UNSEEN = { seen: false };

function ctx(over: Partial<Parameters<typeof shouldPresentDailySubsidy>[0]> = {}) {
    return { pending: true, openingUiReady: true, openingInProgress: false, onboarding: DONE, openingLetter: LETTER_SEEN, ...over };
}

export function createDailySubsidyPopupGateSuite(): TestSuite {
    const suite = new TestSuite('DailySubsidyPopupGate');
    suite.test('進大廳、開場與信件、導覽都結束後才跳補給', () => {
        assert.isTrue(shouldPresentDailySubsidy(ctx()));
    });
    suite.test('沒有待顯示的補給就不跳', () => {
        assert.isFalse(shouldPresentDailySubsidy(ctx({ pending: false })));
    });
    suite.test('大廳還沒掛完不跳', () => {
        assert.isFalse(shouldPresentDailySubsidy(ctx({ openingUiReady: false })));
    });
    suite.test('開場還在進行（宿命、選州、名將登場）不跳', () => {
        assert.isFalse(shouldPresentDailySubsidy(ctx({ openingInProgress: true })));
    });
    suite.test('橫版開場信疊在補給上的情境：信還沒讀完時補給不跳，讀完才跳', () => {
        // Landscape new game: the letter is still unread while the subsidy is credited at lobby entry
        assert.isFalse(shouldPresentDailySubsidy(ctx({ openingLetter: LETTER_UNSEEN })));
        assert.isTrue(shouldPresentDailySubsidy(ctx({ openingLetter: LETTER_SEEN })));
    });
    suite.test('新手導覽還沒走完不跳', () => {
        assert.isFalse(shouldPresentDailySubsidy(ctx({ onboarding: FRESH })));
    });
    suite.test('待顯示內容跨轉向重載保留：存入後可讀回，釋放後為空', () => {
        releaseDailySubsidyNotice();
        const notice = rewardNotice('daily_supply', { gold: 100, grain: 400, troops: 0 }, [], 'yamen')!;
        holdDailySubsidyNotice(notice);
        assert.equals(notice, peekDailySubsidyNotice()!);
        releaseDailySubsidyNotice();
        assert.equals(null, peekDailySubsidyNotice());
    });
    suite.test('場景接線：補給在結算時先存起來，只由閘門決定何時開；結算仍只一次', () => {
        const scene = readFileSync(join(__dirname, '../assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        assert.contains(scene, 'holdDailySubsidyNotice(rewardNotice(\'daily_supply\'');
        assert.contains(scene, 'if (this._subsidySettled || !this._openingUiReady || this._isOpeningInProgress()) return;');
        assert.contains(scene, 'private _refreshPopupAvailability(): void {\n        this._claimDailySubsidy();');
        assert.contains(scene, 'this._flushPendingSubsidy();');
    });
    suite.test('入帳當下就扣住頂欄、開窗不再扣第二次', () => {
        const scene = readFileSync(join(__dirname, '../assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8').replace(/\r\n/g, '\n');
        const claim = scene.slice(scene.indexOf('private _claimDailySubsidy(): void'), scene.indexOf('private _flushPendingSubsidy(): void'));
        assert.isTrue(claim.indexOf('this._reserveSubsidy();') > claim.indexOf('holdDailySubsidyNotice('), '入帳同一段扣住');
        assert.isFalse(claim.includes('await '), '中間不可有非同步');
        assert.contains(claim, 'notice === this._reservedSubsidy');
        assert.contains(scene, 'void this._eventModals.reservedReward(notice);');
        const modals = readFileSync(join(__dirname, '../assets/scripts/ui/scenes/lobby/LobbyEventModals.ts'), 'utf8').replace(/\r\n/g, '\n');
        const start = modals.indexOf('public reservedReward(');
        assert.isFalse(modals.slice(start, modals.indexOf('public seasonEventHost(')).includes('.reserve('));
        assert.contains(modals, 'screen.show(notice, true)');
    });

    suite.test('扣住再收下，頂欄從舊值一路升到新值，不會先升後降', () => {
        const hold = new RewardHold();
        hold.hold({ gold: 400 });
        assert.equals(300, hold.shown('gold', 700));
        hold.release('gold', 400);
        assert.equals(700, hold.shown('gold', 700));
    });

    return suite;
}
