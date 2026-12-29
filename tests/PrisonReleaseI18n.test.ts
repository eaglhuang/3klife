/**
 * PrisonReleaseI18n.test.ts — 監獄「釋放」白話改走翻譯鍵（版面不動）
 *
 * 鎖住：釋放白話（有原勢力／無原勢力）經 tr 注入組字；未注入時維持原繁中；
 * PrisonCellController.release 把 translate 接到 releaseImprisoned；
 * 新鍵的申請檔存在且 zhTW 與現行繁中原文逐字相同。
 */
import { assert, TestSuite } from './TestRunner';
import { imprisonedReleaseLine } from '../assets/scripts/core/systems/ImprisonedPrisoner';
import { PrisonCellController } from '../assets/scripts/ui/core/PrisonCellController';
import type { PrisonCellSession, PrisonCellDeps } from '../assets/scripts/ui/core/PrisonCellController';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const ROOT = path.join(__dirname, '..');
const KEY_NATION = 'prison.releaseLine.withNation';
const KEY_PLAIN = 'prison.releaseLine.plain';
const ZH_NATION = '主公義釋 {0}，{1} 聞訊，對主公多了幾分好感。';
const ZH_PLAIN = '主公義釋 {0}，此恩必報！';

type Tr = (key: string, zhTW: string, ...args: (string | number)[]) => string;

function fillArgs(tpl: string, args: (string | number)[]): string {
    return tpl.replace(/\{(\d+)\}/g, (_, i: string) => String(args[Number(i)] ?? ''));
}

/** 記錄 tr 呼叫；譯文以 [key] 前綴標示，方便斷言走的是鍵 */
function recordingTr(calls: Array<{ key: string; zh: string; args: (string | number)[] }>): Tr {
    return (key, zh, ...args) => {
        calls.push({ key, zh, args });
        return `[${key}]` + fillArgs(zh, args);
    };
}

function makeController(calls: Array<{ key: string; zh: string; args: (string | number)[] }>, translate?: PrisonCellDeps['translate']) {
    const session: PrisonCellSession = {
        prison: { prisoners: [] } as never,
        gameTime: { totalSeasonsElapsed: 0 },
        async visitPrisoner() { return null; },
        async persuadeImprisoned() { return null; },
        async releaseImprisoned(_uid: string, tr?: Tr) {
            const line = tr
                ? tr(KEY_PLAIN, ZH_PLAIN, '甲')
                : imprisonedReleaseLine('甲', undefined);
            calls.push({ key: KEY_PLAIN, zh: ZH_PLAIN, args: ['甲'] });
            return { nationId: undefined, relationGain: 0, line };
        },
        ransomOfferOf() { return null; },
        async acceptRansom() { return null; },
    } as PrisonCellSession;
    return new PrisonCellController({ session, grantGold: () => undefined, translate });
}

export function createPrisonReleaseI18nSuite(): TestSuite {
    const suite = new TestSuite('PrisonReleaseI18n (監獄釋放白話翻譯鍵)');

    suite.test('有原勢力：tr 走 prison.releaseLine.withNation，帶名字與勢力參數', () => {
        const calls: Array<{ key: string; zh: string; args: (string | number)[] }> = [];
        const out = imprisonedReleaseLine('甲', '魏', recordingTr(calls));
        assert.equals(1, calls.length);
        assert.equals(KEY_NATION, calls[0].key);
        assert.equals(ZH_NATION, calls[0].zh);
        assert.equals(JSON.stringify(['甲', '魏']), JSON.stringify(calls[0].args));
        assert.equals(`[${KEY_NATION}]主公義釋 甲，魏 聞訊，對主公多了幾分好感。`, out);
    });

    suite.test('無原勢力：tr 走 prison.releaseLine.plain，只帶名字', () => {
        const calls: Array<{ key: string; zh: string; args: (string | number)[] }> = [];
        const out = imprisonedReleaseLine('甲', undefined, recordingTr(calls));
        assert.equals(1, calls.length);
        assert.equals(KEY_PLAIN, calls[0].key);
        assert.equals(ZH_PLAIN, calls[0].zh);
        assert.equals(`[${KEY_PLAIN}]主公義釋 甲，此恩必報！`, out);
    });

    suite.test('未注入 tr：兩種白話維持原繁中（逐字不變）', () => {
        assert.equals('主公義釋 甲，魏 聞訊，對主公多了幾分好感。', imprisonedReleaseLine('甲', '魏'));
        assert.equals('主公義釋 甲，此恩必報！', imprisonedReleaseLine('甲', undefined));
    });

    suite.test('PrisonCellController.release：把 translate 接到 releaseImprisoned 的白話', async () => {
        const calls: Array<{ key: string; zh: string; args: (string | number)[] }> = [];
        const translate = (key: string) => (key === KEY_PLAIN ? '譯：此恩必報' : undefined);
        const notice = await makeController(calls, translate).release('a');
        assert.equals('譯：此恩必報', notice);
        const noTr = await makeController([]).release('a');
        assert.equals('主公義釋 甲，此恩必報！', noTr);
    });

    suite.test('新鍵申請檔存在；zhTW 與現行繁中原文逐字相同', () => {
        const dir = path.join(ROOT, 'i18n-requests');
        const found: Record<string, { zhTW?: string; screen?: string }> = {};
        for (const f of fs.readdirSync(dir)) {
            if (!f.endsWith('.json') || f.startsWith('_')) continue;
            const doc = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as { requests?: Array<{ key: string; zhTW: string; screen: string }> };
            for (const r of doc.requests ?? []) if (r.key === KEY_NATION || r.key === KEY_PLAIN) found[r.key] = r;
        }
        assert.equals(ZH_NATION, found[KEY_NATION]?.zhTW ?? '');
        assert.equals(ZH_PLAIN, found[KEY_PLAIN]?.zhTW ?? '');
        assert.equals('prison', found[KEY_PLAIN]?.screen ?? '');
    });

    return suite;
}
