import type { DigestParliamentId } from '@/lib/firebase/firebase.types';
import { isDossierSubscribed, parseDossierParliaments } from './subscription';
import type { StoredSubscription } from './subscription-service';
import {
  type TopicsError,
  type TopicsInput,
  type TopicsWrite,
  planTopicsWrite,
} from './topics-service';

export type SettingsError = TopicsError | 'not_subscribed';

/** One save from the settings page. A part left out is not changed. */
export type SettingsChange = {
  parliaments?: unknown;
  topics?: TopicsInput;
};

export type SettingsPlan =
  | {
      ok: true;
      parliaments: DigestParliamentId[] | null;
      topics: TopicsWrite | null;
    }
  | { ok: false; error: SettingsError };

/**
 * Checks every part of a settings save before anything is written, so the
 * caller can write all parts together or none: a refused topics choice never
 * leaves the parliaments saved without it. Without a dossier there is nothing
 * either part would serve, so both are refused.
 */
export function planSettingsSave(
  change: SettingsChange,
  stored: {
    subscription: StoredSubscription | null;
    topicsConsent: { version: string } | null;
  },
  now: Date,
): SettingsPlan {
  if (!isDossierSubscribed(stored.subscription, now)) {
    return { ok: false, error: 'not_subscribed' };
  }

  let parliaments: DigestParliamentId[] | null = null;
  if (change.parliaments !== undefined) {
    parliaments = parseDossierParliaments(change.parliaments);
    if (!parliaments) {
      return { ok: false, error: 'invalid' };
    }
  }

  let topics: TopicsWrite | null = null;
  if (change.topics !== undefined) {
    const plan = planTopicsWrite(
      change.topics,
      { consent: stored.topicsConsent },
      now,
    );
    if (!plan.ok) {
      return plan;
    }
    topics = plan.write;
  }

  return { ok: true, parliaments, topics };
}
