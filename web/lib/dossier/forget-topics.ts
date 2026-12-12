import 'server-only';

import { FieldValue } from 'firebase-admin/firestore';

/** The `users/{uid}` fields that exist only for a dossier: topics, note,
 * their consent and the chosen kinds. Without a dossier they serve nothing,
 * so ending one, or dropping an address that was never confirmed, deletes
 * them all. Written with `merge`, so it also works for a user who never
 * stored any. */
export function forgottenTopicsFields() {
  return {
    dossier_topics: FieldValue.delete(),
    dossier_topics_note: FieldValue.delete(),
    dossier_topics_consent: FieldValue.delete(),
    dossier_kinds: FieldValue.delete(),
  };
}
