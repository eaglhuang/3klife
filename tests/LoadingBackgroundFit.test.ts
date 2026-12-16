import { strict as assert } from 'assert';
import { TestSuite } from './TestRunner';
import { coverFitSize } from '../assets/scripts/ui/core/LoadingBackgroundFit';

export function createLoadingBackgroundFitSuite(): TestSuite {
  const suite = new TestSuite('LoadingBackgroundFit (載入畫面背景 cover 縮放 PROG-2-12231)');

  suite.test('812x375 可視區：16:9 背景鋪滿，寬度等於可視寬、不留左右黑邊', () => {
    const s = coverFitSize(1920, 1080, 812, 375);
    assert.equal(s.width, 812, '寬應等於可視寬');
    assert.ok(s.height >= 375, '高應蓋滿可視高');
    assert.ok(Math.abs(s.width / s.height - 1920 / 1080) < 1e-9, '維持原圖比例');
  });

  suite.test('可視區較寬（21:9）時以寬為準放大，高度超出可視區由裁切補足', () => {
    const s = coverFitSize(1920, 1080, 2520, 1080);
    assert.equal(s.width, 2520);
    assert.ok(s.height >= 1080);
  });

  suite.test('輸入非正值時不縮放，回傳可視區本身', () => {
    assert.deepEqual(coverFitSize(0, 1080, 812, 375), { width: 812, height: 375 });
    assert.deepEqual(coverFitSize(1920, 1080, -1, 375), { width: 0, height: 375 });
  });

  return suite;
}
