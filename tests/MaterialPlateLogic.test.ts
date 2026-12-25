/**
 * MaterialPlateLogic.test.ts - material scope, sprite layout and the baked porcelain regions.
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    layoutMaterialSprite, MaterialKind, MaterialScopeNode, MaterialTable, resolveMaterialScope, setMaterialScope,
} from '../assets/scripts/ui/core/MaterialPlateLogic';

const KINDS: readonly MaterialKind[] = ['main', 'sub', 'square', 'capsule', 'plate'];

function materials(): MaterialTable {
    const file = path.join(__dirname, '../assets/resources/ui-spec/skins/premium-kit-default.json');
    return JSON.parse(fs.readFileSync(file, 'utf-8')).kit.materials;
}

export function createMaterialPlateLogicSuite(): TestSuite {
    const suite = new TestSuite('MaterialPlateLogic');

    suite.test('the nearest screen scope decides the material', () => {
        const root: MaterialScopeNode = { parent: null };
        const page: MaterialScopeNode = { parent: root };
        const button: MaterialScopeNode = { parent: page };
        assert.equals(null, resolveMaterialScope(button));
        setMaterialScope(root, 'porcelain');
        assert.equals('porcelain', resolveMaterialScope(button));
        setMaterialScope(page, 'titan');
        assert.equals('titan', resolveMaterialScope(button));
    });

    suite.test('every material covers every kind', () => {
        const table = materials();
        for (const [id, spec] of Object.entries(table)) {
            for (const kind of KINDS) {
                assert.isTrue(!!spec.inks[kind], `${id} ${kind} ink`);
                assert.isTrue(!!(spec.regions?.[kind] ?? spec.slots?.[kind]), `${id} ${kind} art`);
            }
        }
    });

    suite.test('atlas regions stay inside the 1024x512 atlas and do not overlap', () => {
        const rects = Object.values(materials().porcelain.regions ?? {}).flatMap((region) => Object.values(region.states));
        assert.lengthEquals(15, rects);
        rects.forEach(([x, y, w, h], i) => {
            assert.isTrue(x >= 0 && y >= 0 && x + w <= 1024 && y + h <= 512, `rect ${i} inside`);
            for (const [ox, oy, ow, oh] of rects.slice(i + 1)) {
                assert.isTrue(x + w <= ox || ox + ow <= x || y + h <= oy || oy + oh <= y, `rect ${i} overlaps`);
            }
        });
    });

    suite.test('the visual content matches the plate, shadow margin outside it', () => {
        const region = materials().porcelain.regions!.main;
        const [left, top, right, bottom] = region.pad;
        for (const [width, height] of [[470, 120], [198, 116], [60, 116]]) {
            const layout = layoutMaterialSprite(region, width, height);
            assert.inRange((layout.width - left - right) * layout.scale, width - 0.01, width + 0.01);
            assert.inRange((layout.height - top - bottom) * layout.scale, height - 0.01, height + 0.01);
            assert.isTrue(layout.width - left - right >= region.border[0] + region.border[1] - left - right - 0.01, 'caps fit');
            assert.isTrue(layout.y < 0, 'bigger shadow margin below');
        }
    });

    return suite;
}
