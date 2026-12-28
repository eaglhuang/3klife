// @spec-source → PROG-2-12786 第 3 項：送禮賭具比照酒處理，未成年與年齡不明只給婉拒組
import { TestSuite, assert } from './TestRunner';
import { setActualAgeSource } from '../assets/scripts/core/systems/AdultGate';
import { GiftReactionService, type GiftTag } from '../assets/scripts/core/dialogue/GiftReactionService';
import type { LobbyLineLoader } from '../assets/scripts/core/dialogue/LobbyLineService';

class FakeLoader implements LobbyLineLoader {
    constructor(private readonly _files: Record<string, unknown>) {}
    async load(p: string): Promise<unknown | null> { return this._files[p] ?? null; }
    release(): void { /* 不計次 */ }
}

const AGES: Record<string, number | undefined> = { adult: 18, teen: 17 };

export function createMinorGamblingGiftSuite(): TestSuite {
    const suite = new TestSuite('MinorGamblingGift');
    suite.test('送賭具：未成年與年齡不明只講婉拒組，成人照常講喜歡的句子', async () => {
        const loader = new FakeLoader({
            'data/dialogue/gift/zh-TW/tag_gambling': {
                'lu-bu': { relation: 'loved', lines: { loved: ['愛賭'], liked: ['喜賭'], neutral: ['平賭'], disliked: ['厭賭'] } },
            },
        });
        const svc = new GiftReactionService({ loader, locale: () => 'zh-TW', random: () => 0 });
        assert.isTrue(await svc.ensureTag('tag_gambling' as GiftTag));
        setActualAgeSource((id) => AGES[id]);
        try {
            assert.equals('厭賭', svc.pick('teen', 'tag_gambling', 'loved')?.text ?? '');
            assert.equals('厭賭', svc.pick('unknown-age', 'tag_gambling', 'loved')?.text ?? '');
            assert.equals('愛賭', svc.pick('adult', 'tag_gambling', 'loved')?.text ?? '');
        } finally {
            setActualAgeSource(null);
            svc.releaseAll();
        }
    });
    return suite;
}
