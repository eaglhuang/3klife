/**
 * KeepsakeShelf — 信物收藏庫第一版的 7 件（預覽版 ?keepsake=1，預設關）。
 *
 * 只讀現有資料現算，不寫存檔。因此人不在、盟約沒了會變回未得；「不收回」「重新開始保留」要等存放方式裁定。
 * 哪 7 件是暫定（規格 1226 第二部裡現有資料推得出的），換件改 SHELF 即可。
 */
import { Node } from 'cc';
import { mountUiPopup } from '../kit/UiPopup';
import { mountUiButton } from '../kit/UiButton';
import { uiHostInsets, uiHostSize, uiInk, uiLabel, uiLifetime, uiMaterial, uiNode, uiPx, uiWrite } from '../kit/UiKitNodes';
import { uxText, type UxLookup } from './UxText';

export interface KeepsakeFacts {
    readonly anyWin: boolean;
    /** 結過義（含後來割袍的） */
    readonly sworn: boolean;
    /** 最近一次結業的評級；沒結業過是 null */
    readonly grade: string | null;
    readonly outing: boolean;
    readonly worked: boolean;
    readonly traded: boolean;
}

/** 缺料表（docs/reports/keepsake-gaps.md ④）的 7 件單次事件；半數／集滿先不顯示 */
export const SHELF: readonly { readonly id: string; readonly owned: (f: KeepsakeFacts) => boolean }[] = [
    { id: 'sworn_book', owned: (f) => f.sworn },
    { id: 'first_win', owned: (f) => f.anyWin },
    { id: 'graduate_cap', owned: (f) => f.grade !== null },
    { id: 'top_list', owned: (f) => f.grade === 'S' || f.grade === 'A' },
    { id: 'village_tag', owned: (f) => f.outing },
    { id: 'apron', owned: (f) => f.worked },
    { id: 'first_coin', owned: (f) => f.traded },
];

export function keepsakeShelfEnabled(preview: boolean, search = ''): boolean {
    return preview && /[?&]keepsake=1(&|$)/.test(search);
}

export const KEEPSAKE_ZH: Readonly<Record<string, string>> = {
    'ui.keepsake.title': '信物收藏（{0}／{1}）',
    'ui.keepsake.note': '試看版：照目前的紀錄顯示，還不會保存。',
    'ui.keepsake.ok': '收好了',
    'ui.keepsake.entry': '收藏 {0}/{1}',
    'ui.keepsake.owned': '已得 ◆ {0}',
    'ui.keepsake.locked': '未得 ◇ {0}：{1}',
    'ui.keepsake.sworn_book.name': '金蘭譜',
    'ui.keepsake.sworn_book.how': '有人結義',
    'ui.keepsake.first_win.name': '首捷戰旗',
    'ui.keepsake.first_win.how': '打一場勝仗',
    'ui.keepsake.graduate_cap.name': '結業冠帶',
    'ui.keepsake.graduate_cap.how': '第一次結業',
    'ui.keepsake.top_list.name': '甲等榜文',
    'ui.keepsake.top_list.how': '結業拿甲以上',
    'ui.keepsake.village_tag.name': '里正木牌',
    'ui.keepsake.village_tag.how': '第一次出巡',
    'ui.keepsake.apron.name': '粗布圍裙',
    'ui.keepsake.apron.how': '第一次打工',
    'ui.keepsake.first_coin.name': '第一枚市錢',
    'ui.keepsake.first_coin.how': '第一次市集買賣',
};

export function keepsakeShelfText(facts: KeepsakeFacts, lookup?: UxLookup): { title: string; body: string } {
    const t = uxText(KEEPSAKE_ZH, lookup);
    const lines = SHELF.map((item) => {
        const name = t(`ui.keepsake.${item.id}.name`);
        return item.owned(facts) ? t('ui.keepsake.owned', name) : t('ui.keepsake.locked', name, t(`ui.keepsake.${item.id}.how`));
    });
    const got = SHELF.filter((item) => item.owned(facts)).length;
    return { title: t('ui.keepsake.title', String(got), String(SHELF.length)), body: [...lines, t('ui.keepsake.note')].join('\n') };
}

/** 大廳左緣的入口鈕（排在「天下大勢」鈕下面）；每次打開都照當下紀錄重算 */
export function mountKeepsakeEntry(hall: Node, popupParent: Node, facts: () => KeepsakeFacts, lookup?: UxLookup): void {
    if (hall.getChildByName('KeepsakeEntry')) return;
    const t = uxText(KEEPSAKE_ZH, lookup);
    const root = uiNode(hall, 'KeepsakeEntry');
    const got = (): number => { const now = facts(); return SHELF.filter((item) => item.owned(now)).length; };
    const button = mountUiButton(root, { id: 'lobby.keepsake', role: 'secondary', text: { literal: t('ui.keepsake.entry', String(got()), String(SHELF.length)) } },
        (event) => { if (event.type === 'press') openKeepsakeShelf(popupParent, facts(), lookup); });
    const draw = (): void => {
        const size = uiHostSize(hall);
        if (size.width <= 0) return;
        const w = uiPx(96);
        button.place(-size.width / 2 + uiHostInsets(hall).left + uiPx(8) + w / 2, size.height * 0.12 - uiPx(52), w, uiPx(44));
    };
    uiLifetime(hall, root, draw, () => button.destroy());
    draw();
}

export function openKeepsakeShelf(host: Node, facts: KeepsakeFacts, lookup?: UxLookup): void {
    const t = uxText(KEEPSAKE_ZH, lookup);
    const view = keepsakeShelfText(facts, lookup);
    let body: Node | null = null;
    const popup = mountUiPopup(host, {
        key: 'keepsake_shelf', size: 'full', title: { literal: view.title },
        buttons: [{ id: 'keepsake.ok', role: 'primary', text: { literal: t('ui.keepsake.ok') } }],
        close: { corner: true, mask: false },
    }, (event) => {
        if (event.type === 'relayout') draw(event.width, event.height);
        else if (event.type === 'close' || (event.type === 'press' && event.id === 'keepsake.ok')) popup.destroy();
    });
    function draw(width: number, height: number): void {
        body?.destroy();
        body = uiNode(popup.content, 'Body');
        const label = uiLabel(body, 'Text');
        uiWrite(label, view.body, { x: 0, y: 0, w: width, h: height }, 17, true);
        uiInk(label, uiMaterial(popup.node), false);
    }
    // 同鍵已開著時拿到原本那個，內容不重掛
    if (popup.content.getChildByName('Body')) return;
    const size = popup.contentSize();
    draw(size.width, size.height);
}
