// @spec-source → 俘虜處理系統.md (doc_spec_0021) §F 勸降／放走；監獄裁決 12/09（招降、釋放、贖金）；UX 圖 巡檢-2318（俘虜處置頁，橫直屏）
/**
 * PrisonerDisposalModel — 俘虜處置頁（戰後）的版面資料（純 TS，不依賴 cc）。
 *
 * 三個選項：放走（release）、招降（recruit）、換贖金（ransom）。
 * 規則不在這裡：勸降成功率、贖金數字、邦交變化都由呼叫端（GameSession）算好傳進來；
 * 這裡只決定「畫什麼、哪個能按、按下要不要再問一次」。
 *
 * 與既有四選一的對應：recruit＝勸降（既有 'recruit'／'persuade'），ransom＝收贖金（既有監獄 'ransom'），
 * release＝直接放走（既有 'release'）。文字盡量沿用既有 ID（prisonChoose.*），新字才加新 ID。
 *
 * 開關預設關（PRISONER_DISPOSAL_SWITCH.enabled）；戰場結算頁接線前不會被呼叫。
 */

export type DisposalOption = 'release' | 'recruit' | 'ransom';
export const DISPOSAL_OPTIONS: readonly DisposalOption[] = ['release', 'recruit', 'ransom'];

/** 俘虜處置頁開關；預設關，接線時才打開 */
export const PRISONER_DISPOSAL_SWITCH = { enabled: false };

/** 翻譯函式：key 對應四語 ID，zh 為繁中備援，args 依序代入 {0}{1}… */
export type DisposalT = (key: string, zh: string, ...args: (string | number)[]) => string;

export interface DisposalInput {
    /** 俘虜名字 */
    readonly name: string;
    /** 身分一行，例如「曹軍 · 步兵」 */
    readonly status: string;
    /** 俘虜說的一句話（沒有就傳空字串，畫面不放說話框） */
    readonly speech: string;
    /** 招降成功率（%）；null＝還沒算出來，不顯示百分比 */
    readonly recruitRate: number | null;
    /** 換贖金可用與否（原勢力還在才可用） */
    readonly ransomAvailable: boolean;
    /** 贖金黃金數；ransomAvailable 為 false 時忽略 */
    readonly ransomGold: number;
    /** 俘虜原勢力名（放走、換贖金的交情文字用） */
    readonly nationName: string;
    /** 和原勢力的交情增量（顯示用） */
    readonly ransomRelationGain: number;
}

export interface DisposalOptionView {
    readonly id: DisposalOption;
    readonly label: string;
    readonly sub: string;
    readonly enabled: boolean;
    /** 按下後要再問一次「確定要…？」（放走、換贖金救不回來） */
    readonly confirmNeeded: boolean;
}

export interface DisposalView {
    readonly name: string;
    readonly status: string;
    readonly speech: string;
    readonly options: readonly DisposalOptionView[];
    /** 目前選中的選項；沒選＝null，金鈕灰色 */
    readonly selected: DisposalOption | null;
    readonly actionLabel: string;
    readonly actionEnabled: boolean;
    /** 底部提示條（例如「不選就不能按」） */
    readonly hint: string;
}

/** 繁中備援表；key 與翻譯請求同名。沿用既有 prisonChoose.* ID 的，文字與那邊一致。 */
export const PRISONER_DISPOSAL_TEXT = Object.freeze({
    'prisonDisposal.opt.release': '放走',
    'prisonDisposal.opt.recruit': '招降',
    'prisonDisposal.opt.ransom': '換贖金',
    'prisonDisposal.sub.release': '和{0}交情 +{1}',
    'prisonDisposal.sub.recruit': '成功 {0}%　失敗就不再試',
    'prisonDisposal.sub.recruit_norate': '看他願不願意，失敗就不再試',
    'prisonDisposal.sub.ransom': '黃金 +{0}、和{1}交情 +{2}',
    'prisonDisposal.sub.ransom_none': '原勢力已不在，沒有人來贖',
    'prisonDisposal.btn.confirm': '確定處置',
    'prisonDisposal.btn.pick_first': '先選一個',
    'prisonDisposal.hint.pick': '先選一種處置，再按下方按鈕',
    'prisonDisposal.hint.confirm': '放走、換贖金救不回來，按下後會再問一次',
});

/** 組出俘虜處置頁的版面資料；selected 為 null 時金鈕灰色 */
export function prisonerDisposalView(input: DisposalInput, selected: DisposalOption | null, t: DisposalT): DisposalView {
    const options: DisposalOptionView[] = [
        {
            id: 'release',
            label: t('prisonDisposal.opt.release', PRISONER_DISPOSAL_TEXT['prisonDisposal.opt.release']),
            sub: t('prisonDisposal.sub.release', PRISONER_DISPOSAL_TEXT['prisonDisposal.sub.release'], input.nationName, input.ransomRelationGain),
            enabled: true,
            confirmNeeded: true,
        },
        {
            id: 'recruit',
            label: t('prisonDisposal.opt.recruit', PRISONER_DISPOSAL_TEXT['prisonDisposal.opt.recruit']),
            sub: input.recruitRate !== null
                ? t('prisonDisposal.sub.recruit', PRISONER_DISPOSAL_TEXT['prisonDisposal.sub.recruit'], input.recruitRate)
                : t('prisonDisposal.sub.recruit_norate', PRISONER_DISPOSAL_TEXT['prisonDisposal.sub.recruit_norate']),
            enabled: true,
            confirmNeeded: false,
        },
        {
            id: 'ransom',
            label: t('prisonDisposal.opt.ransom', PRISONER_DISPOSAL_TEXT['prisonDisposal.opt.ransom']),
            sub: input.ransomAvailable
                ? t('prisonDisposal.sub.ransom', PRISONER_DISPOSAL_TEXT['prisonDisposal.sub.ransom'], input.ransomGold, input.nationName, input.ransomRelationGain)
                : t('prisonDisposal.sub.ransom_none', PRISONER_DISPOSAL_TEXT['prisonDisposal.sub.ransom_none']),
            enabled: input.ransomAvailable,
            confirmNeeded: true,
        },
    ];

    const picked = selected !== null ? options.find(o => o.id === selected) ?? null : null;
    const actionEnabled = picked !== null && picked.enabled;
    return {
        name: input.name,
        status: input.status,
        speech: input.speech,
        options,
        selected: actionEnabled ? selected : null,
        actionLabel: actionEnabled
            ? t('prisonDisposal.btn.confirm', PRISONER_DISPOSAL_TEXT['prisonDisposal.btn.confirm'])
            : t('prisonDisposal.btn.pick_first', PRISONER_DISPOSAL_TEXT['prisonDisposal.btn.pick_first']),
        actionEnabled,
        hint: picked?.confirmNeeded
            ? t('prisonDisposal.hint.confirm', PRISONER_DISPOSAL_TEXT['prisonDisposal.hint.confirm'])
            : t('prisonDisposal.hint.pick', PRISONER_DISPOSAL_TEXT['prisonDisposal.hint.pick']),
    };
}
