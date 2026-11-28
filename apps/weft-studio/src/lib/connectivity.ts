/**
 * Connectivity + fixture-mode store.
 *
 * The data layer reports here after every request; the shell renders the state
 * (ConnectivityBanner). Status is always communicated with glyph + text, never
 * color alone.
 */

export type ConnectionState =
  | 'connected'
  | 'backend_unavailable'
  | 'fixture';

interface Store {
  state: ConnectionState;
  fixtureMode: boolean;
  demoMode: boolean;
}

const store: Store = {
  state: 'connected',
  fixtureMode: false,
  demoMode: process.env.NEXT_PUBLIC_WEFT_DEMO_MODE === 'true',
};

const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

export const connectivityStore = {
  get(): Store {
    return store;
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  setState(state: ConnectionState): void {
    if (store.state !== state) {
      store.state = state;
      emit();
    }
  },
  /** Set when any response carries the e2e/mock header `X-Weft-Fixture: demo`. */
  setFixtureMode(fixtureMode: boolean): void {
    if (store.fixtureMode !== fixtureMode) {
      store.fixtureMode = fixtureMode;
      emit();
    }
  },
};

export const DEMO_MODE = store.demoMode;
