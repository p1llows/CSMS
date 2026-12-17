import axios from 'axios';
import { 
  Home, 
  Calendar, 
  Users, 
  ClipboardList, 
  BarChart3, 
  Settings,
  LogOut,
  CheckSquare,
  SlidersHorizontal,
  Activity,
  Megaphone,
  Download
} from 'lucide-react';
import React, { useEffect, useState, useCallback } from 'react';

import { Button } from '@/components/ui/button';

import { useAuth } from '../../context/AuthContext.jsx';
import { cn, getInitials } from '../../lib/utils';

const Sidebar = ({ activeTab, setActiveTab }) => {
  const { user, logout } = useAuth();
  const [taskBadge, setTaskBadge] = useState(0);
  const [taskBadgeTab, setTaskBadgeTab] = useState('applications');
  const SEEN_KEY = 'task_seen_student_apps_v2';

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

  const loadSeenMap = () => {
    try {
      const raw = localStorage.getItem(SEEN_KEY);
      const obj = raw ? JSON.parse(raw) : {};
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj;
      // migrate legacy array of ids to map with true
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

  const loadBadge = useCallback(async () => {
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
  }, [user]);

  useEffect(() => { loadBadge(); }, [loadBadge]);

  // Allow other components to trigger refresh
  useEffect(() => {
    const handler = () => loadBadge();
    window.addEventListener('tasks:refresh', handler);
    window.addEventListener('focus', handler);
    return () => { window.removeEventListener('tasks:refresh', handler); window.removeEventListener('focus', handler); };
  }, [activeTab, loadBadge]);

  // Periodic polling to detect new notifications across users (simple fallback instead of websockets)
  useEffect(() => {
    const id = setInterval(() => { loadBadge(); }, 5000);
    return () => clearInterval(id);
  }, [loadBadge]);

  const getMenuSections = () => {
    if (user?.role === 'STUDENT') {
      return [
        {
          label: 'Overview',
          items: [
            { id: 'dashboard', label: 'Dashboard', icon: Home },
            { id: 'events', label: 'Events and Calendar', icon: Calendar },
            { id: 'attendance', label: 'My Attendance', icon: CheckSquare },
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
      { id: 'attendance', label: 'Attendance', icon: CheckSquare },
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

  return (
    <div className="bg-gradient-to-b from-[#E91E63] to-[#C2185B] text-white border-r border-[#C2185B] h-screen w-64 flex flex-col shrink-0">
      {/* Header */}
      <div className="px-5 py-5 border-b border-white/15 flex items-center gap-3">
        <img src="/logo.png" alt="CSMS Logo" className="h-11 w-11 object-contain shrink-0" />
        <div className="min-w-0">
          <h1 className="text-lg font-bold tracking-tight text-white leading-tight">CSMS</h1>
          <p className="text-xs text-white/80 truncate">Community Service Monitor</p>
        </div>
      </div>

      {/* User Info */}
      <div className="px-4 py-3.5 border-b border-white/15">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 bg-white/20 border border-white/35 rounded-full flex items-center justify-center shrink-0">
            <span className="text-white text-xs font-semibold">
              {getInitials(user?.name, user?.firstName ?? user?.first_name, user?.lastName ?? user?.last_name)}
            </span>
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-white truncate">
              {formatDisplayName(user)}
            </p>
            <p className="text-[11px] font-medium uppercase tracking-wider text-white/75">{user?.role}</p>
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 py-3 px-3 space-y-5 overflow-y-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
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
                    'w-full justify-start text-left rounded-lg px-3 py-2.5 h-10 text-sm font-medium text-white/85 transition-colors',
                    'hover:bg-white/15 hover:text-white',
                    isActive && 'bg-primary-100 text-primary-800 hover:bg-primary-100/90 hover:text-primary-800 dark:bg-primary-200/90 dark:text-primary-900 dark:hover:bg-primary-200 dark:hover:text-primary-900 font-semibold shadow-sm'
                  )}
                  onClick={() => {
                    if (item.id === 'tasks' && taskBadge > 0) {
                      try { sessionStorage.setItem('csms_tasks_target_tab', taskBadgeTab); } catch {}
                      try { window.dispatchEvent(new CustomEvent('tasks:focus-tab', { detail: taskBadgeTab })); } catch {}
                    }
                    setActiveTab(item.id);
                  }}
                >
                  <Icon className="w-4 h-4 mr-3 shrink-0" />
                  <span className="flex-1 text-left truncate">{item.label}</span>
                  {item.id === 'tasks' && taskBadge > 0 && (
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        try { sessionStorage.setItem('csms_tasks_target_tab', taskBadgeTab); } catch {}
                        try { window.dispatchEvent(new CustomEvent('tasks:focus-tab', { detail: taskBadgeTab })); } catch {}
                        setActiveTab('tasks');
                      }}
                      title="View notification"
                      className={cn(
                        'ml-auto inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-semibold cursor-pointer',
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
        <Button
          variant="ghost"
          className="w-full justify-start text-left rounded-lg px-3 py-2.5 h-10 text-sm font-medium text-pink-100 hover:text-white hover:bg-white/15"
          onClick={logout}
        >
          <LogOut className="w-4 h-4 mr-3 shrink-0" />
          <span className="flex-1 text-left truncate">Logout</span>
        </Button>
      </div>
    </div>
  );
};

export default Sidebar;
