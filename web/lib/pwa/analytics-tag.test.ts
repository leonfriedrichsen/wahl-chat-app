import { describe, expect, it } from 'bun:test';
import { redactAnalyticsUrl, tagAppUrl } from './analytics-tag';

describe('tagAppUrl', () => {
  it('marks a URL as sent from the app', () => {
    expect(tagAppUrl('https://wahl.chat/stimmts?tag=3')).toBe(
      'https://wahl.chat/stimmts?tag=3&utm_source=app',
    );
  });

  it('keeps a campaign source the app was opened with', () => {
    expect(tagAppUrl('https://wahl.chat/?utm_source=newsletter')).toBe(
      'https://wahl.chat/?utm_source=newsletter',
    );
  });
});

describe('redactAnalyticsUrl', () => {
  it('drops the dossier confirm token', () => {
    expect(
      redactAnalyticsUrl('https://wahl.chat/dossier/bestaetigen?token=abc123'),
    ).toBe('https://wahl.chat/dossier/bestaetigen');
  });

  it('keeps every other parameter', () => {
    expect(
      redactAnalyticsUrl('https://wahl.chat/en/?token=abc&item=x&via=push'),
    ).toBe('https://wahl.chat/en/?item=x&via=push');
  });

  it('leaves a URL without a secret untouched', () => {
    expect(redactAnalyticsUrl('https://wahl.chat/stimmts?tag=3')).toBe(
      'https://wahl.chat/stimmts?tag=3',
    );
  });
});
