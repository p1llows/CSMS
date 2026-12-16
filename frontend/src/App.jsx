import axios from 'axios';
import React, { useState, useEffect, useCallback } from 'react';
import toast, { Toaster } from 'react-hot-toast';
import { BrowserRouter as Router } from 'react-router-dom';

import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

import AnnouncementBanner from './components/Layout/AnnouncementBanner.jsx';

import AnalyticsDashboard from './components/Analytics/AnalyticsDashboard.jsx';
import AttendanceManagement from './components/Attendance/AttendanceManagement.jsx';
import EventCalendar from './components/Calendar/EventCalendar.jsx';
import AdminDashboard from './components/Dashboard/AdminDashboard.jsx';
import StudentDashboard from './components/Dashboard/StudentDashboard.jsx';
import MobileSidebar from './components/Layout/MobileSidebar.jsx';
import Sidebar from './components/Layout/Sidebar.jsx';
import TopBar from './components/Layout/TopBar.jsx';
import TaskManagement from './components/Tasks/TaskManagement.jsx';
import UserManagement from './components/Users/UserManagement.jsx';
import { Archive } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { TermProvider, useTerm } from './context/TermContext.jsx';
import { ThemeProvider } from './context/ThemeContext.jsx';
import Login from './pages/Login.jsx';
import './index.css';
import Settings from './components/Settings/Settings.jsx';
import ActivityLogs from './components/Admin/ActivityLogs.jsx';
import PoliciesSettings from './components/Admin/PoliciesSettings.jsx';
import AnnouncementsManager from './components/Admin/AnnouncementsManager.jsx';
import ExportsAndTerm from './components/Admin/ExportsAndTerm.jsx';

const STUDENT_TABS = new Set(['dashboard', 'events', 'calendar', 'attendance', 'tasks', 'settings']);

const MainApp = () => {
  const { user, loading, toggleViewMode } = useAuth();
  const { selectedTerm, selectedTermId, isArchivedView, resetToActiveTerm } = useTerm();
  const [announcement, setAnnouncement] = useState(null);
  const [activeTab, setActiveTab] = useState(() => {
    try {
      return localStorage.getItem('activeTab') || 'dashboard';
    } catch {
      return 'dashboard';
    }
  });

  // Persist tab selection
  useEffect(() => {
    try { localStorage.setItem('activeTab', activeTab); } catch {}
  }, [activeTab]);

  // After login, force Dashboard once; on refresh stay where you are
  useEffect(() => {
    if (user) {
      try {
        const just = localStorage.getItem('justLoggedIn');
        if (just === '1') {
          setActiveTab('dashboard');
          localStorage.removeItem('justLoggedIn');
        }
      } catch {}
    }
  }, [user]);

  const handleSwitchView = useCallback(() => {
    const nextMode = toggleViewMode();
    if (!nextMode) return;
    if (nextMode === 'student' && !STUDENT_TABS.has(activeTab)) {
      setActiveTab('dashboard');
    }
    toast.success(nextMode === 'student' ? 'Switched to Student View' : 'Switched to Admin View');
  }, [toggleViewMode, activeTab]);

  // Global Alt + A shortcut for SBO officers to toggle Admin <-> Student View
  useEffect(() => {
    if (!user?.isSbo) return;
    const onKeyDown = (e) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && (e.key.toLowerCase() === 'a' || e.code === 'KeyA')) {
        e.preventDefault();
        handleSwitchView();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user?.isSbo, handleSwitchView]);

  useEffect(() => {
    const loadAnnouncement = async () => {
      try {
        const res = await axios.get('/api/settings/announcement');
        setAnnouncement(res.data || null);
      } catch {}
    };
    loadAnnouncement();
    window.addEventListener('announcement:refresh', loadAnnouncement);
    return () => window.removeEventListener('announcement:refresh', loadAnnouncement);
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex flex-col lg:flex-row">
        <div className="hidden lg:flex w-64 shrink-0 border-r border-border/60 bg-card/60 p-4 flex-col gap-6">
          <div className="flex items-center gap-3 px-2 pt-1">
            <Skeleton className="h-9 w-9 rounded-xl" />
            <div className="space-y-1.5 flex-1">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-3 w-28" />
            </div>
          </div>
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-9 w-full rounded-lg" />
            ))}
          </div>
        </div>
        <div className="flex-1 flex flex-col min-w-0">
          <div className="h-14 border-b border-border/60 bg-card/80 px-4 sm:px-8 flex items-center justify-between">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="h-7 w-20 rounded-full" />
          </div>
          <div className="p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto space-y-6">
            <div className="space-y-2">
              <Skeleton className="h-3 w-28" />
              <Skeleton className="h-7 w-56" />
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-28 rounded-2xl" />
              ))}
            </div>
            <Skeleton className="h-44 rounded-2xl" />
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Login />;
  }

  const renderContent = () => {
    const isStudent = String(user.role || '').toUpperCase() === 'STUDENT';
    switch (activeTab) {
      case 'dashboard':
        return isStudent
          ? <StudentDashboard onNavigate={setActiveTab} />
          : <AdminDashboard onNavigate={setActiveTab} />;
      case 'calendar':
        return <EventCalendar />;
      case 'events':
        return <EventCalendar />;
      case 'tasks':
        return <TaskManagement />;
      case 'attendance':
        return <AttendanceManagement />;
      case 'analytics':
        return (String(user.role || '').toUpperCase() === 'ADMIN')
          ? <AnalyticsDashboard />
          : (isStudent ? <StudentDashboard onNavigate={setActiveTab} /> : <AdminDashboard onNavigate={setActiveTab} />);
      case 'activity-logs':
        return (String(user.role || '').toUpperCase() === 'ADMIN')
          ? <ActivityLogs />
          : (isStudent ? <StudentDashboard onNavigate={setActiveTab} /> : <AdminDashboard onNavigate={setActiveTab} />);
      case 'policies':
        return (String(user.role || '').toUpperCase() === 'ADMIN')
          ? <PoliciesSettings />
          : (isStudent ? <StudentDashboard onNavigate={setActiveTab} /> : <AdminDashboard onNavigate={setActiveTab} />);
      case 'announcements':
        return (String(user.role || '').toUpperCase() === 'ADMIN')
          ? <AnnouncementsManager />
          : (isStudent ? <StudentDashboard onNavigate={setActiveTab} /> : <AdminDashboard onNavigate={setActiveTab} />);
      case 'exports-term':
        return (String(user.role || '').toUpperCase() === 'ADMIN')
          ? <ExportsAndTerm onNavigate={setActiveTab} />
          : (isStudent ? <StudentDashboard onNavigate={setActiveTab} /> : <AdminDashboard onNavigate={setActiveTab} />);
      case 'users':
      case 'students':
        return isStudent ? <StudentDashboard onNavigate={setActiveTab} /> : <UserManagement />;
      case 'settings':
        return <Settings />;
      default:
        return isStudent
          ? <StudentDashboard onNavigate={setActiveTab} />
          : <AdminDashboard onNavigate={setActiveTab} />;
    }
  };

  return (
    <div className="flex flex-col lg:flex-row h-[100dvh] overflow-hidden bg-background text-foreground">
      {/* Mobile Header and Sidebar */}
      <div className="lg:hidden shrink-0">
        <MobileSidebar activeTab={activeTab} setActiveTab={setActiveTab} onSwitchView={handleSwitchView} />
      </div>
      
      {/* Desktop Sidebar */}
      <div className="hidden lg:block">
        <Sidebar activeTab={activeTab} setActiveTab={setActiveTab} />
      </div>
      
      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
        <TopBar activeTab={activeTab} onSwitchView={handleSwitchView} />
        <main className="flex-1 overflow-y-auto overscroll-contain">
          <div className="p-4 sm:p-6 lg:p-8 max-w-[1600px] mx-auto">
            {isArchivedView && selectedTerm && (
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200">
                <div className="flex items-center gap-2">
                  <Archive className="h-4 w-4 shrink-0" />
                  <span>
                    Viewing archived term:{' '}
                    <strong className="font-semibold">
                      {selectedTerm.year} {selectedTerm.term}
                    </strong>{' '}
                    (Read-only — changes are disabled)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={resetToActiveTerm}
                  className="rounded-full bg-amber-600 px-3 py-1 text-[11px] font-medium text-white hover:bg-amber-700 transition-colors"
                >
                  Return to Active Term
                </button>
              </div>
            )}
            <AnnouncementBanner announcement={announcement} className="mb-5" />
            <div key={`${activeTab}-${selectedTermId || 'active'}-${user.role}`}>
              {renderContent()}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
};

function App() {
  return (
    <ThemeProvider>
      <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <AuthProvider>
          <TermProvider>
            <MainApp />
            <Toaster
              position="top-right"
              containerStyle={{ top: 68 }}
              toastOptions={{
                style: {
                  background: 'hsl(var(--card))',
                  color: 'hsl(var(--card-foreground))',
                  border: '1px solid hsl(var(--border))',
                  fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif',
                  borderRadius: '9999px',
                  fontSize: '0.8125rem',
                  fontWeight: 500,
                  padding: '8px 14px',
                  boxShadow: '0 4px 16px rgba(0, 0, 0, 0.08)',
                },
                success: {
                  iconTheme: {
                    primary: 'hsl(var(--primary))',
                    secondary: 'hsl(var(--primary-foreground))',
                  },
                },
              }}
            />
          </TermProvider>
        </AuthProvider>
      </Router>
    </ThemeProvider>
  );
}

export default App;
