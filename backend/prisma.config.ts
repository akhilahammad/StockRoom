
import 'dotenv/config';
import { definePrismaConfig } from 'prisma/config';
import {
  defineConfig as ormConfig,
  postgres16,
  postgresDriver,
  prisma7Schema,
} from '@prisma/orm-postgres/config';

const databaseUrl = (
  globalThis as typeof globalThis & {
    process?: { env: Record<string, string | undefined> };
  }
).process?.env?.['DATABASE_URL'];

if (!databaseUrl) {
  throw new Error('DATABASE_URL is missing.');
}

const parsedUrl = new URL(databaseUrl);

console.log('[Prisma CLI DB Target]', {
  host: parsedUrl.hostname,
  port: parsedUrl.port || '5432',
  database: parsedUrl.pathname.slice(1),
  username: parsedUrl.username,
  passwordConfigured: Boolean(parsedUrl.password),
});

export default definePrismaConfig({
  orm: ormConfig({
    contract: prisma7Schema('./prisma/schema.prisma', {
      requiredCapabilities: [...postgres16, ...postgresDriver],
    }),
    output: 'src/prisma',
    db: {
      connection: databaseUrl,
    },
  }),
});
