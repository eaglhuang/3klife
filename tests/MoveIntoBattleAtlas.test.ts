/** move-into-battle-atlas.js：搬圖重寫 meta 自我指向、--check 抓壞指向。全部在暫存資料夾做。 */
import { TestSuite, assert } from './TestRunner';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const os = require('os') as typeof import('os');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const cp = require('child_process') as typeof import('child_process');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const tool = require(path.resolve(__dirname, '../tools_node/move-into-battle-atlas.js')) as {
    moveIntoAtlas: (files: string[], opts: { repoRoot?: string; to?: string; dryRun?: boolean }) => { errors: string[]; lines: string[] };
    checkAtlas: (dir: string) => string[];
};

const SUB_TEX = '6c48a';
const SUB_SF = 'f9941';

function pngBytes(w: number, h: number): Buffer {
    const b = Buffer.alloc(33);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
    b.writeUInt32BE(13, 8);
    b.write('IHDR', 12, 'ascii');
    b.writeUInt32BE(w, 16);
    b.writeUInt32BE(h, 20);
    return b;
}

/** 與現有 battle-atlas 同格式的 meta；redirectFrom 指定 redirect 與 subMeta 指向的 uuid（壞指向時用別張圖的 uuid）。 */
function makeMeta(uuid: string, pointTo: string, w: number, h: number): Record<string, any> {
    const sub = (id: string, importer: string, target: string, extra: Record<string, unknown>) => ({
        importer, uuid: `${uuid}@${id}`, displayName: 'x', id, name: importer === 'texture' ? 'texture' : 'spriteFrame',
        userData: { isUuid: true, imageUuidOrDatabaseUri: target, ...extra }, ver: '1.0.12', imported: true, files: ['.json'], subMetas: {},
    });
    return {
        ver: '1.0.27', importer: 'image', imported: true, uuid, files: ['.json', '.png'],
        subMetas: {
            [SUB_TEX]: sub(SUB_TEX, 'texture', pointTo, { wrapModeS: 'clamp-to-edge', visible: false }),
            [SUB_SF]: sub(SUB_SF, 'sprite-frame', `${pointTo}@${SUB_TEX}`, { width: w, height: h, rawWidth: w, rawHeight: h, trimType: 'none' }),
        },
        userData: { type: 'sprite-frame', hasAlpha: true, redirect: `${pointTo}@${SUB_SF}` },
    };
}

function writeMeta(file: string, meta: unknown): void {
    fs.writeFileSync(file, JSON.stringify(meta, null, 2) + '\n', 'utf8');
}

function readJson(file: string): any {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function withTempDirs(run: (root: string, src: string, dst: string) => void): void {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mib-test-'));
    try {
        const src = path.join(root, 'incoming');
        const dst = path.join(root, 'dest');
        fs.mkdirSync(src);
        fs.mkdirSync(dst);
        run(root, src, dst);
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
}

export function createMoveIntoBattleAtlasSuite(): TestSuite {
    const suite = new TestSuite('MoveIntoBattleAtlas (搬圖重寫 meta 指向)');

    suite.test('有 meta 的圖搬走後，redirect 與 subMeta 指向自己，uuid 保留', () => {
        withTempDirs((root, src, dst) => {
            const uuid = '11111111-2222-4333-8444-555555555555';
            fs.writeFileSync(path.join(src, 'a.png'), pngBytes(80, 80));
            writeMeta(path.join(src, 'a.png.meta'), makeMeta(uuid, '99999999-9999-4999-8999-999999999999', 80, 80));
            const r = tool.moveIntoAtlas([path.join(src, 'a.png')], { repoRoot: root, to: 'dest' });
            assert.equals('', r.errors.join(';'));
            assert.isTrue(!fs.existsSync(path.join(src, 'a.png')), '來源 png 應已搬走');
            const m = readJson(path.join(dst, 'a.png.meta'));
            assert.equals(uuid, m.uuid);
            assert.equals(`${uuid}@${SUB_SF}`, m.userData.redirect);
            assert.equals(uuid, m.subMetas[SUB_TEX].userData.imageUuidOrDatabaseUri);
            assert.equals(`${uuid}@${SUB_TEX}`, m.subMetas[SUB_SF].userData.imageUuidOrDatabaseUri);
            assert.equals('', tool.checkAtlas(dst).join(';'));
        });
    });

    suite.test('沒有 meta 的新圖：依範本產生新 uuid、正確尺寸，且自我指向正確', () => {
        withTempDirs((root, src, dst) => {
            // 目的地先有一張範本圖
            fs.writeFileSync(path.join(dst, 'tpl.png'), pngBytes(10, 10));
            writeMeta(path.join(dst, 'tpl.png.meta'), makeMeta('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 10, 10));
            fs.writeFileSync(path.join(src, 'new.png'), pngBytes(64, 32));
            const r = tool.moveIntoAtlas([path.join(src, 'new.png')], { repoRoot: root, to: 'dest' });
            assert.equals('', r.errors.join(';'));
            const m = readJson(path.join(dst, 'new.png.meta'));
            assert.isTrue(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(m.uuid), '應為 uuid4');
            assert.isTrue(m.uuid !== 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'uuid 不可沿用範本');
            assert.equals(64, m.subMetas[SUB_SF].userData.width);
            assert.equals(32, m.subMetas[SUB_SF].userData.height);
            assert.equals(`${m.uuid}@${SUB_SF}`, m.userData.redirect);
            assert.equals(m.uuid, m.subMetas[SUB_SF].userData.imageUuidOrDatabaseUri.split('@')[0]);
            assert.equals('', tool.checkAtlas(dst).join(';'));
        });
    });

    suite.test('目的地同名就報錯，不覆蓋、來源不動', () => {
        withTempDirs((root, src, dst) => {
            fs.writeFileSync(path.join(src, 'dup.png'), pngBytes(8, 8));
            fs.writeFileSync(path.join(dst, 'dup.png'), pngBytes(4, 4));
            const before = fs.readFileSync(path.join(dst, 'dup.png'));
            const r = tool.moveIntoAtlas([path.join(src, 'dup.png')], { repoRoot: root, to: 'dest' });
            assert.isTrue(r.errors.length > 0, '應回報錯誤');
            assert.isTrue(fs.existsSync(path.join(src, 'dup.png')), '來源應仍在');
            assert.isTrue(before.equals(fs.readFileSync(path.join(dst, 'dup.png'))), '目的地不可被覆蓋');
        });
    });

    suite.test('--dry-run 不動任何檔案', () => {
        withTempDirs((root, src, dst) => {
            fs.writeFileSync(path.join(src, 'd.png'), pngBytes(8, 8));
            fs.writeFileSync(path.join(dst, 'tpl.png'), pngBytes(10, 10));
            writeMeta(path.join(dst, 'tpl.png.meta'), makeMeta('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 10, 10));
            const r = tool.moveIntoAtlas([path.join(src, 'd.png')], { repoRoot: root, to: 'dest', dryRun: true });
            assert.equals('', r.errors.join(';'));
            assert.isTrue(fs.existsSync(path.join(src, 'd.png')), '來源應仍在');
            assert.isTrue(!fs.existsSync(path.join(dst, 'd.png')), '目的地不應產生檔案');
        });
    });

    suite.test('壞指向會被 --check 抓到（redirect 與 spriteFrame）', () => {
        withTempDirs((_root, _src, dst) => {
            fs.writeFileSync(path.join(dst, 'bad.png'), pngBytes(8, 8));
            writeMeta(path.join(dst, 'bad.png.meta'), makeMeta('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 8, 8));
            const problems = tool.checkAtlas(dst).join('\n');
            assert.contains(problems, 'redirect 指向 cccccccc');
            assert.contains(problems, 'imageUuidOrDatabaseUri 指向 cccccccc');
        });
    });

    suite.test('--check 抓到 uuid 重複與 png 缺 meta', () => {
        withTempDirs((_root, _src, dst) => {
            const same = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
            fs.writeFileSync(path.join(dst, 'p1.png'), pngBytes(8, 8));
            fs.writeFileSync(path.join(dst, 'p2.png'), pngBytes(8, 8));
            writeMeta(path.join(dst, 'p1.png.meta'), makeMeta(same, same, 8, 8));
            writeMeta(path.join(dst, 'p2.png.meta'), makeMeta(same, same, 8, 8));
            fs.writeFileSync(path.join(dst, 'lonely.png'), pngBytes(8, 8));
            const problems = tool.checkAtlas(dst).join('\n');
            assert.contains(problems, 'uuid 重複');
            assert.contains(problems, '缺 meta：lonely.png');
        });
    });

    suite.test('git 追蹤的圖走 git mv，meta 一起搬', () => {
        withTempDirs((root, src, dst) => {
            const g = (args: string[]) => cp.spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' });
            if (g(['init', '-q']).status !== 0) throw new Error('git init 失敗');
            const uuid = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
            fs.writeFileSync(path.join(src, 'g.png'), pngBytes(8, 8));
            writeMeta(path.join(src, 'g.png.meta'), makeMeta(uuid, 'ffffffff-ffff-4fff-8fff-ffffffffffff', 8, 8));
            g(['add', '--', 'incoming/g.png', 'incoming/g.png.meta']);
            const r = tool.moveIntoAtlas([path.join(src, 'g.png')], { repoRoot: root, to: 'dest' });
            assert.equals('', r.errors.join(';'));
            const ls = g(['ls-files', '--', 'dest']).stdout;
            assert.contains(ls, 'dest/g.png');
            assert.contains(ls, 'dest/g.png.meta');
            assert.equals(uuid, readJson(path.join(dst, 'g.png.meta')).uuid);
            assert.equals('', tool.checkAtlas(dst).join(';'));
        });
    });

    return suite;
}
