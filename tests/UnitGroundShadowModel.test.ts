// @spec-source → PROG-2-12148（接地陰影：離地縮小淡化、跟隨單位、離場清除）
import { assert, TestSuite } from './TestRunner';
import { readFileSync } from 'fs';
import { join } from 'path';
import { groundShadowAlphaByte, groundShadowPose, GROUND_SHADOW_MIN_ALPHA, GROUND_SHADOW_MIN_SCALE } from '../assets/scripts/battle/views/UnitGroundShadowModel';
const { UnitRenderer } = require('../assets/scripts/battle/views/UnitRenderer');

function fakeShadowNode(name: string, scale = { x: 0.28, y: 1, z: 0.22 }): any {
  const node: any = {
    name, isValid: true, scale: { ...scale, clone() { return { ...this }; } },
    setScale(x: number, y: number, z: number) { node.scale = { x, y, z, clone() { return { ...this }; } }; },
  };
  return node;
}

function fakeRenderer(): any {
  const self: any = {
    groundShadows: new Map(),
    unitHeight: 1,
    registerGroundShadow: UnitRenderer.prototype['registerGroundShadow'],
    releaseGroundShadow: UnitRenderer.prototype['releaseGroundShadow'],
    releaseAllGroundShadows: UnitRenderer.prototype['releaseAllGroundShadows'],
    applyGroundShadows: UnitRenderer.prototype['applyGroundShadows'],
  };
  return self;
}

export function createUnitGroundShadowModelSuite(): TestSuite {
  const suite = new TestSuite('UnitGroundShadowModel');

  suite.test('貼地（高度 0 或非有限數）維持靜止姿態，不縮不淡', () => {
    assert.equals(1, groundShadowPose(0, 1).scale);
    assert.equals(1, groundShadowPose(0, 1).alpha);
    assert.equals(1, groundShadowPose(-0.3, 1).scale);
    assert.equals(1, groundShadowPose(NaN, 1).scale);
    assert.equals(1, groundShadowPose(0.5, 0).scale);
  });

  suite.test('離地越高陰影越小越淡，且到達下限後停住', () => {
    const low = groundShadowPose(0.2, 1);
    const high = groundShadowPose(0.6, 1);
    assert.isTrue(low.scale > high.scale);
    assert.isTrue(low.alpha > high.alpha);
    const top = groundShadowPose(100, 1);
    assert.equals(GROUND_SHADOW_MIN_SCALE, top.scale);
    assert.equals(GROUND_SHADOW_MIN_ALPHA, top.alpha);
  });

  suite.test('透明度換算為材質 alpha 位元組並夾在 0～90 之間', () => {
    assert.equals(90, groundShadowAlphaByte(1));
    assert.equals(0, groundShadowAlphaByte(0));
    assert.equals(90, groundShadowAlphaByte(5));
  });

  suite.test('陰影節點存在：武將與士兵的接地陰影都在建立時登記', () => {
    const src = readFileSync(join(__dirname, '../assets/scripts/battle/views/UnitRenderer.ts'), 'utf8');
    assert.isTrue(src.includes('this.registerGroundShadow(`general:${faction}`'));
    assert.isTrue(src.includes('this.registerGroundShadow(unit.id, view.worldNode'));
  });

  suite.test('陰影跟隨單位：每幀依 root 離地高度縮放子陰影', () => {
    const self = fakeRenderer();
    const root: any = { isValid: true, position: { y: 0 } };
    const shadow = fakeShadowNode('Shadow_0');
    self.registerGroundShadow('u1', root, [shadow], null);
    self.applyGroundShadows();
    assert.equals(0.28, shadow.scale.x);
    root.position.y = 0.6;
    self.applyGroundShadows();
    const expected = groundShadowPose(0.6, 1).scale;
    assert.isTrue(Math.abs(shadow.scale.x - 0.28 * expected) < 1e-9);
    assert.isTrue(Math.abs(shadow.scale.z - 0.22 * expected) < 1e-9);
    assert.equals(1, shadow.scale.y);
  });

  suite.test('離場清除：release 後登記表為空，之後的 apply 不再寫入已釋放的陰影', () => {
    const self = fakeRenderer();
    const root: any = { isValid: true, position: { y: 0.5 } };
    const shadow = fakeShadowNode('Shadow_0');
    self.registerGroundShadow('u1', root, [shadow], null);
    self.releaseGroundShadow('u1');
    assert.equals(0, self.groundShadows.size);
    const before = shadow.scale.x;
    root.position.y = 0.9;
    self.applyGroundShadows();
    assert.equals(before, shadow.scale.x);
  });

  suite.test('根節點已銷毀時，每幀更新會自動清除該登記', () => {
    const self = fakeRenderer();
    const root: any = { isValid: false, position: { y: 0 } };
    self.registerGroundShadow('u2', root, [fakeShadowNode('Shadow_0')], null);
    self.applyGroundShadows();
    assert.equals(0, self.groundShadows.size);
  });

  suite.test('離場接線：單位移除、死亡回收與武將移除都會呼叫 releaseGroundShadow', () => {
    const src = readFileSync(join(__dirname, '../assets/scripts/battle/views/UnitRenderer.ts'), 'utf8');
    assert.isTrue(src.includes('this.releaseGroundShadow(unitId);'));
    assert.isTrue(src.includes('this.releaseGroundShadow(`general:${faction}`);'));
    assert.isTrue(src.includes('this.releaseAllGroundShadows();'));
  });

  return suite;
}
