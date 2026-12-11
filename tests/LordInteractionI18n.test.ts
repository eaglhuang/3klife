/**
 * LordInteractionI18n.test.ts — 諸侯來訪面板標題的四語系覆蓋（PROG-2-11698）。
 *
 * 鎖住：面板標題 buildInteractionView 用到的 worldStage.interaction.title.<variant>，
 * 每個互動樣態在 zh-TW／zh-CN／en／ja 四語皆有非空字串，且畫面拿到的是譯文而非原始 key。
 */
import { assert, TestSuite } from './TestRunner';
import {
    INTERACTION_VARIANTS,
    WORLD_STAGE_TITLE_KEY_PREFIX,
    buildInteractionView,
    type LordInteractionEvent,
    type LordProfile,
} from '../assets/scripts/ui/core/LordInteractionController';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'] as const;
const PARTS_DIR = path.join(__dirname, '..', 'assets/resources/i18n/parts');

const readPanelStrings = (locale: string): Record<string, string> =>
    JSON.parse(fs.readFileSync(path.join(PARTS_DIR, `LORDPANEL.${locale}.json`), 'utf8')) as Record<string, string>;

const lord: LordProfile = {
    factionId: 'cao_cao',
    surname: '曹',
    displayName: '曹操',
    factionColor: '#3a6ea5',
    traits: { aggression: 40, cunning: 85, honor: 30 },
};

export function createLordInteractionI18nSuite(): TestSuite {
    const suite = new TestSuite('LordInteractionI18n (諸侯來訪標題四語 PROG-2-11698)');

    suite.test('面板標題鍵：每個互動樣態在四語系皆有非空譯文', () => {
        for (const locale of LOCALES) {
            const strings = readPanelStrings(locale);
            for (const variant of INTERACTION_VARIANTS) {
                const key = `${WORLD_STAGE_TITLE_KEY_PREFIX}${variant}`;
                const value = strings[key];
                assert.isTrue(typeof value === 'string' && value.trim().length > 0, `${locale} 缺少或空白：${key}`);
                assert.isTrue(value !== key, `${locale} 譯文不可與鍵相同：${key}`);
            }
        }
    });

    suite.test('面板標題：經四語字典取出的標題為譯文而非原始 key', () => {
        for (const locale of LOCALES) {
            const strings = readPanelStrings(locale);
            const t = (key: string): string => strings[key] ?? key;
            for (const variant of INTERACTION_VARIANTS) {
                const event = {
                    id: `title_${variant}`,
                    kind: 'trade',
                    variant,
                    involvesPlayer: true,
                    headlineKey: 'worldStage.interaction.headline.test',
                    playerChoices: [],
                } as unknown as LordInteractionEvent;
                const view = buildInteractionView(event, lord, t);
                assert.isTrue(!view.title.startsWith('worldStage.'), `${locale} ${variant} 標題仍是原始 key：${view.title}`);
                assert.equals(strings[`${WORLD_STAGE_TITLE_KEY_PREFIX}${variant}`], view.title, `${locale} ${variant} 標題與譯文不符`);
            }
        }
    });

    return suite;
}
