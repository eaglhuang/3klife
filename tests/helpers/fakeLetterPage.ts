/** 開場信整頁的替身（1227-c）：hosts 裡的 'OpeningLetterPage' 記開關與帶進來的字 */
export function fakeLetterPage(hosts: Map<string, any>): any {
    const record = { node: { active: false }, texts: {} as Record<string, string>, bindings: [] };
    hosts.set('OpeningLetterPage', record);
    return (text: Record<string, string>) => {
        record.node.active = true;
        record.texts = text;
        return { node: record.node, front: () => undefined, destroy: () => { record.node.active = false; } };
    };
}
