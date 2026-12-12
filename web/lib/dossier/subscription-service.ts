import type { OutgoingMail } from '@/lib/email/brevo';
import { confirmDossierMail } from '@/lib/email/templates/confirm-dossier';
import type { DigestParliamentId } from '@/lib/firebase/firebase.types';
import { createConfirmToken, hashConfirmToken } from './confirm-token';
import {
  CONFIRM_TOKEN_TTL_MS,
  type DossierStatus,
  EMAIL_CONSENT_VERSION,
  RESEND_MIN_GAP_MS,
  UNCONFIRMED_RETENTION_MS,
  isConfirmExpired,
  parseDossierParliaments,
} from './subscription';

/** `dossier_subscriptions/{uid}` as the server stores it. */
export type StoredSubscription = {
  status: DossierStatus;
  email: string | null;
  parliaments: DigestParliamentId[];
  confirm_token_hash: string | null;
  confirm_expires_at: Date | null;
  /** When the last confirm mail was sent; the double opt-in record, together
   * with `confirmed_at` and `consent_text_version`. */
  requested_at: Date | null;
  confirmed_at: Date | null;
  consent_text_version: string | null;
};

/** The storage the flows need, so they run against Firestore in production
 * and an in-memory map in tests. */
export type SubscriptionStore = {
  get(uid: string): Promise<StoredSubscription | null>;
  set(uid: string, data: StoredSubscription): Promise<void>;
  delete(uid: string): Promise<void>;
  /** Reads and writes one doc atomically, so two requests cannot both act on
   * the same state. `change` returns the doc to write (null deletes it,
   * undefined leaves it) and a value to hand back; it may run more than once,
   * so it must not have side effects. */
  update<T>(
    uid: string,
    change: (existing: StoredSubscription | null) => {
      next?: StoredSubscription | null;
      value: T;
    },
  ): Promise<T>;
  findByTokenHash(
    hash: string,
  ): Promise<{ uid: string; data: StoredSubscription } | null>;
};

/** Who is asking, from a verified ID token. The address always comes from
 * here, never from the request body, so nobody can subscribe someone else. */
export type Caller = {
  uid: string;
  email: string | null;
  anonymous: boolean;
};

export type DossierError =
  | 'unauthenticated'
  | 'invalid'
  | 'too_soon'
  | 'send_failed'
  | 'not_found'
  | 'expired';

export type DossierResult =
  | { ok: true; status: DossierStatus }
  | { ok: false; error: DossierError };

type Deps = {
  store: SubscriptionStore;
  now: Date;
};

function signedIn(caller: Caller): caller is Caller & { email: string } {
  return !caller.anonymous && !!caller.email;
}

/**
 * Starts the double opt-in, or re-sends the confirm mail. An active or paused
 * subscription only takes the new parliaments: its address is confirmed
 * already, and a second mail would ask for nothing.
 */
export async function startSubscription(
  input: { caller: Caller; parliaments: unknown },
  deps: Deps & {
    sendMail: (mail: OutgoingMail) => Promise<void>;
    siteUrl: string;
  },
): Promise<DossierResult> {
  const { caller } = input;
  if (!signedIn(caller)) {
    return { ok: false, error: 'unauthenticated' };
  }
  const parliaments = parseDossierParliaments(input.parliaments);
  if (!parliaments) {
    return { ok: false, error: 'invalid' };
  }

  const { token, hash } = createConfirmToken();
  const email = caller.email;
  // Decided and written in one transaction: two requests at once would
  // otherwise both pass the resend gap and send two mails.
  const decision = await deps.store.update(
    caller.uid,
    (
      existing,
    ): {
      next?: StoredSubscription;
      value:
        | { send: false; result: DossierResult }
        | { send: true; previous: StoredSubscription | null };
    } => {
      if (
        existing &&
        (existing.status === 'active' || existing.status === 'paused') &&
        existing.email === email
      ) {
        return {
          next: { ...existing, parliaments },
          value: { send: false, result: { ok: true, status: existing.status } },
        };
      }
      if (
        existing?.status === 'pending' &&
        existing.requested_at &&
        deps.now.getTime() - existing.requested_at.getTime() < RESEND_MIN_GAP_MS
      ) {
        return {
          value: { send: false, result: { ok: false, error: 'too_soon' } },
        };
      }
      // Stored before sending: a mail whose token is not stored yet would
      // carry a link that does not work.
      return {
        next: {
          status: 'pending',
          email,
          parliaments,
          confirm_token_hash: hash,
          confirm_expires_at: new Date(
            deps.now.getTime() + CONFIRM_TOKEN_TTL_MS,
          ),
          requested_at: deps.now,
          confirmed_at: null,
          consent_text_version: EMAIL_CONSENT_VERSION,
        },
        value: { send: true, previous: existing },
      };
    },
  );
  if (!decision.send) {
    return decision.result;
  }

  const confirmUrl = `${deps.siteUrl}/dossier/bestaetigen?token=${token}`;
  try {
    await deps.sendMail(confirmDossierMail(email, confirmUrl, deps.siteUrl));
  } catch (error) {
    console.error('Could not send the dossier confirm mail', error);
    // No mail went out, so nothing may claim one did: a pending doc would
    // read as "link sent" and count as subscribed. The earlier state comes
    // back, and with it any earlier link that is still valid, unless another
    // request has replaced this attempt in the meantime.
    await deps.store.update(caller.uid, (current) =>
      current?.confirm_token_hash === hash
        ? { next: decision.previous, value: undefined }
        : { value: undefined },
    );
    return { ok: false, error: 'send_failed' };
  }

  return { ok: true, status: 'pending' };
}

/** The click on the link in the confirm mail. */
export async function confirmSubscription(
  input: { token: unknown },
  deps: Deps,
): Promise<DossierResult> {
  if (typeof input.token !== 'string' || input.token.length === 0) {
    return { ok: false, error: 'not_found' };
  }
  const found = await deps.store.findByTokenHash(hashConfirmToken(input.token));
  if (!found || found.data.status !== 'pending') {
    return { ok: false, error: 'not_found' };
  }
  const expiresAt = found.data.confirm_expires_at;
  if (!expiresAt || expiresAt.getTime() < deps.now.getTime()) {
    return { ok: false, error: 'expired' };
  }

  await deps.store.set(found.uid, {
    ...found.data,
    status: 'active',
    confirmed_at: deps.now,
    confirm_token_hash: null,
    confirm_expires_at: null,
  });
  return { ok: true, status: 'active' };
}

async function changeConfirmed(
  caller: Caller,
  deps: Deps,
  change: (existing: StoredSubscription) => StoredSubscription | null,
): Promise<DossierResult> {
  if (!signedIn(caller)) {
    return { ok: false, error: 'unauthenticated' };
  }
  const existing = await deps.store.get(caller.uid);
  if (!existing || existing.status === 'unsubscribed') {
    return { ok: false, error: 'not_found' };
  }
  const next = change(existing);
  if (!next) {
    return { ok: false, error: 'invalid' };
  }
  await deps.store.set(caller.uid, next);
  return { ok: true, status: next.status };
}

/** Pausing and resuming only apply to a confirmed address: a pending one is
 * not sent anything yet, and resuming must not skip the double opt-in. */
export function setPaused(
  input: { caller: Caller; paused: boolean },
  deps: Deps,
): Promise<DossierResult> {
  return changeConfirmed(input.caller, deps, (existing) => {
    if (existing.status !== 'active' && existing.status !== 'paused') {
      return null;
    }
    return { ...existing, status: input.paused ? 'paused' : 'active' };
  });
}

/** Ends the subscription and forgets the address and the topics: without a
 * dossier there is no purpose left to keep either for. */
export async function unsubscribe(
  input: { caller: Caller },
  deps: Deps & { forgetTopics: (uid: string) => Promise<void> },
): Promise<DossierResult> {
  const result = await changeConfirmed(input.caller, deps, (existing) => ({
    ...existing,
    status: 'unsubscribed',
    email: null,
    confirm_token_hash: null,
    confirm_expires_at: null,
  }));
  if (result.ok) {
    await deps.forgetTopics(input.caller.uid);
  }
  return result;
}

/** Whether the retention cron deletes this subscription: an address that was
 * never confirmed and whose link expired more than the retention window ago.
 * Confirmed, paused and unsubscribed docs are never touched. */
export function isUnconfirmedPastRetention(
  subscription: Pick<StoredSubscription, 'status' | 'confirm_expires_at'>,
  now: Date,
): boolean {
  return isConfirmExpired(
    subscription,
    new Date(now.getTime() - UNCONFIRMED_RETENTION_MS),
  );
}
