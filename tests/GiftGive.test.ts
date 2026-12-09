/**
 * GiftGive.test.ts — 送禮純邏輯（PROG-2-11409）
 * 成品送禮標籤（market-goods-provisional.json giftTags）、送禮增量（gift-preference-hint.json）、
 * 男將好感欄位（FemaleSystemState.maleGiftAffection，舊檔預設空表）。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { resolveGiveGift, parseGiftGains, pickGiftTag, giftGainOf } from '../assets/scripts/core/systems/GiftGive';
import { normalizeFemaleSystemState, giftToMale, EMPTY_FEMALE_SYSTEM_STATE } from '../assets/scripts/core/systems/FemaleSystemState';
import { buildLifeGoodsIndex } from '../assets/scripts/core/economy/LifeProductStock';

const ROOT = path.join(__dirname, '..', 'assets', 'resources');
const readJson = (f: string) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));

const GAINS = { lovedGain: 12, neutralGain: 6, dislikedGain: 2 };
const PROFILE = { likes: ['tag_wine'], dislikes: ['tag_tea'] };

export function createGiftGiveSuite(): TestSuite {
    const suite = new TestSuite('GiftGive (PROG-2-11409)');

    suite.test('TC-GIVE-01 每件成品都有送禮標籤（非空）', () => {
        const goods = buildLifeGoodsIndex(readJson('data/market-goods-provisional.json'));
        for (const g of goods.values()) {
            assert.isTrue((g.giftTags?.length ?? 0) > 0, `成品缺送禮標籤：${g.id}`);
        }
    });

    suite.test('TC-GIVE-02 送禮增量檔可讀，三種語氣增量皆為整數且喜歡 > 一般 > 討厭', () => {
        const gains = parseGiftGains(readJson('data/gift-preference-hint.json'));
        assert.isTrue(gains.lovedGain > gains.neutralGain && gains.neutralGain > gains.dislikedGain, '增量順序錯誤');
        assert.equals(giftGainOf('loved', gains), gains.lovedGain, 'loved 增量');
    });

    suite.test('TC-GIVE-03 挑標籤：喜歡優先，其次一般，最後討厭', () => {
        assert.equals(pickGiftTag(['tag_tea', 'tag_wine'], PROFILE)?.tone, 'loved', '應挑喜歡的');
        assert.equals(pickGiftTag(['tag_tea', 'tag_meat'], PROFILE)?.tone, 'neutral', '應挑一般的');
        assert.equals(pickGiftTag(['tag_tea'], PROFILE)?.tone, 'disliked', '只有討厭時為討厭');
        assert.equals(pickGiftTag([], PROFILE), null, '無標籤回 null');
    });

    suite.test('TC-GIVE-04 送禮成功：扣一件、回增量與反應文字', () => {
        const r = resolveGiveGift({
            generalId: 'zhang_fei', itemId: 'ITEM_GOOD_X', itemTags: ['tag_wine'],
            inventory: { ITEM_GOOD_X: 2 }, profile: PROFILE, gains: GAINS,
            react: (gid, tag, tone) => `${gid}|${tag}|${tone}`,
        });
        assert.equals(r.status, 'ok', 'status');
        assert.equals(r.inventory.ITEM_GOOD_X, 1, '扣一件');
        assert.equals(r.gain, GAINS.lovedGain, '喜歡的增量');
        assert.equals(r.text, 'zhang_fei|tag_wine|loved', '反應文字來自 react');
    });

    suite.test('TC-GIVE-05 背包沒有該物品：不扣、不加好感', () => {
        const r = resolveGiveGift({
            generalId: 'zhang_fei', itemId: 'ITEM_GOOD_X', itemTags: ['tag_wine'],
            inventory: {}, profile: PROFILE, gains: GAINS,
        });
        assert.equals(r.status, 'no-item', 'status');
        assert.equals(r.gain, 0, '無增量');
    });

    suite.test('TC-GIVE-06 非送禮成品（無標籤）：不扣物品', () => {
        const r = resolveGiveGift({
            generalId: 'zhang_fei', itemId: 'ITEM_GOOD_X', itemTags: [],
            inventory: { ITEM_GOOD_X: 1 }, profile: PROFILE, gains: GAINS,
        });
        assert.equals(r.status, 'not-gift-item', 'status');
        assert.equals(r.inventory.ITEM_GOOD_X, 1, '物品未扣');
    });

    suite.test('TC-GIVE-07 男將好感：舊檔讀回空表，送禮寫入 maleGiftAffection 並夾上限', () => {
        const old = normalizeFemaleSystemState({ giftAffection: { a: 10 } });
        assert.equals(Object.keys(old.maleGiftAffection).length, 0, '舊檔男將好感為空');
        assert.equals(Object.keys(EMPTY_FEMALE_SYSTEM_STATE.maleGiftAffection).length, 0, '預設空表');
        const next = giftToMale(old, 'liu_bei', 12);
        assert.equals(next.maleGiftAffection.liu_bei, 12, '寫入增量');
        assert.equals(next.giftAffection.a, 10, '女將好感不受影響');
        const capped = giftToMale(normalizeFemaleSystemState({ maleGiftAffection: { liu_bei: 99 } }), 'liu_bei', 12);
        assert.equals(capped.maleGiftAffection.liu_bei, 100, '夾在 100');
    });

    return suite;
}
