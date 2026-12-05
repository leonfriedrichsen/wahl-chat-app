import DossierSettings from '@/components/dossier/dossier-settings';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Dossier-Einstellungen',
  robots: 'noindex',
};

function DossierSettingsPage() {
  return <DossierSettings />;
}

export default DossierSettingsPage;
