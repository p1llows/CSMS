import axios from 'axios';
import { 
  Home, 
  Calendar, 
  Users, 
  ClipboardList, 
  BarChart3, 
  Settings,
  LogOut,
  GraduationCap,
  Menu,
  X,
  SlidersHorizontal,
  Activity,
  Megaphone,
  Download,
  ArrowLeftRight
} from 'lucide-react';
import React, { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';

import { useAuth } from '../../context/AuthContext.jsx';
import { useTerm } from '../../context/TermContext.jsx';
import { cn, getInitials } from '../../lib/utils';
import ThemeToggle from './ThemeToggle.jsx';

const MOBILE_TAB_TITLES = {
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

const MobileSidebar = ({ activeTab, setActiveTab, onSwitchView }) => {
  const { user, logout, viewMode } = useAuth();
  const { allTerms, selectedTerm, isArchivedView, selectTerm } = useTerm();
  const [isOpen, setIsOpen] = useState(false);
  const [taskBadge, setTaskBadge] = useState(0);
  const [taskBadgeTab, setTaskBadgeTab] = useState('applications');
  const SEEN_KEY = 'task_seen_student_apps_v2';
  const loadSeenMap = () => {
    try {
      const raw = localStorage.getItem(SEEN_KEY);
      const obj = raw ? JSON.parse(raw) : {};
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj;
      if (Array.isArray(obj)) {
        const m = {};
        for (const id of obj) m[id] = true;
        return m;
      }
      return {};
    } catch { return {}; }
  };
  const saveSeenMap = (mapObj) => {
    try { localStorage.setItem(SEEN_KEY, JSON.stringify(mapObj || {})); } catch {}
  };

  const formatDisplayName = (u) => {
    const raw = (u?.name || '').toString().trim();
    if (raw) {
      if (raw.includes(',')) {
        const [last, rest] = raw.split(',');
        const parts = (rest || '').trim().split(/\s+/).filter(Boolean);
        const first = parts[0] || '';
        return `${first} ${(last || '').trim()}`.replace(/\s+/g, ' ').trim();
      } else {
        const parts = raw.split(/\s+/).filter(Boolean);
        if (parts.length === 1) return parts[0];
        const first = parts[0];
        const last = parts[parts.length - 1];
        return `${first} ${last}`.replace(/\s+/g, ' ').trim();
      }
    }
    return u?.email || 'User';
  };

  useEffect(() => {
    const loadBadge = async () => {
      try {
        const role = (user?.role || '').toString().toUpperCase();
        if (!role) return;
        if (role === 'STUDENT') {
          const res = await axios.get('/api/tasks/my-applications');
          const list = Array.isArray(res.data) ? res.data : [];
          const seenMap = loadSeenMap();
          const updated = list.filter(a => ['approved','rejected','completed'].includes((a.status || '').toLowerCase()));
          const unseenList = updated.filter((a) => {
            const key = String(a.id);
            const seenVal = Number(seenMap[key] || 0);
            const updatedAtMs = a.updated_at ? Date.parse(a.updated_at) : 0;
            return seenVal !== updatedAtMs;
          });
          setTaskBadge(unseenList.length);
          const hasRejected = unseenList.some((a) => (a.status || '').toLowerCase() === 'rejected');
          setTaskBadgeTab(hasRejected ? 'applications' : 'mytasks');
        } else {
          const res = await axios.get('/api/tasks/applications');
          const list = Array.isArray(res.data) ? res.data : [];
          const cnt = list.filter(a => (a.status || '').toLowerCase() === 'pending').length;
          setTaskBadge(cnt);
          setTaskBadgeTab('applications');
        }
      } catch (e) {
        setTaskBadge(0);
      }
    };
    loadBadge();
    const handler = () => loadBadge();
    window.addEventListener('tasks:refresh', handler);
    const id = setInterval(loadBadge, 10000);
    return () => { window.removeEventListener('tasks:refresh', handler); clearInterval(id); };
  }, [user]);

  const getMenuSections = () => {
    if (user?.role === 'STUDENT') {
      return [
        {
          label: 'Overview',
          items: [
            { id: 'dashboard', label: 'Dashboard', icon: Home },
            { id: 'events', label: 'Events and Calendar', icon: Calendar },
            { id: 'attendance', label: 'My Attendance', icon: Users },
            { id: 'tasks', label: 'Available Tasks', icon: ClipboardList },
          ],
        },
        {
          label: 'Settings',
          items: [{ id: 'settings', label: 'App Settings', icon: Settings }],
        },
      ];
    }

    const mainItems = [
      { id: 'dashboard', label: 'Dashboard', icon: Home },
      { id: 'events', label: 'Events and Calendar', icon: Calendar },
      { id: 'attendance', label: 'Attendance', icon: Users },
      { id: 'tasks', label: 'Tasks', icon: ClipboardList },
    ];
    const isAdmin = (user?.role || '').toString().toUpperCase() === 'ADMIN';
    if (isAdmin) {
      mainItems.splice(3, 0, { id: 'users', label: 'User Management', icon: Users });
      mainItems.push({ id: 'analytics', label: 'Analytics', icon: BarChart3 });
    }

    const settingsItems = isAdmin
      ? [
          { id: 'activity-logs', label: 'Activity Logs', icon: Activity },
          { id: 'policies', label: 'Policies & Defaults', icon: SlidersHorizontal },
          { id: 'announcements', label: 'Announcements', icon: Megaphone },
          { id: 'exports-term', label: 'Exports & Term', icon: Download },
          { id: 'settings', label: 'App Settings', icon: Settings },
        ]
      : [{ id: 'settings', label: 'App Settings', icon: Settings }];

    return [
      { label: 'Overview', items: mainItems },
      { label: 'Settings', items: settingsItems },
    ];
  };

  const menuSections = getMenuSections();

  const handleTabChange = (tabId) => {
    setActiveTab(tabId);
    // No auto-mark as seen here; Tasks page handles it per-tab
    setIsOpen(false);
  };
  // removed secondary effect; handled above with polling and event

  return (
    <>
      {/* Mobile Header */}
      <div className="lg:hidden bg-card/90 backdrop-blur-md shadow-sm border-b border-border px-4 py-2.5 flex items-center justify-between gap-2 sticky top-0 z-20">
        <div className="flex items-center gap-2.5 min-w-0">
          <img src="/logo.png" alt="CSMS Logo" className="h-9 w-9 object-contain shrink-0" />
          <div className="min-w-0">
            <h1 className="text-sm font-bold tracking-tight text-foreground truncate">
              {MOBILE_TAB_TITLES[activeTab] || 'CSMS'}
            </h1>
            {selectedTerm?.year && (
              <p className="text-[11px] text-muted-foreground truncate">
                AY {selectedTerm.year}{selectedTerm.term ? ` · ${selectedTerm.term}` : ''}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {user?.isSbo && (
            <button
              type="button"
              onClick={onSwitchView}
              title="Switch between Admin View and Student View"
              className="inline-flex items-center gap-1 h-8 px-2.5 rounded-full bg-primary/10 text-primary border border-primary/25 text-[11px] font-medium"
            >
              <ArrowLeftRight className="w-3 h-3 shrink-0" />
              <span>{viewMode === 'student' ? 'Student' : 'Admin'}</span>
            </button>
          )}
          <ThemeToggle className="h-9 w-9 rounded-lg" />
          <Sheet open={isOpen} onOpenChange={setIsOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Open menu" className="relative">
                <Menu className="w-5 h-5" />
                {taskBadge > 0 && (
                  <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-primary ring-2 ring-card" />
                )}
              </Button>
            </SheetTrigger>
          <SheetContent side="left" className="p-0 w-72 flex flex-col h-full bg-gradient-to-b from-[#E91E63] to-[#C2185B] text-white border-r border-[#C2185B]">
            <SheetHeader className="p-4 border-b border-white/15 text-left">
              <SheetTitle className="flex items-center gap-2.5 text-white">
                <img src="/logo.png" alt="CSMS Logo" className="h-10 w-10 object-contain shrink-0" />
                <span>CSMS</span>
              </SheetTitle>
              <SheetDescription className="sr-only">
                Navigation menu for CSMS
              </SheetDescription>
            </SheetHeader>

            {/* User Info */}
            <div className="p-4 border-b border-white/15">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 bg-white/20 border border-white/35 rounded-full flex items-center justify-center">
                  <span className="text-white font-semibold">
                    {getInitials(user?.name, user?.firstName ?? user?.first_name, user?.lastName ?? user?.last_name)}
                  </span>
                </div>
                <div className="min-w-0">
                  <p className="font-medium text-white truncate">
                    {formatDisplayName(user)}
                  </p>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <p className="text-xs text-white/75">{user?.role}</p>
                    {user?.isSbo && (
                      <span className="px-1.5 py-0.2 rounded-full bg-white/20 text-[10px] font-semibold text-white">
                        SBO
                      </span>
                    )}
                  </div>
                </div>
              </div>
              {allTerms.length > 1 && (
                <div className="mt-3 pt-3 border-t border-white/15">
                  <label className="block text-[10px] font-medium uppercase tracking-wider text-white/65 mb-1">
                    Academic Term {isArchivedView ? '· Archived' : ''}
                  </label>
                  <select
                    value={selectedTerm?.id || ''}
                    onChange={(e) => {
                      selectTerm(Number(e.target.value));
                      setIsOpen(false);
                    }}
                    className="w-full rounded-lg bg-white/15 border border-white/25 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-white/50"
                  >
                    {allTerms.map((t) => (
                      <option key={t.id} value={t.id} className="text-foreground bg-card">
                        {t.year} {t.term} {t.is_active ? '(Active)' : '(Archived)'}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Navigation */}
            <nav className="flex-1 py-2 px-3 space-y-5 overflow-y-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
              {menuSections.map((section) => (
                <div key={section.label} className="space-y-1">
                  <div className="px-3 pb-1 text-[11px] font-medium tracking-wider text-white/60 uppercase">
                    {section.label}
                  </div>
                  {section.items.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeTab === item.id;
                    return (
                      <Button
                        key={item.id}
                        variant="ghost"
                        aria-current={isActive ? 'page' : undefined}
                        className={cn(
                          'w-full justify-start text-left rounded-lg px-3 py-2.5 h-10 text-sm font-medium text-white/85',
                          'hover:bg-white/15 hover:text-white',
                          isActive && 'bg-primary-100 text-primary-800 hover:bg-primary-100/90 hover:text-primary-800 dark:bg-primary-200/90 dark:text-primary-900 dark:hover:bg-primary-200 dark:hover:text-primary-900 font-semibold shadow-sm'
                        )}
                        onClick={() => {
                          if (item.id === 'tasks' && taskBadge > 0) {
                            try { sessionStorage.setItem('csms_tasks_target_tab', taskBadgeTab); } catch {}
                            try { window.dispatchEvent(new CustomEvent('tasks:focus-tab', { detail: taskBadgeTab })); } catch {}
                          }
                          handleTabChange(item.id);
                        }}
                      >
                        <Icon className="w-5 h-5 mr-3" />
                        <span className="flex-1 text-left">{item.label}</span>
                        {item.id === 'tasks' && taskBadge > 0 && (
                          <span
                            onClick={(e) => {
                              e.stopPropagation();
                              try { sessionStorage.setItem('csms_tasks_target_tab', taskBadgeTab); } catch {}
                              try { window.dispatchEvent(new CustomEvent('tasks:focus-tab', { detail: taskBadgeTab })); } catch {}
                              handleTabChange('tasks');
                            }}
                            title="View notification"
                            className={cn(
                              'ml-auto inline-flex items-center justify-center min-w-[20px] h-5 px-2 rounded-full text-xs font-semibold cursor-pointer',
                              isActive ? 'bg-[#E91E63] text-white' : 'bg-white/25 text-white'
                            )}
                          >
                            {taskBadge}
                          </span>
                        )}
                      </Button>
                    );
                  })}
                </div>
              ))}
            </nav>

            {/* Footer */}
            <div className="p-3 border-t border-white/15 space-y-1">
              {user?.isSbo && (
                <Button
                  variant="ghost"
                  className="w-full justify-start text-left rounded-lg px-3 py-2.5 h-10 text-sm font-medium text-white bg-white/10 hover:bg-white/20"
                  onClick={() => {
                    if (onSwitchView) onSwitchView();
                    setIsOpen(false);
                  }}
                >
                  <ArrowLeftRight className="w-5 h-5 mr-3 shrink-0" />
                  <span className="flex-1 text-left truncate">
                    {viewMode === 'student' ? 'Switch to Admin View' : 'Switch to Student View'}
                  </span>
                </Button>
              )}
              <Button
                variant="ghost"
                className="w-full justify-start text-left rounded-lg px-3 py-2.5 h-10 text-sm font-medium text-pink-100 hover:text-white hover:bg-white/15"
                onClick={logout}
              >
                <LogOut className="w-5 h-5 mr-3 shrink-0" />
                <span className="flex-1 text-left truncate">Logout</span>
              </Button>
            </div>
          </SheetContent>
        </Sheet>
        </div>
      </div>
    </>
  );
};

export default MobileSidebar;
