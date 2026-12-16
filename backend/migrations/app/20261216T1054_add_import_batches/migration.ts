#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/bd75acfa356664df21449ed2b6af6392c4871671a19a51aaec00df3926f0baaa/contract';
import endContract from '../../snapshots/bd75acfa356664df21449ed2b6af6392c4871671a19a51aaec00df3926f0baaa/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/d57b759c6826380fb995b80fed55d465c96d06cc4872e45f71a42436800ef816/contract';
import startContract from '../../snapshots/d57b759c6826380fb995b80fed55d465c96d06cc4872e45f71a42436800ef816/contract.json' with { type: 'json' };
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
        typeName: 'ImportBatchStatus',
        members: ['QUEUED', 'PROCESSING', 'COMPLETED', 'COMPLETED_WITH_ERRORS', 'FAILED'],
      }),
      this.createNativeEnumType({
        schema: 'public',
        typeName: 'ImportRowStatus',
        members: ['PENDING', 'LOADED', 'CORRECTED', 'SKIPPED'],
      }),
      this.createTable({
        schema: 'public',
        table: 'ImportBatch',
        columns: [
          col('companyId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('completedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('correctedRows', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('fileHash', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('fileName', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('loadedRows', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('skippedRows', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('status', '"ImportBatchStatus"', {
            notNull: true,
            default: lit('QUEUED'),
            codecRef: { codecId: 'pg/enum@1', typeParams: { typeName: 'ImportBatchStatus' } },
          }),
          col('storageKey', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('totalRows', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('uploadedById', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'ImportRow',
        columns: [
          col('correctionDetails', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('importBatchId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('normalizedData', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
          col('processedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('rawData', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('sheetName', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('skipReason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('sourceRowNumber', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('status', '"ImportRowStatus"', {
            notNull: true,
            default: lit('PENDING'),
            codecRef: { codecId: 'pg/enum@1', typeParams: { typeName: 'ImportRowStatus' } },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createIndex({
        schema: 'public',
        table: 'ImportBatch',
        index: 'ImportBatch_companyId_fileHash_key',
        columns: ['companyId', 'fileHash'],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: 'public',
        table: 'ImportBatch',
        index: 'ImportBatch_companyId_status_idx',
        columns: ['companyId', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'ImportRow',
        index: 'ImportRow_importBatchId_sourceRowNumber_key',
        columns: ['importBatchId', 'sourceRowNumber'],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: 'public',
        table: 'ImportRow',
        index: 'ImportRow_importBatchId_status_idx',
        columns: ['importBatchId', 'status'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'ImportBatch',
        foreignKey: {
          name: 'ImportBatch_companyId_fkey',
          columns: ['companyId'],
          references: { schema: 'public', table: 'Company', columns: ['id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'ImportBatch',
        foreignKey: {
          name: 'ImportBatch_uploadedById_fkey',
          columns: ['uploadedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'ImportRow',
        foreignKey: {
          name: 'ImportRow_importBatchId_fkey',
          columns: ['importBatchId'],
          references: { schema: 'public', table: 'ImportBatch', columns: ['id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
