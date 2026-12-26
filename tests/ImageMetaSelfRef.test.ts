/** 圖的 .meta：spriteFrame 與 redirect 要指回自己，指到別張圖會整張顯示錯（六張場景圖曾顯示成鐵匠鋪） */
import { TestSuite, assert } from './TestRunner';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

export function createImageMetaSelfRefSuite(): TestSuite {
    const suite = new TestSuite('ImageMetaSelfRef (圖的 meta 指回自己)');

    suite.test('assets 底下每張圖的 spriteFrame 貼圖與 redirect 都是自己的 uuid', () => {
        const bad: string[] = [];
        const visit = (dir: string): void => {
            for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
                const full = path.join(dir, entry.name);
                if (entry.isDirectory()) visit(full);
                else if (/\.(png|jpe?g|webp)\.meta$/i.test(entry.name)) {
                    const meta = JSON.parse(fs.readFileSync(full, 'utf8'));
                    const targets = [meta.userData?.redirect, ...Object.values(meta.subMetas ?? {}).map((s: any) => s.userData?.imageUuidOrDatabaseUri)];
                    if (targets.some((t) => typeof t === 'string' && t.split('@')[0] !== meta.uuid)) bad.push(path.basename(full));
                }
            }
        };
        visit(path.resolve(__dirname, '../assets'));
        assert.equals('', bad.join(', '));
    });

    return suite;
}
