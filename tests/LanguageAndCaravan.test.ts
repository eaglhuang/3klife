// 語言切換入口（記住、重開生效）與他國提議小卡
import { TestSuite, assert } from './TestRunner';
import { LOCALE_CHOICES, LOCALE_KEY, loadLocalePref, saveLocalePref } from '../assets/scripts/core/systems/LocalePref';
import { PROPOSAL_REPLY_HINT } from '../assets/scripts/core/systems/RivalPlayerEvents';
import { formatRivalProposal } from '../assets/scripts/core/systems/RivalProposals';
import { rivalProposalCard } from '../assets/scripts/ui/core/RivalProposalCardModel';
import { settingsMainScreen, type SettingsToggles } from '../assets/scripts/ui/coreux/SettingsLayout';
import { settingsText } from '../assets/scripts/ui/coreux/SettingsText';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

const ON: SettingsToggles = { bgm: true, sfx: true, reduceMotion: true, hitStop: true, autoPause: true };

export function createLanguageAndCaravanSuite(): TestSuite {
    const suite = new TestSuite('LanguageAndCaravan（語言入口、商隊提議前往鈕）');

    suite.test('設定第一屏有四種語言，目前的那顆亮；各尺寸不出界不重疊', () => {
        for (const size of UX_TEST_SIZES) {
            const s = settingsMainScreen(size.w, size.h, { back: '回大廳', toggles: ON, backup: { year: 2, season: 1, generals: 9, savedAt: null }, version: '版本 0.9.0-play　再點 4 次開啟測試工具', locale: 'en' }, settingsText(), size.insets);
            assert.equals('', checkUxScreen(size, s.frame, s.items).join('\n'));
            const lang = s.items.flatMap((d) => (d.k === 'button' && d.action.startsWith('lang:') ? [`${d.action.slice(5)}:${d.style}`] : []));
            assert.equals('zh-TW:dark,zh-CN:dark,en:gold,ja:dark', lang.join());
        }
        assert.equals('繁體中文,简体中文,English,日本語', LOCALE_CHOICES.map((c) => c[1]).join());
    });

    suite.test('選的語言記得住；網址 lang 參數優先；沒存或亂寫回繁中', () => {
        const g = globalThis as { localStorage?: unknown; location?: unknown };
        const old = { store: Object.getOwnPropertyDescriptor(g, 'localStorage'), loc: Object.getOwnPropertyDescriptor(g, 'location') };
        const data: Record<string, string> = {};
        const set = (name: string, value: unknown): void => { Object.defineProperty(g, name, { value, configurable: true, writable: true }); };
        try {
            set('localStorage', { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => { data[k] = v; } });
            set('location', { search: '' });
            assert.equals('zh-TW', loadLocalePref());
            saveLocalePref('ja');
            assert.equals('ja', loadLocalePref());
            set('location', { search: '?lang=zh-CN' });
            assert.equals('zh-CN', loadLocalePref());
            assert.equals('zh-CN', data[LOCALE_KEY]);
            set('location', { search: '' });
            data[LOCALE_KEY] = 'xx';
            assert.equals('zh-TW', loadLocalePref());
        } finally {
            for (const [name, d] of [['localStorage', old.store], ['location', old.loc]] as const) {
                if (d) Object.defineProperty(g, name, d); else delete (g as Record<string, unknown>)[name];
            }
        }
    });

    suite.test('商隊提議小卡：前往／稍後兩顆鈕，內文不再叫玩家自己找外交畫面', () => {
        const proposal = { kind: 'TRADE', giveGold: 300, askFood: 600 } as const;
        const notice = `${formatRivalProposal('shu', proposal)}${PROPOSAL_REPLY_HINT}`;
        const card = rivalProposalCard({ nationId: 'shu', proposal }, (_k, zh, ...args) => args.reduce((out, arg, i) => out.split(`{${i}}`).join(arg), zh));
        assert.equals('蜀 商隊抵達：願以 300 黃金 換取 600 糧草。', card.line);
        assert.equals('liu-bei', card.generalId);
        assert.equals('前往,稍後再說', card.options.map((o) => o.title).join());
        assert.equals(2, card.textOnly);
    });

    return suite;
}
