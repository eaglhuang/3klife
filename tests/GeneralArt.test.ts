// @spec-source → 規格-武將圖統一讀取器-1225（防呆測試）
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { placeBustFromFull } from '../assets/scripts/core/systems/GeneralBustCrop';
import { GeneralArt, GeneralArtSlot, bustHintOf, loadViewArt, type GeneralArtResult } from '../assets/scripts/ui/core/GeneralArt';

const ROOT = path.resolve(__dirname, '..');
const SCRIPTS = path.join(ROOT, 'assets/scripts');
/** 讀取器本身：只有這些檔可以寫武將圖路徑 */
const READER_FILES = new Set([
    'core/systems/GeneralArtPaths.ts',
    'ui/core/GeneralArt.ts',
    'ui/core/GeneralAvatarLoader.ts',
    'ui/components/GeneralArtView.ts',
]);

function pathMentions(dir: string = SCRIPTS, out: Record<string, number> = {}): Record<string, number> {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) { pathMentions(full, out); continue; }
        if (!entry.name.endsWith('.ts')) continue;
        const rel = path.relative(SCRIPTS, full).replace(/\\/g, '/');
        if (READER_FILES.has(rel)) continue;
        const count = fs.readFileSync(full, 'utf8').split('sprites/generals').length - 1;
        if (count) out[rel] = count;
    }
    return out;
}

/** 直接呼叫 load／自己借圖的檔（畫面顯示一律走 GeneralArtView，這裡以外的要先進名單） */
function directLoadCallers(dir: string = SCRIPTS, out: string[] = []): string[] {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) { directLoadCallers(full, out); continue; }
        if (!entry.name.endsWith('.ts')) continue;
        const rel = path.relative(SCRIPTS, full).replace(/\\/g, '/');
        if (rel === 'ui/core/GeneralArt.ts' || rel === 'ui/components/GeneralArtView.ts') continue;
        if (DIRECT_LOAD.test(fs.readFileSync(full, 'utf8'))) out.push(rel);
    }
    return out;
}

const DIRECT_LOAD = /GeneralArt\s*(\.\s*load\b|\[)|\bGeneralArtSlot\b|\bGeneralArt\s+as\b/;

function manifestTool(): {
    scanGeneralArt(resDir?: string, config?: Record<string, string[]>): { kinds: Record<string, string[]>; duplicates: Array<{ kind: string; stem: string }> };
    renderManifest(kinds: Record<string, string[]>): string;
    OUT: string;
} {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('../tools_node/build-general-art-manifest.js');
}

/** 換掉 ResourceManager 的載入（資料檔仍讀真的），跑完一定還原。 */
async function withFakeResource(
    existing: Set<string>,
    manifest: () => unknown,
    run: (loaded: string[], released: string[]) => Promise<void>,
): Promise<void> {
    const resource = services().resource as any;
    const original = { json: resource.loadJson, frame: resource.loadSpriteFrame, release: resource.releaseAsset };
    const loaded: string[] = [];
    const released: string[] = [];
    resource.loadJson = async (p: string) => (p === 'data/general-art-manifest'
        ? manifest()
        : JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources', `${p}.json`), 'utf8')));
    resource.loadSpriteFrame = async (p: string) => {
        loaded.push(p);
        if (!existing.has(p)) throw new Error(`missing ${p}`);
        return { path: p };
    };
    resource.releaseAsset = (p: string) => { released.push(p); };
    GeneralArt.resetForTest();
    try {
        await run(loaded, released);
    } finally {
        resource.loadJson = original.json;
        resource.loadSpriteFrame = original.frame;
        resource.releaseAsset = original.release;
        GeneralArt.resetForTest();
    }
}

const SILHOUETTES = ['sprites/ui_avatars/unknown_avatar_m', 'sprites/ui_avatars/unknown_avatar_f'];
const REAL_BUST = 'sprites/generals/bust/cao_cao_bust';
const REAL_FULL = 'sprites/generals/cao_cao_portrait';

export function createGeneralArtSuite(): TestSuite {
    const suite = new TestSuite('GeneralArt');

    suite.test('讀取器以外的 sprites/generals 路徑：待搬名單只能減不能增', () => {
        const baseline = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools_node/general-art-migration-baseline.json'), 'utf8')).files as Record<string, number>;
        const grown = Object.entries(pathMentions()).filter(([file, n]) => n > (baseline[file] ?? 0))
            .map(([file, n]) => `${file} ${baseline[file] ?? 0}→${n}`);
        assert.equals('', grown.join('、'), `請改用 GeneralArt.load／GeneralArtView：${grown.join('、')}`);
    });

    suite.test('呼叫 GeneralArt.load 的檔都在名單內（畫面顯示走 GeneralArtView）', () => {
        const allowed = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools_node/general-art-load-allowlist.json'), 'utf8')).files as string[];
        const extra = directLoadCallers().filter((file) => !allowed.includes(file));
        assert.equals('', extra.join('、'), `畫面顯示請掛 GeneralArtView；特殊演出才加進 general-art-load-allowlist.json：${extra.join('、')}`);
        assert.isTrue(DIRECT_LOAD.test('await GeneralArt.load(id, kind)'), '偵測式抓得到直接呼叫');
        assert.isFalse(DIRECT_LOAD.test('view.addComponent(GeneralArtView)'), '用元件不算');
    });

    suite.test('圖資料夾沒有同一武將同一種兩個檔，清單與資料夾一致', () => {
        const tool = manifestTool();
        const scan = tool.scanGeneralArt();
        assert.equals('', scan.duplicates.map((d) => `${d.kind}:${d.stem}`).join(','));
        assert.isTrue(scan.kinds.full.length > 100, '掃得到立繪');
        assert.equals(tool.renderManifest(scan.kinds), fs.readFileSync(tool.OUT, 'utf8').replace(/\r\n/g, '\n'),
            '清單過期：node tools_node/build-general-art-manifest.js');
    });

    suite.test('掃描抓得到重複檔，通用替身不算武將', () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'general-art-'));
        try {
            fs.mkdirSync(path.join(dir, 'bust'));
            for (const f of ['a_b_bust.png', 'a_b_bust.jpg', 'generic_bust.png']) fs.writeFileSync(path.join(dir, 'bust', f), '');
            const scan = manifestTool().scanGeneralArt(dir, { bust: ['bust/{file}_bust'] });
            assert.equals('a_b', scan.kinds.bust.join(','));
            assert.equals('bust:a_b', scan.duplicates.map((d) => `${d.kind}:${d.stem}`).join(','));
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    });

    suite.test('沒圖回暫代像且有名字；清單補上圖後同一呼叫改回正式圖', async () => {
        let kinds: Record<string, string[]> = { bust: [] };
        const files = new Set([...SILHOUETTES]);
        await withFakeResource(files, () => ({ kinds }), async (loaded) => {
            const before = await GeneralArt.load('cao-cao', 'bust');
            assert.isTrue(before.isPlaceholder);
            assert.equals('sprites/ui_avatars/unknown_avatar_m', before.path);
            assert.isFalse(loaded.includes(REAL_BUST), '清單沒有就不去試');
            assert.equals('曹操', await GeneralArt.rawName('cao-cao'));

            kinds = { bust: ['cao_cao'] };
            files.add(REAL_BUST);
            GeneralArt.resetForTest();
            const after = await GeneralArt.load('cao-cao', 'bust');
            assert.isFalse(after.isPlaceholder);
            assert.equals(REAL_BUST, after.path);
        });
    });

    suite.test('沒半身時預設不借全身；fallbackToFull 才改用全身', async () => {
        await withFakeResource(new Set([...SILHOUETTES, REAL_FULL]), () => ({ kinds: { full: ['cao_cao'] } }), async () => {
            assert.isTrue((await GeneralArt.load('cao-cao', 'bust')).isPlaceholder);
            const fallback = await GeneralArt.load('cao-cao', 'bust', { fallbackToFull: true });
            assert.isFalse(fallback.isPlaceholder);
            assert.equals('full', fallback.sourceKind);
        });
    });

    suite.test('清單讀不到時直接試路徑', async () => {
        await withFakeResource(new Set([REAL_BUST]), () => null, async () => {
            assert.equals(REAL_BUST, (await GeneralArt.load('cao-cao', 'bust')).path);
        });
    });

    suite.test('半身框：半身圖 → 全身裁切 → 頭像 → 剪影，沒用到的圖歸還', async () => {
        const avatar = 'sprites/generals/avatars/cao_cao_avatar';
        const run = async (kinds: Record<string, string[]>, expect: (r: GeneralArtResult, released: string[]) => void) => {
            await withFakeResource(new Set([...SILHOUETTES, REAL_BUST, REAL_FULL, avatar]), () => ({ kinds }), async (_l, released) => {
                expect(await loadViewArt(GeneralArt, 'cao-cao', 'bust'), released);
            });
        };
        await run({ bust: ['cao_cao'], full: ['cao_cao'] }, (r) => assert.equals('bust', r.sourceKind, '有半身者不裁'));
        await run({ full: ['cao_cao'], avatar: ['cao_cao'] }, (r) => assert.equals('full', r.sourceKind));
        await run({ avatar: ['cao_cao'] }, (r, released) => {
            assert.equals('avatar', r.sourceKind);
            assert.equals(SILHOUETTES[0], released.join(','));
        });
        await run({}, (r, released) => {
            assert.isTrue(r.isPlaceholder);
            assert.equals(1, released.length, '多借的一張剪影要還');
        });
    });

    suite.test('全身裁半身：不同高度的立繪眼睛對在同一位置，臉在框內', () => {
        const hint = { eyeY: 0.12, cx: 0.45, headTop: 0.02 };
        for (const [w, h] of [[512, 768], [1024, 1536], [971, 1620]]) {
            const p = placeBustFromFull(w, h, 240, 320, hint);
            const eyeFromTop = 320 / 2 - (p.y + p.height / 2 - 0.12 * p.height);
            assert.isTrue(Math.abs(eyeFromTop - 0.3 * 320) < 0.01, `眼高 ${eyeFromTop}`);
            assert.isTrue(Math.abs(p.x + (0.45 - 0.5) * p.width) < 0.01, '臉置中');
            assert.isTrue(Math.abs(p.width / p.height - w / h) < 1e-9, '不變形');
        }
    });

    suite.test('全身裁半身：頭冠不被切、瘦框仍放得下臉、沒資料用預設', () => {
        const topOf = (p: { y: number; height: number }) => 320 / 2 - (p.y + p.height / 2);
        const crown = placeBustFromFull(1024, 1536, 240, 320, { eyeY: 0.2, headTop: 0.05 });
        assert.isTrue(topOf(crown) + 0.05 * crown.height >= 0, '頭冠在框內');
        const slim = placeBustFromFull(1024, 1536, 60, 320);
        assert.isTrue(60 / slim.height >= 0.18 - 1e-9, '露出寬度夠');
        const plain = placeBustFromFull(1024, 1536, 240, 320);
        assert.equals(0, plain.x);
        assert.isTrue(topOf(plain) >= 0 && topOf(plain) <= 320 * 0.06, '預設留一點頭頂空間，不切頭也不大片留白');
    });

    suite.test('對準資料：臉部標記換成原圖比例，人工校正蓋過量測', async () => {
        await withFakeResource(new Set(), () => null, async () => {
            const cao = await bustHintOf('cao-xian');
            assert.equals(0.15, cao.eyeY);
            assert.isTrue(cao.headCx !== undefined, '量測值保留');
            assert.equals(0, Object.keys(await bustHintOf('no-such')).length);
        });
    });

    suite.test('快速切換 A→B：A 較晚回來也只留 B，過期與換掉的圖都歸還', async () => {
        const pending: Record<string, (r: GeneralArtResult) => void> = {};
        const released: string[] = [];
        const slot = new GeneralArtSlot({
            load: (id: string) => new Promise<GeneralArtResult>((resolve) => { pending[id] = resolve; }),
            release: (r) => { if (r?.path) released.push(r.path); },
        });
        const result = (p: string): GeneralArtResult => ({ frame: null, isPlaceholder: false, path: p });
        const a = slot.request('a', 'bust');
        const b = slot.request('b', 'bust');
        pending.b(result('B'));
        pending.a(result('A'));
        assert.isTrue((await a) === null);
        assert.equals('B', (await b)?.path);
        assert.equals('A', released.join(','));
        slot.clear();
        assert.equals('A,B', released.join(','));
    });

    return suite;
}
