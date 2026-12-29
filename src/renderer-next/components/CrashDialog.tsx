import { useEffect, useRef, useState } from 'react';
import { docsUrl, t } from '../../i18n';
import { useDialog } from '../state/dialog';
import { useGame } from '../state/game';
import { useToast } from '../state/toast';

function formatCrashMeta(info: any): string {
  const source: any = info || {};
  const lines: string[] = [];
  if (source.versionId) lines.push(t('ui.version_version', { version: source.versionId }));
  if (source.username) lines.push(t('ui.player_name', { name: source.username }));
  lines.push(
    t('ui.exit_code_code', {
      code: source.exitCode === null || source.exitCode === undefined ? t('ui.unknown') : source.exitCode,
    }),
  );
  if (source.durationSec !== null && source.durationSec !== undefined) {
    lines.push(t('ui.uptime_seconds_s', { seconds: source.durationSec }));
  }
  const reasons: Record<string, string> = {
    'exit-code': t('ui.the_game_process_exited_unexpectedly'),
    'crash-report': t('ui.a_crash_report_was_generated'),
    'exit-code-and-crash-report': t('ui.exited_unexpectedly_and_generated_a_crash_report'),
  };
  lines.push(t('ui.cause_reason', { reason: reasons[source.reason] || t('ui.unknown') }));
  if (source.crashReport) {
    lines.push(t('ui.crash_report_file', { file: String(source.crashReport).split(/[\\/]/).pop() }));
  }
  return lines.join('\n');
}

function formatCrashDetail(analysis: any, crashInfo: any): string {
  const lines: string[] = [];
  const causes: any[] = analysis && Array.isArray(analysis.causes) ? analysis.causes : [];
  if (causes.length) {
    lines.push(t('ui.analysis'));
    causes.forEach((cause: any, index: number): void => {
      lines.push(
        `${index + 1}. ${cause.title || t('ui.unknown_cause')}${cause.confidence === 'suspect' ? t('ui.inferred') : ''}`,
      );
      for (const line of String(cause.detail || '').split('\n')) lines.push(`   ${line}`);
      if (cause.evidence) {
        for (const line of String(cause.evidence).split('\n')) lines.push(`   ${t('ui.evidence_line', { line })}`);
      }
      lines.push('');
    });
  } else {
    lines.push(t('ui.no_clear_cause_was_found_in_the_logs'));
    lines.push('');
  }
  lines.push(formatCrashMeta(crashInfo));
  if (analysis && Array.isArray(analysis.errorLines) && analysis.errorLines.length) {
    lines.push('');
    lines.push(t('ui.error_lines_in_the_log'));
    for (const line of analysis.errorLines.slice(-8)) lines.push(`  ${line}`);
  }
  if (analysis && Array.isArray(analysis.analyzedFiles) && analysis.analyzedFiles.length) {
    lines.push('');
    lines.push(t('ui.logs_analyzed'));
    for (const file of analysis.analyzedFiles) {
      lines.push(`  ${String(file).split(/[\\/]/).pop()}`);
    }
  }
  return lines.join('\n');
}

export function CrashDialog() {
  const game = useGame();
  const { confirm } = useDialog();
  const { show: showToast } = useToast();
  const crashInfo = game.crashInfo;
  const [analysis, setAnalysis] = useState<any>(null);
  const [analysisReady, setAnalysisReady] = useState(false);
  const [exporting, setExporting] = useState(false);
  const tokenRef = useRef(0);

  useEffect(() => {
    const token: number = ++tokenRef.current;
    setAnalysis(null);
    setAnalysisReady(false);
    if (!crashInfo) return;

    if (!window.gpcl || !window.gpcl.analyzeCrash) {
      setAnalysisReady(true);
      return;
    }
    window.gpcl
      .analyzeCrash(crashInfo)
      .then((result: any): void => {
        if (token !== tokenRef.current) return;
        setAnalysis(result && result.success ? result.analysis : null);
        setAnalysisReady(true);
      })
      .catch((): void => {
        if (token !== tokenRef.current) return;
        setAnalysis(null);
        setAnalysisReady(true);
      });
  }, [crashInfo]);

  const causes: any[] = analysis && Array.isArray(analysis.causes) ? analysis.causes : [];

  const openDetails = (): void => {
    const message: string = analysisReady
      ? formatCrashDetail(analysis, crashInfo)
      : t('ui.crash_analysis_wait');
    void confirm({ title: t('ui.error_details'), message });
  };

  const exportReport = async (): Promise<void> => {
    if (!window.gpcl || !window.gpcl.exportErrorReport || exporting) return;
    setExporting(true);
    try {
      const result: any = await window.gpcl.exportErrorReport(crashInfo);
      if (result && result.success) {
        showToast('ui.error_report_exported', t('ui.report_export_hint'), 'success', 'report-exported');
      } else if (result && result.cancelled) {
        showToast('ui.export_cancelled', '', 'info', 'report-export-cancelled');
      } else {
        showToast('ui.export_failed', (result && result.error) || t('ui.unknown_error'), 'error');
      }
    } catch (error: any) {
      showToast('ui.export_failed', error?.message || t('ui.unknown_error'), 'error');
    } finally {
      setExporting(false);
    }
  };

  const helpUrl: string = docsUrl('mc-game/');

  return (
    <div id="crash-dialog-overlay" className={`dialog-overlay${crashInfo ? '' : ' hidden'}`}>
      <div className="dialog-box crash-dialog-box">
        <div className="dialog-header">
          <span className="dialog-icon crash-dialog-icon icon icon-x-circle" />
          <h3 className="dialog-title">{t('ui.minecraft_encountered_an_error')}</h3>
          <span className="crash-dialog-brand">GPCL</span>
        </div>
        <div className="dialog-body">
          <p className="dialog-message">{t('ui.sorry_your_game_ran_into_a_problem')}</p>
          <div id="crash-dialog-analysis" className="crash-dialog-analysis">
            {crashInfo &&
              (!analysisReady ? (
                <div className="crash-analysis-loading">{t('ui.analyzing_logs')}</div>
              ) : causes.length > 0 ? (
                <>
                  <div className="crash-analysis-heading">{t('ui.clues_found_in_the_logs')}</div>
                  <div className="crash-analysis-list">
                    {causes.slice(0, 2).map((cause: any, index: number) => (
                      <div key={index} className="crash-cause">
                        <div className="crash-cause-title">
                          {`${cause.title || t('ui.unknown_cause')}${cause.confidence === 'suspect' ? t('ui.inferred') : ''}`}
                        </div>
                        <div className="crash-cause-detail">{String(cause.detail || '')}</div>
                      </div>
                    ))}
                  </div>
                  {causes.length > 2 && (
                    <div className="crash-analysis-note">
                      {t('ui.count_more_clue_s_open_view_details', { count: causes.length - 2 })}
                    </div>
                  )}
                </>
              ) : (
                <div className="crash-analysis-note">
                  {t('ui.no_clear_cause_was_found_in_the_logs_open_the_log_yourself_or_export_an_1c9e0d')}
                </div>
              ))}
          </div>
          <p className="dialog-message">
            {t('ui.if_you_need_help_send_the_error_report_file_rather_than_a_screenshot_of_cd6013')}
          </p>
          <p className="dialog-message crash-dialog-more">
            <a
              href="#"
              id="crash-dialog-detail"
              onClick={(event) => {
                event.preventDefault();
                openDetails();
              }}
            >
              {t('ui.view_details')}
            </a>
          </p>
          <div className="crash-dialog-help">
            <span className="crash-dialog-help-label">{t('ui.gpcl_help')}</span>
            <a
              href={helpUrl}
              id="crash-dialog-help-link"
              className="crash-dialog-help-url"
              onClick={(event) => {
                event.preventDefault();
                void window.gpcl.openExternal(helpUrl);
              }}
            >
              {helpUrl.replace(/^https:\/\//, '')}
            </a>
          </div>
        </div>
        <div className="dialog-footer">
          <button
            id="crash-dialog-ok"
            className="dialog-btn dialog-btn-primary"
            type="button"
            onClick={game.clearCrash}
          >
            {t('ui.ok')}
          </button>
          <button
            id="crash-dialog-log"
            className="dialog-btn dialog-btn-secondary"
            type="button"
            onClick={() => void game.openLog(crashInfo?.gameDir)}
          >
            {t('ui.view_log')}
          </button>
          <button
            id="crash-dialog-export"
            className="dialog-btn dialog-btn-secondary"
            type="button"
            disabled={exporting}
            onClick={() => void exportReport()}
          >
            {exporting ? t('ui.exporting_report') : t('ui.export_error_report')}
          </button>
        </div>
      </div>
    </div>
  );
}
