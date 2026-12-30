/**
 * GeneralRelationText.ts — 動態關係類型的顯示名（只給 ID，文字由呼叫端查表）。
 */
export function relationTypeLabelOf(type: string, text: (id: string) => string): string {
    return text(`rel_${type}`);
}
