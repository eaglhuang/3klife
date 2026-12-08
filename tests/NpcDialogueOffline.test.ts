/**
 * NpcDialogueOffline.test.ts — 台詞中台離線時安靜降級（退避），本機台詞隨心情變（PROG-2-11142）
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { NpcOfflineBackoff, NpcDialogueService } from '../assets/scripts/core/services/NpcDialogueService';
import { DialogueRequester, type DialogueRequestPort } from '../assets/scripts/core/dialogue/DialogueRequester';
import { LocalMoodLinePicker, NpcDialogueCache, parseLocalMoodLines, resolveOfflineLine } from '../assets/scripts/core/dialogue/NpcDialogueCache';
import type { NpcDialogueRequest, NpcDialogueResponse } from '../assets/scripts/core/services/NpcDialogueService';

const ROOT = path.resolve(__dirname, '..');
const readJson = (rel: string): Record<string, unknown> => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

/** 模擬 XMLHttpRequest：每次 send 都算一次網路請求，並以連線被拒收場 */
class FakeXhr {
    public static sent = 0;
    public static mode: 'refuse' | 'ok' = 'refuse';
    public timeout = 0;
    public status = 200;
    public responseText = '{"ok":true}';
    public onload: (() => void) | null = null;
    public onerror: (() => void) | null = null;
    public ontimeout: (() => void) | null = null;
    open(): void { /* noop */ }
    setRequestHeader(): void { /* noop */ }
    send(): void {
        FakeXhr.sent += 1;
        if (FakeXhr.mode === 'refuse') this.onerror?.(); else this.onload?.();
    }
}

async function withFakeXhr<T>(run: () => Promise<T>): Promise<T> {
    const g = globalThis as unknown as { XMLHttpRequest?: unknown };
    const prev = g.XMLHttpRequest;
    g.XMLHttpRequest = FakeXhr;
    FakeXhr.sent = 0;
    FakeXhr.mode = 'refuse';
    try { return await run(); } finally { g.XMLHttpRequest = prev; }
}

function makeService(clock: { t: number }): NpcDialogueService {
    const svc = new NpcDialogueService();
    svc.setBaseUrl('http://brain.example.test');
    svc.setClock(() => clock.t);
    return svc;
}

export function createNpcDialogueOfflineSuite(): TestSuite {
    const suite = new TestSuite('NpcDialogueOffline (中台離線退避與本機心情台詞 PROG-2-11142)');

    suite.test('退避純邏輯：每次失敗等待加倍、上限封頂、成功歸零、只第一次要警告', () => {
        const b = new NpcOfflineBackoff({ baseMs: 1000, factor: 2, maxMs: 5000 });
        assert.equals(true, b.canSend(0));
        assert.equals(true, b.recordFailure(0));
        assert.equals(false, b.canSend(999));
        assert.equals(true, b.canSend(1000));
        assert.equals(false, b.recordFailure(1000));
        assert.equals(false, b.canSend(2999));
        assert.equals(true, b.canSend(3000));
        b.recordFailure(3000); b.recordFailure(7000);
        assert.equals(true, b.canSend(12000));
        assert.equals(false, b.canSend(11999));
        b.recordSuccess();
        assert.equals(true, b.canSend(0));
        assert.equals(true, b.recordFailure(0));
    });

    suite.test('連續 5 次失敗只真的打 3 次網路請求', async () => {
        await withFakeXhr(async () => {
            const clock = { t: 0 };
            const svc = makeService(clock);
            let rejected = 0;
            for (let i = 0; i < 5; i += 1) {
                clock.t = i * 1000;
                try { await svc.getContextOptions('zhang-fei'); } catch { rejected += 1; }
            }
            assert.equals(5, rejected);
            assert.equals(3, FakeXhr.sent);
        });
    });

    suite.test('離線等待期內不再發請求，退避期滿才探路一次，連上後恢復', async () => {
        await withFakeXhr(async () => {
            const clock = { t: 0 };
            const svc = makeService(clock);
            await svc.getContextOptions('a').catch(() => undefined);
            assert.equals(1, FakeXhr.sent);
            assert.equals(true, svc.isOffline());
            clock.t = 500;
            await svc.getContextOptions('a').catch(() => undefined);
            assert.equals(1, FakeXhr.sent);
            clock.t = 1000;
            assert.equals(false, svc.isOffline());
            FakeXhr.mode = 'ok';
            await svc.getContextOptions('a');
            assert.equals(2, FakeXhr.sent);
            FakeXhr.mode = 'refuse';
            clock.t = 1001;
            await svc.getContextOptions('a').catch(() => undefined);
            assert.equals(3, FakeXhr.sent);
            assert.equals(true, svc.isOffline());
        });
    });

    suite.test('逾時可設定：送出的 xhr.timeout 跟著改', async () => {
        const seen: number[] = [];
        class TimeoutXhr extends FakeXhr {
            send(): void { seen.push(this.timeout); this.onload?.(); }
        }
        const g = globalThis as unknown as { XMLHttpRequest?: unknown };
        const prev = g.XMLHttpRequest;
        g.XMLHttpRequest = TimeoutXhr;
        try {
            const svc = makeService({ t: 0 });
            await svc.getContextOptions('a');
            svc.setRequestTimeoutMs(2500);
            await svc.getContextOptions('a');
            assert.equals('6000,2500', seen.join(','));
        } finally { g.XMLHttpRequest = prev; }
    });

    suite.test('請求器離線時只讀快取：有快取的情境照常說話，沒快取回 offline 且不送請求', async () => {
        let sent = 0;
        let offline = false;
        const port: DialogueRequestPort = {
            isOffline: () => offline,
            requestDialogue: async (_req: NpcDialogueRequest): Promise<NpcDialogueResponse> => {
                sent += 1;
                return { generalId: 'g', text: '離線前存的一句', evidenceRefs: [], usedKeywords: [], rejectedKeywordKeys: [], fallbackUsed: false, generationMode: 'x' } as NpcDialogueResponse;
            },
        };
        const requester = new DialogueRequester({
            port, nowMs: () => 0,
            rules: () => ({ cache: { linesPerKey: 3, failureCooldownMs: 60000 } } as never),
            source: {} as never,
        });
        // 推導參數需要完整規則與狀態來源，這裡只驗證離線分支：用 monkey patch 的 _build 取代
        const fake = { ok: true, cacheKey: 'k', mood: 'calm', relationBucket: 2, request: { generalId: 'g', selectedKeywordKeys: [] } };
        (requester as unknown as { _build: () => unknown })._build = () => fake;
        const first = await requester.fetch({ generalId: 'g', contextKey: 'avatar-tap' });
        assert.equals('line', first.kind);
        assert.equals(1, sent);
        offline = true;
        const cached = await requester.fetch({ generalId: 'g', contextKey: 'avatar-tap' });
        assert.equals('line', cached.kind);
        assert.equals(1, sent);
        (requester as unknown as { _cache: Map<string, unknown> })._cache.clear();
        const none = await requester.fetch({ generalId: 'g', contextKey: 'avatar-tap' });
        assert.equals('unavailable', none.kind);
        assert.equals('offline', (none as { reason: string }).reason);
        assert.equals(1, sent);
    });

    suite.test('同一武將高興與低落拿到不同分段的本機台詞，且不連續重複', () => {
        const config = parseLocalMoodLines(readJson('assets/resources/data/dialogue-mood-rules.json'));
        assert.isTrue(!!(config));
        let seed = 0;
        const picker = new LocalMoodLinePicker(config!, () => { seed = (seed * 7 + 3) % 10; return seed / 10; });
        const zh = readJson('assets/resources/i18n/parts/T09.zh-TW.json') as Record<string, string>;
        const t = (k: string): string => zh[k] ?? k;
        const happyPool = new Set(config!.pools.happy.map(t));
        const lowPool = new Set(config!.pools.low.map(t));
        const happy = picker.pick('cao-cao', 'joy', t) as string;
        const low = picker.pick('cao-cao', 'sorrow', t) as string;
        assert.isTrue(!!(happyPool.has(happy)));
        assert.isTrue(!!(lowPool.has(low)));
        assert.isTrue(!!(happy !== low));
        let prev = '';
        for (let i = 0; i < 30; i += 1) {
            const line = picker.pick('cao-cao', 'joy', t) as string;
            assert.isTrue(!!(line !== prev));
            prev = line;
        }
    });

    suite.test('十種心情都對得到分段；未知心情走後備分段；翻不出字回 null', () => {
        const config = parseLocalMoodLines(readJson('assets/resources/data/dialogue-mood-rules.json'))!;
        const picker = new LocalMoodLinePicker(config, () => 0);
        for (const mood of ['joy', 'anger', 'sorrow', 'fear', 'pride', 'calm', 'shy', 'jealous', 'grateful', 'wronged']) {
            assert.isTrue(!!config.bandOfMood[mood], mood);
        }
        assert.equals(config.fallbackBand, picker.bandOf('no-such-mood'));
        assert.equals(null, picker.pick('x', 'joy', (k) => k));
        assert.equals(null, parseLocalMoodLines({}));
    });

    suite.test('四語系分檔都有全部台詞鍵，且不是空字串', () => {
        const config = parseLocalMoodLines(readJson('assets/resources/data/dialogue-mood-rules.json'))!;
        const keys = Object.values(config.pools).flat();
        assert.equals(12, keys.length);
        for (const loc of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const part = readJson(`assets/resources/i18n/parts/T09.${loc}.json`) as Record<string, string>;
            for (const k of keys) assert.isTrue((part[k] ?? '').trim().length > 0, `${loc} ${k}`);
        }
    });

    suite.test('離線取句：有同語系快取就讀快取，沒有才用本機心情台詞', () => {
        const config = parseLocalMoodLines(readJson('assets/resources/data/dialogue-mood-rules.json'))!;
        const picker = new LocalMoodLinePicker(config, () => 0);
        const zh = readJson('assets/resources/i18n/parts/T09.zh-TW.json') as Record<string, string>;
        const t = (k: string): string => zh[k] ?? k;
        const cache = new NpcDialogueCache();
        const args = { generalId: 'liu-bei', mood: 'calm', locale: 'zh-TW', translate: t };
        assert.isTrue(!!((resolveOfflineLine(cache, picker, args) ?? '').length > 0));
        cache.put({ generalId: 'liu-bei', selectedKeywordKeys: [] }, { generalId: 'liu-bei', text: '快取裡的一句', evidenceRefs: [], usedKeywords: [], rejectedKeywordKeys: [], fallbackUsed: false, generationMode: 'x' } as NpcDialogueResponse, 5);
        assert.equals('快取裡的一句', resolveOfflineLine(cache, picker, args));
        assert.equals(null, resolveOfflineLine(new NpcDialogueCache(), null, args));
    });

    return suite;
}
