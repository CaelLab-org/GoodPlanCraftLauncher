import { t } from '../../i18n';
import type { ResourceProjectType } from '../../types';

export type TargetChoice =
  | { kind: 'version'; id: string; root: string; label: string }
  | { kind: 'dir'; dir: string; label: string };

export interface TargetRow {
  key: string;
  choice: TargetChoice;
  blocked: boolean;
  id: string;
  meta: string;
  notes: string[];
  reasons: string[];
}

export interface TargetState {
  fileLabel: string;
  rows: TargetRow[];
  conflicts: Map<string, string[]>;
  selected: TargetChoice | null;
  customDir: string;
  emptyMessage: string;
  projectType: ResourceProjectType;
  version: any;
  item: any;
  resolve: (choice: TargetChoice | null) => void;
}

export function ModTargetPicker({
  target,
  onSelect,
  onChooseFolder,
  onCancel,
  onConfirm,
}: {
  target: TargetState | null;
  onSelect(choice: TargetChoice): void;
  onChooseFolder(): void;
  onCancel(): void;
  onConfirm(choice?: TargetChoice): void;
}) {
  const confirmLabel: string = target?.selected
    ? t('ui.install_to_name', {
        name: target.selected.kind === 'dir' ? t('ui.custom_folder') : target.selected.label,
      })
    : t('ui.install');

  return (
    <div
      id="mod-target-overlay"
      className={`mod-target-overlay${target ? '' : ' hidden'}`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div className="mod-target-dialog">
        <div className="mod-target-header">
          <h3>{t('ui.install_to_which_version')}</h3>
          <button
            id="mod-target-close"
            className="mod-target-close"
            type="button"
            aria-label={t('ui.close')}
            onClick={onCancel}
          >
            <span className="icon icon-close" />
          </button>
        </div>
        <div id="mod-target-file" className="mod-target-file">
          {target?.fileLabel || ''}
        </div>
        <div id="mod-target-list" className="mod-target-list">
          {target?.customDir && (
            <div
              className={`mod-target-item mod-target-custom${
                target.selected?.kind === 'dir' && target.selected.dir === target.customDir ? ' selected' : ''
              }`}
              data-key={`dir:${target.customDir}`}
              onClick={() => onSelect({ kind: 'dir', dir: target.customDir, label: target.customDir })}
            >
              <div className="mod-target-name">{t('ui.custom_folder')}</div>
              <div className="mod-target-meta">{target.customDir}</div>
            </div>
          )}
          {target?.rows.map((row) => (
            <div
              key={row.key}
              className={`mod-target-item${row.blocked ? ' incompatible' : ''}${
                target.selected &&
                target.selected.kind === 'version' &&
                row.choice.kind === 'version' &&
                target.selected.root === row.choice.root &&
                target.selected.id === row.choice.id
                  ? ' selected'
                  : ''
              }`}
              data-key={row.key}
              onClick={() => {
                if (!row.blocked) onSelect(row.choice);
              }}
              onDoubleClick={() => {
                if (!row.blocked) {
                  onSelect(row.choice);
                  onConfirm(row.choice);
                }
              }}
            >
              <div className="mod-target-name">
                <span>{row.id}</span>
                {row.reasons.length > 0 && <span className="mod-target-badge">{row.reasons.join(' · ')}</span>}
              </div>
              <div className="mod-target-meta">{row.meta}</div>
              {row.notes.length > 0 && (
                <div className="mod-target-notes">
                  {row.notes.map((note) => (
                    <span key={note}>{note}</span>
                  ))}
                </div>
              )}
            </div>
          ))}
          {target && target.rows.length === 0 && (
            <div className="mod-empty">{target.emptyMessage}</div>
          )}
        </div>
        <div className="mod-target-actions">
          <button id="mod-target-browse" className="mod-target-btn" type="button" onClick={onChooseFolder}>
            {t('ui.choose_folder')}
          </button>
          <div className="mod-target-actions-right">
            <button id="mod-target-cancel" className="mod-target-btn" type="button" onClick={onCancel}>
              {t('ui.cancel')}
            </button>
            <button
              id="mod-target-confirm"
              className="mod-target-btn primary"
              type="button"
              disabled={!target?.selected}
              onClick={() => onConfirm()}
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
