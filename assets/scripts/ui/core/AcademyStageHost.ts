// @spec-source → 學府訓練畫面重設計規格書.md (doc_spec_1547)（PROG-2-11272）
/**
 * AcademyStageHost — 把修業控制器的舞台接口接到 cc 元件（繪製層、演出層、音效、立繪載入）
 *
 * 大廳場景只提供資源與音效出口；規則與文字整理在 AcademyStageView。
 *
 * Unity 對照：像 composition root，把 Presenter 的介面接到實際的 MonoBehaviour。
 */
import { generalGenderOf } from './GeneralAvatarLoader';
import { assetManager, AudioClip, Node, SpriteFrame, UITransform } from 'cc';
import { avatarCandidates, avatarPlaceholderPath, bustCandidates, loadFirstAvailableArtCandidate, resolveGeneralPortraitResources, type PortraitResourceTarget } from '../../core/systems/GeneralArtPaths';
import type { AcademyStagePort } from './AcademyFlowController';
import type { AcademyFlowTextLookup } from './AcademyFlowView';
import { ACADEMY_FX_SOUNDS, stageModel, trainFxScript } from './AcademyStageView';
import { academyIconCandidates, loadAcademyIcon, statIconStem } from './AcademyIconMap';
import { AcademyStagePanel, type AcademyStageArt, type AcademyStageBinder } from './AcademyStagePanel';
import { AcademyTrainFxLayer } from './AcademyTrainFxLayer';
import { childNode } from './AcademyStageNodes';

export interface AcademyStageSceneHost {
    node: Node;
    binder?: AcademyStageBinder | null;
}

export interface AcademyStageSceneDeps {
    lookup(): AcademyFlowTextLookup;
    loadSpriteFrame(path: string): Promise<SpriteFrame | null>;
    child(childId: string): PortraitResourceTarget | undefined;
    /** 教官是否為女將（頭像框色）；沒接就一律當男將 */
    isFemale?(mentorId: string): boolean;
    audio: {
        hasClip(name: string): boolean;
        registerClip(name: string, clip: AudioClip): void;
        playSfx(name: string, volume?: number): void;
    };
}

/** 已送出載入、還沒回來的 clip 名稱；同一個 clip 不重複請求（失敗回來後可再試） */
const pendingSounds = new Set<string>();

/** 只取演出需要的幾個 clip，不整包載入 audio bundle（省手機記憶體）；失敗就靜音 */
function warmSounds(audio: AcademyStageSceneDeps['audio']): void {
    const missing = ACADEMY_FX_SOUNDS.filter((name) => !audio.hasClip(name) && !pendingSounds.has(name));
    if (missing.length === 0) return;
    for (const name of missing) pendingSounds.add(name);
    assetManager.loadBundle('audio', (err, bundle) => {
        if (err || !bundle) {
            for (const name of missing) pendingSounds.delete(name);
            return;
        }
        for (const name of missing) {
            bundle.load(`clips/${name}`, AudioClip, (loadErr, clip) => {
                pendingSounds.delete(name);
                if (!loadErr && clip) audio.registerClip(name, clip);
            });
        }
    });
}

export function createAcademyStagePort<H extends AcademyStageSceneHost>(deps: AcademyStageSceneDeps): AcademyStagePort<H> {
    let fxLayer: AcademyTrainFxLayer | null = null;
    const load = (paths: readonly string[]): Promise<SpriteFrame | null> => loadFirstAvailableArtCandidate(paths, deps.loadSpriteFrame);
    const art: AcademyStageArt = {
        portrait: (childId) => {
            const target = deps.child(childId) ?? { id: childId };
            const resolved = resolveGeneralPortraitResources(target);
            const own = target.portraitKey || (target.id.startsWith('child_') ? '' : target.id);
            return load([...(own ? bustCandidates(own) : []), resolved.primary, ...resolved.fallbacks]);
        },
        avatar: async (mentorId) => load([...avatarCandidates(mentorId),
            avatarPlaceholderPath(await generalGenderOf(mentorId).catch((): undefined => undefined))]),
        // 學府圖示：缺圖回 null（不退到人物佔位），由面板保留文字
        // 能力（stat）群組改讀五屬性共用圖示；其餘群組維持學府自己的對照表
        icon: (group, key) => loadAcademyIcon(group === 'stat' ? [statIconStem(key) ?? ''].filter(Boolean) : academyIconCandidates(group, key), deps.loadSpriteFrame),
    };
    return {
        render(host, input) {
            if (!host.binder) return;
            warmSounds(deps.audio);
            const panel = host.node.getComponent(AcademyStagePanel) ?? host.node.addComponent(AcademyStagePanel);
            panel.bind(host.binder, art, stageModel({ ...input, isFemale: deps.isFemale }, deps.lookup()));
        },
        playTrain(host, fx, before, after, mentorNames, reward) {
            const script = trainFxScript(fx, before, after, mentorNames, deps.lookup(), reward);
            // 五維「+N」：同一次訓練的真實前後值，不跟演出層的跳字互相依賴
            host.node.getComponent(AcademyStagePanel)?.showTrainDelta(before, after, fx, deps.lookup());
            const parentTf = host.node.getComponent(UITransform);
            if (!parentTf) return;
            const layerNode = childNode(host.node, 'AcademyTrainFx', parentTf.width, parentTf.height);
            fxLayer = layerNode.getComponent(AcademyTrainFxLayer) ?? layerNode.addComponent(AcademyTrainFxLayer);
            fxLayer.play(script, host.binder?.getNode('acStageShake') ?? null);
            for (const name of script.sounds) deps.audio.playSfx(name, script.tier === 'rainbow' ? 1 : 0.7);
        },
        stop() {
            if (fxLayer?.isValid) fxLayer.stop();
        },
    };
}
