// @spec-source → 重複卡分流與血脈灌注補遺_2026-04-04.md（DUP-03）
/** LinkedTallyNote — the "tally level" line of a tally detail, looked up the same way the battle does. */
import { services } from '../../core/managers/ServiceLoader';
import type { TallyCardData } from '../../shared/TallyCardContract';
import { withSpiritCardDetailFallback } from './SpiritCardDetailTexts';
import { tallyLinkedLevelText } from './SpiritTallyChain';

export async function linkedTallyNote(data: TallyCardData): Promise<string> {
    try {
        const lookup = withSpiritCardDetailFallback((key, ...args) => services().i18n.t(key, ...args));
        return tallyLinkedLevelText(data.instanceUid, services().session.tallyCards, (id) => services().session.tallyInfusionLevelOf(id), lookup);
    } catch {
        return '';
    }
}
