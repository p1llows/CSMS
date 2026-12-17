import axios from 'axios';
import { Eye, RefreshCw, Search } from 'lucide-react';
import React, { useEffect, useState, useCallback } from 'react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

const ACTION_META = {
  'auth.login': { label: 'Signed in', tone: 'neutral' },
  'user.create': { label: 'Created user', tone: 'success' },
  'user.update': { label: 'Updated user', tone: 'warning' },
  'user.delete': { label: 'Deleted user', tone: 'danger' },
  'user.bulk_upload': { label: 'Bulk uploaded users', tone: 'success' },
  'user.bulk_sync': { label: 'Bulk synced users', tone: 'warning' },
  'event.create': { label: 'Created event', tone: 'success' },
  'event.update': { label: 'Updated event', tone: 'warning' },
  'event.delete': { label: 'Deleted event', tone: 'danger' },
  'attendance.record': { label: 'Recorded attendance', tone: 'info' },
  'task.impromptu_submit': { label: 'Logged task', tone: 'info' },
  'task.application_update': { label: 'Reviewed application', tone: 'warning' },
  'term.rollover': { label: 'Rolled over term', tone: 'warning' },
  'term.delete': { label: 'Deleted archived term', tone: 'danger' },
  'settings.update_academic_year': { label: 'Updated term', tone: 'warning' },
  'settings.update_policies': { label: 'Updated policies', tone: 'warning' },
  'settings.update_announcement': { label: 'Updated announcement', tone: 'info' },
  'admin.export_data': { label: 'Exported data', tone: 'info' },
};

const TONE_CLASSES = {
  success: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
  warning: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
  danger: 'bg-rose-500/15 text-rose-700 dark:text-rose-400',
  info: 'bg-sky-500/15 text-sky-700 dark:text-sky-400',
  neutral: 'bg-muted text-muted-foreground',
};

function getActionMeta(action = '') {
  if (ACTION_META[action]) return ACTION_META[action];
  const lower = action.toLowerCase();
  const tone = lower.includes('delete') || lower.includes('reject')
    ? 'danger'
    : lower.includes('create') || lower.includes('approve')
    ? 'success'
    : lower.includes('update') || lower.includes('rollover')
    ? 'warning'
    : 'neutral';
  return {
    label: action.replace(/[._]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) || 'Action',
    tone,
  };
}

const FIELD_LABELS = {
  task_id: 'Task',
  task_title: 'Task Title',
  student_id: 'Student',
  student_number: 'Student ID',
  user_id: 'User',
  event_id: 'Event',
  hours_rendered: 'Hours Credited',
  hours_offered: 'Hours Offered',
  hours: 'Hours',
  rowCount: 'Rows Exported',
  format: 'Format',
  event_date: 'Event Date',
  event_name: 'Event',
  student_name: 'Student',
  supervisor_name: 'Supervisor',
  is_sbo: 'SBO Officer',
  year_level: 'Year Level',
};

function humanizeKey(key) {
  if (FIELD_LABELS[key]) return FIELD_LABELS[key];
  return String(key || '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatEntityType(entityType) {
  if (!entityType) return '—';
  return String(entityType)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatFieldValue(key, val) {
  if (val === null || val === undefined || val === '') return '—';
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  if (key === 'hours_rendered' || key === 'hours_offered' || key === 'hours') return `${val} hrs`;
  if (key.endsWith('_id') && (typeof val === 'number' || /^\d+$/.test(String(val)))) return `#${val}`;
  if (typeof val === 'object') {
    if (val.year || val.term) return [val.year, val.term].filter(Boolean).join(' · ');
    return JSON.stringify(val);
  }
  return String(val);
}

function buildDetailRows(details) {
  if (!details || typeof details !== 'object') return [];
  return Object.entries(details)
    .filter(([k, v]) => {
      if (k === 'changes' || v === null || v === undefined || v === '') return false;
      if (k === 'task_id' && details.task_title) return false;
      if (k === 'student_id' && details.student_name) return false;
      return true;
    })
    .map(([k, v]) => ({
      label: humanizeKey(k),
      value: formatFieldValue(k, v),
    }));
}

function formatChangeSummary(changes) {
  if (!Array.isArray(changes) || changes.length === 0) return '';
  return changes
    .slice(0, 2)
    .map((c) => `${humanizeKey(c.field)}: ${formatFieldValue(c.field, c.from)} → ${formatFieldValue(c.field, c.to)}`)
    .join(', ') + (changes.length > 2 ? ` (+${changes.length - 2} more)` : '');
}

function formatDetails(log) {
  const d = log?.details;
  if (!d || typeof d !== 'object' || Object.keys(d).length === 0) return '—';

  switch (log.action) {
    case 'admin.export_data':
      return `Exported ${d.rowCount ?? 0} rows as ${(d.format || 'csv').toUpperCase()}`;
    case 'term.rollover': {
      const next = d.next || {};
      return `Switched to ${next.year || ''} ${next.term || ''}`.trim();
    }
    case 'term.delete':
      return `Deleted ${d.year || ''} ${d.term || ''}`.trim();
    case 'settings.update_academic_year':
      return `${d.year || ''} ${d.term || ''}`.trim() || 'Updated term';
    case 'user.update': {
      const changeText = formatChangeSummary(d.changes);
      if (changeText) {
        return [d.name, changeText].filter(Boolean).join(' · ');
      }
      const who = [d.name, d.email ? `(${d.email})` : null].filter(Boolean).join(' ');
      return [d.role, who].filter(Boolean).join(' · ') || '—';
    }
    case 'user.create':
    case 'user.delete': {
      const who = [d.name, d.email ? `(${d.email})` : null].filter(Boolean).join(' ');
      return [d.role, who].filter(Boolean).join(' · ') || '—';
    }
    case 'event.create':
    case 'event.update':
    case 'event.delete':
      return [d.name, d.type, d.event_date].filter(Boolean).join(' · ') || '—';
    case 'attendance.record':
      return [d.student_name, d.event_name, d.status].filter(Boolean).join(' · ') || '—';
    case 'task.impromptu_submit':
      return [d.title, d.hours ? `${d.hours} hrs` : null].filter(Boolean).join(' · ') || '—';
    case 'task.application_completed':
    case 'task.application_approved':
    case 'task.application_rejected':
      return [
        d.task_title || (d.task_id ? `Task #${d.task_id}` : null),
        d.student_name || (d.student_id ? `Student #${d.student_id}` : null),
        d.hours_rendered !== undefined ? `${d.hours_rendered} hrs` : null,
      ].filter(Boolean).join(' · ') || '—';
    default: {
      const pairs = Object.entries(d)
        .filter(([, v]) => v !== null && v !== undefined && typeof v !== 'object')
        .slice(0, 3)
        .map(([k, v]) => `${humanizeKey(k)}: ${formatFieldValue(k, v)}`);
      return pairs.length ? pairs.join(' · ') : 'View details';
    }
  }
}

const ActivityLogs = () => {
  const [logs, setLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(true);
  const [logSearch, setLogSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [logEntity, setLogEntity] = useState('all');
  const [logRole, setLogRole] = useState('all');
  const [logPage, setLogPage] = useState(1);
  const [logLimit, setLogLimit] = useState(25);
  const [logPagination, setLogPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [selectedLog, setSelectedLog] = useState(null);
  const [showRawDetails, setShowRawDetails] = useState(false);

  const cardClass =
    'rounded-2xl border border-border/60 bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03),0_8px_24px_rgba(0,0,0,0.03)] dark:shadow-none overflow-hidden';

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(logSearch.trim());
    }, 250);
    return () => clearTimeout(t);
  }, [logSearch]);

  const fetchLogs = useCallback(async (pageOverride) => {
    try {
      setLogsLoading(true);
      const targetPage = pageOverride ?? logPage;
      const res = await axios.get('/api/admin/activity-logs', {
        params: {
          page: targetPage,
          limit: logLimit,
          search: debouncedSearch || undefined,
          entity_type: logEntity !== 'all' ? logEntity : undefined,
          actor_role: logRole !== 'all' ? logRole : undefined,
        },
      });
      setLogs(res.data?.logs || []);
      setLogPagination(res.data?.pagination || { page: 1, pages: 1, total: 0 });
    } catch (err) {
      console.error('Failed to fetch activity logs:', err);
    } finally {
      setLogsLoading(false);
    }
  }, [logPage, logLimit, debouncedSearch, logEntity, logRole]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground mb-1">
            Audit Trail
          </p>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">
            Activity Logs
          </h2>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => fetchLogs()}
          className="rounded-full px-4 gap-1.5 border-border/80"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </Button>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={logSearch}
            onChange={(e) => { setLogSearch(e.target.value); setLogPage(1); }}
            placeholder="Search by actor, action, or details..."
            className="pl-9 rounded-xl bg-card"
          />
        </div>
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
          <Select value={logRole} onValueChange={(v) => { setLogRole(v); setLogPage(1); }}>
            <SelectTrigger className="w-full sm:w-[150px] rounded-xl bg-card">
              <SelectValue placeholder="All Roles" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Roles</SelectItem>
              <SelectItem value="ADMIN">Admin</SelectItem>
              <SelectItem value="SBO">SBO</SelectItem>
              <SelectItem value="FACULTY">Faculty</SelectItem>
              <SelectItem value="STUDENT">Student</SelectItem>
            </SelectContent>
          </Select>
          <Select value={logEntity} onValueChange={(v) => { setLogEntity(v); setLogPage(1); }}>
            <SelectTrigger className="w-full sm:w-[180px] rounded-xl bg-card">
              <SelectValue placeholder="All Entities" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Entities</SelectItem>
              <SelectItem value="user">Users</SelectItem>
              <SelectItem value="event">Events</SelectItem>
              <SelectItem value="attendance">Attendance</SelectItem>
              <SelectItem value="task">Tasks</SelectItem>
              <SelectItem value="task_application">Task Applications</SelectItem>
              <SelectItem value="settings">Settings</SelectItem>
              <SelectItem value="system">System</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Table Card */}
      <Card className={cardClass}>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow className="border-border/60 hover:bg-transparent">
                <TableHead className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Timestamp</TableHead>
                <TableHead className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Actor</TableHead>
                <TableHead className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Action</TableHead>
                <TableHead className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Target</TableHead>
                <TableHead className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Details</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {logsLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-10 text-center text-sm text-muted-foreground">
                    Loading activity logs...
                  </TableCell>
                </TableRow>
              ) : logs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-10 text-center text-sm text-muted-foreground">
                    No activity logs found.
                  </TableCell>
                </TableRow>
              ) : (
                logs.map((log) => {
                  const meta = getActionMeta(log.action);
                  const summary = formatDetails(log);
                  const hasDetails = log.details && Object.keys(log.details).length > 0;
                  return (
                    <TableRow
                      key={log.id}
                      onClick={() => setSelectedLog(log)}
                      className="hover:bg-muted/35 transition-colors border-border/60 cursor-pointer"
                    >
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                        {new Date(log.created_at).toLocaleString()}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <span className="font-medium text-foreground text-sm">{log.actor_name || 'System'}</span>
                        {log.actor_role && (
                          <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-muted text-muted-foreground">
                            {log.actor_role}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium ${TONE_CLASSES[meta.tone]}`}>
                          {meta.label}
                        </span>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                        {log.entity_type || '—'}{log.entity_id ? ` #${log.entity_id}` : ''}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground max-w-xs truncate">
                        {summary}
                      </TableCell>
                      <TableCell className="text-right">
                        {hasDetails && (
                          <span className="inline-flex items-center justify-center w-7 h-7 rounded-full text-muted-foreground hover:text-foreground hover:bg-muted">
                            <Eye className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>

        <div className="px-4 py-3 border-t border-border/60 bg-muted/20 flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
          <div className="flex items-center gap-3">
            <span className="tabular-nums">{logPagination.total} total entries</span>
            <div className="flex items-center gap-1.5">
              <span>Rows:</span>
              <Select
                value={String(logLimit)}
                onValueChange={(v) => { setLogLimit(Number(v)); setLogPage(1); }}
              >
                <SelectTrigger className="h-7 w-[70px] rounded-full text-xs bg-card">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="10">10</SelectItem>
                  <SelectItem value="25">25</SelectItem>
                  <SelectItem value="50">50</SelectItem>
                  <SelectItem value="100">100</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" className="rounded-full h-7 px-3 text-xs" disabled={logPage <= 1} onClick={() => setLogPage((p) => p - 1)}>
              Prev
            </Button>
            <span className="tabular-nums">Page {logPagination.page} of {logPagination.pages}</span>
            <Button variant="outline" size="sm" className="rounded-full h-7 px-3 text-xs" disabled={logPage >= logPagination.pages} onClick={() => setLogPage((p) => p + 1)}>
              Next
            </Button>
          </div>
        </div>
      </Card>

      {/* Log Detail Inspector */}
      <Dialog
        open={Boolean(selectedLog)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedLog(null);
            setShowRawDetails(false);
          }
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{selectedLog ? getActionMeta(selectedLog.action).label : 'Activity Detail'}</DialogTitle>
            <DialogDescription>
              {selectedLog ? new Date(selectedLog.created_at).toLocaleString() : ''}
            </DialogDescription>
          </DialogHeader>
          {selectedLog && (() => {
            const detailRows = buildDetailRows(selectedLog.details);
            const summaryText = formatDetails(selectedLog);
            const hasRaw = selectedLog.details && Object.keys(selectedLog.details).length > 0;

            return (
              <div className="space-y-3 text-sm">
                <div className="grid grid-cols-2 gap-3 rounded-xl border border-border/60 bg-muted/30 p-3 text-xs">
                  <div>
                    <div className="text-muted-foreground">Performed by</div>
                    <div className="font-medium text-foreground mt-0.5">
                      {selectedLog.actor_name || 'System'} {selectedLog.actor_role ? `(${selectedLog.actor_role})` : ''}
                    </div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Affected Item</div>
                    <div className="font-medium text-foreground mt-0.5">
                      {formatEntityType(selectedLog.entity_type)}{selectedLog.entity_id ? ` #${selectedLog.entity_id}` : ''}
                    </div>
                  </div>
                </div>

                {summaryText && summaryText !== '—' && summaryText !== 'View details' && (
                  <div className="rounded-xl border border-primary/20 bg-primary/5 p-3 text-xs">
                    <div className="text-muted-foreground font-medium mb-0.5">Summary</div>
                    <div className="font-medium text-foreground">{summaryText}</div>
                  </div>
                )}

                {Array.isArray(selectedLog.details?.changes) && selectedLog.details.changes.length > 0 && (
                  <div className="rounded-xl border border-border/60 bg-background divide-y divide-border/60 px-3 text-xs">
                    <div className="py-2 font-semibold text-foreground">Changes Made</div>
                    {selectedLog.details.changes.map((c, idx) => (
                      <div key={`${c.field}-${idx}`} className="py-2 flex items-center justify-between gap-3">
                        <span className="text-muted-foreground">{humanizeKey(c.field)}</span>
                        <span className="font-medium text-right break-all">
                          <span className="text-muted-foreground line-through mr-1.5">
                            {formatFieldValue(c.field, c.from)}
                          </span>
                          <span className="text-foreground">→ {formatFieldValue(c.field, c.to)}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {detailRows.length > 0 ? (
                  <div className="rounded-xl border border-border/60 bg-background divide-y divide-border/60 px-3 text-xs">
                    {detailRows.map((row) => (
                      <div key={row.label} className="py-2 flex items-center justify-between gap-3">
                        <span className="text-muted-foreground">{row.label}</span>
                        <span className="font-medium text-foreground text-right break-all">{row.value}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-xl border border-border/60 bg-muted/30 p-3 text-xs text-muted-foreground">
                    No additional details recorded.
                  </div>
                )}

                {hasRaw && (
                  <div className="space-y-2">
                    <div className="text-right">
                      <button
                        type="button"
                        onClick={() => setShowRawDetails((prev) => !prev)}
                        className="text-xs text-muted-foreground hover:text-foreground underline cursor-pointer"
                      >
                        {showRawDetails ? 'Hide technical data' : 'View technical data'}
                      </button>
                    </div>
                    {showRawDetails && (
                      <pre className="rounded-xl border border-border/60 bg-muted/40 p-3 text-xs overflow-x-auto max-h-52 text-foreground">
                        {JSON.stringify(selectedLog.details, null, 2)}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default ActivityLogs;
