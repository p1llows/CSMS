import axios from 'axios';
import { Archive, Check, Download, Eye, FileSpreadsheet, Trash2 } from 'lucide-react';
import React, { useEffect, useState } from 'react';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useTerm } from '../../context/TermContext.jsx';

const SEMESTER_MAP = {
  '1': '1st Semester',
  '2': '2nd Semester',
  '3': '3rd Semester',
};

const normalizeTermToNumber = (term) => {
  const s = String(term || '').trim();
  if (s === '1' || s.toLowerCase().startsWith('1st')) return '1';
  if (s === '2' || s.toLowerCase().startsWith('2nd')) return '2';
  if (s === '3' || s.toLowerCase().startsWith('3rd')) return '3';
  return '';
};

const formatTermForSave = (val) => SEMESTER_MAP[val] || val || undefined;

const ExportsAndTerm = ({ onNavigate }) => {
  const { currentTerm, archivedTerms, selectTerm, refreshTerms, selectedTerm, resetToActiveTerm, isArchivedView } = useTerm();
  const [termsData, setTermsData] = useState({ current: {}, archived: [] });
  const [rolloverForm, setRolloverForm] = useState({
    year: '',
    term: '',
    start_date: '',
    end_date: '',
  });
  const [rollingOver, setRollingOver] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [termToDelete, setTermToDelete] = useState(null);
  const [deletingTerm, setDeletingTerm] = useState(false);
  const [termError, setTermError] = useState('');
  const [termSuccess, setTermSuccess] = useState('');
  const [exportingKey, setExportingKey] = useState('');
  const [exportError, setExportError] = useState('');
  const [acad, setAcad] = useState({ year: '', term: '', start_date: '', end_date: '' });
  const [savingAcad, setSavingAcad] = useState(false);
  const [acadError, setAcadError] = useState(null);
  const [acadSuccess, setAcadSuccess] = useState('');
  const [termMode, setTermMode] = useState('edit');

  const cardClass =
    'rounded-2xl border border-border/60 bg-card p-5 sm:p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03),0_8px_24px_rgba(0,0,0,0.03)] dark:shadow-none space-y-5';

  useEffect(() => {
    axios.get('/api/admin/terms')
      .then((res) => {
        if (res.data) {
          setTermsData({
            current: res.data.current || {},
            archived: Array.isArray(res.data.archived) ? res.data.archived : [],
          });
        }
      })
      .catch((err) => {
        console.error('Failed to fetch terms:', err);
        if (currentTerm?.year) {
          setTermsData({ current: currentTerm, archived: archivedTerms || [] });
        }
      });
  }, [currentTerm, archivedTerms]);

  useEffect(() => {
    axios.get('/api/settings/academic-year')
      .then((res) => {
        const s = res.data || {};
        setAcad({
          year: s.year || '',
          term: normalizeTermToNumber(s.term),
          start_date: s.start_date ? s.start_date.slice(0, 10) : '',
          end_date: s.end_date ? s.end_date.slice(0, 10) : '',
        });
      })
      .catch(() => {});
  }, [currentTerm]);

  const saveAcad = async () => {
    setSavingAcad(true);
    setAcadError(null);
    setAcadSuccess('');
    try {
      const payload = {
        year: acad.year,
        term: formatTermForSave(acad.term),
        start_date: acad.start_date || undefined,
        end_date: acad.end_date || undefined,
      };
      await axios.put('/api/settings/academic-year', payload);
      setAcadSuccess('Saved');
      window.dispatchEvent(new Event('settings:academic-updated'));
      await refreshTerms();
    } catch (e) {
      setAcadError(e?.response?.data?.error || 'Failed to save academic year');
    } finally {
      setSavingAcad(false);
    }
  };

  const handleExport = async (dataset, format) => {
    const key = `${dataset}-${format}`;
    setExportingKey(key);
    setExportError('');
    try {
      const res = await axios.get(`/api/admin/export/${dataset}`, {
        params: {
          format,
          ...(selectedTerm?.id ? { term_id: selectedTerm.id } : {}),
        },
        responseType: 'blob',
      });
      const mimeTypes = {
        json: 'application/json',
        xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        csv: 'text/csv;charset=utf-8',
      };
      const mimeType = mimeTypes[format] || 'application/octet-stream';
      const url = window.URL.createObjectURL(new Blob([res.data], { type: mimeType }));
      const link = document.createElement('a');
      link.href = url;
      const stamp = new Date().toISOString().slice(0, 10);
      link.setAttribute('download', `csms-${dataset}-${stamp}.${format}`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Export failed:', err);
      let msg = 'Failed to export dataset.';
      if (err?.response?.data instanceof Blob) {
        try {
          const text = await err.response.data.text();
          const parsed = JSON.parse(text);
          if (parsed?.error) msg = parsed.error;
        } catch {}
      } else if (err?.response?.data?.error) {
        msg = err.response.data.error;
      }
      setExportError(msg);
    } finally {
      setExportingKey('');
    }
  };

  const handleRollover = (e) => {
    e.preventDefault();
    if (!rolloverForm.year.trim()) return;
    setConfirmOpen(true);
  };

  const executeRollover = async () => {
    setConfirmOpen(false);
    setRollingOver(true);
    setTermError('');
    setTermSuccess('');
    try {
      const res = await axios.post('/api/admin/terms/rollover', {
        ...rolloverForm,
        term: formatTermForSave(rolloverForm.term) || '',
      });
      setTermsData({
        current: res.data.current || {},
        archived: res.data.archived || [],
      });
      setRolloverForm({ year: '', term: '', start_date: '', end_date: '' });
      setTermSuccess('Term rolled over and archived.');
      window.dispatchEvent(new Event('settings:academic-updated'));
      await refreshTerms();
    } catch (err) {
      setTermError(err?.response?.data?.error || 'Failed to roll over term.');
    } finally {
      setRollingOver(false);
    }
  };

  const executeDeleteArchivedTerm = async () => {
    if (!termToDelete?.id) return;
    const targetId = termToDelete.id;
    setDeletingTerm(true);
    setTermError('');
    setTermSuccess('');
    try {
      const res = await axios.delete(`/api/admin/terms/${targetId}`);
      setTermsData({
        current: res.data.current || {},
        archived: res.data.archived || [],
      });
      if (selectedTerm?.id === targetId) {
        resetToActiveTerm();
      }
      setTermToDelete(null);
      setTermSuccess('Archived term deleted.');
      window.dispatchEvent(new Event('settings:academic-updated'));
      await refreshTerms();
    } catch (err) {
      setTermError(err?.response?.data?.error || 'Failed to delete archived term.');
      setTermToDelete(null);
    } finally {
      setDeletingTerm(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground mb-1">
          Operations
        </p>
        <h2 className="text-2xl font-semibold tracking-tight text-foreground">
          Exports &amp; Term
        </h2>
      </div>

      {/* Section 1: Data Export / Backup */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start pt-6 border-t border-border/60">
        <div>
          <h3 className="text-base font-semibold text-foreground">Data Export &amp; Backup</h3>
          <p className="text-sm text-muted-foreground mt-1">
            Download CSV or JSON snapshots of users, events, attendance, service hours, and activity logs.
          </p>
        </div>
        <div className="lg:col-span-2">
          <Card className={cardClass}>
            <div className="divide-y divide-border/60">
              {exportError && (
                <div className="pb-3 text-xs text-destructive">{exportError}</div>
              )}
              {[
                { id: 'users', label: 'Users & Students', desc: 'All accounts, roles, year levels, and sections' },
                { id: 'events', label: 'Events & FRC', desc: 'Scheduled events, penalties, deductions, and formats' },
                { id: 'attendance', label: 'Attendance Records', desc: 'Full attendance statuses and 4-session check-ins' },
                { id: 'service_hours', label: 'Service Hours Ledger', desc: 'All credited task hours and adjustments' },
                { id: 'activity_logs', label: 'Activity Logs', desc: 'Latest 2,000 audit trail entries' },
              ].map((ds, idx) => (
                <div
                  key={ds.id}
                  className={`flex flex-wrap items-center justify-between gap-3 ${idx === 0 ? 'pb-3.5' : idx === 4 ? 'pt-3.5' : 'py-3.5'}`}
                >
                  <div>
                    <div className="text-sm font-medium text-foreground">{ds.label}</div>
                    <div className="text-xs text-muted-foreground">{ds.desc}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      className="rounded-full px-3.5 gap-1.5"
                      disabled={exportingKey === `${ds.id}-xlsx`}
                      onClick={() => handleExport(ds.id, 'xlsx')}
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      Excel
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="rounded-full px-3.5 gap-1.5 border-border/80"
                      disabled={exportingKey === `${ds.id}-csv`}
                      onClick={() => handleExport(ds.id, 'csv')}
                    >
                      <Download className="w-3.5 h-3.5" />
                      CSV
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="rounded-full px-3.5 gap-1.5 border-border/80"
                      disabled={exportingKey === `${ds.id}-json`}
                      onClick={() => handleExport(ds.id, 'json')}
                    >
                      JSON
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>

      {/* Section 2: Academic Term & Rollover */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start pt-6 border-t border-border/60">
        <div>
          <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
            <Archive className="w-4 h-4 text-muted-foreground" />
            Academic Term &amp; Rollover
          </h3>
          <p className="text-sm text-muted-foreground mt-1">
            Edit the active term details or archive the current term to start a new semester.
          </p>
          <p className="text-xs text-muted-foreground mt-3">
            Active term:{' '}
            <span className="font-semibold text-foreground">
              {(termsData.current?.year || currentTerm?.year)
                ? `${termsData.current?.year || currentTerm?.year} ${(termsData.current?.term ?? currentTerm?.term) || ''}`.trim()
                : 'Not set'}
            </span>
          </p>
        </div>
        <div className="lg:col-span-2">
          <Card className={cardClass}>
            <div className="inline-flex items-center rounded-full bg-muted p-1">
              <button
                type="button"
                onClick={() => { setTermMode('edit'); setTermError(''); setTermSuccess(''); }}
                className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors ${
                  termMode === 'edit'
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Edit Current Term
              </button>
              <button
                type="button"
                onClick={() => { setTermMode('rollover'); setAcadError(null); setAcadSuccess(''); }}
                className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors ${
                  termMode === 'rollover'
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Start New Term (Archive)
              </button>
            </div>

            {termMode === 'edit' ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">Academic Year</Label>
                    <Input
                      className="rounded-xl"
                      value={acad.year}
                      onChange={(e) => setAcad((p) => ({ ...p, year: e.target.value }))}
                      placeholder="e.g. 2025-2026"
                    />
                  </div>
                  <div>
                    <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">Term / Semester</Label>
                    <Select
                      value={acad.term}
                      onValueChange={(val) => setAcad((p) => ({ ...p, term: val }))}
                    >
                      <SelectTrigger className="rounded-xl bg-background">
                        <SelectValue placeholder="Select term (1–3)">
                          {acad.term ? SEMESTER_MAP[acad.term] || acad.term : 'Select term (1–3)'}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="1">1 — 1st Semester</SelectItem>
                        <SelectItem value="2">2 — 2nd Semester</SelectItem>
                        <SelectItem value="3">3 — 3rd Semester</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">Start Date (Optional)</Label>
                    <Input
                      type="date"
                      className="rounded-xl"
                      value={acad.start_date}
                      onChange={(e) => setAcad((p) => ({ ...p, start_date: e.target.value }))}
                    />
                  </div>
                  <div>
                    <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">End Date (Optional)</Label>
                    <Input
                      type="date"
                      className="rounded-xl"
                      value={acad.end_date}
                      onChange={(e) => setAcad((p) => ({ ...p, end_date: e.target.value }))}
                    />
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  Updates the active academic year and dates without archiving current records.
                </p>
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="text-xs">
                    {acadError && <span className="text-destructive">{acadError}</span>}
                    {acadSuccess && (
                      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                        <Check className="w-3.5 h-3.5" /> {acadSuccess}
                      </span>
                    )}
                  </div>
                  <Button onClick={saveAcad} disabled={savingAcad || isArchivedView} size="sm" className="rounded-full px-5">
                    {savingAcad ? 'Saving...' : 'Save Changes'}
                  </Button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleRollover} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">New Academic Year</Label>
                    <Input
                      className="rounded-xl"
                      value={rolloverForm.year}
                      onChange={(e) => setRolloverForm({ ...rolloverForm, year: e.target.value })}
                      placeholder="e.g. 2026-2027"
                      required
                    />
                  </div>
                  <div>
                    <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">New Term / Semester</Label>
                    <Select
                      value={rolloverForm.term}
                      onValueChange={(val) => setRolloverForm({ ...rolloverForm, term: val })}
                    >
                      <SelectTrigger className="rounded-xl bg-background">
                        <SelectValue placeholder="Select term (1–3)">
                          {rolloverForm.term ? SEMESTER_MAP[rolloverForm.term] || rolloverForm.term : 'Select term (1–3)'}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="1">1 — 1st Semester</SelectItem>
                        <SelectItem value="2">2 — 2nd Semester</SelectItem>
                        <SelectItem value="3">3 — 3rd Semester</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">Start Date</Label>
                    <Input
                      type="date"
                      className="rounded-xl"
                      value={rolloverForm.start_date}
                      onChange={(e) => setRolloverForm({ ...rolloverForm, start_date: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">End Date</Label>
                    <Input
                      type="date"
                      className="rounded-xl"
                      value={rolloverForm.end_date}
                      onChange={(e) => setRolloverForm({ ...rolloverForm, end_date: e.target.value })}
                    />
                  </div>
                </div>

                <p className="text-xs text-muted-foreground">
                  Previous term records are automatically archived and remain viewable read-only from the term switcher.
                </p>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="text-xs">
                    {termError && <span className="text-destructive">{termError}</span>}
                    {termSuccess && (
                      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                        <Check className="w-3.5 h-3.5" /> {termSuccess}
                      </span>
                    )}
                  </div>
                  <Button type="submit" disabled={rollingOver || isArchivedView} size="sm" className="rounded-full px-5">
                    {rollingOver ? 'Rolling over...' : 'Archive & Switch Term'}
                  </Button>
                </div>
              </form>
            )}

            {termsData.archived.length > 0 && (
              <div className="pt-4 border-t border-border/60 space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Archived Terms</h4>
                <div className="space-y-2 max-h-44 overflow-y-auto text-xs">
                  {termsData.archived.map((t, idx) => (
                    <div key={t.id || idx} className="flex items-center justify-between gap-3 rounded-xl bg-muted/40 px-3.5 py-2.5">
                      <div>
                        <span className="font-medium text-foreground">{t.year} {t.term}</span>
                        <span className="ml-2 text-muted-foreground">
                          ({t.summary?.events ?? 0} events · {t.summary?.task_hours_rendered ?? 0}h rendered)
                        </span>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-muted-foreground tabular-nums">
                          {t.archived_at ? new Date(t.archived_at).toLocaleDateString() : ''}
                        </span>
                        {t.id && (
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 rounded-full px-2.5 text-[11px] gap-1"
                              onClick={() => {
                                selectTerm(t.id);
                                onNavigate?.('dashboard');
                              }}
                            >
                              <Eye className="w-3 h-3" />
                              {selectedTerm?.id === t.id ? 'Viewing' : 'View'}
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={isArchivedView}
                              title={isArchivedView ? 'Switch to active term to delete' : 'Delete archived term'}
                              className="h-7 w-7 p-0 rounded-full text-muted-foreground hover:text-destructive"
                              onClick={() => setTermToDelete(t)}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Card>
        </div>
      </div>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Archive &amp; Switch Term?</AlertDialogTitle>
            <AlertDialogDescription>
              Archive the current term and switch to{' '}
              <span className="font-semibold text-foreground">
                {`${rolloverForm.year.trim()} ${rolloverForm.term.trim()}`.trim()}
              </span>
              ? Existing records will remain viewable read-only in the archive.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={executeRollover} disabled={rollingOver}>
              {rollingOver ? 'Rolling over...' : 'Archive & Switch Term'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={Boolean(termToDelete)} onOpenChange={(open) => { if (!open) setTermToDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Archived Term?</AlertDialogTitle>
            <AlertDialogDescription>
              Permanently delete{' '}
              <span className="font-semibold text-foreground">
                {termToDelete ? `${termToDelete.year} ${termToDelete.term}`.trim() : ''}
              </span>{' '}
              and all of its events, attendance, tasks, task applications, and service hours? This cannot be undone — export a CSV/JSON backup first if needed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingTerm}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={executeDeleteArchivedTerm}
              disabled={deletingTerm}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deletingTerm ? 'Deleting...' : 'Delete Term'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default ExportsAndTerm;
