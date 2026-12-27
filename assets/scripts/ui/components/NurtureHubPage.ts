// @spec-source → docs/ui-ux/spec-hub-nurture.md（培育院據點頁）
/**
 * NurtureHubPage — 培育院整頁的繪製層：共用據點元件＋上方資源列、選單鈕、大廳底欄與「下面有新事」。
 * 資訊＝半透明、能按＝白瓷、對話＝白泡。
 *
 * Unity 對照：一個蓋在大廳上的全螢幕 Prefab，按鈕只回報動作。
 */
import { Color, Graphics, Node, Sprite } from 'cc';
import { LOBBY_HALL_DOCK_IDS, type LobbyHallDockId } from '../core/LobbyHallScreenBinder';
import { buildNurtureHubView, nurtureHubActionOf, nurtureHubNews, type NurtureHubAction, type NurtureHubInput } from '../core/NurtureHubModel';
import { mountUiButton, type UiButtonHandle } from '../kit/UiButton';
import { markSelfRedrawing } from '../core/SelfRedrawingScreens';
import { NURTURE_HUB_LAYOUT as L } from '../kit/UiHubLogic';
import {
    uiHostInsets, uiHostSize, uiInk, uiLabel, uiLifetime, uiMaterial, uiNode, uiPlace, uiPx, uiShowIcon, uiString, uiWrite,
} from '../kit/UiKitNodes';
import type { UiIconId, UiText } from '../kit/UiKitTypes';
import { mountSceneHub, resourceHubArt } from '../kit/UiSceneHub';
import { BACK_BUTTON_CSS, BACK_BUTTON_EDGE_CSS, backButtonCenter } from '../kit/UiBackButton';
import { showUiToast } from '../kit/UiStatus';
import { AmbientWeatherLayer } from './AmbientWeatherLayer';
import { GeneralArtView } from './GeneralArtView';
import { MaterialPlate } from './MaterialPlate';

export interface NurtureHubState extends NurtureHubInput {
    gold: number;
    gems: number;
    food: number;
    missionCount: number;
    menuDot: boolean;
}

export interface NurtureHubPorts {
    read(): NurtureHubState;
    enter(action: NurtureHubAction): void;
    dock(id: LobbyHallDockId): void;
    menu(): void;
    back(): void;
}

export interface NurtureHubHandle { node: Node; destroy(): void }

const SHADE = { r: 24, g: 16, b: 14, a: 235 };
const text = (key: string, zhTW: string, ...args: string[]): UiText => ({ key: `ui.hub.nurture.${key}`, zhTW, args });
const DOCK_TEXT: Readonly<Record<LobbyHallDockId, [string, string]>> = {
    sortie: ['dock_sortie', '出征'], generals: ['dock_generals', '武將'], // 第三格直橫都是任務（內政收在 ☰），和大廳一致
    domestic: ['dock_mission', '任務'],
    training: ['dock_nurture', '培育'], shop: ['dock_shop', '商城'],
};

/** 頂欄底下的暗幕：捲上來的掛牌和對白不和資源字疊在一起 */
function drawTopShade(shade: Graphics, host: { width: number; height: number }, solid: number, fade: number): void {
    // 一格約 1 px：階梯細到看不出條紋，且只畫在頂欄下方的暗幕範圍內
    const steps = Math.max(8, Math.ceil(fade));
    const top = host.height / 2;
    shade.fillColor = new Color(SHADE.r, SHADE.g, SHADE.b, SHADE.a);
    shade.rect(-host.width / 2, top - solid, host.width, solid);
    shade.fill();
    for (let i = 0; i < steps; i++) {
        shade.fillColor = new Color(SHADE.r, SHADE.g, SHADE.b, Math.round(SHADE.a * (1 - (i + 0.5) / steps)));
        shade.rect(-host.width / 2, top - solid - fade / steps * (i + 1), host.width, fade / steps);
        shade.fill();
    }
}

export function mountNurtureHub(parent: Node, ports: NurtureHubPorts, openAt?: string): NurtureHubHandle {
    const root = uiNode(parent, 'NurtureHubPage');
    // 尺寸一變自己重排：大廳的轉向閘門才會讓版面跟著轉
    markSelfRedrawing(root);
    const body = uiNode(root, 'Scenes');
    const petals = uiNode(root, 'Petals').addComponent(AmbientWeatherLayer);
    // 層序：場景、暗幕、返回鈕、頂欄。返回鈕要蓋在暗幕上，所以兩者各自成層、不放進頂欄
    const shade = uiNode(root, 'TopShade').addComponent(Graphics);
    const backLayer = uiNode(root, 'TopBack');
    let chrome: Node | null = null;
    let buttons: UiButtonHandle[] = [];
    let current = -1;
    let hint: UiButtonHandle | null = null;
    let hintTarget = '';

    const fit = (): { width: number; height: number } => {
        const size = uiHostSize(parent);
        uiPlace(root, { x: 0, y: 0, w: size.width, h: size.height });
        uiPlace(body, { x: 0, y: 0, w: size.width, h: size.height });
        uiPlace(shade.node, { x: 0, y: 0, w: size.width, h: size.height });
        uiPlace(backLayer, { x: 0, y: 0, w: size.width, h: size.height });
        return size;
    };
    fit();
    const bottomBar = (): number => uiHostInsets(parent).bottom / uiPx(1) + L.dock.height + L.dock.edge * 2;
    let view = { ...buildNurtureHubView(ports.read(), bottomBar()), openAt };
    current = view.sections.findIndex((s) => s.id === openAt);
    const hub = mountSceneHub(body, view, {
        art: resourceHubArt((id) => `life/scenes/${id}`),
        showPerson: (host, generalId) => { void host.addComponent(GeneralArtView).show(generalId, 'chibi'); },
    }, (event) => {
        if (event.type === 'back') ports.back();
        else if (event.type === 'locked') showUiToast({ text: event.condition });
        else if (event.type === 'sectionChange') { current = view.sections.findIndex((s) => s.id === event.section); drawHint(); }
        else {
            const action = nurtureHubActionOf(event.section);
            if (action) ports.enter(action);
        }
    }, backLayer);

    const drawHint = (): void => {
        const news = nurtureHubNews(view, current);
        if (!hint) return;
        hint.node.active = !!news;
        if (!news) return;
        hintTarget = news.target;
        hint.update({ id: 'hub.nurture.news', role: 'secondary', badge: { kind: 'dot' }, text: text('news', '下面 {0} 有新事 ▼', news.titles.slice(0, 2).map(uiString).join('・')) });
    };

    const clearChrome = (): void => {
        buttons.forEach((button) => button.destroy());
        buttons = [];
        hint = null;
        chrome?.destroy();
        chrome = null;
    };

    const drawChrome = (): void => {
        clearChrome();
        const host = fit();
        uiPlace(petals.node, { x: 0, y: 0, w: host.width, h: host.height });
        petals.show(['sakura'], host.width, host.height);
        const state = ports.read();
        view = { ...buildNurtureHubView(state, bottomBar()), openAt };
        hub.update(view);
        const layer = uiNode(root, 'Chrome');
        chrome = layer;
        const px = uiPx;
        const insets = uiHostInsets(parent);
        const portrait = host.height >= host.width;
        const { top, dock } = L;

        const y = host.height / 2 - insets.top - px(8 + top.height / 2);
        // 由深到透明，蓋到 y 104（css）；段落文字滑到頂欄下看不見
        shade.clear();
        drawTopShade(shade, host, insets.top + px(48), Math.max(px(20), px(104) - insets.top - px(48)));
        let x = -host.width / 2 + insets.left + px(top.edge);
        const chip = (name: string, value: UiText, width: number, icon?: UiIconId): void => {
            const node = uiNode(layer, name);
            uiPlace(node, { x: x + px(width) / 2, y, w: px(width), h: px(top.height) });
            const label = uiLabel(node, 'Text');
            const lead = icon ? 20 : 0;
            // 六位數以上的數字降到 12 字級，才塞得進窄格
            const digits = uiString(value).replace(/\D/g, '').length;
            uiWrite(label, uiString(value), { x: px(lead / 2), y: 0, w: px(width - 8 - lead), h: px(24) }, icon && digits >= 6 ? 12 : 15);
            if (icon) {
                const art = uiNode(node, 'Icon');
                uiPlace(art, { x: px(-width / 2 + 14), y: 0, w: px(20), h: px(20) });
                art.addComponent(Sprite).sizeMode = Sprite.SizeMode.CUSTOM;
                void uiShowIcon(art, icon);
            }
            MaterialPlate.attach(node, { kind: 'info', material: uiMaterial(root), keep: ['Icon'] });
            uiInk(label, uiMaterial(root));
            x += px(width + top.gap);
        };
        chip('Title', view.title, top.title);
        const amount = (value: number): UiText => ({ literal: value.toLocaleString('en-US') });
        chip('Gold', amount(state.gold), top.resource, 'gold');
        chip('Gems', amount(state.gems), top.resource, 'gems');
        chip('Food', amount(state.food), top.resource, 'grain');

        const menu = mountUiButton(layer, { id: 'hub.nurture.menu', role: 'secondary', text: { literal: '☰' }, badge: state.menuDot ? { kind: 'dot' } : undefined }, () => ports.menu());
        // 返回鈕在右上（共用），選單排在它左邊，間距 8
        const backX = backButtonCenter(host, insets).x;
        menu.place(backX - px(BACK_BUTTON_CSS / 2 + BACK_BUTTON_EDGE_CSS + top.menu / 2), y, px(top.menu), px(top.menu));
        buttons.push(menu);

        const row = Math.min(host.width - px(dock.edge * 2), px(dock.maxWidth));
        const w = (row - px(dock.gap) * (LOBBY_HALL_DOCK_IDS.length - 1)) / LOBBY_HALL_DOCK_IDS.length;
        const low = -host.height / 2 + insets.bottom + px(dock.edge + dock.height / 2);
        LOBBY_HALL_DOCK_IDS.forEach((id, i) => {
            const [key, zhTW] = DOCK_TEXT[id];
            const button = mountUiButton(layer, {
                id: `hub.nurture.dock.${id}`, role: 'secondary', text: text(key, zhTW), selected: id === 'training',
                badge: id === 'domestic' && state.missionCount > 0 ? { kind: 'count', value: state.missionCount } : undefined,
            }, () => { if (id !== 'training') ports.dock(id); });
            button.place(-row / 2 + w / 2 + i * (w + px(dock.gap)), low, w, px(dock.height));
            buttons.push(button);
        });

        // 夾在返回與速往中間，同一排
        hint = mountUiButton(layer, { id: 'hub.nurture.news', role: 'secondary', text: { literal: '' } }, () => { void hub.scrollTo({ section: hintTarget }); });
        const side = portrait ? host.width - px(76) * 2 : px(240);
        hint.place(0, -host.height / 2 + Math.max(insets.bottom, px(view.bottomBar)) + px(30), side, px(44));
        buttons.push(hint);
        drawHint();
    };

    const destroy = uiLifetime(parent, root, drawChrome, () => {
        clearChrome();
        hub.destroy();
    });
    drawChrome();
    return { node: root, destroy };
}
