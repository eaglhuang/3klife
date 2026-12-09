/**
 * GiftPreferenceHint.test.ts — 送禮喜好提示（PROG-2-11378）
 * 門檻由 gift-preference-hint.json 提供；顯示文字四語系在 i18n/parts/T14、T15。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import {
    giftPreferenceView, giftReactionTone, parseGiftPreferenceHintConfig,
    GIFT_HINT_LIKE_KEY, GIFT_LOVED_REACTION_KEY,
} from '../assets/scripts/core/systems/GiftPreferenceHint';

const ROOT = path.join(__dirname, '..', 'assets', 'resources');
const readJson = (f: string) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));

const CFG = { hintAt: 30, fullAt: 60 };
const PROFILE = { likes: ['tag_wine', 'tag_weapon'], dislikes: ['tag_tea'] };

export function createGiftPreferenceHintSuite(): TestSuite {
    const suite = new TestSuite('GiftPreferenceHint (PROG-2-11378)');

    suite.test('TC-GIFT-HINT-01 門檻檔可讀、hintAt 小於 fullAt；設定錯誤會丟錯', () => {
        const cfg = parseGiftPreferenceHintConfig(readJson('data/gift-preference-hint.json'));
        assert.isTrue(cfg.hintAt < cfg.fullAt, '門檻順序錯誤');
        let threw = false;
        try { parseGiftPreferenceHintConfig({ hintAt: 70, fullAt: 60 }); } catch { threw = true; }
        assert.isTrue(threw, 'hintAt ≥ fullAt 應丟錯');
    });

    suite.test('TC-GIFT-HINT-02 好感未到門檻不揭露；到 hintAt 只揭露一項喜好；到 fullAt 揭露全部', () => {
        const low = giftPreferenceView(PROFILE, 29, CFG);
        assert.equals(0, low.level);
        assert.equals(null, low.hintLike);

        const mid = giftPreferenceView(PROFILE, 30, CFG);
        assert.equals(1, mid.level);
        assert.equals('tag_wine', mid.hintLike);
        assert.equals(0, mid.likes.length);
        assert.equals(0, mid.dislikes.length);

        const full = giftPreferenceView(PROFILE, 60, CFG);
        assert.equals(2, full.level);
        assert.equals(null, full.hintLike);
        assert.equals(JSON.stringify(PROFILE.likes), JSON.stringify(full.likes));
        assert.equals(JSON.stringify(PROFILE.dislikes), JSON.stringify(full.dislikes));
    });

    suite.test('TC-GIFT-HINT-03 hasName 為假的標籤跳過，不揭露原始 id；好感非有限數字視為 0', () => {
        const v = giftPreferenceView(PROFILE, 45, CFG, (tag) => tag !== 'tag_wine');
        assert.equals('tag_weapon', v.hintLike);
        const none = giftPreferenceView(PROFILE, Number.NaN, CFG);
        assert.equals(0, none.level);
    });

    suite.test('TC-GIFT-HINT-04 送禮反應語氣：喜好為 loved、討厭為 disliked、其餘 neutral', () => {
        assert.equals('loved', giftReactionTone(PROFILE, 'tag_wine'));
        assert.equals('disliked', giftReactionTone(PROFILE, 'tag_tea'));
        assert.equals('neutral', giftReactionTone(PROFILE, 'tag_book'));
    });

    suite.test('TC-GIFT-HINT-05 四語系 parts 都有提示句與開心反應句；提示句含 {tag} 參數', () => {
        for (const loc of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const dict = readJson(`i18n/parts/T15.${loc}.json`);
            assert.isTrue(typeof dict[GIFT_HINT_LIKE_KEY] === 'string' && dict[GIFT_HINT_LIKE_KEY].includes('{tag}'), `${loc} 缺提示句或 {tag}`);
            assert.isTrue(typeof dict[GIFT_LOVED_REACTION_KEY] === 'string' && dict[GIFT_LOVED_REACTION_KEY].length > 0, `${loc} 缺開心反應句`);
        }
    });

    suite.test('TC-GIFT-HINT-06 武將喜好／討厭用到的每個標籤，zh-TW 都有顯示名稱（不會露出原始 id）', () => {
        const profile = readJson('data/life-profile.json');
        const names: Record<string, string> = {
            ...readJson('i18n/parts/T14.zh-TW.json'),
            ...readJson('i18n/parts/T15.zh-TW.json'),
        };
        const used = new Set<string>();
        for (const id of Object.keys(profile.generals)) {
            const g = profile.generals[id];
            for (const t of [...(g.likes || []), ...(g.dislikes || [])]) used.add(t);
        }
        const missing = [...used].filter((t) => !names[`life.gift.tag.${t.replace(/^tag_/, '')}`]);
        assert.equals(0, missing.length, `缺顯示名稱的標籤：${missing.join('、')}`);
    });

    return suite;
}
