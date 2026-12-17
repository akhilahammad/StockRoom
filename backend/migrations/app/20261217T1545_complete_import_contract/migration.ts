#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/5c07d7e02f0d034c1b67c35ac833848a1bbb0cdf535d3a7ecb7d9ecd1ba641aa/contract';
import endContract from '../../snapshots/5c07d7e02f0d034c1b67c35ac833848a1bbb0cdf535d3a7ecb7d9ecd1ba641aa/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/bd75acfa356664df21449ed2b6af6392c4871671a19a51aaec00df3926f0baaa/contract';
import startContract from '../../snapshots/bd75acfa356664df21449ed2b6af6392c4871671a19a51aaec00df3926f0baaa/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'ImportBatch',
        column: col('reportStorageKey', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'ImportRow',
        column: col('serialReconciliationRequired', 'bool', {
          notNull: true,
          default: lit(false),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'ImportRow',
        column: col('warningDetails', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
