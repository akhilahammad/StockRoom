#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/5c07d7e02f0d034c1b67c35ac833848a1bbb0cdf535d3a7ecb7d9ecd1ba641aa/contract';
import startContract from '../../snapshots/5c07d7e02f0d034c1b67c35ac833848a1bbb0cdf535d3a7ecb7d9ecd1ba641aa/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/f65ad2143f121af6ee0cddae31ffee727d9d7672b2a50cd94ff32a7b9a20f776/contract';
import endContract from '../../snapshots/f65ad2143f121af6ee0cddae31ffee727d9d7672b2a50cd94ff32a7b9a20f776/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, primaryKey, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createNativeEnumType({
        schema: 'public',
        typeName: 'MovementType',
        members: ['IN', 'OUT', 'ADJUSTMENT'],
      }),
      this.createTable({
        schema: 'public',
        table: 'StockMovement',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('itemVariantId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('quantity', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('reason', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('siteId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('type', '"MovementType"', {
            notNull: true,
            codecRef: { codecId: 'pg/enum@1', typeParams: { typeName: 'MovementType' } },
          }),
          col('userId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createIndex({
        schema: 'public',
        table: 'StockMovement',
        index: 'StockMovement_itemVariantId_siteId_createdAt_idx',
        columns: ['itemVariantId', 'siteId', 'createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'StockMovement',
        index: 'StockMovement_userId_idx',
        columns: ['userId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'StockMovement',
        foreignKey: {
          name: 'StockMovement_itemVariantId_fkey',
          columns: ['itemVariantId'],
          references: { schema: 'public', table: 'ItemVariant', columns: ['id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'StockMovement',
        foreignKey: {
          name: 'StockMovement_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'StockMovement',
        foreignKey: {
          name: 'StockMovement_siteId_fkey',
          columns: ['siteId'],
          references: { schema: 'public', table: 'Site', columns: ['id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
