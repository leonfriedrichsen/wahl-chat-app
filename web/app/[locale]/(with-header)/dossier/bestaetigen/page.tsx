import ConfirmDossier from '@/components/dossier/confirm-dossier';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Dossier bestätigen',
  robots: 'noindex',
};

async function ConfirmDossierPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { token } = await searchParams;
  return <ConfirmDossier token={typeof token === 'string' ? token : ''} />;
}

export default ConfirmDossierPage;
