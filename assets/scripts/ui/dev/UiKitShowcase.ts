// @spec-source → docs/ui-ux/ui-kit-interface.md (doc_other_4292)
/**
 * UiKitShowcase — 共用元件展示頁（開發用）。網址帶 ?uiKit=頁名 才會打開，全部是假資料。
 * 頁名：button、popup、confirm、status、tally、list、few、slot、hub；加 &uiKitMaterial=titan 換材質。
 */
import { BlockInputEvents, Color, Graphics, Node, UITransform } from 'cc';
import { setMaterialScope } from '../core/MaterialPlateLogic';
import { mountUiButton } from '../kit/UiButton';
import type { HubSection } from '../kit/UiHubTypes';
import { uiHostInsets, uiHostSize, uiInk, uiLabel, uiNode, uiPlace, uiPx, uiWrite } from '../kit/UiKitNodes';
import type { UiButtonView, UiText } from '../kit/UiKitTypes';
import { mountUiPopup, uiConfirm } from '../kit/UiPopup';
import { mountSceneHub, resourceHubArt } from '../kit/UiSceneHub';
import { mountUiEmpty, mountUiLoading, showUiToast } from '../kit/UiStatus';
import { mountTallyCard } from '../kit/UiTallyCard';
import { mountTallyCardList } from '../kit/UiTallyList';
import type { TallyCardSize, TallyCardView } from '../kit/UiTallyTypes';

const NODE = 'UiKitShowcase';
const lit = (literal: string): UiText => ({ literal });
const LONG = 'Reinforce the northern garrison immediately';

const BUTTONS: ReadonlyArray<Partial<UiButtonView>> = [
    { text: lit('出征') }, { role: 'secondary', text: lit('編制') }, { role: 'tertiary', text: lit('看說明') },
    { text: lit('停用'), state: { kind: 'disabled', reason: lit('先選一位武將') } }, { text: lit('鎖定'), state: { kind: 'locked', reason: lit('主城三級開放') } },
    { text: lit('等待中'), state: { kind: 'busy' } }, { text: lit(LONG) }, { role: 'secondary', text: lit(LONG) },
    { text: lit('招募'), price: { name: lit('黃金'), amount: 12000, affordable: true } }, { text: lit('招募'), price: { name: lit('黃金'), amount: 12000, affordable: false } },
    { role: 'secondary', text: lit('任務'), badge: { kind: 'dot' } }, { role: 'secondary', text: lit('信箱'), badge: { kind: 'count', value: 120 } },
    { role: 'tertiary', text: lit('選中'), selected: true }, { role: 'tertiary', text: lit('未選') },
];

const card = (id: string, extra: Partial<TallyCardView> = {}): TallyCardView => ({
    id, name: lit('虎豹騎'), troopType: 'cavalry', rarity: 'SSR', stars: 3, ownership: { kind: 'owned', count: 3 },
    artId: 'ui/tiger-tally/card-art/troops_cavalry', cost: { troops: 300, food: 40 }, ownerName: lit('持有 曹純'), ...extra,
});
const CARDS: readonly TallyCardView[] = [
    card('normal'),
    card('selected', { selected: true, rarity: 'UR', stars: 5, infuseLevel: 8, name: lit('白耳兵'), troopType: 'pikeman', artId: 'ui/tiger-tally/card-art/talisman/01' }),
    card('good', { matchup: { kind: 'recommend', reason: lit('這一關最合適') }, rarity: 'SR', stars: 2, name: lit('先登死士'), troopType: 'archer', artId: 'ui/tiger-tally/card-art/talisman/02' }),
    card('bad', { matchup: { kind: 'bad', reason: lit('敵方槍兵剋制騎兵') }, badge: { kind: 'dot' } }),
    card('locked', { state: { kind: 'locked', reason: lit('主城三級開放') } }),
    card('unowned', { ownership: { kind: 'unowned', howTo: lit('招賢館招募') }, rarity: 'UR', stars: 1, name: lit('陷陣營') }),
    card('short', { state: { kind: 'unavailable', short: lit('缺兵 200'), reason: lit('還差 200 兵') }, rarity: 'R', stars: 1, name: lit('步兵'), troopType: 'infantry', ownership: { kind: 'owned', count: 1 } }),
    card('long', { name: lit('Tiger and Leopard Cavalry'), artId: 'no/such/art', deployed: true, matchup: { kind: 'good', reason: lit('Strong against enemy archers') } }),
];

const SCENES = ['edu_academy', 'home_nursery', 'edu_music', 'no_such_scene', 'edu_chess', 'gov_library'];
const NAMES = ['學堂', '育嬰房', '琴房', '缺圖的段', '棋室', '藏書閣'];
const HUB: HubSection[] = SCENES.map((scene, i) => ({
    id: `demo${i}`,
    title: lit(NAMES[i]),
    art: { portrait: { id: scene, aspect: 3 / 4 }, landscape: { id: scene, aspect: 812 / 300 } },
    entrances: [{
        id: `hub.demo${i}`, title: lit(i === 2 ? 'Conservatory of Music' : NAMES[i]),
        hit: { portrait: { x: 0.15, y: 0.4, width: 0.7, height: 0.45 }, landscape: { x: 0.3, y: 0.3, width: 0.4, height: 0.6 } },
        status: i === 0 ? { text: lit('2 位學成'), tone: 'ready' } : i === 1 ? { text: lit('照顧中'), tone: 'busy' } : undefined,
        badge: i === 0 ? { kind: 'count', value: 2 } : undefined,
    }],
    gate: i === 4 ? { kind: 'locked', condition: lit('主城三級開放'), progress: { now: 2, goal: 3 } } : undefined,
    people: i === 0 ? [{
        id: 'teacher', generalId: 'demo', height: 0.3, bubble: lit('今天的功課寫完了嗎？'),
        at: { portrait: { x: 0.25, y: 0.42 }, landscape: { x: 0.15, y: 0.85 } },
    }] : undefined,
}));

/** 人物圖由各畫面接共用讀取器；展示頁只畫一個佔位人形 */
function demoPerson(host: Node): void {
    const size = host.getComponent(UITransform);
    if (!size) return;
    const g = host.addComponent(Graphics);
    g.fillColor = new Color(60, 84, 104, 230);
    g.circle(0, size.height * 0.3, size.height * 0.18);
    g.roundRect(-size.width * 0.35, -size.height / 2, size.width * 0.7, size.height * 0.6, size.width * 0.2);
    g.fill();
}

function queryOf(name: string): string | null {
    try {
        return new URLSearchParams(globalThis.location?.search ?? '').get(name);
    } catch {
        return null;
    }
}

/** 大廳就緒後呼叫；沒有網址參數就什麼都不做 */
export function installUiKitShowcase(canvas: Node): void {
    const page = queryOf('uiKit');
    if (page) openUiKitShowcase(canvas, page, queryOf('uiKitMaterial') ?? 'porcelain');
}

export function openUiKitShowcase(canvas: Node, page: string, material: string): void {
    canvas.getChildByName(NODE)?.destroy();
    const host = uiHostSize(canvas);
    const root = uiNode(canvas, NODE);
    uiPlace(root, { x: 0, y: 0, w: host.width, h: host.height });
    root.addComponent(BlockInputEvents);
    setMaterialScope(root, material);
    const back = uiNode(root, 'Back').addComponent(Graphics);
    back.fillColor = material === 'titan' ? new Color(18, 30, 52, 255) : new Color(150, 172, 170, 255);
    back.rect(-host.width / 2, -host.height / 2, host.width, host.height);
    back.fill();

    const px = uiPx;
    const safe = uiHostInsets(root);
    const area = { w: host.width - safe.left - safe.right - px(24), h: host.height - safe.top - safe.bottom - px(16) };
    const body = uiNode(root, 'Body');
    uiPlace(body, { x: (safe.left - safe.right) / 2, y: (safe.bottom - safe.top) / 2, ...area });
    const tell = (event: { type: string }): void => showUiToast({ text: lit(event.type) });

    if (page === 'button') {
        const columns = host.width > host.height ? 4 : 2;
        const w = (area.w - px(12) * (columns - 1)) / columns;
        BUTTONS.forEach((extra, i) => {
            const button = mountUiButton(body, { id: `showcase.b${i}`, role: 'primary', ...extra }, tell);
            button.place(-area.w / 2 + w / 2 + (i % columns) * (w + px(12)), area.h / 2 - px(30) - Math.floor(i / columns) * px(66), w, px(48));
        });
    } else if (page === 'popup') {
        const popup = mountUiPopup(root, {
            key: 'showcase', size: 'medium', title: lit('可下滑的說明'), close: { corner: true, mask: true }, back: true, help: lit('說明'),
            buttons: [{ id: 'showcase.no', role: 'secondary', text: lit('先不要') }, { id: 'showcase.yes', role: 'primary', text: lit(LONG) }],
        }, (event) => { tell(event); if (event.type === 'close') popup.destroy(); });
        const text = uiLabel(popup.content, 'Body');
        const size = popup.contentSize();
        uiWrite(text, '內容由各畫面自己掛在這裡。', { x: 0, y: 0, w: size.width, h: size.height }, 16, true);
        uiInk(text, material, false);
    } else if (page === 'confirm') {
        void uiConfirm(root, { key: 'showcase', title: lit('放棄修業'), body: lit('放棄後這次的進度不會保留，確定嗎？'), confirm: lit('放棄'), cancel: lit('再想想'), tone: 'danger' })
            .then((result) => tell({ type: result }));
    } else if (page === 'status') {
        const wide = area.w > area.h;
        const half = wide ? { w: area.w / 2, h: area.h } : { w: area.w, h: area.h / 2 };
        const [a, b] = [uiNode(body, 'A'), uiNode(body, 'B')];
        uiPlace(a, { x: wide ? -half.w / 2 : 0, y: wide ? 0 : half.h / 2, ...half });
        uiPlace(b, { x: wide ? half.w / 2 : 0, y: wide ? 0 : -half.h / 2, ...half });
        mountUiEmpty(a, { text: lit('還沒有虎符'), howTo: lit('打贏關卡或到招賢館招募就會拿到'), go: { id: 'showcase.go', role: 'primary', text: lit('去招募') } }, tell);
        mountUiLoading(b, { scope: 'inline', state: { kind: 'failed', reason: lit('連不上伺服器'), retry: { id: 'showcase.retry', role: 'primary', text: lit('重試') } } }, tell);
        showUiToast({ text: lit('已存檔'), tone: 'success', seconds: 30 });
    } else if (page === 'tally') {
        showCards(body, area, 'large', CARDS.slice(0, host.width > host.height ? 2 : 4), tell);
    } else if (page === 'slot') {
        showCards(body, area, 'slot', CARDS, tell);
    } else if (page === 'list') {
        const many = Array.from({ length: 120 }, (_, i) => ({ ...CARDS[i % CARDS.length], id: `n${i}` }));
        const option = (id: string, name: string, count: number): { id: string; text: UiText; count: number } => ({ id, text: lit(name), count });
        mountTallyCardList(body, {
            key: 'showcase', size: 'cell', cards: many, empty: { text: lit('沒有符合的虎符'), howTo: lit('換一個分類看看') },
            filters: [{ id: 'troop', selected: 'all', options: [option('all', '全部', 120), option('cavalry', '騎兵', 60), option('archer', '弓兵', 15), option('pikeman', '槍兵', 15), option('infantry', '步兵', 15)] }],
        }, tell);
    } else if (page === 'few') {
        // 持有很少：只有「推薦」一顆籤
        mountTallyCardList(body, {
            key: 'showcase', size: 'cell', cards: CARDS.slice(0, 5), empty: { text: lit('還沒有虎符'), howTo: lit('打贏關卡就會拿到') },
            filters: [{ id: 'pick', selected: 'best', options: [{ id: 'best', text: lit('推薦'), count: 5 }] }], filterNote: lit('依這一關挑選'),
        }, tell);
    } else if (page === 'hub') {
        const hub = mountSceneHub(root, { key: 'hub.showcase', title: lit('培育院'), sections: HUB, bottomBar: 0 }, {
            art: resourceHubArt((id) => `life/scenes/${id}`), showPerson: demoPerson,
        }, (event) => {
            if (event.type === 'back') { hub.destroy(); root.destroy(); return; }
            if (event.type !== 'sectionChange') tell(event);
        });
    }
}

function showCards(body: Node, area: { w: number; h: number }, size: TallyCardSize, cards: readonly TallyCardView[], tell: (event: { type: string }) => void): void {
    const px = uiPx;
    const w = px(size === 'slot' ? 80 : 343);
    const gap = px(size === 'slot' ? 7 : 12);
    const columns = Math.max(1, Math.floor((area.w + gap) / (w + gap)));
    const rowH = (size === 'slot' ? px(112) : px(170)) + gap;
    cards.forEach((view, i) => {
        const x = ((i % columns) - (columns - 1) / 2) * (w + gap);
        mountTallyCard(body, view, { size }, tell).place(x, area.h / 2 - rowH / 2 - Math.floor(i / columns) * rowH, w);
    });
}
