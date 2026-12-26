// @spec-source → 出征前與戰後彈窗的材質套用（金鈦寶藍）
/** 照 BattlePopupMaterialPlan 套材質；材質由畫面宿主決定（materialForScreenHost）。套完版面文字後呼叫，可重複。 */
import { Label, Node, UITransform, Widget } from 'cc';
import { MaterialPlate } from '../components/MaterialPlate';
import { popupNoteLeft, type PopupPlate } from './BattlePopupMaterialPlan';
import { onboardingLines } from './OnboardingCardLogic';
import type { UITemplateBinder } from './UITemplateBinder';

export function dressBattlePopup(binder: UITemplateBinder, plates: readonly PopupPlate[]): void {
    for (const plate of plates) {
        const found = binder.getNode(plate.id);
        const node = plate.parent ? found?.parent : found;
        if (node) MaterialPlate.attach(node, { kind: plate.kind, keep: plate.keep });
        if (node && plate.noteId) placeNote(node, binder.getNode(plate.noteId));
    }
    // After the notes are placed: the width decides the breaks
    for (const id of plates.flatMap((plate) => plate.lines ?? [])) breakLines(binder.getNode(id));
}

function placeNote(button: Node, note: Node | null): void {
    const own = button.getComponent(Widget);
    const widget = note?.getComponent(Widget);
    const size = button.getComponent(UITransform);
    if (!own || !widget || !size) return;
    widget.left = popupNoteLeft(own.left, size.width, button.active);
    widget.updateAlignment();
}

function breakLines(node: Node | null): void {
    const label = node?.getComponent(Label);
    const width = node?.getComponent(UITransform)?.width ?? 0;
    if (label && width > 0) label.string = onboardingLines(label.string, width, label.fontSize);
}
