/** The UTM source every page view and event from the installed app carries,
 * so the analytics dashboard can split app and browser on any metric. */
export const APP_UTM_SOURCE = 'app';

/** `url` marked as sent from the installed app. A source already in the URL
 * (a campaign link the app was opened with) is kept. */
export function tagAppUrl(url: string): string {
  const parsed = new URL(url);
  if (!parsed.searchParams.has('utm_source')) {
    parsed.searchParams.set('utm_source', APP_UTM_SOURCE);
  }
  return parsed.toString();
}

/** Query parameters that carry a secret and must never reach the analytics
 * provider, such as the dossier confirm link's one-time token. */
const SECRET_PARAMS = ['token'];

/** `url` without its secret query parameters. */
export function redactAnalyticsUrl(url: string): string {
  const parsed = new URL(url);
  const secret = SECRET_PARAMS.filter((name) => parsed.searchParams.has(name));
  if (secret.length === 0) {
    return url;
  }
  for (const name of secret) {
    parsed.searchParams.delete(name);
  }
  return parsed.toString();
}
