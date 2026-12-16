// @spec-source → 天下大勢諸侯來訪（PROG-2-11255）
/**
 * LordLineService.test.ts — 諸侯台詞：語系檔結構與四語系完整性、延遲載入與語系退回、
 * 對不到諸侯或種類時用 generic、選項好壞判定、控制器回傳反應台詞。純邏輯，不依賴 cc。
 */
import * as fs from 'fs';
import * as path from 'path';
import {
    LORD_LINE_LOCALES,
    LordLineService,
    lordLinePath,
    type LordLineFile,
    type LordLineLoader,
} from '../assets/scripts/core/dialogue/LordLineService';
import {
    LordInteractionController,
    buildInteractionView,
    choiceTone,
    type LordInteractionEvent,
    type LordProfile,
} from '../assets/scripts/ui/core/LordInteractionController';
import { TestSuite, assert } from './TestRunner';

const ROOT = path.join(__dirname, '..', 'assets', 'resources', 'data', 'dialogue', 'lord-lines');

function readLocaleFile(locale: string): LordLineFile {
    return JSON.parse(fs.readFileSync(path.join(ROOT, `${locale}.json`), 'utf8')) as LordLineFile;
}

class FakeLoader implements LordLineLoader {
    public readonly loaded: string[] = [];
    public readonly released: string[] = [];
    constructor(private readonly _files: Record<string, LordLineFile>) {}
    async load(p: string): Promise<unknown | null> {
        const data = this._files[p];
        if (!data) return null;
        this.loaded.push(p);
        return data;
    }
    release(p: string): void { this.released.push(p); }
}

const TINY: LordLineFile = {
    generic: { opening: ['通用開場'], accept: ['通用好'], reject: ['通用壞'] },
    lords: {
        cao_cao: {
            beauty_show: { opening: ['曹操美人開場'], accept: ['曹操好'], reject: ['曹操壞'] },
        },
    },
};

function fixedRandom(value: number): () => number {
    return () => value;
}

const traveller: LordInteractionEvent = {
    id: 'ev-1',
    season: 1,
    kind: 'beauty_show',
    actorFactionId: 'cao_cao',
    headlineKey: 'worldStage.headline.test',
    involvesPlayer: true,
    playerChoices: [
        { id: 'yes', labelKey: 'k.yes', effects: [{ factionId: 'player', stat: 'gold', delta: -300 }, { factionId: 'cao_cao', stat: 'relation', delta: 10 }] },
        { id: 'no', labelKey: 'k.no', effects: [{ factionId: 'player', stat: 'prestige', delta: -5 }] },
    ],
};

export function createLordLineServiceSuite(): TestSuite {
    const suite = new TestSuite('LordLineService (諸侯來訪台詞 PROG-2-11255)');

    suite.test('資料：四語系檔都有 generic 三階段，且諸侯集合一致', () => {
        const base = readLocaleFile('zh-TW');
        const baseLords = Object.keys(base.lords ?? {}).sort().join(',');
        for (const locale of LORD_LINE_LOCALES) {
            const file = readLocaleFile(locale);
            for (const phase of ['opening', 'accept', 'reject'] as const) {
                assert.isTrue((file.generic?.[phase] ?? []).length > 0, `${locale} generic.${phase} 不可為空`);
            }
            assert.equals(baseLords, Object.keys(file.lords ?? {}).sort().join(','), `${locale} 諸侯集合與 zh-TW 不同`);
        }
    });

    suite.test('資料：每位諸侯每種互動四語系句數一致，且每段至少一句', () => {
        const base = readLocaleFile('zh-TW');
        for (const [lordId, kinds] of Object.entries(base.lords ?? {})) {
            for (const [kind, entry] of Object.entries(kinds)) {
                for (const locale of LORD_LINE_LOCALES) {
                    const other = readLocaleFile(locale).lords?.[lordId]?.[kind];
                    assert.isTrue(!!other, `${locale}/${lordId}/${kind} 缺`);
                    for (const phase of ['opening', 'accept', 'reject'] as const) {
                        const lines = entry[phase] ?? [];
                        assert.equals(lines.length, (other?.[phase] ?? []).length, `${locale}/${lordId}/${kind}/${phase} 句數不同`);
                        assert.greaterOrEqual(1, lines.length);
                    }
                }
            }
        }
    });

    suite.test('路徑：語系檔位於 data/dialogue/lord-lines/<語系>', () => {
        assert.equals('data/dialogue/lord-lines/en', lordLinePath('en'));
    });

    suite.test('延遲載入：ensure 前取句為 null，載入後取得該諸侯句子', async () => {
        const loader = new FakeLoader({ [lordLinePath('zh-TW')]: TINY });
        const svc = new LordLineService({ loader, locale: () => 'zh-TW', random: fixedRandom(0) });
        assert.equals(null, svc.pick('cao_cao', 'beauty_show', 'opening'));
        assert.isTrue(await svc.ensure());
        assert.equals('曹操美人開場', svc.pick('cao_cao', 'beauty_show', 'opening'));
        await svc.ensure();
        assert.equals(1, loader.loaded.length);
    });

    suite.test('語系退回：目前語系缺檔時退回 zh-TW', async () => {
        const loader = new FakeLoader({ [lordLinePath('zh-TW')]: TINY });
        const svc = new LordLineService({ loader, locale: () => 'ja', random: fixedRandom(0) });
        assert.isTrue(await svc.ensure());
        assert.equals(lordLinePath('zh-TW'), loader.loaded[0]);
    });

    suite.test('通用句：諸侯或互動種類對不到時用 generic', async () => {
        const loader = new FakeLoader({ [lordLinePath('zh-TW')]: TINY });
        const svc = new LordLineService({ loader, locale: () => 'zh-TW', random: fixedRandom(0) });
        await svc.ensure();
        assert.equals('通用開場', svc.pick('unknown_lord', 'beauty_show', 'opening'));
        assert.equals('通用好', svc.pick('cao_cao', 'trade', 'accept'));
    });

    suite.test('釋放：releaseAll 會 release 已載入的路徑，之後取句回 null', async () => {
        const loader = new FakeLoader({ [lordLinePath('zh-TW')]: TINY });
        const svc = new LordLineService({ loader, locale: () => 'zh-TW' });
        await svc.ensure();
        svc.releaseAll();
        assert.equals(1, loader.released.length);
        assert.equals(null, svc.pick('cao_cao', 'beauty_show', 'opening'));
    });

    suite.test('選項好壞：效果方向加總為負即壞選項，無效果為好選項', () => {
        assert.equals('reject', choiceTone({ effects: [{ factionId: 'player', stat: 'gold', delta: -300 }, { factionId: 'x', stat: 'relation', delta: -10 }] }));
        assert.equals('accept', choiceTone({ effects: [{ factionId: 'player', stat: 'gold', delta: -300 }, { factionId: 'x', stat: 'relation', delta: 10 }] }));
        assert.equals('accept', choiceTone({ effects: [{ factionId: 'player', stat: 'gold', delta: 300 }] }));
        assert.equals('accept', choiceTone({ effects: [] }));
    });

    suite.test('控制器：choose 回傳對應好壞的反應台詞', () => {
        const picks: string[] = [];
        const picker = (ev: LordInteractionEvent, phase: 'opening' | 'accept' | 'reject'): string | null => {
            picks.push(`${ev.actorFactionId}:${phase}`);
            return `${phase}-line`;
        };
        const ctrl = new LordInteractionController({ player: { gold: 1000, prestige: 50 } }, (id) => id, picker);
        ctrl.enqueue([traveller]);
        const bad = ctrl.choose('no');
        assert.equals('reject-line', bad?.reaction ?? null);
        const ctrl2 = new LordInteractionController({ player: { gold: 1000 } }, (id) => id, picker);
        ctrl2.enqueue([traveller]);
        // 「yes」同時有花錢與加關係：正負相抵為 0，判為好選項
        assert.equals('accept-line', ctrl2.choose('yes')?.reaction ?? null);
        assert.equals('cao_cao:reject', picks[0]);
        assert.equals('cao_cao:accept', picks[1]);
    });

    suite.test('畫面組裝：開場台詞優先取 linePicker，取不到才退回 i18n 佔位', () => {
        const lord: LordProfile = {
            factionId: 'cao_cao', surname: '曹', displayName: '曹操', factionColor: '#333333',
            traits: { aggression: 10, cunning: 90, honor: 10 },
        };
        const t = (key: string): string => `T(${key})`;
        const withPicker = buildInteractionView(traveller, lord, t, () => '服務開場');
        assert.equals('服務開場', withPicker.opening);
        const fallback = buildInteractionView(traveller, lord, t, () => null);
        assert.isTrue(fallback.opening.startsWith('T(worldStage.lord.line.'), '應退回佔位鍵');
    });

    return suite;
}
