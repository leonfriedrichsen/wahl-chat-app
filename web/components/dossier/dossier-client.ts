'use client';

import type { TopicsResult } from '@/lib/dossier/subscription-actions';
import type { DossierResult } from '@/lib/dossier/subscription-service';
import { getAuth } from 'firebase/auth';
import { useTranslations } from 'next-intl';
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

/** The reader-facing text for a refused dossier action, in the page's
 * language. A hook, since the messages come from the locale's catalog. */
export function useDossierErrors() {
  const t = useTranslations('dossier.errors');
  const message = (result: DossierResult): string | null =>
    result.ok ? null : t(result.error);
  return {
    message,
    toast: (result: DossierResult) => {
      const text = message(result);
      if (text) {
        toast.error(text);
      }
    },
  };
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
