/**
 * UIBloodlineMirrorHeroFeed — 載入頁挑哪幾位、用哪一種圖（1227-a）。
 *
 * - 記憶體裡已有立繪或半身像（例如標題畫面用過）就直接用；其餘只用半身像或頭像，最多另外下載 2 位。
 * - 顯示與歸還走共用的 GeneralArtView；背景圖用 MirrorArtHold。
 */
import { SpriteFrame, Texture2D, resources } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import type { ResourceScope } from '../../core/systems/ResourceScope';
import type { GeneralArtKind } from './GeneralArt';
import { avatarCandidates, bustCandidates, portraitCandidates } from '../../core/systems/GeneralArtPaths';
import { MIRROR_LOADING_ROTATION, buildMirrorLoadingRotation, type MirrorLoadingCandidate, type MirrorLoadingEntry } from '../../core/systems/MirrorLoadingRotation';

/** 載入畫面最多另外下載幾位武將的圖 */
export const MIRROR_HERO_MAX_DOWNLOADS = 2;

/** 載入畫面的背景圖走資源範圍；release 一次還清，晚到的由範圍代還 */
export class MirrorArtHold {
    private _scope: ResourceScope | null = null;

    async load(path: string): Promise<SpriteFrame | null> {
        const scope = this._scope ??= services().resource.scope('LoadingMirrorArt');
        try {
            const lease = await scope.load<SpriteFrame>(path, 'sprite');
            return lease?.asset ?? null;
        } catch {
            return null;
        }
    }

    /** 呼叫前要先把畫面上的 sprite 脫鉤；之後仍可再借 */
    release(): void {
        this._scope?.dispose();
        this._scope = null;
    }
}

function isInMemory(path: string): boolean {
    if (typeof resources?.get !== 'function') return false;
    return !!resources.get(`${path}/spriteFrame`, SpriteFrame) || !!resources.get(`${path}/texture`, Texture2D);
}

function isBundledArt(path: string): boolean {
    if (typeof resources?.getInfoWithPath !== 'function') return true;
    return !!resources.getInfoWithPath(`${path}/spriteFrame`, SpriteFrame) || !!resources.getInfoWithPath(`${path}/texture`, Texture2D);
}

export interface MirrorArtProbe {
    inMemory(path: string): boolean;
    bundled(path: string): boolean;
}

const PROBE: MirrorArtProbe = { inMemory: isInMemory, bundled: isBundledArt };

/** 這位要借哪一種圖：記憶體有立繪或半身像就用它；否則半身像、頭像（不為載入畫面下載整張立繪）；都沒有回 null */
export function mirrorHeroKind(generalId: string, probe: MirrorArtProbe = PROBE): GeneralArtKind | null {
    if (portraitCandidates(generalId).some((p) => probe.inMemory(p))) return 'full';
    const busts = bustCandidates(generalId);
    if (busts.some((p) => probe.inMemory(p)) || busts.some((p) => probe.bundled(p))) return 'bust';
    return avatarCandidates(generalId).some((p) => probe.bundled(p)) ? 'avatar' : null;
}

/** 排輪播名單：手上有圖的排第一；另外下載最多 2 位，優先有半身像的 */
export function planMirrorHeroRotation(
    owned: readonly MirrorLoadingCandidate[],
    all: readonly MirrorLoadingCandidate[],
    random: () => number = Math.random,
    probe: MirrorArtProbe = PROBE,
): MirrorLoadingEntry[] {
    const free = (g: MirrorLoadingCandidate): boolean => [...portraitCandidates(g.id), ...bustCandidates(g.id)].some((p) => probe.inMemory(p));
    const good = (g: MirrorLoadingCandidate): boolean => free(g) || bustCandidates(g.id).some((p) => probe.bundled(p));
    const any = (g: MirrorLoadingCandidate): boolean => mirrorHeroKind(g.id, probe) !== null;
    const pool = all.some(good) || owned.some(good) ? good : any;
    let rotation = buildMirrorLoadingRotation(owned.filter(pool), all.filter(pool), random);
    let first = rotation.find(free);
    if (!first) {
        const ownedReady = owned.find(free);
        const ready = ownedReady ?? all.find(free);
        if (ready) first = { id: ready.id, name: ready.name, owned: !!ownedReady, stateId: ownedReady ? 'loading' : 'unowned-preview' };
    }
    if (first) {
        const head = first;
        rotation = [head, ...rotation.filter((e) => e.id !== head.id)];
    }
    let downloads = 0;
    return rotation.filter((e) => free(e) || ++downloads <= MIRROR_HERO_MAX_DOWNLOADS).slice(0, MIRROR_LOADING_ROTATION.length);
}
