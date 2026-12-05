'use client';

import Logo from '@/components/chat/logo';
import {
  ResponsiveDialogDescription,
  ResponsiveDialogTitle,
} from '@/components/chat/responsive-drawer-dialog';
import GithubIcon from '@/components/icons/github-icon';
import GoogleIcon from '@/components/icons/google-icon';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { MailIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';

/**
 * What a briefing looks like: one sitting week, the matters on the reader's
 * topics, each with its result. The example is real (Bundestag, October
 * 2026) but trimmed, and marked as an example. It shows the briefing itself
 * rather than the email: the email only says that a briefing is ready, and
 * names no topic.
 */
function SampleBriefing() {
  const t = useTranslations('auth.weekly.sample');
  return (
    <div
      aria-hidden
      className="overflow-hidden rounded-lg border border-border bg-background text-left"
    >
      <div className="flex items-center gap-2 border-b border-border bg-muted px-3 py-2">
        <span className="flex size-[26px] shrink-0 items-center justify-center rounded-full bg-zinc-900">
          <Logo variant="small" className="size-3.5 text-white" />
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-[11px] font-bold">{t('heading')}</div>
          <div className="truncate text-[11px] text-muted-foreground">
            {t('subtitle')}
          </div>
        </div>
        <span className="text-[10px] font-bold text-muted-foreground">
          {t('badge')}
        </span>
      </div>
      <ul className="flex flex-col divide-y divide-border text-xs leading-snug">
        <li className="px-3.5 py-2.5">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            {t('topic1')}
          </div>
          <div className="font-semibold">{t('decision1')}</div>
          <div className="text-muted-foreground">{t('result1')}</div>
        </li>
        <li className="px-3.5 py-2.5 [mask-image:linear-gradient(180deg,#000_40%,transparent)]">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            {t('topic2')}
          </div>
          <div className="font-semibold">{t('decision2')}</div>
          <div className="text-muted-foreground">{t('result2')}</div>
        </li>
      </ul>
    </div>
  );
}

/**
 * The briefing sign-up: a sample briefing, the pitch, and the ways to sign
 * up, Google first. Holds no sign-in logic; the login form passes
 * its own handlers in.
 */
function WeeklySignup({
  onGoogle,
  onGithub,
  onEmail,
  onLogin,
  disabled,
}: {
  onGoogle: () => void;
  onGithub: () => void;
  onEmail: () => void;
  onLogin: () => void;
  disabled: boolean;
}) {
  const t = useTranslations('auth.weekly');
  return (
    <div className="flex flex-col gap-4 p-4 md:p-0">
      <SampleBriefing />
      <div className="flex flex-col gap-2">
        <ResponsiveDialogTitle className="text-left text-2xl font-extrabold leading-tight tracking-tight">
          {t('title')}
        </ResponsiveDialogTitle>
        <ResponsiveDialogDescription className="text-left text-[15px] text-muted-foreground">
          {t('pitch')}
        </ResponsiveDialogDescription>
      </div>
      <div className="flex flex-col gap-3">
        <Button
          type="button"
          className="h-11 w-full gap-2.5 text-[15px] font-semibold"
          onClick={onGoogle}
          disabled={disabled}
        >
          <span className="flex size-6 items-center justify-center rounded-full bg-white">
            <GoogleIcon className="!size-3.5" />
          </span>
          {t('google')}
        </Button>
        <div className="relative text-center text-sm after:absolute after:inset-0 after:top-1/2 after:z-0 after:border-t after:border-border">
          <span className="relative z-10 bg-background px-2 text-muted-foreground">
            {t('or')}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="outline"
            className="h-11 gap-2"
            onClick={onEmail}
            disabled={disabled}
          >
            <MailIcon className="size-4" aria-hidden />
            {t('email')}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-11 gap-2"
            onClick={onGithub}
            disabled={disabled}
          >
            <GithubIcon className="!size-4" />
            {t('github')}
          </Button>
        </div>
      </div>
      <p className="text-center text-xs text-muted-foreground">
        {t.rich('consent', {
          link: (chunks) => (
            <Link href="/datenschutz" target="_blank" className="underline">
              {chunks}
            </Link>
          ),
        })}
      </p>
      <p className="text-center text-sm text-muted-foreground">
        {t('already')}{' '}
        <Button
          type="button"
          variant="link"
          className="h-auto p-0 font-semibold text-foreground underline-offset-4"
          onClick={onLogin}
          disabled={disabled}
        >
          {t('login')}
        </Button>
      </p>
    </div>
  );
}

export default WeeklySignup;
