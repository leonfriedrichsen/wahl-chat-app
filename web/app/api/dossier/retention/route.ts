import { rejectUnlessBearer } from '@/lib/bearer-secret';
import { expireUnconfirmedSubscriptions } from '@/lib/dossier/retention-admin';
import { type NextRequest, NextResponse } from 'next/server';

// Vercel Cron calls this daily (`vercel.json`) with `CRON_SECRET` as bearer.
export const maxDuration = 300;

/** Deletes dossier addresses whose double opt-in was never completed. */
export async function GET(request: NextRequest) {
  const rejected = rejectUnlessBearer(request, 'CRON_SECRET');
  if (rejected) {
    return rejected;
  }
  try {
    const removed = await expireUnconfirmedSubscriptions(new Date());
    console.info('Expired unconfirmed dossier subscriptions', removed);
    return NextResponse.json({ removed });
  } catch (error) {
    console.error('Failed to expire unconfirmed dossier subscriptions', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 },
    );
  }
}
