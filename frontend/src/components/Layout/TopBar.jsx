import { Archive, ArrowLeftRight, CalendarDays, Check, ChevronDown } from 'lucide-react';
import React from 'react';

import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

import { useAuth } from '../../context/AuthContext.jsx';
import { useTerm } from '../../context/TermContext.jsx';
import ThemeToggle from './ThemeToggle.jsx';

const TAB_TITLES = {
  dashboard: 'Dashboard',
  events: 'Events & Calendar',
  calendar: 'Events & Calendar',
  attendance: 'Attendance',
  users: 'User Management',
  students: 'User Management',
  tasks: 'Tasks',
  analytics: 'Analytics',
  'activity-logs': 'Activity Logs',
  policies: 'Policies & Defaults',
  announcements: 'Announcements',
  'exports-term': 'Exports & Term',
  settings: 'Settings',
};

const TopBar = ({ activeTab, onSwitchView }) => {
  const { user, viewMode } = useAuth();
  const { allTerms, selectedTerm, isArchivedView, selectTerm } = useTerm();

  const title = TAB_TITLES[activeTab] || 'Dashboard';
  const roleLabel = (user?.role || '').toString().toUpperCase();
  const formatTermLabel = (t) =>
    t?.year ? `AY ${t.year}${t.term ? ` · ${t.term}` : ''}` : 'No Term';

  return (
    <header className="hidden lg:flex h-14 shrink-0 items-center justify-between border-b border-border/60 bg-card/80 backdrop-blur-md px-8 sticky top-0 z-20">
      <div className="flex items-center gap-3">
        <h1 className="text-base font-semibold tracking-tight text-foreground">{title}</h1>
        {selectedTerm?.year && allTerms.length <= 1 && (
          <Badge variant="secondary" className="font-normal gap-1.5 text-xs border-0">
            <CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />
            <span>{formatTermLabel(selectedTerm)}</span>
          </Badge>
        )}
        {selectedTerm?.year && allTerms.length > 1 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs transition-colors border ${
                  isArchivedView
                    ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30 hover:bg-amber-500/15'
                    : 'bg-secondary text-secondary-foreground border-transparent hover:bg-secondary/80'
                }`}
              >
                {isArchivedView ? (
                  <Archive className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <CalendarDays className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                )}
                <span>{formatTermLabel(selectedTerm)}</span>
                {isArchivedView && (
                  <span className="ml-0.5 text-[10px] font-semibold uppercase tracking-wider opacity-80">
                    Archived
                  </span>
                )}
                <ChevronDown className="h-3 w-3 opacity-60" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-64">
              <DropdownMenuLabel className="text-[11px] uppercase tracking-wider text-muted-foreground">
                Switch Academic Term
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              {allTerms.map((t) => {
                const isSelected = t.id === selectedTerm?.id;
                return (
                  <DropdownMenuItem
                    key={t.id}
                    onClick={() => selectTerm(t.id)}
                    className="flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="flex flex-col min-w-0">
                      <span className="text-xs font-medium truncate">
                        {t.year} {t.term}
                      </span>
                      <span className="text-[10px] text-muted-foreground">
                        {t.is_active ? 'Active term' : 'Archived (Read-only)'}
                      </span>
                    </div>
                    {isSelected && <Check className="h-3.5 w-3.5 text-primary shrink-0" />}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      <div className="flex items-center gap-2">
        {user?.isSbo && (
          <button
            type="button"
            onClick={onSwitchView}
            title="Switch between Admin View and Student View"
            className="inline-flex items-center gap-1.5 h-7 px-3 rounded-full bg-primary/10 hover:bg-primary/15 text-primary border border-primary/25 text-xs font-medium transition-colors"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span>{viewMode === 'student' ? 'Student View' : 'Admin View'}</span>
          </button>
        )}
        <ThemeToggle className="h-8 w-8 rounded-full hover:bg-muted" />
        {roleLabel && (
          <span className="inline-flex items-center h-7 px-3 rounded-full bg-muted text-muted-foreground text-[11px] font-medium tracking-wider">
            {roleLabel}
          </span>
        )}
      </div>
    </header>
  );
};

export default TopBar;
