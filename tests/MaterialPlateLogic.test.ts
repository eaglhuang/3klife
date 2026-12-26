/**
 * MaterialPlateLogic.test.ts - material scope, sprite layout and the baked porcelain regions.
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    layoutMaterialSprite, materialForScreenHost, MaterialKind, MaterialScopeNode, MaterialTable, MaterialTreeNode,
    resolveMaterialScope, setMaterialScope, topScreenMaterial, battleButtonArt, battleButtonLook, DANGER_TINT, detailWindowLayout, DETAIL_WINDOW, materialRim
} from '../assets/scripts/ui/core/MaterialPlateLogic';

const KINDS: readonly MaterialKind[] = ['main', 'sub', 'square', 'capsule', 'plate', 'panel'];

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

    suite.test('toasts follow the screen on top, scoped screens first', () => {
        const canvas: MaterialTreeNode = { parent: null, active: true, children: [] };
        const make = (material: string | null, active = true): MaterialTreeNode => {
            const node: MaterialTreeNode = { parent: canvas, active, children: [] };
            if (material) setMaterialScope(node, material);
            return node;
        };
        setMaterialScope(canvas, 'porcelain');
        const toast = make(null);
        const gacha = make(materialForScreenHost('GachaHost'), false);
        (canvas.children as MaterialTreeNode[]).push(make(materialForScreenHost('LobbyHallHost')), gacha, toast);
        assert.equals('porcelain', topScreenMaterial(canvas, toast));
        gacha.active = true;
        assert.equals('titan', topScreenMaterial(canvas, toast));
        assert.equals('porcelain', materialForScreenHost('AcademySessionHost'));
    });

    suite.test('nine-slice panels keep their corner size', () => {
        const region = materials().porcelain.regions!.panel!;
        const [left, top, right, bottom] = region.pad;
        const layout = layoutMaterialSprite(region, 560, 640, 1.3);
        assert.equals(1.3, layout.scale);
        assert.inRange((layout.width - left - right) * layout.scale, 559.9, 560.1);
        assert.inRange((layout.height - top - bottom) * layout.scale, 639.9, 640.1);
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
        const rects = Object.values(materials().porcelain.regions ?? {}).filter((region) => !region!.atlas)
            .flatMap((region) => Object.values(region!.states));
        assert.lengthEquals(15, rects);
        rects.forEach(([x, y, w, h], i) => {
            assert.isTrue(x >= 0 && y >= 0 && x + w <= 1024 && y + h <= 512, `rect ${i} inside`);
            for (const [ox, oy, ow, oh] of rects.slice(i + 1)) {
                assert.isTrue(x + w <= ox || ox + ow <= x || y + h <= oy || oy + oh <= y, `rect ${i} overlaps`);
            }
        });
    });

    suite.test('the visual content matches the plate, shadow margin outside it', () => {
        const region = materials().porcelain.regions!.main!;
        const [left, top, right, bottom] = region.pad;
        for (const [width, height] of [[470, 120], [198, 116], [60, 116]]) {
            const layout = layoutMaterialSprite(region, width, height);
            assert.inRange((layout.width - left - right) * layout.scale, width - 0.01, width + 0.01);
            assert.inRange((layout.height - top - bottom) * layout.scale, height - 0.01, height + 0.01);
            assert.isTrue(layout.width - left - right >= region.border[0] + region.border[1] - left - right - 0.01, 'caps fit');
            assert.isTrue(layout.y < 0, 'bigger shadow margin below');
        }
    });

    suite.test('battle buttons: gold for main actions, sapphire for the rest, red stays drawn', () => {
        assert.equals('main', battleButtonArt('gold', null, false));
        assert.equals('main', battleButtonArt('jade', null, false));
        assert.equals('sub', battleButtonArt('secondary', null, false));
        assert.equals('sub', battleButtonArt('secondary', 'glass', false));
        assert.equals('main', battleButtonArt('secondary', 'glass', true));
        assert.equals('main', battleButtonArt('secondary', 'primary', false));
        assert.isTrue(battleButtonArt('danger', null, false) === null);
        assert.isTrue(battleButtonArt('crimson', null, false) === null);
    });

    suite.test('only light words on a main plate get a dark rim', () => {
        const light = { color: '#FFFAF0', shadow: '#0F4256', shadowY: 2 };
        assert.equals('#0F4256', materialRim(light, 'main'));
        assert.isTrue(materialRim(light, 'capsule') === null);
        assert.isTrue(materialRim({ color: '#3D2606', shadow: '#FFF3D6', shadowY: -2 }, 'main') === null);
    });

    suite.test('titan toast plate is the sapphire gold-rim board, not marble', () => {
        const titan = materials().titan;
        assert.isTrue(titan.slots?.plate === undefined);
        assert.equals('ui/porcelain/panel_atlas/spriteFrame', titan.regions?.plate?.atlas ?? '');
        assert.equals('#FFF1C8', titan.inks.plate?.color ?? '');
    });

    suite.test('detail window: follows the body, keeps corners free, long body stays inside', () => {
        const short = detailWindowLayout(60, 1920, 0.38);
        assert.equals(DETAIL_WINDOW.minHeight, short.height);
        assert.equals(53, short.keep);
        assert.isTrue(short.closeX + DETAIL_WINDOW.closeArt / 2 <= DETAIL_WINDOW.width / 2 - short.keep, 'close clear of fret');
        assert.isTrue(short.titleWidth / 2 < short.closeX - DETAIL_WINDOW.closeArt / 2, 'title clear of close');
        const mid = detailWindowLayout(400, 1920, 0.38);
        assert.isTrue(mid.height > short.height && mid.bodyHeight === 400);
        const long = detailWindowLayout(3000, 1920, 0.38);
        assert.equals(1800, long.height);
        assert.isTrue(long.bodyTop - long.bodyHeight >= -long.height / 2 + long.keep, 'body inside');
    });

    suite.test('danger wears the tinted porcelain plate, secondary can opt into white porcelain', () => {
        const danger = battleButtonLook('danger', null, false);
        assert.equals('porcelain/sub', `${danger?.material}/${danger?.art}`);
        assert.equals(DANGER_TINT, danger?.tint);
        assert.equals('titan', battleButtonLook('secondary', null, false)?.material);
        assert.equals('porcelain', battleButtonLook('secondary', null, false, 'porcelain')?.material);
        assert.equals('titan', battleButtonLook('secondary', null, true, 'porcelain')?.material, 'toggled-on stays gold');
        assert.isTrue(battleButtonLook('crimson', null, false) === null);
    });

    return suite;
}
