// @spec-source → 回大廳後貼圖殘留檢查（資源管理器正式版）
/**
 * ?leftoverQa=1：在瀏覽器或模擬器上，進戰鬥／大街／學府／培育／出征各走一趟，
 * 回大廳時主控台印「過／不過」與多出來的貼圖；__textureTop() 印現在最大的 20 張。預設什麼都不做。
 */
import { assetManager, Canvas, director, input, Input, resources, Texture2D } from 'cc';
import { formatRows, LEFTOVER_LOADING, LeftoverWatch, topTextures, type TextureRow } from '../../core/systems/LeftoverCheck';
import { textureBytes } from '../../core/systems/ResourceIdleCache';
import { services } from '../../core/managers/ServiceLoader';
import { FULLSCREEN_PAGE_NODE_NAMES, isUxPageNodeName } from './FullscreenPageGate';

const EXTRA_PAGES: ReadonlySet<string> = new Set(['StreetLayer', 'NurtureFlowHost']);

function snapshot(): TextureRow[] {
    const paths = new Map<string, string>();
    for (const info of (resources as any).getDirWithPath('', Texture2D) ?? []) paths.set(info.uuid, info.path);
    const holders = services().resource.textureHolders();
    const formats = (Texture2D as any).PixelFormat ?? null;
    const rows: TextureRow[] = [];
    (assetManager as any).assets.forEach((asset: any) => {
        if (!(asset instanceof Texture2D)) return;
        const uuid = (asset as any)._uuid ?? (asset as any).uuid;
        rows.push({
            key: uuid,
            label: paths.get(uuid) ?? (asset.name || uuid),
            bytes: textureBytes(asset, formats),
            holders: holders.get(asset) ?? `管理器外，引用 ${(asset as any).refCount}`,
        });
    });
    return rows;
}

function awayFrom(): string | null {
    const scene = director.getScene();
    if (!scene || scene.name === 'LoadingScene') return LEFTOVER_LOADING;
    if (scene.name !== 'LobbyScene') return scene.name;
    const canvas = scene.getComponentInChildren(Canvas)?.node;
    const page = canvas?.children.find((c) => c.activeInHierarchy
        && (EXTRA_PAGES.has(c.name) || FULLSCREEN_PAGE_NODE_NAMES.has(c.name) || isUxPageNodeName(c.name)));
    return page?.name ?? null;
}

let installed = false;

export function installLeftoverCheck(): void {
    if (installed || typeof location === 'undefined' || new URLSearchParams(location.search).get('leftoverQa') !== '1') return;
    installed = true;
    const watch = new LeftoverWatch(snapshot);
    (globalThis as any).__textureTop = () => console.log(formatRows(topTextures(snapshot())));
    input.on(Input.EventType.TOUCH_START, () => watch.mark(awayFrom(), Date.now()));
    setInterval(() => {
        const text = watch.tick(awayFrom(), Date.now());
        if (text) console.log(text);
    }, 500);
}
