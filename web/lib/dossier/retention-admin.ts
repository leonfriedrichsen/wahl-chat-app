import 'server-only';

import { getAdminDb } from '@/lib/firebase/firebase-admin-app';
import { Timestamp } from 'firebase-admin/firestore';
import { forgottenTopicsFields } from './forget-topics';
import { UNCONFIRMED_RETENTION_MS } from './subscription';
import { isUnconfirmedPastRetention } from './subscription-service';

const COLLECTION = 'dossier_subscriptions';
// Bounds one retention run; the next day's run takes the rest.
const RETENTION_SCAN_LIMIT = 500;

/**
 * Deletes addresses that were never confirmed, together with the topics
 * stored for them: nobody agreed to receive mail there, and the dossier the
 * topics were chosen for never started.
 *
 * Only pending docs carry `confirm_expires_at` (confirming and unsubscribing
 * clear it), so a range on that field alone finds them without a composite
 * index. Each candidate is checked again inside a transaction, so a reader
 * who restarts the opt-in while the job runs keeps their new request.
 */
export async function expireUnconfirmedSubscriptions(
  now: Date,
): Promise<number> {
  const db = getAdminDb();
  const cutoff = Timestamp.fromMillis(now.getTime() - UNCONFIRMED_RETENTION_MS);
  const candidates = await db
    .collection(COLLECTION)
    .where('confirm_expires_at', '<', cutoff)
    .select()
    .limit(RETENTION_SCAN_LIMIT)
    .get();

  let removed = 0;
  for (const candidate of candidates.docs) {
    const deleted = await db.runTransaction(async (tx) => {
      const data = (await tx.get(candidate.ref)).data();
      if (!data) {
        return false;
      }
      const expiresAt = data.confirm_expires_at;
      const stillExpired = isUnconfirmedPastRetention(
        {
          status: data.status,
          confirm_expires_at:
            expiresAt instanceof Timestamp ? expiresAt.toDate() : null,
        },
        now,
      );
      if (!stillExpired) {
        return false;
      }
      tx.delete(candidate.ref);
      tx.set(
        db.collection('users').doc(candidate.id),
        forgottenTopicsFields(),
        { merge: true },
      );
      return true;
    });
    if (deleted) {
      removed += 1;
    }
  }
  return removed;
}
