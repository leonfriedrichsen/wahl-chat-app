'use client';

import { useAnonymousAuth } from '@/components/anonymous-auth';
import {
  ResponsiveDialog,
  ResponsiveDialogScrollContent,
  ResponsiveDialogTrigger,
} from '@/components/chat/responsive-drawer-dialog';
import DossierSignupButton from '@/components/dossier/dossier-signup-button';
import { isDossierSubscribed } from '@/lib/dossier/subscription';
import { dismissDossierOnboarding } from '@/lib/firebase/firebase';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import DossierOnboarding from './dossier-onboarding';
import { useDossierSubscription } from './use-dossier-subscription';

/**
 * "Dossier abonnieren" for a reader who is signed in but has no dossier yet: it
 * opens the onboarding directly, without the sign-in step. Signed-out readers
 * get the sign-up flow from the login button instead.
 *
 * The header button shows only in the installed app, in the place of
 * "Installier die App"; in the browser the menu offers it instead. The
 * component stays mounted there all the same, so the toast below still runs.
 *
 * Readers who joined the waitlist before the onboarding existed are told the
 * dossier is ready, but never interrupted: the button shows its dot, and a
 * toast offers the onboarding once. Dismissing the toast is remembered.
 */
function DossierSignedInEntry() {
  const { user } = useAnonymousAuth();
  const t = useTranslations('dossier.ready');
  const signedIn = !!user && !user.isAnonymous;
  const { subscription, loaded } = useDossierSubscription(
    signedIn ? user.uid : undefined,
  );
  const [isOpen, setIsOpen] = useState(false);
  const toastShown = useRef(false);

  const offer = signedIn && loaded && !isDossierSubscribed(subscription);
  const fromWaitlist =
    user?.briefings_waitlist === true && !user.dossiers_onboarding_dismissed_at;
  const uid = user?.uid;

  useEffect(() => {
    if (!offer || !fromWaitlist || !uid || toastShown.current) {
      return;
    }
    toastShown.current = true;
    const remember = () =>
      dismissDossierOnboarding(uid).catch((error) =>
        console.error('Could not record the dismissed dossier toast', error),
      );
    toast(t('title'), {
      description: t('description'),
      duration: 15_000,
      action: {
        label: t('action'),
        onClick: () => {
          remember();
          setIsOpen(true);
        },
      },
      // Only an explicit close counts; a toast that timed out unseen comes
      // back on the next visit.
      onDismiss: remember,
    });
  }, [offer, fromWaitlist, uid, t]);

  // Stays mounted while open: confirming the mail flips the subscription to
  // pending, which would otherwise unmount the dialog mid-step.
  if (!offer && !isOpen) {
    return null;
  }

  return (
    <ResponsiveDialog open={isOpen} onOpenChange={setIsOpen}>
      <ResponsiveDialogTrigger asChild>
        <DossierSignupButton
          highlight={fromWaitlist}
          className="pwa-app-only"
        />
      </ResponsiveDialogTrigger>
      <ResponsiveDialogScrollContent>
        <DossierOnboarding onDone={() => setIsOpen(false)} />
      </ResponsiveDialogScrollContent>
    </ResponsiveDialog>
  );
}

export default DossierSignedInEntry;
