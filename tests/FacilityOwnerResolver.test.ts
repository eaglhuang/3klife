import assert from 'node:assert/strict';
import { resolveFacilityOwner } from '../assets/scripts/core/civilian/FacilityOwnerResolver';

// 1. 同種子多次呼叫結果相同
const a1 = resolveFacilityOwner('luoyang', 'craft_workshop');
const a2 = resolveFacilityOwner('luoyang', 'craft_workshop');
assert.ok(a1 !== null);
assert.deepEqual(a1, a2);

// 2. 換城換人
const b1 = resolveFacilityOwner('chengdu', 'craft_workshop');
assert.ok(b1 !== null);
assert.notEqual(a1.ownerId, b1.ownerId);

// 3. 天然場景回傳 null
assert.equal(resolveFacilityOwner('luoyang', 'ferry'), null);
assert.equal(resolveFacilityOwner('luoyang', 'mountain'), null);
assert.equal(resolveFacilityOwner('luoyang', 'out_field'), null);

console.log('FACILITY_OWNER_RESOLVER_TEST_OK');
