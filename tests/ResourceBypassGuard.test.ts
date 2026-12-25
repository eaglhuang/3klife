/**
 * ResourceBypassGuard.test.ts — 繞過資源管理器的守門（只擋新增）與「誰還自己載這個資源」工具。
 */
import { assert, TestSuite } from './TestRunner';

interface Change { file: string; id: string; was: number; now: number }
interface Guard {
    scanSource(source: string): Record<string, number>;
    scanProject(): Record<string, Record<string, number>>;
    compare(current: Record<string, Record<string, number>>, base: Record<string, Record<string, number>>): { added: Change[]; reduced: Change[] };
}
interface Finder {
    findUsers(sources: Map<string, string>, target: string): { direct: string[]; oldApi: string[]; mention: string[] };
}

export function createResourceBypassGuardSuite(): TestSuite {
    const suite = new TestSuite('資源管理器守門（只擋新增）');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const guard = require('../tools_node/check-resource-bypass') as Guard;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const finder = require('../tools_node/find-resource-users') as Finder;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const baseline = require('../tools_node/resource-bypass-baseline.json') as { perFile: Record<string, Record<string, number>> };

    suite.test('各種繞過寫法都抓得到', () => {
        const found = guard.scanSource([
            'resources.load<JsonAsset>(p, JsonAsset, cb); resources.loadDir(d, cb);',
            "assetManager.loadBundle('a', cb); bundle.load(p, cb); assetManager.loadRemote(u, cb);",
            'a.addRef(); a?.decRef(); assetManager.releaseAsset(a); const q = new NodePool();',
        ].join('\n'));
        assert.equals('{"L1":2,"L2":3,"R1":1,"R2":1,"R3":1,"N1":1}', JSON.stringify(found));
    });

    suite.test('註解、字串、新接口不算', () => {
        const found = guard.scanSource([
            '// resources.load(p, cb); a.addRef()',
            "const s = 'new NodePool';",
            "scope.load(p, 'sprite'); scope.loadDir(d, 'audio'); services().resource.loadJson(p);",
        ].join('\n'));
        assert.equals('{}', JSON.stringify(found));
    });

    suite.test('新檔與增加算新增，減少不算', () => {
        const { added, reduced } = guard.compare({ a: { L1: 2 }, b: { R1: 1 } }, { a: { L1: 1, R2: 3 } });
        assert.equals('a L1,b R1', added.map((x) => `${x.file} ${x.id}`).join());
        assert.equals('a R2', reduced.map((x) => `${x.file} ${x.id}`).join());
    });

    suite.test('目前專案沒有新增繞過點', () => {
        const added = guard.compare(guard.scanProject(), baseline.perFile).added;
        assert.equals('', added.map((x) => `${x.file} ${x.id} ${x.was}->${x.now}`).join('、'));
    });

    suite.test('工具：直接載、樣板、跨檔常數、舊接口分得出來', () => {
        const sources = new Map<string, string>([
            ['literal.ts', "resources.load('ui/map/bg/spriteFrame', SpriteFrame, cb);"],
            ['template.ts', "const DIR = 'ui/map';\nresources.load(`${DIR}/${name}`, ImageAsset, cb);"],
            ['keys.ts', "export const BG_KEY = 'ui/map/bg';"],
            ['user.ts', "import { BG_KEY } from './keys';\nresources.load(BG_KEY, cb);"],
            ['old.ts', "services().resource.loadSpriteFrame('ui/map/bg');"],
            ['other.ts', "resources.load('ui/map2/bg', cb);"],
            ['comment.ts', "// resources.load('ui/map/bg')"],
        ]);
        const found = finder.findUsers(sources, 'assets/resources/ui/map/bg.png');
        assert.equals('literal.ts,template.ts,user.ts', found.direct.join());
        assert.equals('old.ts', found.oldApi.join());
        assert.equals('keys.ts', found.mention.join());
    });

    return suite;
}
