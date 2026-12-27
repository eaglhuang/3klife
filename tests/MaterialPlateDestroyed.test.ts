/** 元件在材質圖載入中被銷毀（引擎會把元件欄位清成 null），回來時不可丟例外 */
import { assert, TestSuite } from './TestRunner';
import { Node } from 'cc';
import { MaterialPlate } from '../assets/scripts/ui/components/MaterialPlate';
import { PremiumKit } from '../assets/scripts/ui/components/PremiumKit';

export function createMaterialPlateDestroyedSuite(): TestSuite {
    const suite = new TestSuite('MaterialPlateDestroyed');

    suite.test('載圖途中銷毀：refresh 安靜結束', async () => {
        const real = PremiumKit.load;
        let done!: (kit: PremiumKit) => void;
        PremiumKit.load = () => new Promise<PremiumKit>((resolve) => { done = resolve; });
        try {
            const plate = new MaterialPlate();
            const raw = plate as unknown as Record<string, unknown>;
            Object.assign(raw, { node: new Node('plate'), _opts: { kind: 'sub', material: 'porcelain' }, _seq: 0 });
            const pending = plate.refresh();
            Object.assign(raw, { node: null, _opts: null, _seq: 0 });
            done({ material: () => undefined } as unknown as PremiumKit);
            await pending;
            assert.isTrue(true);
        } finally {
            PremiumKit.load = real;
        }
    });

    return suite;
}
