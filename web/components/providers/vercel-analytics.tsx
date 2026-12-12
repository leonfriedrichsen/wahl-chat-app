'use client';

import { redactAnalyticsUrl, tagAppUrl } from '@/lib/pwa/analytics-tag';
import { displayMode } from '@/lib/pwa/display-mode';
import { Analytics, type BeforeSendEvent } from '@vercel/analytics/react';

function beforeSend(event: BeforeSendEvent): BeforeSendEvent {
  const url = redactAnalyticsUrl(event.url);
  return {
    ...event,
    url: displayMode() === 'standalone' ? tagAppUrl(url) : url,
  };
}

/** Vercel Analytics, with the installed app's traffic marked and secrets in
 * the URL removed. */
export default function VercelAnalytics() {
  return <Analytics beforeSend={beforeSend} />;
}
