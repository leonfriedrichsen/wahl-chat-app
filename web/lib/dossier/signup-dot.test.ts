import { describe, expect, it } from 'bun:test';
import { dossierSignupOpened, markDossierSignupOpened } from './signup-dot';

function memoryStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

const broken: Pick<Storage, 'getItem' | 'setItem'> = {
  getItem: () => {
    throw new Error('blocked');
  },
  setItem: () => {
    throw new Error('blocked');
  },
};

describe('dossier signup dot', () => {
  it('stays until the first open, then never again', () => {
    const storage = memoryStorage();
    expect(dossierSignupOpened(storage)).toBe(false);
    markDossierSignupOpened(storage);
    expect(dossierSignupOpened(storage)).toBe(true);
  });

  it('shows no dot when the browser blocks storage', () => {
    expect(dossierSignupOpened(broken)).toBe(true);
    expect(() => markDossierSignupOpened(broken)).not.toThrow();
  });
});
