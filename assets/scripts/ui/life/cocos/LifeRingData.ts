/**
 * LifeRingData — 環形選單的資料接口（唯一接縫：雲端真接口到了只換 createLocalRingDialogue）。
 * 文字一律翻譯鍵；這裡只放中文後備。台詞由呼叫端給（隨包台詞庫），本檔不寫角色台詞。
 */
import { ringActions, type RingActionId, type RingBondFacts } from '../LifeRingMenuModel';

export interface RingPerson extends RingBondFacts { id: string }
export type RingMood = 'happy' | 'calm' | 'angry';
export interface RingReply { line: string; mood: RingMood; /** 要套用的既有友誼行為 id；沒有＝只演出 */ friendshipId?: string }

export interface RingDialogue {
    actionsFor(person: RingPerson): RingActionId[];
    talk(person: RingPerson, action: RingActionId): Promise<RingReply>;
}

/** 只用既有行為表裡的行為；其他動作只演出 */
const FRIENDSHIP: Readonly<Partial<Record<RingActionId, string>>> = {
    talk: 'dialogue_choice_warm', greet: 'life_auto_greet', smile: 'life_auto_greet',
};

export function createLocalRingDialogue(lineOf: (personId: string, action: RingActionId) => string): RingDialogue {
    return {
        actionsFor: (p) => ringActions(p),
        talk: (p, action) => Promise.resolve({
            line: lineOf(p.id, action),
            mood: action === 'glare' ? 'angry' : action === 'apologize' ? 'calm' : 'happy',
            friendshipId: FRIENDSHIP[action],
        }),
    };
}

export const RING_ZH: Readonly<Record<string, string>> = {
    'life.ring.talk': '說話',
    'life.ring.gift': '送禮',
    'life.ring.greet': '招呼',
    'life.ring.smile': '微笑',
    'life.ring.handshake': '握手',
    'life.ring.ask': '請教',
    'life.ring.highfive': '擊掌',
    'life.ring.hug': '擁抱',
    'life.ring.pat': '摸頭',
    'life.ring.apologize': '賠禮',
    'life.ring.glare': '冷眼',
    'life.ring.propose': '提親',
    'life.ring.sworn': '結拜',
    'life.ring.reply_agree': '附和',
    'life.ring.reply_tease': '打趣',
    'life.ring.end': '結束',
    'life.ring.done': '對方點了點頭',
};
