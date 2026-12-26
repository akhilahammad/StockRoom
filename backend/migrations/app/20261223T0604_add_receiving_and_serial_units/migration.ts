#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/eed961cb2e3ef2261114222e048a15977bd69c6c0bb1b71ed39d9e0f5ef9b5a1/contract';
import endContract from '../../snapshots/eed961cb2e3ef2261114222e048a15977bd69c6c0bb1b71ed39d9e0f5ef9b5a1/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/f65ad2143f121af6ee0cddae31ffee727d9d7672b2a50cd94ff32a7b9a20f776/contract';
import startContract from '../../snapshots/f65ad2143f121af6ee0cddae31ffee727d9d7672b2a50cd94ff32a7b9a20f776/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  col,
  fn,
  lit,
  primaryKey,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createNativeEnumType({
        schema: 'public',
        typeName: 'ItemCategory',
        members: ['ACCESSORY', 'MOBILE', 'LAPTOP', 'TELEVISION'],
      }),
      this.createNativeEnumType({
        schema: 'public',
        typeName: 'PurchaseOrderStatus',
        members: ['OPEN', 'PARTIALLY_RECEIVED', 'COMPLETED'],
      }),
      this.createNativeEnumType({
        schema: 'public',
        typeName: 'SerialUnitState',
        members: ['TO_BE_CAPTURED', 'AVAILABLE', 'IN_TRANSIT', 'DEMO', 'SOLD', 'FAULTY', 'SERVICE'],
      }),
      this.createTable({
        schema: 'public',
        table: 'GoodsReceipt',
        columns: [
          col('companyId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('purchaseOrderId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('receivedAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('receivedById', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'GoodsReceiptLine',
        columns: [
          col('goodsReceiptId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('purchaseOrderLineId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('receivedQuantity', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'PurchaseOrder',
        columns: [
          col('companyId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('siteId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('status', '"PurchaseOrderStatus"', {
            notNull: true,
            default: lit('OPEN'),
            codecRef: { codecId: 'pg/enum@1', typeParams: { typeName: 'PurchaseOrderStatus' } },
          }),
          col('supplierName', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'PurchaseOrderLine',
        columns: [
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('itemVariantId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('orderedQuantity', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('purchaseOrderId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('receivedQuantity', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'SerialUnit',
        columns: [
          col('companyId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('goodsReceiptLineId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('itemVariantId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('locationId', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('serialNumber', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('siteId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('state', '"SerialUnitState"', {
            notNull: true,
            default: lit('TO_BE_CAPTURED'),
            codecRef: { codecId: 'pg/enum@1', typeParams: { typeName: 'SerialUnitState' } },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addRequiredColumnToEmptyTable({
        schema: 'public',
        table: 'ItemVariant',
        column: 'category',
        type: '"ItemCategory"',
      }),
      this.createIndex({
        schema: 'public',
        table: 'SerialUnit',
        index: 'SerialUnit_companyId_serialNumber_key',
        columns: ['companyId', 'serialNumber'],
        extras: { unique: true },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'GoodsReceipt',
        foreignKey: {
          name: 'GoodsReceipt_companyId_fkey',
          columns: ['companyId'],
          references: { schema: 'public', table: 'Company', columns: ['id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'GoodsReceipt',
        foreignKey: {
          name: 'GoodsReceipt_purchaseOrderId_fkey',
          columns: ['purchaseOrderId'],
          references: { schema: 'public', table: 'PurchaseOrder', columns: ['id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'GoodsReceipt',
        foreignKey: {
          name: 'GoodsReceipt_receivedById_fkey',
          columns: ['receivedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'GoodsReceiptLine',
        foreignKey: {
          name: 'GoodsReceiptLine_goodsReceiptId_fkey',
          columns: ['goodsReceiptId'],
          references: { schema: 'public', table: 'GoodsReceipt', columns: ['id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'GoodsReceiptLine',
        foreignKey: {
          name: 'GoodsReceiptLine_purchaseOrderLineId_fkey',
          columns: ['purchaseOrderLineId'],
          references: { schema: 'public', table: 'PurchaseOrderLine', columns: ['id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'PurchaseOrder',
        foreignKey: {
          name: 'PurchaseOrder_companyId_fkey',
          columns: ['companyId'],
          references: { schema: 'public', table: 'Company', columns: ['id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'PurchaseOrder',
        foreignKey: {
          name: 'PurchaseOrder_siteId_fkey',
          columns: ['siteId'],
          references: { schema: 'public', table: 'Site', columns: ['id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'PurchaseOrderLine',
        foreignKey: {
          name: 'PurchaseOrderLine_itemVariantId_fkey',
          columns: ['itemVariantId'],
          references: { schema: 'public', table: 'ItemVariant', columns: ['id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'PurchaseOrderLine',
        foreignKey: {
          name: 'PurchaseOrderLine_purchaseOrderId_fkey',
          columns: ['purchaseOrderId'],
          references: { schema: 'public', table: 'PurchaseOrder', columns: ['id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SerialUnit',
        foreignKey: {
          name: 'SerialUnit_companyId_fkey',
          columns: ['companyId'],
          references: { schema: 'public', table: 'Company', columns: ['id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SerialUnit',
        foreignKey: {
          name: 'SerialUnit_goodsReceiptLineId_fkey',
          columns: ['goodsReceiptLineId'],
          references: { schema: 'public', table: 'GoodsReceiptLine', columns: ['id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SerialUnit',
        foreignKey: {
          name: 'SerialUnit_itemVariantId_fkey',
          columns: ['itemVariantId'],
          references: { schema: 'public', table: 'ItemVariant', columns: ['id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SerialUnit',
        foreignKey: {
          name: 'SerialUnit_siteId_fkey',
          columns: ['siteId'],
          references: { schema: 'public', table: 'Site', columns: ['id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SerialUnit',
        foreignKey: {
          name: 'SerialUnit_locationId_fkey',
          columns: ['locationId'],
          references: { schema: 'public', table: 'Location', columns: ['id'] },
          onDelete: 'setNull',
          onUpdate: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
