'use client';

import type { TopicsResult } from '@/lib/dossier/subscription-actions';
import type { DossierResult } from '@/lib/dossier/subscription-service';
import { getAuth } from 'firebase/auth';
import { toast } from 'sonner';

/** Runs a dossier server action with the reader's ID token. The server takes
 * identity and address from the token alone. */
export async function withIdToken(
  action: (idToken: string) => Promise<DossierResult>,
): Promise<DossierResult> {
  const idToken = await getAuth().currentUser?.getIdToken();
  if (!idToken) {
    return { ok: false, error: 'unauthenticated' };
  }
  try {
    return await action(idToken);
  } catch (error) {
    console.error('Dossier action failed', error);
    return { ok: false, error: 'send_failed' };
  }
}

const ERROR_MESSAGES: Record<
  Exclude<DossierResult, { ok: true }>['error'],
  string
> = {
  unauthenticated: 'Bitte melde dich zuerst an.',
  invalid: 'Diese Auswahl ist nicht möglich.',
  too_soon:
    'Wir haben dir gerade erst eine E-Mail geschickt. Versuch es in einer Minute noch einmal.',
  send_failed:
    'Das hat nicht geklappt. Bitte versuche es in ein paar Minuten noch einmal.',
  not_found: 'Dieser Link ist nicht mehr gültig.',
  expired: 'Dieser Link ist abgelaufen.',
};

export function toastDossierError(result: DossierResult): void {
  if (!result.ok) {
    toast.error(ERROR_MESSAGES[result.error]);
  }
}

export function dossierErrorMessage(result: DossierResult): string | null {
  return result.ok ? null : ERROR_MESSAGES[result.error];
}

/** Runs a topics server action with the reader's ID token and throws when
 * it is refused, so callers handle it like any failed save. The UI asks for
 * the consent before saving; a refusal here means the two disagree. */
export async function runTopicsAction(
  action: (idToken: string) => Promise<TopicsResult>,
): Promise<void> {
  const idToken = await getAuth().currentUser?.getIdToken();
  if (!idToken) {
    throw new Error('Not signed in');
  }
  const result = await action(idToken);
  if (!result.ok) {
    throw new Error(`Dossier topics refused: ${result.error}`);
  }
}
