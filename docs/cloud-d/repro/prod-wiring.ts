// 照 ServiceLoader.bindSaveStorage 的接法：PlayerSaveService → OutboxSaveStore → LocalApi → ApiSaveGateway(api, 存檔服務)
import { createLocalApi } from '../../../assets/scripts/core/api/localserver/createLocalApi';
import { ApiSaveGateway } from '../../../assets/scripts/core/api/localserver/ApiSaveGateway';
import { CommandOutbox } from '../../../assets/scripts/core/api/outbox/CommandOutbox';
import { OutboxSaveStore } from '../../../assets/scripts/core/api/outbox/OutboxSaveStore';
import type { PlayerSaveService } from '../../../assets/scripts/core/services/PlayerSaveService';

export function prodWiring(service: PlayerSaveService) {
    const outbox = new CommandOutbox();
    let bundle: ReturnType<typeof createLocalApi>;
    const store = new OutboxSaveStore(service, outbox, (seq) => bundle?.api.syncRecordSeq(seq));
    bundle = createLocalApi(store, { onCommandRecord: (record) => outbox.append(record) });
    bundle.setSaveRestartHost(service);
    // 舊起點的 ApiSaveGateway 只收一個參數，多給的會被忽略
    const gateway = new (ApiSaveGateway as any)(bundle.api, service) as ApiSaveGateway;
    return { gateway, bundle, api: bundle.api };
}
