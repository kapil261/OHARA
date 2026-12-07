import { Page, PageHeader } from '../../components/ui';
import { usePt } from '../../i18n/patient';
import { useT } from '../../i18n/strings';
import { SettingsPanel } from '../settings/SettingsPanel';

export const PatientSettingsPage = () => {
  const t = useT();
  const p = usePt();
  return (
    <Page>
      <PageHeader eyebrow={t.settings} title={p.settingsTitle} lead={p.settingsLead} />
      <SettingsPanel />
    </Page>
  );
};
