/**
 * LifeRelationPage.ts — 武將詳情・關係分頁的開頁接點（PM 12/17：獨立檔一個函式，大廳接點另寫）
 * 資料來自 session.dynamicRelations.listFor(uid)；版面用 GeneralRelationLayout，整理用 LifeGeneralRelation。
 */
import { Node } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { UxPage } from '../../coreux/UxPage';
import { generalRelationScreen, type GeneralRelationView } from '../../coreux/GeneralRelationLayout';
import { generalRelationRows } from '../LifeGeneralRelation';

export interface RelationPageDeps {
    host: Node;
    uid: string;
    title: string;
    sub: string;
    nameOf: (uid: string) => string;
    labelOf: (type: string) => string;
    format: (label: string, intimacy: number) => string;
    empty: string;
    more: (n: number) => string;
    back: string;
    onBack: () => void;
    theme?: GeneralRelationView['theme'];
}

/** 開「武將詳情・關係」頁；同名頁已開就不重開 */
export function openGeneralRelationPage(deps: RelationPageDeps): void {
    if (deps.host.getChildByName('GeneralRelation')) return;
    const rows = generalRelationRows(services().session.dynamicRelations.listFor(deps.uid), deps.uid, deps);
    const view: GeneralRelationView = { title: deps.title, sub: deps.sub, rows, empty: deps.empty, more: deps.more, backLabel: deps.back, theme: deps.theme };
    const page = new UxPage(deps.host, 'GeneralRelation', ({ width, height, insets }) => generalRelationScreen(width, height, view, insets), (action) => {
        if (action !== 'back') return;
        page.hide();
        page.node.destroy();
        deps.onBack();
    });
    // UxPage 建好時是關著的，要先打開才看得到
    page.show();
    page.render();
}
