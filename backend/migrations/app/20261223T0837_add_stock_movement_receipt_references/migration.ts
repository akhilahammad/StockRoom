#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/41b0057c417d261a7343ee73c53ecb8fb85ad31a3cf6836a607c62291a42f5b2/contract';
import endContract from '../../snapshots/41b0057c417d261a7343ee73c53ecb8fb85ad31a3cf6836a607c62291a42f5b2/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/eed961cb2e3ef2261114222e048a15977bd69c6c0bb1b71ed39d9e0f5ef9b5a1/contract';
import startContract from '../../snapshots/eed961cb2e3ef2261114222e048a15977bd69c6c0bb1b71ed39d9e0f5ef9b5a1/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'StockMovement',
        column: col('goodsReceiptLineId', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'StockMovement',
        column: col('serialUnitId', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
      }),
      this.createIndex({
        schema: 'public',
        table: 'StockMovement',
        index: 'StockMovement_goodsReceiptLineId_idx',
        columns: ['goodsReceiptLineId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'StockMovement',
        index: 'StockMovement_serialUnitId_idx',
        columns: ['serialUnitId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'StockMovement',
        foreignKey: {
          name: 'StockMovement_goodsReceiptLineId_fkey',
          columns: ['goodsReceiptLineId'],
          references: { schema: 'public', table: 'GoodsReceiptLine', columns: ['id'] },
          onDelete: 'setNull',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'StockMovement',
        foreignKey: {
          name: 'StockMovement_serialUnitId_fkey',
          columns: ['serialUnitId'],
          references: { schema: 'public', table: 'SerialUnit', columns: ['id'] },
          onDelete: 'setNull',
          onUpdate: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
