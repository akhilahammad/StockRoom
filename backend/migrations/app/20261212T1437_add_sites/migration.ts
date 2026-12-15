#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/176aa9de097385c750ca82dfea72db0ca4e139cc02155d6141ca0304e31d8315/contract';
import endContract from '../../snapshots/176aa9de097385c750ca82dfea72db0ca4e139cc02155d6141ca0304e31d8315/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/3625bde8f236893e617af88921269da38fb74accb133c6aab32dba5d94a72f39/contract';
import startContract from '../../snapshots/3625bde8f236893e617af88921269da38fb74accb133c6aab32dba5d94a72f39/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'Site',
        columns: [
          col('companyId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Site',
        index: 'Site_companyId_idx_33acc5ed',
        columns: ['companyId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Site',
        foreignKey: {
          name: 'Site_companyId_fkey',
          columns: ['companyId'],
          references: { schema: 'public', table: 'Company', columns: ['id'] },
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
