// @spec-source → 出征前與戰後彈窗的材質套用（金鈦寶藍）
/** 照 BattlePopupMaterialPlan 套材質；材質由畫面宿主決定（materialForScreenHost）。套完版面文字後呼叫，可重複。 */
import { MaterialPlate } from '../components/MaterialPlate';
import type { PopupPlate } from './BattlePopupMaterialPlan';
import type { UITemplateBinder } from './UITemplateBinder';

export function dressBattlePopup(binder: UITemplateBinder, plates: readonly PopupPlate[]): void {
    for (const plate of plates) {
        const found = binder.getNode(plate.id);
        const node = plate.parent ? found?.parent : found;
        if (node) MaterialPlate.attach(node, { kind: plate.kind, keep: plate.keep });
    }
}
