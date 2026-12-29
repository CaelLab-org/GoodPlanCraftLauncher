import { useEffect, useRef } from 'react';
import { t } from '../../i18n';
import { useDialog } from '../state/dialog';
import { useSettings } from '../state/settings';

const RELEASE_VERSION = '2.0.0';
const RELEASE_LOG_KEYS = [
  'ui.whats_new_2_0_0_log_1',
  'ui.whats_new_2_0_0_log_2',
  'ui.whats_new_2_0_0_log_3',
  'ui.whats_new_2_0_0_log_4',
  'ui.whats_new_2_0_0_log_5',
  'ui.whats_new_2_0_0_log_6',
  'ui.whats_new_2_0_0_log_7',
  'ui.whats_new_2_0_0_log_8',
];

export function UpgradeNotice() {
  const { settings, update } = useSettings();
  const { confirm } = useDialog();
  const started = useRef(false);

  useEffect(() => {
    const firstRun = Boolean((window.gpcl as any)?.initialI18n?.firstRun);
    if (firstRun || !settings || started.current) return;
    if (settings.general?.whatsNewSeen === RELEASE_VERSION) return;
    started.current = true;

    const message = [
      t('ui.whats_new_2_0_0_title'),
      '',
      ...RELEASE_LOG_KEYS.map((key) => `• ${t(key)}`),
    ].join('\n');

    void (async () => {
      const acknowledged = await confirm({
        title: t('ui.goodplancraftlauncher_updated_to_version', { version: RELEASE_VERSION }),
        message,
        confirmText: t('ui.ok'),
        single: true,
      });
      if (!acknowledged) return;
      await update((draft) => {
        draft.general = draft.general || ({} as any);
        draft.general.whatsNewSeen = RELEASE_VERSION;
      });
    })();
  }, [confirm, settings, update]);

  return null;
}
