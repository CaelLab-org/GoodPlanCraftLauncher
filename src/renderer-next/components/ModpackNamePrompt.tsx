import { useEffect, useRef } from 'react';
import { t } from '../../i18n';

export interface ModpackPromptState {
  file: string;
  value: string;
  resolve: (name: string | null) => void;
}

export function ModpackNamePrompt({
  prompt,
  onChange,
  onConfirm,
  onCancel,
}: {
  prompt: ModpackPromptState | null;
  onChange(value: string): void;
  onConfirm(name: string): void;
  onCancel(): void;
}) {
  const open: boolean = Boolean(prompt);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open]);

  const confirm = (): void => {
    const value: string = (prompt?.value || '').trim();
    if (!value) {
      inputRef.current?.focus();
      return;
    }
    onConfirm(value);
  };

  return (
    <div
      id="modpack-name-overlay"
      className={`mod-target-overlay${prompt ? '' : ' hidden'}`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div className="mod-target-dialog">
        <div className="mod-target-header">
          <h3>{t('ui.install_modpack')}</h3>
          <button
            id="modpack-name-close"
            className="mod-target-close"
            type="button"
            aria-label={t('ui.close')}
            onClick={onCancel}
          >
            <span className="icon icon-close" />
          </button>
        </div>
        <div id="modpack-name-file" className="mod-target-file">
          {prompt?.file || ''}
        </div>
        <label className="modpack-name-label" htmlFor="modpack-name-input">
          {t('ui.instance_name')}
        </label>
        <input
          ref={inputRef}
          id="modpack-name-input"
          className="modpack-name-input"
          type="text"
          maxLength={64}
          spellCheck={false}
          value={prompt?.value || ''}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              confirm();
            }
          }}
        />
        <div className="modpack-name-note">
          {t('ui.creates_a_new_version_with_its_own_folder_for_the_game_mods_and_saves_a_96cc71')}
        </div>
        <div className="mod-target-actions">
          <div className="mod-target-actions-right">
            <button id="modpack-name-cancel" className="mod-target-btn" type="button" onClick={onCancel}>
              {t('ui.cancel')}
            </button>
            <button
              id="modpack-name-confirm"
              className="mod-target-btn primary"
              type="button"
              onClick={confirm}
            >
              {t('ui.start_installation')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
