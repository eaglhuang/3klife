/** 「這裡能做什麼」清單：畫面尺寸一變就收掉、返回鍵關清單 */
import { TestSuite, assert } from './TestRunner';

const fs = require('fs') as typeof import('fs');
const path = require('path') as typeof import('path');

export function createLifeSpotListCloseSuite(): TestSuite {
  const suite = new TestSuite('熱點清單收合');
  const src = fs.readFileSync(path.join(__dirname, '../assets/scripts/ui/life/cocos/LifeProtoScene.ts'), 'utf8').replace(/\r\n/g, '\n');
  const between = (from: string, to: string): string => src.slice(src.indexOf(from), src.indexOf(to, src.indexOf(from)));

  suite.test('尺寸改變時在重排前收掉舊清單', () => {
    const resize = between('Math.abs(cs.width - this.w) > 0.5', 'this.relayout();');
    assert.isTrue(resize.includes('this.closeSpotList?.();'));
  });
  suite.test('清單開著時接返回鍵，收掉就解除；離場也收', () => {
    const open = between('private openSpotList(): void {', 'private hideSpotList(): void {');
    assert.isTrue(open.includes('bindUiBackRequested(services().event'));
    assert.isTrue(open.includes('offBack();'));
    assert.isTrue(between('public onDestroy(): void {', 'console.error').includes('this.closeSpotList?.()'));
  });
  return suite;
}
