// @spec-source → 使用者裁示 2026-12-12：大廳一行動態文字改「武將 Q 頭＋情緒表情」，不再寫（得意）括號詞
/**
 * NewsEmotionFace — 日報一行動態的情緒表情與句子拼接（純邏輯，不依賴 cc）。
 *
 * - 情緒詞 → 表情 id 的對照放 data/news-emotion-faces.json（至少 8 種情緒、12 種表情）。
 * - 表情用向量畫（眼、嘴、記號）：內建字型 Noto Sans TC 沒有表情符號字形，不靠字型顯示。
 * - 說話者沒有對應武將（市井、街坊）時用共用的市民圖示；有武將時框色依性別（女粉紅、男淺藍）。
 * - 句子拼接 joinNewsClauses 統一處理標點，避免「了。，街坊」。
 */
import faceData from '../../../resources/data/news-emotion-faces.json';
import { avatarTalkFrameColor } from './AvatarTalkHead';

export type FaceEyes = 'open' | 'happy_arc' | 'angry_slash' | 'sad_droop' | 'wide' | 'half' | 'side';
export type FaceMouth = 'smile' | 'smirk' | 'flat' | 'frown' | 'o' | 'open' | 'wavy';
export type FaceMark = 'none' | 'blush' | 'sweat' | 'vein' | 'tear' | 'question' | 'dots';

export interface NewsFaceSpec {
    readonly id: string;
    readonly emoji: string;
    readonly eyes: FaceEyes;
    readonly mouth: FaceMouth;
    readonly mark: FaceMark;
}

export interface NewsEmotionFaceData {
    readonly fallbackFace: string;
    readonly emotions: Readonly<Record<string, string>>;
    readonly typeDefaults: Readonly<Record<string, string>>;
    readonly faces: Readonly<Record<string, Omit<NewsFaceSpec, 'id'>>>;
}

const DATA = faceData as unknown as NewsEmotionFaceData;

/** 句末標點（含全形與半形），拼接時先去掉再統一補 */
const TRAILING_PUNCT = /[\s。，、；：,.;:]+$/;
const ENDING_MARKS = /[！？!?…]$/;

/** 兩段（或多段）敘述接成一句：段與段之間只留一個「，」，句尾補「。」（已是 ！？ 就不補） */
export function joinNewsClauses(...parts: ReadonlyArray<string | null | undefined>): string {
    const clean: string[] = [];
    for (const part of parts) {
        const text = (part ?? '').trim();
        if (!text) continue;
        // 段尾是 ！？ 時保留，其餘標點去掉
        clean.push(ENDING_MARKS.test(text) ? text : text.replace(TRAILING_PUNCT, ''));
    }
    const filtered = clean.filter((text) => text.length > 0);
    if (filtered.length === 0) return '';
    let out = '';
    filtered.forEach((text, index) => {
        if (index === 0) { out = text; return; }
        out += ENDING_MARKS.test(out) ? text : `，${text}`;
    });
    return ENDING_MARKS.test(out) ? out : `${out}。`;
}

/** 一行動態：名字：句子（不再帶括號情緒詞；情緒改用表情） */
export function newsLineText(speaker: string, action: string, result: string): string {
    const body = joinNewsClauses(action, result);
    return speaker ? `${speaker}：${body}` : body;
}

function specOf(data: NewsEmotionFaceData, id: string): NewsFaceSpec | null {
    const raw = data.faces[id];
    return raw ? { id, ...raw } : null;
}

/** 表情 id：先看情緒詞，再看事件類型預設，最後保底；資料缺保底表情時回中性臉 */
export function newsFaceOf(emotion: string | undefined, type?: string, data: NewsEmotionFaceData = DATA): NewsFaceSpec {
    const byEmotion = emotion ? data.emotions[emotion.trim()] : undefined;
    const byType = type ? data.typeDefaults[type] : undefined;
    return specOf(data, byEmotion ?? '') ?? specOf(data, byType ?? '') ?? specOf(data, data.fallbackFace)
        ?? { id: 'neutral', emoji: '', eyes: 'open', mouth: 'flat', mark: 'none' };
}

export function newsFaceIds(data: NewsEmotionFaceData = DATA): string[] {
    return Object.keys(data.faces);
}

export function newsEmotionCount(data: NewsEmotionFaceData = DATA): number {
    return Object.keys(data.emotions).length;
}

/** 資料自檢：回傳問題清單（空陣列表示沒問題） */
export function validateNewsFaceData(data: NewsEmotionFaceData = DATA): string[] {
    const problems: string[] = [];
    for (const [emotion, id] of Object.entries(data.emotions)) if (!data.faces[id]) problems.push(`情緒 ${emotion} 指到不存在的表情 ${id}`);
    for (const [type, id] of Object.entries(data.typeDefaults)) if (!data.faces[id]) problems.push(`類型 ${type} 指到不存在的表情 ${id}`);
    if (!data.faces[data.fallbackFace]) problems.push(`保底表情 ${data.fallbackFace} 不存在`);
    return problems;
}

/** 說話者：有對應武將 → general（帶 id 與性別）；沒有（市井、街坊）→ townsfolk */
export type NewsSpeaker =
    | { readonly kind: 'general'; readonly id: string; readonly gender?: string }
    | { readonly kind: 'townsfolk' };

export type NewsSpeakerLookup = (name: string) => { id: string; gender?: string } | null | undefined;

export function resolveNewsSpeaker(name: string, lookup?: NewsSpeakerLookup): NewsSpeaker {
    const hit = lookup?.(name);
    return hit ? { kind: 'general', id: hit.id, gender: hit.gender } : { kind: 'townsfolk' };
}

/** 頭像框色：武將依性別；市民用中性米色 */
export function newsSpeakerFrameColor(speaker: NewsSpeaker): { r: number; g: number; b: number } {
    return speaker.kind === 'general' ? avatarTalkFrameColor(speaker.gender) : { r: 214, g: 190, b: 140 };
}
