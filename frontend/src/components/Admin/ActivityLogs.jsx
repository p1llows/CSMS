import axios from 'axios';
import { RefreshCw, Search } from 'lucide-react';
import React, { useEffect, useState, useCallback } from 'react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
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

const ActivityLogs = () => {
  const [logs, setLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(true);
  const [logSearch, setLogSearch] = useState('');
  const [logEntity, setLogEntity] = useState('all');
  const [logPage, setLogPage] = useState(1);
  const [logPagination, setLogPagination] = useState({ page: 1, pages: 1, total: 0 });

  const cardClass =
    'rounded-2xl border border-border/60 bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03),0_8px_24px_rgba(0,0,0,0.03)] dark:shadow-none overflow-hidden';

  const fetchLogs = useCallback(async (pageOverride) => {
    try {
      setLogsLoading(true);
      const targetPage = pageOverride ?? logPage;
      const res = await axios.get('/api/admin/activity-logs', {
        params: {
          page: targetPage,
          limit: 25,
          search: logSearch.trim() || undefined,
          entity_type: logEntity !== 'all' ? logEntity : undefined,
        },
      });
      setLogs(res.data?.logs || []);
      setLogPagination(res.data?.pagination || { page: 1, pages: 1, total: 0 });
    } catch (err) {
      console.error('Failed to fetch activity logs:', err);
    } finally {
      setLogsLoading(false);
    }
  }, [logPage, logSearch, logEntity]);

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
        <Select value={logEntity} onValueChange={(v) => { setLogEntity(v); setLogPage(1); }}>
          <SelectTrigger className="w-full sm:w-[190px] rounded-xl bg-card">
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
              </TableRow>
            </TableHeader>
            <TableBody>
              {logsLoading ? (
                <TableRow>
                  <TableCell colSpan={5} className="py-10 text-center text-sm text-muted-foreground">
                    Loading activity logs...
                  </TableCell>
                </TableRow>
              ) : logs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="py-10 text-center text-sm text-muted-foreground">
                    No activity logs recorded yet.
                  </TableCell>
                </TableRow>
              ) : (
                logs.map((log) => (
                  <TableRow key={log.id} className="hover:bg-muted/35 transition-colors border-border/60">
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
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-primary/10 text-primary">
                        {log.action}
                      </span>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {log.entity_type || '—'}{log.entity_id ? ` #${log.entity_id}` : ''}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground max-w-xs truncate" title={JSON.stringify(log.details)}>
                      {log.details && Object.keys(log.details).length > 0 ? JSON.stringify(log.details) : '—'}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>

        <div className="px-4 py-3 border-t border-border/60 bg-muted/20 flex items-center justify-between text-xs text-muted-foreground">
          <span className="tabular-nums">{logPagination.total} total entries</span>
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
    </div>
  );
};

export default ActivityLogs;
