#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/176aa9de097385c750ca82dfea72db0ca4e139cc02155d6141ca0304e31d8315/contract';
import startContract from '../../snapshots/176aa9de097385c750ca82dfea72db0ca4e139cc02155d6141ca0304e31d8315/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/611aefee7605b46f5afe8f7763c4c98e9f768edeabcf0c607df12b495c44b6f2/contract';
import endContract from '../../snapshots/611aefee7605b46f5afe8f7763c4c98e9f768edeabcf0c607df12b495c44b6f2/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropConstraint({
        schema: 'public',
        table: 'Site',
        constraint: 'Site_companyId_fkey',
        kind: 'foreignKey',
      }),
      this.dropConstraint({ schema: 'public', table: 'User', constraint: 'User_email_key' }),
      this.dropIndex({ schema: 'public', table: 'Site', index: 'Site_companyId_idx_33acc5ed' }),
      this.createTable({
        schema: 'public',
        table: 'ItemVariant',
        columns: [
          col('companyId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('itemCode', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'Location',
        columns: [
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('siteId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'StaffRole',
        columns: [
          col('companyId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createIndex({
        schema: 'public',
        table: 'ItemVariant',
        index: 'ItemVariant_companyId_itemCode_key',
        columns: ['companyId', 'itemCode'],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: 'public',
        table: 'Site',
        index: 'Site_companyId_idx',
        columns: ['companyId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'StaffRole',
        index: 'StaffRole_companyId_name_key',
        columns: ['companyId', 'name'],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: 'public',
        table: 'User',
        index: 'User_email_key',
        columns: ['email'],
        extras: { unique: true },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'ItemVariant',
        foreignKey: {
          name: 'ItemVariant_companyId_fkey',
          columns: ['companyId'],
          references: { schema: 'public', table: 'Company', columns: ['id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Location',
        foreignKey: {
          name: 'Location_siteId_fkey',
          columns: ['siteId'],
          references: { schema: 'public', table: 'Site', columns: ['id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Site',
        foreignKey: {
          name: 'Site_companyId_fkey',
          columns: ['companyId'],
          references: { schema: 'public', table: 'Company', columns: ['id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'StaffRole',
        foreignKey: {
          name: 'StaffRole_companyId_fkey',
          columns: ['companyId'],
          references: { schema: 'public', table: 'Company', columns: ['id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
