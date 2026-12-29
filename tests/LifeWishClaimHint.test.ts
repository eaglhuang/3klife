/**
 * LifeWishClaimHint.test.ts — 生活圈領願望失敗時要說原因（r45-fix3）
 *
 * claimLifeWish 回 !ok 時，街上點人不能沒反應：
 * - alreadyClaimed：按鈕仍可按（領取窗口內連點）→ 說「已領過」
 * - notDone：心願條件未達成 → 說原因
 * - noWish：不可領、不跳（正常狀態）
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { announceWishClaimFailure, wishClaimHintFor } from '../assets/scripts/ui/life/StreetWishClaimHint';

const read = (rel: string): string => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');
const trPassThrough = (_key: string, zh: string): string => zh;

export function createLifeWishClaimHintSuite(): TestSuite {
    const suite = new TestSuite('LifeWishClaimHint (領願望失敗說原因)');

    suite.test('alreadyClaimed：說已領過', () => {
        const text = wishClaimHintFor('alreadyClaimed', trPassThrough);
        assert.isDefined(text);
        assert.contains(text as string, '已經領過');
    });

    suite.test('notDone：說條件還沒達成', () => {
        const text = wishClaimHintFor('notDone', trPassThrough);
        assert.isDefined(text);
        assert.contains(text as string, '還沒達成');
    });

    suite.test('noWish 與成功：不跳字', () => {
        assert.equals(null, wishClaimHintFor('noWish', trPassThrough));
        assert.equals(null, wishClaimHintFor(undefined, trPassThrough));
    });

    suite.test('announce 可注入：失敗跳一次，成功與 noWish 不跳', () => {
        const got: string[] = [];
        const announce = (text: string): void => { got.push(text); };
        announceWishClaimFailure('notDone', trPassThrough, announce);
        announceWishClaimFailure('alreadyClaimed', trPassThrough, announce);
        announceWishClaimFailure('noWish', trPassThrough, announce);
        announceWishClaimFailure(undefined, trPassThrough, announce);
        assert.equals(2, got.length);
    });

    suite.test('文字走 i18n：傳入的鍵是 _r45 版本，中文當預設', () => {
        const keys: string[] = [];
        wishClaimHintFor('notDone', (key, zh) => { keys.push(key); return zh; });
        wishClaimHintFor('alreadyClaimed', (key, zh) => { keys.push(key); return zh; });
        assert.equals('life.wish.not_done_r45,life.wish.already_claimed_r45', keys.join(','));
    });

    suite.test('接線：StreetQHeadProto 失敗時呼叫 announceWishClaimFailure 走 SHOW_TOAST，不再靜默 return', () => {
        const src = read('assets/scripts/ui/life/cocos/StreetQHeadProto.ts');
        assert.contains(src, 'announceWishClaimFailure(');
        assert.contains(src, "'SHOW_TOAST'");
        assert.notContains(src, 'if (!r.ok) return;');
    });

    return suite;
}
