import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { communicationsChecklists, communicationsGroups } from './communicationsChecklistConfig';

test('communications frequencies include all earlier groups without duplicate IDs', () => {
  for (const config of Object.values(communicationsChecklists)) {
    const ids = config.groups.flatMap(group => group.items.map(item => item.id));
    assert.equal(new Set(ids).size, ids.length);
    for (let index = 0; index < config.groups.length; index++) {
      assert.deepEqual(communicationsGroups(config, config.groups[index].frequency), config.groups.slice(0, index + 1));
    }
  }
  assert.equal(communicationsGroups(communicationsChecklists.portable_radios, 'weekly').flatMap(group => group.items).length, 16);
  assert.equal(communicationsGroups(communicationsChecklists.telephones, 'monthly').flatMap(group => group.items).length, 21);
  assert.throws(() => communicationsGroups(communicationsChecklists.portable_radios, 'monthly'), /Invalid checklist frequency/);
});

test('database validation includes every configured inspection ID', () => {
  const migration = readFileSync(join('supabase', 'migrations', '202612290003_ecc_communications_checklists.sql'), 'utf8');
  for (const config of Object.values(communicationsChecklists)) {
    for (const item of config.groups.flatMap(group => group.items)) {
      assert.ok(migration.includes(`'${item.id}'`), `Missing database check ID: ${item.id}`);
    }
  }
});
