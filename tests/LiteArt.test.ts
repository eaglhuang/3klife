/** 標題／載入畫面縮小版立繪：路徑規則、退回原圖、產圖腳本 */
import { assert, TestSuite } from './TestRunner';
import { liteArtPath, loadLiteArt, portraitPathOf } from '../assets/scripts/core/systems/GeneralArtPaths';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const { PNG } = require('pngjs');
const lite = require('../tools_node/build-lite-art.js');

/** 雜訊圖：壓不小，用來逼腳本走降色與縮寬 */
function noisy(width: number, height: number): Buffer {
    const png = new PNG({ width, height });
    let seed = 7;
    for (let i = 0; i < png.data.length; i++) { seed = (seed * 48271) % 2147483647; png.data[i] = i % 4 === 3 ? 255 : seed & 255; }
    return PNG.sync.write(png);
}

export function createLiteArtSuite(): TestSuite {
    const suite = new TestSuite('LiteArt（標題與載入畫面縮小版圖）');

    suite.test('只有立繪路徑有縮小版', () => {
        assert.equals(`${portraitPathOf('liu-bei').replace('/liu_bei_portrait', '')}/lite/liu_bei_portrait_lite`, liteArtPath(portraitPathOf('liu-bei')));
        assert.equals(null, liteArtPath('sprites/ui_bg/lobby_hall_autumn_bg'));
    });

    suite.test('縮小版在就用它；不在就不去讀', async () => {
        const asked: string[] = [];
        const load = async (p: string) => { asked.push(p); return 'frame'; };
        assert.equals('frame', await loadLiteArt('a/x_portrait', () => true, load));
        assert.equals(null, await loadLiteArt('a/y_portrait', () => false, load));
        assert.equals('a/lite/x_portrait_lite', asked.join());
    });

    suite.test('讀縮小版丟例外回 null，呼叫端才能讀原圖', async () => {
        assert.equals(null, await loadLiteArt('a/x_portrait', () => true, async () => { throw new Error('壞檔'); }));
    });

    suite.test('標題兩張立繪有標 preferLite，原圖路徑不動', () => {
        const skin = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets/resources/ui-spec/skins/title-screen.skin.json'), 'utf8'));
        const slots = Object.values(skin.slots ?? skin) as { path?: string; preferLite?: boolean }[];
        const portraits = slots.filter((s) => s.path?.endsWith('_portrait'));
        assert.equals(2, portraits.length);
        assert.isTrue(portraits.every((s) => s.preferLite === true));
    });

    suite.test('縮圖：透明像素的顏色不會混進邊緣', () => {
        const src = new PNG({ width: 2, height: 1 });
        src.data.set([255, 0, 0, 0, 0, 0, 200, 255]);
        const out = lite.resize(src, 1);
        assert.equals('0,0,200,128', Array.from(out.data.slice(0, 4)).join());
    });

    suite.test('腳本：超過上限才做、結果在上限內、重跑不改檔也不換 uuid、原圖不動', () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lite-art-'));
        try {
            const big = noisy(600, 900);
            fs.writeFileSync(path.join(dir, 'big_portrait.png'), big);
            fs.writeFileSync(path.join(dir, 'tiny_portrait.png'), noisy(8, 8));
            const quiet = (): void => undefined;
            const first = lite.run(['--src', dir, '--max-kb', '700'], quiet);
            assert.equals(1, first.made);
            assert.equals(1, first.skipped);
            const out = path.join(dir, 'lite', 'big_portrait_lite.png');
            assert.isTrue(fs.statSync(out).size <= 700 * 1024, `${fs.statSync(out).size}`);
            const meta = fs.readFileSync(`${out}.meta`, 'utf8');
            assert.equals('sprite-frame', JSON.parse(meta).userData.type);
            const second = lite.run(['--src', dir, '--max-kb', '700'], quiet);
            assert.equals(0, second.made);
            assert.equals(1, second.same);
            assert.equals(meta, fs.readFileSync(`${out}.meta`, 'utf8'));
            assert.isTrue(fs.readFileSync(path.join(dir, 'big_portrait.png')).equals(big));
            assert.equals(false, fs.existsSync(path.join(dir, 'lite', 'tiny_portrait_lite.png')));
            // 怎麼壓都超過上限時要列出來，不能當成功
            assert.equals('big_portrait_lite.png', lite.run(['--src', dir, '--max-kb', '50', '--dry-run'], quiet).over.join());
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    });

    return suite;
}
