/**
 * SelfDifficultyPickerController：出征後「選擇難度」小窗的流程（開、選、返回）。
 *
 * 版面與文字由 SelfDifficultyPicker.ts 產生；本控制器只管宿主（UCUF 畫面）的掛載、開關與按鈕結果。
 * 按一顆難度 → 呼叫 onPick(難度) 後關窗；按返回 → 呼叫 onBack()，不出征。
 * 不依賴 cc，宿主（LobbySortieSetup）注入 mountHost／apply。
 *
 * Unity 對照：一個 Popup Presenter，Open 時套資料，按鈕回呼交給呼叫端，Close 時 SetActive(false)。
 */
import type { SelfDifficulty } from '../../core/systems/SelfDifficulty';
import { SELF_DIFFICULTY_META, selfDifficultyPickerView, type SelfDifficultyLookup, type SelfDifficultyMemory, type SelfDifficultyPickerView } from './SelfDifficultyPicker';

/** 宿主只需要：節點能切換顯示 */
export interface SelfDifficultyHostLike {
    readonly node: { active: boolean };
}

export interface SelfDifficultyPickerDeps<H extends SelfDifficultyHostLike> {
    /** 掛載 UCUF 畫面，綁定按鈕 id → 處理函式 */
    mountHost(bindings: Array<{ buttonId: string; handler: () => void }>): Promise<H>;
    /** 把文字與按鈕狀態套到畫面 */
    apply(host: H, view: SelfDifficultyPickerView): void;
    /** 翻譯查找（缺字回傳 key 或空字串，由 picker 退回中文後備） */
    lookup?: SelfDifficultyLookup;
    /** 自選難度記憶：上次選的（高亮）與待帶進戰場的難度 */
    memory: SelfDifficultyMemory;
}

export interface SelfDifficultyPickerRequest {
    /** 玩家按了一顆難度（已先記入記憶；關窗後才呼叫） */
    onPick(difficulty: SelfDifficulty): void;
    /** 玩家按返回（不出征） */
    onBack(): void;
}

/** 四顆難度按鈕 id 與難度的對照（按鈕綁定用） */
const DIFFICULTY_BY_BUTTON: ReadonlyArray<readonly [string, SelfDifficulty]> = (Object.keys(SELF_DIFFICULTY_META) as SelfDifficulty[])
    .map((id) => [SELF_DIFFICULTY_META[id].buttonId, id] as const);

export class SelfDifficultyPickerController<H extends SelfDifficultyHostLike> {
    private _host: H | null = null;
    private _request: SelfDifficultyPickerRequest | null = null;

    constructor(private readonly _deps: SelfDifficultyPickerDeps<H>) {}

    public get host(): H | null {
        return this._host;
    }

    public get isOpen(): boolean {
        return Boolean(this._host?.node.active);
    }

    public async mount(): Promise<void> {
        this._host = await this._deps.mountHost([
            ...DIFFICULTY_BY_BUTTON.map(([buttonId, id]) => ({ buttonId, handler: () => { this.pick(id); } })),
            { buttonId: 'btnDifficultyBack', handler: () => { this.back(); } },
        ]);
        if (this._host) this._host.node.active = false;
    }

    /** 打開小窗；沒掛好宿主時回傳 false，呼叫端照舊進戰場 */
    public open(request: SelfDifficultyPickerRequest): boolean {
        if (!this._host) return false;
        this._request = request;
        this._deps.apply(this._host, selfDifficultyPickerView(this._deps.memory.last(), this._deps.lookup));
        this._host.node.active = true;
        return true;
    }

    /** 點一顆難度：記下、關窗、回呼 */
    public pick(difficulty: SelfDifficulty): void {
        const request = this._request;
        if (!request) return;
        this._deps.memory.pick(difficulty);
        this.close();
        request.onPick(difficulty);
    }

    /** 返回：關窗，不出征 */
    public back(): void {
        const request = this._request;
        this.close();
        request?.onBack();
    }

    public close(): void {
        this._request = null;
        if (this._host) this._host.node.active = false;
    }
}
