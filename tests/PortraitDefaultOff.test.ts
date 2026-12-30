/**
 * PortraitDefaultOff.test.ts — 直式尚未對玩家開放：不帶網址旗標時，行為必須與橫屏線上版相同
 *
 * 1) 所有 screen 在橫屏下一律選 layout（不會被 layoutPortrait 影響）
 * 2) 每個 layoutPortrait 指到的檔案存在
 * 3) 正式程式裡只有 installOrientationDebugHook（需 ?orient=）與開發面板會啟用方向管理器
 * 4) installOrientationDebugHook 沒帶合法參數時，在啟用管理器之前就 return
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { pickLayoutId } from '../assets/scripts/ui/core/OrientationRegions';

const ROOT = path.join(__dirname, '..');
const SCREENS = path.join(ROOT, 'assets/resources/ui-spec/screens');
const LAYOUTS = path.join(ROOT, 'assets/resources/ui-spec/layouts');

function walkTs(dir: string, out: string[]): void {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walkTs(p, out);
        else if (e.name.endsWith('.ts')) out.push(p);
    }
}

export function createPortraitDefaultOffSuite(): TestSuite {
    const suite = new TestSuite('PortraitDefaultOff (直式未開放：預設行為不變)');

    suite.test('橫屏下所有畫面都選 layout；layoutPortrait 指向的檔案存在', () => {
        let withVariant = 0;
        for (const f of fs.readdirSync(SCREENS).filter((n) => n.endsWith('.json'))) {
            const screen = JSON.parse(fs.readFileSync(path.join(SCREENS, f), 'utf8')) as { layout: string; layoutPortrait?: string };
            assert.equals(screen.layout, pickLayoutId(screen, 'landscape'), `${f} 橫屏必須用 layout`);
            if (screen.layoutPortrait) {
                withVariant++;
                assert.isTrue(fs.existsSync(path.join(LAYOUTS, `${screen.layoutPortrait}.json`)), `${f} 的 ${screen.layoutPortrait} 不存在`);
            }
        }
        assert.isTrue(withVariant > 0);
    });

    suite.test('正式程式只有除錯鉤子與開發面板會啟用方向管理器', () => {
        const files: string[] = [];
        walkTs(path.join(ROOT, 'assets/scripts'), files);
        const users = files
            .filter((f) => /\bgetOrientationManager\s*\(/.test(fs.readFileSync(f, 'utf8')))
            .map((f) => path.relative(ROOT, f).replace(/\\/g, '/'))
            .sort();
        assert.equals(JSON.stringify(['assets/scripts/ui/core/OrientationManager.ts', 'assets/scripts/ui/dev/OrientationDemoPanel.ts']), JSON.stringify(users));
    });

    suite.test('除錯鉤子在沒有 ?orient= 時於啟用管理器前就返回', () => {
        const src = fs.readFileSync(path.join(ROOT, 'assets/scripts/ui/core/OrientationManager.ts'), 'utf8');
        const body = src.slice(src.indexOf('export function installOrientationDebugHook'));
        const guard = body.indexOf("if (initial !== 'portrait' && initial !== 'landscape') return;");
        const enable = body.indexOf('getOrientationManager()');
        assert.isTrue(guard > 0 && enable > guard, '守門條件必須在 getOrientationManager() 之前');
    });

    return suite;
}
