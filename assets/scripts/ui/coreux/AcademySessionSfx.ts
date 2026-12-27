// @spec-source → 學府訓練畫面重設計規格書.md (doc_spec_1547)（PROG-2-11272 訓練演出音效）
/**
 * AcademySessionSfx — 學府修業頁自己的訓練音效播放。
 *
 * 以引擎寫入的「最近一次訓練結果」的回合數判斷有沒有新結果：每個結果只播一次，重畫、跳過、加速都不重播；
 * 進頁面時已經存在的舊結果不播。點兩下課程卡、第一堂課點一下就練、按「修習」等路徑都會走到。
 *
 * Unity 對照：掛在頁面上的 AudioSource 控制器，OnResultChanged 時 PlayOneShot。
 */
import { assetManager, AudioClip } from 'cc';
import type { IAcademyTrainFx } from '../../core/systems/nurture/AcademyCoursePlacement';
import { ACADEMY_FX_SOUNDS, ACADEMY_TRAIN_SFX, trainFxTierOf } from '../core/AcademyStageView';

export interface AcademyAudioPort {
    hasClip(name: string): boolean;
    registerClip(name: string, clip: AudioClip): void;
    playSfx(name: string, volume?: number): void;
}

/** 已送出載入、還沒回來的 clip 名稱；同一個 clip 不重複請求（失敗回來後可再試） */
const pendingSounds = new Set<string>();

/** 只取演出需要的幾個 clip，不整包載入 audio bundle（省手機記憶體）；失敗就靜音 */
function warmSounds(audio: AcademyAudioPort): void {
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

export class AcademySessionSfx {
    private _seenTurn: number | null;

    /** initial＝開頁當下已有的結果（不播） */
    constructor(private readonly _audio: AcademyAudioPort, initial: Readonly<IAcademyTrainFx> | null) {
        this._seenTurn = initial?.turn ?? null;
    }

    /** 每次重畫呼叫：預載缺的 clip；出現新的訓練結果就播對應音效 */
    sync(fx: Readonly<IAcademyTrainFx> | null): void {
        warmSounds(this._audio);
        const turn = fx?.turn ?? null;
        if (turn === this._seenTurn) return;
        this._seenTurn = turn;
        if (!fx) return;
        const { sounds, volume } = ACADEMY_TRAIN_SFX[trainFxTierOf(fx)];
        for (const name of sounds) this._audio.playSfx(name, volume);
    }
}
