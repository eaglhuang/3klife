/** 盟友邀你出兵：三選一彈窗與結果（ui/kit）。預覽版示範，一次遊玩只跳到選過為止。 */
import { Node } from 'cc';
import { PREVIEW } from 'cc/env';
import { ALLY_CALL_CHOICES, allyCallEnabled, allyCallOutcome, pickAllyCall, type AllyCall, type AllyCallChoice, type AllyCallData, type AllyCallNation } from '../../core/systems/diplomacy/AllyCall';
import data from '../../../resources/data/ally-call-demo.json';
import { mountUiPopup } from '../kit/UiPopup';
import { uiLabel, uiNode, uiWrite } from '../kit/UiKitNodes';
import { uxText, type UxLookup } from './UxText';

export const ALLY_CALL_ZH = {
    'ui.ally_call.title': '盟友來書',
    'ui.ally_call.ask': '{0}邀你出兵打{1}。你和兩邊都有往來。',
    'ui.ally_call.now': '現在邦交：{0} {1}、{2} {3}',
    'ui.ally_call.march': '出兵',
    'ui.ally_call.refuse': '婉拒',
    'ui.ally_call.mediate': '居中調停',
    'ui.ally_call.effect': '選{0}：{1}邦交 {2}、{3}邦交 {4}',
    'ui.ally_call.note': '試玩版：這裡的邦交變化不存檔。之後去征伐或送禮是真的，會花資源、會存檔。',
    'ui.ally_call.sample': '（目前條件不符，這是示範）',
    'ui.ally_call.result': '你選了{0}。{1} {2} → {3}；{4} {5} → {6}。',
    'ui.ally_call.ok': '知道了',
    'ui.ally_call.later': '先不去',
    'ui.ally_call.go_campaign': '去征伐準備',
    'ui.ally_call.go_diplomacy': '去{0}的外交頁',
} as const;

const RULES = data as unknown as AllyCallData;
let answered = false;

export function resetAllyCall(): void { answered = false; }

const signed = (n: number): string => (n > 0 ? `+${n}` : String(n));

export function allyCallBody(call: AllyCall, ally: string, enemy: string, lookup?: UxLookup): string {
    const t = uxText(ALLY_CALL_ZH, lookup);
    const lines = [
        t('ui.ally_call.ask', ally, enemy),
        t('ui.ally_call.now', ally, String(call.allyRelation), enemy, String(call.enemyRelation)),
        ...ALLY_CALL_CHOICES.map((c) => t('ui.ally_call.effect', t(`ui.ally_call.${c}`), ally, signed(RULES.choices[c].ally), enemy, signed(RULES.choices[c].enemy))),
        t('ui.ally_call.note'),
    ];
    if (call.sample) lines.push(t('ui.ally_call.sample'));
    return lines.join('\n');
}

export function allyCallResult(call: AllyCall, choice: AllyCallChoice, ally: string, enemy: string, lookup?: UxLookup): string {
    const t = uxText(ALLY_CALL_ZH, lookup);
    const after = allyCallOutcome(call, choice, RULES);
    return t('ui.ally_call.result', t(`ui.ally_call.${choice}`), ally, String(call.allyRelation), String(after.ally), enemy, String(call.enemyRelation), String(after.enemy));
}

function textPopup(host: Node, key: string, title: string, text: string, buttons: { id: `${string}.${string}`; role: 'primary' | 'secondary'; label: string }[], press: (id: string) => void): void {
    let body: Node | null = null;
    const popup = mountUiPopup(host, {
        key, size: 'medium', title: { literal: title },
        buttons: buttons.map((b) => ({ id: b.id, role: b.role, text: { literal: b.label } })),
        close: { corner: true, mask: false },
    }, (event) => {
        if (event.type === 'relayout') draw(event.width, event.height);
        else if (event.type === 'close') popup.destroy();
        else if (event.type === 'press') { popup.destroy(); press(event.id); }
    });
    function draw(width: number, height: number): void {
        body?.destroy();
        body = uiNode(popup.content, 'Body');
        uiWrite(uiLabel(body, 'Text'), text, { x: 0, y: 0, w: width, h: height }, 17, true);
    }
    const size = popup.contentSize();
    draw(size.width, size.height);
}

/** 選完之後能接到的現成頁面：出兵→征伐、調停→對方的外交頁；兩邊都要玩家在那一頁自己按確認 */
export type AllyCallGo = (page: 'campaign' | 'diplomacy', enemyId: string) => void;

/** 開三選一與結果兩個彈窗 */
export function openAllyCall(host: Node, call: AllyCall, nameOf: (id: string) => string, lookup?: UxLookup, go?: AllyCallGo): void {
    const t = uxText(ALLY_CALL_ZH, lookup);
    const ally = nameOf(call.allyId);
    const enemy = nameOf(call.enemyId);
    textPopup(host, 'ally_call', t('ui.ally_call.title'), allyCallBody(call, ally, enemy, lookup),
        ALLY_CALL_CHOICES.map((c) => ({ id: `ally_call.${c}` as const, role: c === 'mediate' ? 'primary' : 'secondary', label: t(`ui.ally_call.${c}`) })),
        (id) => {
            answered = true;
            const choice = id.slice('ally_call.'.length) as AllyCallChoice;
            const page = !go || choice === 'refuse' ? null : choice === 'march' ? 'campaign' as const : 'diplomacy' as const;
            const ok = { id: 'ally_call.ok' as const, role: page ? 'secondary' as const : 'primary' as const, label: t(page ? 'ui.ally_call.later' : 'ui.ally_call.ok') };
            const jump = page ? [{ id: 'ally_call.go' as const, role: 'primary' as const, label: page === 'campaign' ? t('ui.ally_call.go_campaign') : t('ui.ally_call.go_diplomacy', enemy) }] : [];
            textPopup(host, 'ally_call_result', t('ui.ally_call.title'), allyCallResult(call, choice, ally, enemy, lookup), [...jump, ok],
                (pressed) => { if (pressed === 'ally_call.go' && page) go?.(page, call.enemyId); });
        });
}

/** 外交・征伐打開時呼叫；沒開旗標、選過了或沒有可用的組合就什麼都不做 */
export function offerAllyCall(host: Node, nations: readonly AllyCallNation[], nameOf: (id: string) => string, lookup?: UxLookup, go?: AllyCallGo): void {
    if (answered || !allyCallEnabled(PREVIEW, (globalThis as { location?: { search?: string } }).location?.search)) return;
    const call = pickAllyCall(nations, RULES);
    if (call) openAllyCall(host, call, nameOf, lookup, go);
}
