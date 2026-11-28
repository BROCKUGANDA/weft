import { Module, Global } from '@nestjs/common';
import { STORE } from './store.symbol';
import { MemoryStore, resolveDriverName, type TenantStore } from './store';
import { PostgresStore } from './postgres.store';

export { STORE };
export type { TenantStore };

function createStore(): TenantStore {
  if (resolveDriverName() === 'postgres') {
    return new PostgresStore(process.env.DATABASE_URL);
  }
  return new MemoryStore();
}

/**
 * Provides the data store to the whole application. Selection is by
 * `DATA_DRIVER=postgres|memory`; tests always run with the memory driver.
 */
@Global()
@Module({
  providers: [{ provide: STORE, useFactory: createStore }],
  exports: [STORE],
})
export class StoreModule {}
