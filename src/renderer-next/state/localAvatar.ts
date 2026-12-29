import { useCallback, useEffect, useState } from 'react';
import { t } from '../../i18n';
import { useToast } from './toast';

export function useLocalAvatar() {
  const { show: showToast } = useToast();
  const [url, setUrl] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const result: any = await window.gpcl.getAvatar();
      setUrl(result?.url || null);
    } catch {
      setUrl(null);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const pick = useCallback(async () => {
    try {
      const result: any = await window.gpcl.chooseAvatar();
      if (result?.cancelled) return;
      if (!result?.success) {
        showToast('ui.could_not_change_avatar', result?.error || '', 'error');
        return;
      }
      await refresh();
      showToast('ui.avatar_updated', result.compressed ? t('ui.large_image_compressed_and_saved') : t('ui.saved_to_users_avatar'), 'success');
    } catch (error: any) {
      showToast('ui.could_not_change_avatar', error?.message || '', 'error');
    }
  }, [refresh, showToast]);

  const reset = useCallback(async () => {
    try {
      const result: any = await window.gpcl.resetAvatar();
      if (!result?.success) {
        showToast('ui.could_not_reset_avatar', result?.error || '', 'error');
        return;
      }
      await refresh();
      showToast('ui.default_avatar_restored', '', 'success');
    } catch (error: any) {
      showToast('ui.could_not_reset_avatar', error?.message || '', 'error');
    }
  }, [refresh, showToast]);

  return { url, refresh, pick, reset };
}
