/** Named after the feature's first name, "Meine Woche": browsers that
 * already opened the sign-up keep it, so the dot does not come back. */
const OPENED_KEY = 'wahlchat.meineWocheOpened';

/** Whether this browser has opened the dossier sign-up before. A store that
 * cannot be read counts as opened, so the "new" dot never nags without a way
 * to remember that it was seen. */
export function dossierSignupOpened(
  storage: Pick<Storage, 'getItem'> = window.localStorage,
): boolean {
  try {
    return storage.getItem(OPENED_KEY) === 'true';
  } catch {
    return true;
  }
}

export function markDossierSignupOpened(
  storage: Pick<Storage, 'setItem'> = window.localStorage,
): void {
  try {
    storage.setItem(OPENED_KEY, 'true');
  } catch {
    // The dot then shows again next visit; nothing else depends on it.
  }
}
