import axios from 'axios';
import { Plus, Users, Clock, MapPin, Calendar, CheckCircle, X, Edit, Trash2, ClipboardList, ChevronDown, ChevronUp } from 'lucide-react';
import React, { useState, useEffect } from 'react';

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';

import { useAuth } from '../../context/AuthContext.jsx';
import { useTerm } from '../../context/TermContext.jsx';

const EmptySectionCard = ({ icon: Icon, title, description, actionLabel, onAction }) => (
  <Card className="rounded-2xl border border-dashed border-border/80 bg-card/60 shadow-none h-full">
    <CardContent className="py-7 px-4 min-h-[188px] flex flex-col items-center justify-center text-center gap-2.5">
      <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center text-muted-foreground">
        <Icon className="w-4 h-4" />
      </div>
      <div className="space-y-0.5 max-w-xs">
        <p className="text-sm font-medium text-foreground">{title}</p>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
      {actionLabel && onAction && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onAction}
          className="rounded-full px-3.5 h-7 text-xs mt-0.5"
        >
          {actionLabel}
        </Button>
      )}
    </CardContent>
  </Card>
);

const TaskManagement = () => {
  const { user } = useAuth();
  const { isArchivedView } = useTerm();
  const role = (user?.role || '').toUpperCase();
  const [tasks, setTasks] = useState([]);
  const [myApplications, setMyApplications] = useState([]);
  const [adminApplications, setAdminApplications] = useState([]);
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [showLogTaskModal, setShowLogTaskModal] = useState(false);
  const [supervisors, setSupervisors] = useState([]);
  const [peerStudents, setPeerStudents] = useState([]);
  const [policies, setPolicies] = useState({ allow_student_logged_tasks: true, max_impromptu_hours: 8 });
  const [loading, setLoading] = useState(true);
  const [editingTask, setEditingTask] = useState(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [activeTab, setActiveTab] = useState(role === 'STUDENT' ? 'available' : 'all');
  // Confirmations
  const [showDeleteTask, setShowDeleteTask] = useState(false);
  const [taskToDelete, setTaskToDelete] = useState(null);
  const [showWithdrawConfirm, setShowWithdrawConfirm] = useState(false);
  const [applicationToWithdraw, setApplicationToWithdraw] = useState(null);
  const [applyingIds, setApplyingIds] = useState({});
  // Notification dialog (shadcn Dialog)
  const [notice, setNotice] = useState({ open: false, title: '', message: '' });
  // Notifications / badges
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

  useEffect(() => {
    fetchTasks();
    axios.get('/api/settings/policies')
      .then((res) => { if (res.data) setPolicies((p) => ({ ...p, ...res.data })); })
      .catch(() => {});
    if (role === 'STUDENT') {
      fetchMyApplications();
      fetchSupervisors();
      fetchPeerStudents();
    } else if (role === 'ADMIN' || role === 'FACULTY') {
      fetchAdminApplications();
    }
  }, [role, activeTab]);

  const fetchPeerStudents = async () => {
    try {
      const res = await axios.get('/api/tasks/students');
      setPeerStudents(Array.isArray(res.data) ? res.data : []);
    } catch (error) {
      console.error('Failed to fetch peer students:', error);
    }
  };

  const fetchSupervisors = async () => {
    try {
      const res = await axios.get('/api/tasks/supervisors');
      setSupervisors(Array.isArray(res.data) ? res.data : []);
    } catch (error) {
      console.error('Failed to fetch supervisors:', error);
    }
  };

  // When student views Applications/My Tasks, mark current approved/rejected/completed as seen (store last updated_at)
  useEffect(() => {
    if (role !== 'STUDENT') return;
    if (!['applications', 'mytasks'].includes(activeTab)) return;
    const map = loadSeenMap();
    for (const a of myApplications) {
      const st = (a.status || '').toLowerCase();
      if (st === 'approved' || st === 'rejected' || st === 'completed') {
        map[String(a.id)] = a.updated_at ? Date.parse(a.updated_at) : 0;
      }
    }
    saveSeenMap(map);
    // notify sidebar to refresh badge
    try { window.dispatchEvent(new Event('tasks:refresh')); } catch {}
  }, [activeTab, role, myApplications]);

  // Ensure correct default tab after user loads (or jump to notification target tab)
  useEffect(() => {
    if (!user) return;
    const validTabs = role === 'STUDENT'
      ? ['available', 'applications', 'mytasks']
      : ['all', 'available', 'applications'];

    let targetTab = null;
    try {
      const stored = sessionStorage.getItem('csms_tasks_target_tab');
      if (stored && validTabs.includes(stored)) {
        targetTab = stored;
        sessionStorage.removeItem('csms_tasks_target_tab');
      }
    } catch {}

    setActiveTab(prev => {
      if (targetTab) return targetTab;
      if (validTabs.includes(prev)) return prev;
      return role === 'STUDENT' ? 'available' : 'all';
    });

    const onFocusTab = (e) => {
      const next = e?.detail;
      if (next && validTabs.includes(next)) {
        try { sessionStorage.removeItem('csms_tasks_target_tab'); } catch {}
        setActiveTab(next);
      }
    };
    window.addEventListener('tasks:focus-tab', onFocusTab);
    return () => window.removeEventListener('tasks:focus-tab', onFocusTab);
  }, [role, user]);

  const fetchTasks = async () => {
    try {
      const params = activeTab === 'available' ? { available: 'true' } : {};
      const response = await axios.get('/api/tasks', { params });
      setTasks(response.data);
    } catch (error) {
      console.error('Failed to fetch tasks:', error);
    } finally {
      setLoading(false);
    }
  };

  const getRenderedHours = (a) => {
    if (!a) return null;
    const getNestedNumber = (obj, path) => {
      const parts = path.split('.');
      let cur = obj;
      for (const part of parts) {
        if (cur == null) return null;
        cur = cur[part];
      }
      if (cur === undefined || cur === null || cur === '') return null;
      const n = Number(cur);
      return (!Number.isNaN(n) && Number.isFinite(n)) ? n : null;
    };

    const paths = [
      'hours_rendered',
      'hoursRendered',
      'rendered_hours',
      'renderedHours',
      'total_hours',
      'totalHours',
      'hours',
      'report.hours_rendered',
      'report.rendered_hours',
      'report.hours',
      'completion.hours_rendered',
      'completion.rendered_hours',
      'completion.hours',
      'verification.hours_rendered',
      'verification.rendered_hours',
      'verification.hours',
    ];
    let found = null;
    for (const p of paths) {
      const n = getNestedNumber(a, p);
      if (n !== null) { found = n; break; }
    }
    const isCompleted = String(a.status || '').toLowerCase() === 'completed';
    const offered = getNestedNumber(a, 'hours_offered') ?? getNestedNumber(a, 'hoursOffered');
    if (isCompleted) {
      // If rendered is missing or zero, prefer offered hours when available
      if (found === null || found === 0) {
        if (offered !== null && offered > 0) return offered;
        // hide instead of showing 0h
        return null;
      }
      return found;
    }
    return found;
  };

  const deleteTask = async (taskId) => {
    try {
      await axios.delete(`/api/tasks/${taskId}`);
      fetchTasks();
      if (activeTab === 'applications' && (role === 'ADMIN' || role === 'FACULTY')) {
        fetchAdminApplications();
      }
    } catch (error) {
      console.error('Failed to delete task:', error);
      setNotice({ open: true, title: 'Delete Failed', message: error?.response?.data?.error || 'Failed to delete task' });
    } finally {
      setShowDeleteTask(false);
      setTaskToDelete(null);
    }
  };

  const fetchMyApplications = async () => {
    try {
      const response = await axios.get('/api/tasks/my-applications');
      setMyApplications(response.data);
    } catch (error) {
      console.error('Failed to fetch applications:', error);
    }
  };

  const fetchAdminApplications = async () => {
    try {
      const response = await axios.get('/api/tasks/applications');
      setAdminApplications(response.data);
    } catch (error) {
      console.error('Failed to fetch admin applications:', error);
    }
  };

  const applyForTask = async (taskId) => {
    try {
      setApplyingIds(prev => ({ ...prev, [taskId]: true }));
      await axios.post(`/api/tasks/${taskId}/apply`);
      // Success: refresh data and give quick feedback
      await Promise.all([fetchTasks(), fetchMyApplications()]);
      // notify badges to refresh
      try { window.dispatchEvent(new Event('tasks:refresh')); } catch {}
      setNotice({ open: true, title: 'Application Submitted', message: 'Application submitted. You can track it under My Applications.' });
    } catch (error) {
      console.error('Failed to apply for task:', error);
      setNotice({ open: true, title: 'Apply Failed', message: error?.response?.data?.error || 'Failed to apply for task' });
    } finally {
      setApplyingIds(prev => { const next = { ...prev }; delete next[taskId]; return next; });
    }
  };

  const withdrawApplication = async (applicationId) => {
    try {
      await axios.delete(`/api/tasks/applications/${applicationId}`);
      fetchTasks();
      fetchMyApplications();
    } catch (error) {
      console.error('Failed to withdraw application:', error);
      setNotice({ open: true, title: 'Withdraw Failed', message: error?.response?.data?.error || 'Failed to withdraw' });
    } finally {
      setShowWithdrawConfirm(false);
      setApplicationToWithdraw(null);
    }
  };

  const updateApplicationStatus = async (applicationId, status, hoursRendered, remarks) => {
    try {
      await axios.put(`/api/tasks/applications/${applicationId}`, {
        status,
        hoursRendered: status === 'completed' ? (Number(hoursRendered) || 0) : undefined,
        remarks
      });
      fetchAdminApplications();
      // Also refresh tasks to reflect updated participant counts
      fetchTasks();
      try { window.dispatchEvent(new Event('tasks:refresh')); } catch {}
    } catch (error) {
      console.error('Failed to update application:', error);
      setNotice({ open: true, title: 'Update Failed', message: error?.response?.data?.error || 'Failed to update' });
    }
  };

  const TaskModal = () => {
    const [formData, setFormData] = useState({
      title: '',
      description: '',
      hoursOffered: 1,
      maxParticipants: 1,
      location: '',
      taskDate: '',
      startTime: '',
      endTime: ''
    });

    const handleSubmit = async (e) => {
      e.preventDefault();
      try {
        const payload = {
          title: formData.title,
          description: formData.description || undefined,
          hoursOffered: Number(formData.hoursOffered) || 1,
          maxParticipants: Number(formData.maxParticipants) || 1,
          location: formData.location || undefined,
          taskDate: formData.taskDate || undefined,
          startTime: formData.startTime || undefined,
          endTime: formData.endTime || undefined,
        };
        await axios.post('/api/tasks', payload);
        fetchTasks();
        setShowTaskModal(false);
        setFormData({
          title: '',
          description: '',
          hoursOffered: 1,
          maxParticipants: 1,
          location: '',
          taskDate: '',
          startTime: '',
          endTime: ''
        });
      } catch (error) {
        console.error('Failed to create task:', error);
      }
    };

    return (
      <Dialog open={showTaskModal} onOpenChange={setShowTaskModal}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create New Task</DialogTitle>
            <DialogDescription>Provide task details below.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <Label className="mb-1 inline-block">Task Title</Label>
              <Input
                type="text"
                value={formData.title}
                onChange={(e) => setFormData({...formData, title: e.target.value})}
                required
              />
            </div>

      {/* Info Dialog */}
      <Dialog open={notice.open} onOpenChange={(o) => setNotice(prev => ({ ...prev, open: o }))}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{notice.title || 'Notice'}</DialogTitle>
            {notice.message && <DialogDescription>{notice.message}</DialogDescription>}
          </DialogHeader>
          <div className="flex justify-end pt-2">
            <Button type="button" onClick={() => setNotice(prev => ({ ...prev, open: false }))}>OK</Button>
          </div>
        </DialogContent>
      </Dialog>

            <div>
              <Label className="mb-1 inline-block">Description (optional)</Label>
              <textarea
                className="w-full border border-input bg-background text-foreground rounded-md px-3 py-2"
                rows="3"
                value={formData.description}
                onChange={(e) => setFormData({...formData, description: e.target.value})}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label className="mb-1 inline-block">Hours Offered</Label>
                <Input
                  type="number"
                  min="1"
                  value={formData.hoursOffered}
                  onChange={(e) => setFormData({...formData, hoursOffered: parseInt(e.target.value)})}
                  required
                />
              </div>
              <div>
                <Label className="mb-1 inline-block">Max Participants</Label>
                <Input
                  type="number"
                  min="1"
                  value={formData.maxParticipants}
                  onChange={(e) => setFormData({...formData, maxParticipants: parseInt(e.target.value)})}
                  required
                />
              </div>
            </div>

            <div>
              <Label className="mb-1 inline-block">Location</Label>
              <Input
                type="text"
                value={formData.location}
                onChange={(e) => setFormData({...formData, location: e.target.value})}
              />
            </div>

            <div>
              <Label className="mb-1 inline-block">Task Date</Label>
              <Input
                type="date"
                value={formData.taskDate}
                onChange={(e) => setFormData({...formData, taskDate: e.target.value})}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label className="mb-1 inline-block">Start Time</Label>
                <Input
                  type="time"
                  value={formData.startTime}
                  onChange={(e) => setFormData({...formData, startTime: e.target.value})}
                />
              </div>
              <div>
                <Label className="mb-1 inline-block">End Time</Label>
                <Input
                  type="time"
                  value={formData.endTime}
                  onChange={(e) => setFormData({...formData, endTime: e.target.value})}
                />
              </div>
            </div>

            <div className="flex justify-end space-x-3 pt-2">
              <Button type="button" variant="ghost" onClick={() => setShowTaskModal(false)}>Cancel</Button>
              <Button type="submit">Create Task</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    );
  };

  const LogCompletedTaskModal = () => {
    const [formData, setFormData] = useState({
      title: '',
      description: '',
      supervisorId: '',
      supervisorName: '',
      hoursOffered: 1,
      location: '',
      taskDate: new Date().toISOString().slice(0, 10),
      participantIds: [],
    });
    const [peerSearch, setPeerSearch] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [formError, setFormError] = useState('');

    const togglePeer = (id) => {
      setFormData((prev) => ({
        ...prev,
        participantIds: prev.participantIds.includes(id)
          ? prev.participantIds.filter((x) => x !== id)
          : [...prev.participantIds, id],
      }));
    };

    const filteredPeers = peerStudents.filter((s) => {
      const q = peerSearch.trim().toLowerCase();
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        (s.student_id || '').toLowerCase().includes(q) ||
        (s.section || '').toLowerCase().includes(q)
      );
    });

    const handleSubmit = async (e) => {
      e.preventDefault();
      setFormError('');
      try {
        setSubmitting(true);
        const isOther = formData.supervisorId === '__other__';
        await axios.post('/api/tasks/impromptu', {
          title: formData.title,
          description: formData.description,
          supervisorId: !isOther && formData.supervisorId ? Number(formData.supervisorId) : undefined,
          supervisorName: isOther ? formData.supervisorName : undefined,
          hoursOffered: Math.max(1, parseInt(formData.hoursOffered, 10) || 1),
          location: formData.location || undefined,
          taskDate: formData.taskDate || undefined,
          participantIds: formData.participantIds,
        });
        await fetchMyApplications();
        setShowLogTaskModal(false);
        setActiveTab('applications');
        try { window.dispatchEvent(new Event('tasks:refresh')); } catch {}
        setNotice({
          open: true,
          title: 'Task Submitted',
          message: 'Your completed task has been submitted for teacher/admin verification.',
        });
      } catch (error) {
        console.error('Failed to log completed task:', error);
        setFormError(error?.response?.data?.error || 'Failed to submit completed task');
      } finally {
        setSubmitting(false);
      }
    };

    return (
      <Dialog open={showLogTaskModal} onOpenChange={setShowLogTaskModal}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Log Completed Task</DialogTitle>
            <DialogDescription>
              Submit a task you already completed for a teacher, SBO officer, or staff to verify and credit your service hours.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-3.5">
            {formError && (
              <div className="text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-md p-2.5">
                {formError}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <Label className="mb-1 inline-block">Task Title</Label>
                <Input
                  type="text"
                  placeholder="e.g. Cleaned Computer Lab 2"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  required
                />
              </div>

              <div className="sm:col-span-2">
                <Label className="mb-1 inline-block">Supervisor (Teacher / SBO)</Label>
                <select
                  value={formData.supervisorId}
                  onChange={(e) => setFormData({ ...formData, supervisorId: e.target.value })}
                  required
                  className="h-10 w-full rounded-md border border-input bg-background text-foreground px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">Select teacher, SBO, or staff...</option>
                  {supervisors.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.role})
                    </option>
                  ))}
                  <option value="__other__">Other (enter name)</option>
                </select>
              </div>

              {formData.supervisorId === '__other__' && (
                <div className="sm:col-span-2">
                  <Label className="mb-1 inline-block">Supervisor Name</Label>
                  <Input
                    type="text"
                    placeholder="Enter supervisor's full name"
                    value={formData.supervisorName}
                    onChange={(e) => setFormData({ ...formData, supervisorName: e.target.value })}
                    required
                  />
                </div>
              )}

              <div>
                <Label className="mb-1 inline-block">Equivalent Hours</Label>
                <Input
                  type="number"
                  min="1"
                  max={policies.max_impromptu_hours || 8}
                  value={formData.hoursOffered}
                  onChange={(e) => setFormData({ ...formData, hoursOffered: e.target.value })}
                  required
                />
              </div>

              <div>
                <Label className="mb-1 inline-block">Date Completed</Label>
                <Input
                  type="date"
                  value={formData.taskDate}
                  onChange={(e) => setFormData({ ...formData, taskDate: e.target.value })}
                />
              </div>

              <div className="sm:col-span-2">
                <Label className="mb-1 inline-block">Location (optional)</Label>
                <Input
                  type="text"
                  placeholder="e.g. CCS Lab 2"
                  value={formData.location}
                  onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                />
              </div>

              <div className="sm:col-span-2">
                <Label className="mb-1 inline-block">What You Did</Label>
                <textarea
                  rows="2"
                  placeholder="Briefly describe the task completed..."
                  className="w-full border border-input bg-background text-foreground rounded-md px-3 py-2 text-sm"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  required
                />
              </div>

              <div className="sm:col-span-2 space-y-2">
                <Label className="inline-block">Colleagues / Teammates (optional)</Label>
                {formData.participantIds.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {formData.participantIds.map((pid) => {
                      const peer = peerStudents.find((s) => s.id === pid);
                      if (!peer) return null;
                      return (
                        <button
                          key={pid}
                          type="button"
                          onClick={() => togglePeer(pid)}
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-primary/15 text-primary hover:bg-primary/25"
                        >
                          <span>{peer.name}</span>
                          <X className="w-3 h-3" />
                        </button>
                      );
                    })}
                  </div>
                )}
                <Input
                  type="text"
                  placeholder="Search classmates by name, ID, or section..."
                  value={peerSearch}
                  onChange={(e) => setPeerSearch(e.target.value)}
                />
                <div className="max-h-28 overflow-y-auto rounded-md border border-input bg-background divide-y divide-border/50">
                  {filteredPeers.length === 0 ? (
                    <div className="px-3 py-2 text-xs text-muted-foreground">No matching students</div>
                  ) : (
                    filteredPeers.slice(0, 30).map((s) => {
                      const selected = formData.participantIds.includes(s.id);
                      return (
                        <label
                          key={s.id}
                          className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs cursor-pointer hover:bg-muted/40"
                        >
                          <span className="truncate text-foreground">
                            {s.name}
                            {s.student_id ? ` (${s.student_id})` : ''}
                            {s.section ? ` · ${s.year_level || ''}${s.section}` : ''}
                          </span>
                          <input
                            type="checkbox"
                            checked={selected}
                            onChange={() => togglePeer(s.id)}
                            className="h-3.5 w-3.5 accent-primary shrink-0"
                          />
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            <div className="flex justify-end space-x-3 pt-2">
              <Button type="button" variant="ghost" onClick={() => setShowLogTaskModal(false)}>Cancel</Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? 'Submitting...' : 'Submit for Verification'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    );
  };

  const EditTaskModal = ({ task }) => {
    const [formData, setFormData] = useState({
      title: task.title || '',
      description: task.description || '',
      hoursOffered: task.hours_offered || 1,
      maxParticipants: task.max_participants || 1,
      location: task.location || '',
      taskDate: task.task_date ? new Date(task.task_date).toISOString().slice(0, 10) : '',
      startTime: task.start_time || '',
      endTime: task.end_time || '',
      status: task.status || 'open',
    });

    const handleSubmit = async (e) => {
      e.preventDefault();
      try {
        const payload = {
          title: formData.title,
          description: formData.description,
          hoursOffered: Number(formData.hoursOffered) || 1,
          maxParticipants: Number(formData.maxParticipants) || 1,
          location: formData.location || undefined,
          taskDate: formData.taskDate || undefined,
          startTime: formData.startTime || undefined,
          endTime: formData.endTime || undefined,
          status: formData.status,
        };
        await axios.put(`/api/tasks/${task.id}`, payload);
        fetchTasks();
        setShowEditModal(false);
        setEditingTask(null);
      } catch (error) {
        console.error('Failed to update task:', error);
        setNotice({ open: true, title: 'Update Failed', message: error?.response?.data?.error || 'Failed to update task' });
      }
    };

    return (
      <Dialog open={showEditModal} onOpenChange={(open) => { setShowEditModal(open); if (!open) setEditingTask(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Task</DialogTitle>
            <DialogDescription>Update the task details below.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <Label className="mb-1 inline-block">Task Title</Label>
              <Input type="text" value={formData.title} onChange={(e) => setFormData({ ...formData, title: e.target.value })} required />
            </div>
            <div>
              <Label className="mb-1 inline-block">Description</Label>
              <textarea className="w-full border border-input bg-background text-foreground rounded-md px-3 py-2" rows="3" value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label className="mb-1 inline-block">Hours Offered</Label>
                <Input type="number" min="1" value={formData.hoursOffered} onChange={(e) => setFormData({ ...formData, hoursOffered: parseInt(e.target.value) })} required />
              </div>
              <div>
                <Label className="mb-1 inline-block">Max Participants</Label>
                <Input type="number" min="1" value={formData.maxParticipants} onChange={(e) => setFormData({ ...formData, maxParticipants: parseInt(e.target.value) })} required />
              </div>
            </div>
            <div>
              <Label className="mb-1 inline-block">Location</Label>
              <Input type="text" value={formData.location} onChange={(e) => setFormData({ ...formData, location: e.target.value })} />
            </div>
            <div>
              <Label className="mb-1 inline-block">Task Date</Label>
              <Input type="date" value={formData.taskDate} onChange={(e) => setFormData({ ...formData, taskDate: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label className="mb-1 inline-block">Start Time</Label>
                <Input type="time" value={formData.startTime} onChange={(e) => setFormData({ ...formData, startTime: e.target.value })} />
              </div>
              <div>
                <Label className="mb-1 inline-block">End Time</Label>
                <Input type="time" value={formData.endTime} onChange={(e) => setFormData({ ...formData, endTime: e.target.value })} />
              </div>
            </div>
            <div>
              <Label className="mb-1 inline-block">Status</Label>
              <select className="w-full border border-input bg-background text-foreground rounded-md px-3 py-2" value={formData.status} onChange={(e) => setFormData({ ...formData, status: e.target.value })}>
                <option value="open">open</option>
                <option value="in_progress">in_progress</option>
                <option value="completed">completed</option>
                <option value="cancelled">cancelled</option>
              </select>
            </div>
            <div className="flex justify-end space-x-3 pt-2">
              <Button type="button" variant="ghost" onClick={() => { setShowEditModal(false); setEditingTask(null); }}>Cancel</Button>
              <Button type="submit">Save Changes</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-end gap-4">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground mb-1">
            Service Opportunities
          </p>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">
            Task Management
          </h2>
        </div>
        {user && role !== 'STUDENT' && (
          <Button onClick={() => setShowTaskModal(true)} disabled={isArchivedView} size="sm" className="rounded-full px-4 gap-1.5">
            <Plus className="w-3.5 h-3.5" />
            Create Task
          </Button>
        )}
        {user && role === 'STUDENT' && policies.allow_student_logged_tasks !== false && (
          <Button onClick={() => setShowLogTaskModal(true)} disabled={isArchivedView} size="sm" className="rounded-full px-4 gap-1.5 w-full sm:w-auto">
            <Plus className="w-3.5 h-3.5" />
            Log Completed Task
          </Button>
        )}
      </div>

      {/* Tabs */}
      <div>
        <nav className="grid grid-cols-3 w-full sm:w-auto sm:inline-flex items-center rounded-full bg-muted p-1">
          {role === 'STUDENT' ? (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('available')}
                className={`px-2 sm:px-3.5 py-1.5 rounded-full font-medium text-xs text-center whitespace-nowrap transition-colors ${
                  activeTab === 'available'
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Available Tasks
              </button>
              {(() => {
                const seenMap = loadSeenMap();
                const updated = myApplications.filter(a => ['approved','rejected','completed'].includes((a.status || '').toLowerCase()));
                const unseenList = updated.filter(a => {
                  const key = String(a.id);
                  const seenVal = Number(seenMap[key] || 0);
                  const updatedAtMs = a.updated_at ? Date.parse(a.updated_at) : 0;
                  return seenVal !== updatedAtMs;
                });
                const unseenCount = unseenList.length;
                const titles = unseenList.slice(0,3).map(a => a.title).join(', ');
                const titleAttr = unseenCount > 0 ? `Updates: ${titles}` : undefined;
                return (
                  <button
                    type="button"
                    key="applications-tab"
                    title={titleAttr}
                    onClick={() => setActiveTab('applications')}
                    className={`px-2 sm:px-3.5 py-1.5 rounded-full font-medium text-xs flex items-center justify-center whitespace-nowrap transition-colors ${
                      activeTab === 'applications'
                        ? 'bg-card text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      My Applications
                      {unseenCount > 0 && (
                        <span className="inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-semibold">
                          {unseenCount}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })()}
              {(() => {
                const seenMap = loadSeenMap();
                const approved = myApplications.filter(a => (a.status || '').toLowerCase() === 'approved');
                const unseenApproved = approved.filter(a => {
                  const key = String(a.id);
                  const seenVal = Number(seenMap[key] || 0);
                  const updatedAtMs = a.updated_at ? Date.parse(a.updated_at) : 0;
                  return seenVal !== updatedAtMs;
                });
                const unseenCount = unseenApproved.length;
                const titles = unseenApproved.slice(0,3).map(a => a.title).join(', ');
                const titleAttr = unseenCount > 0 ? `Approved: ${titles}` : undefined;
                return (
                  <button
                    type="button"
                    key="mytasks-tab"
                    title={titleAttr}
                    onClick={() => setActiveTab('mytasks')}
                    className={`px-2 sm:px-3.5 py-1.5 rounded-full font-medium text-xs flex items-center justify-center whitespace-nowrap transition-colors ${
                      activeTab === 'mytasks'
                        ? 'bg-card text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      My Tasks
                      {unseenCount > 0 && (
                        <span className="inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-semibold">
                          {unseenCount}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })()}
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('all')}
                className={`px-3.5 py-1.5 rounded-full font-medium text-xs transition-colors ${
                  activeTab === 'all'
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                All Tasks
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('available')}
                className={`px-3.5 py-1.5 rounded-full font-medium text-xs transition-colors ${
                  activeTab === 'available'
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Available Tasks
              </button>
              {(() => {
                const pendingCount = adminApplications.filter(a => (a.status || '').toLowerCase() === 'pending').length;
                const titles = adminApplications.filter(a => (a.status || '').toLowerCase() === 'pending').slice(0,3).map(a => a.title).join(', ');
                const titleAttr = pendingCount > 0 ? `Pending: ${titles}` : undefined;
                return (
                  <button
                    type="button"
                    key="applications-admin-tab"
                    title={titleAttr}
                    onClick={() => setActiveTab('applications')}
                    className={`px-2 sm:px-3.5 py-1.5 rounded-full font-medium text-xs flex items-center justify-center whitespace-nowrap transition-colors ${
                      activeTab === 'applications'
                        ? 'bg-card text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      Applications
                      {pendingCount > 0 && (
                        <span className="inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-semibold">
                          {pendingCount}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })()}
            </>
          )}
        </nav>
      </div>

      {/* Content */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <Card key={i} className="rounded-2xl border border-border/60 bg-card">
              <CardContent className="p-5 space-y-3">
                <div className="flex justify-between items-start gap-2">
                  <Skeleton className="h-5 w-40" />
                  <Skeleton className="h-5 w-16 rounded-full" />
                </div>
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-2/3" />
                <div className="flex gap-3 pt-1">
                  <Skeleton className="h-3.5 w-14" />
                  <Skeleton className="h-3.5 w-20" />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {activeTab === 'applications' && role === 'STUDENT' ? (
            <div className="col-span-full grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="min-w-0 flex flex-col">
                <h4 className="text-sm font-semibold text-muted-foreground mb-2">Pending</h4>
                <div className="space-y-2 flex-1 flex flex-col">
                  {myApplications.filter(a => a.status === 'pending').length === 0 && (
                    <EmptySectionCard
                      icon={Clock}
                      title="No pending applications"
                      description="Tasks you apply for will appear here while awaiting review."
                      actionLabel="Browse Available Tasks"
                      onAction={() => setActiveTab('available')}
                    />
                  )}
                  {myApplications.filter(a => a.status === 'pending').map((application) => (
                    <Card key={application.id}>
                      <CardContent className="p-3 sm:p-4 pt-3 sm:pt-4 flex flex-col gap-2 h-auto sm:min-h-[110px]">
                        <div className="flex justify-between items-start mb-1">
                          <div className="text-sm sm:text-base font-medium text-foreground">{application.title}</div>
                          <div className="flex items-center gap-1">
                            <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-yellow-100 text-yellow-800">Pending</span>
                            <button
                              disabled={isArchivedView}
                              onClick={(e) => { e.stopPropagation(); setApplicationToWithdraw(application); setShowWithdrawConfirm(true); }}
                              className="text-xs px-1.5 py-0.5 rounded bg-gray-100 text-gray-700 hover:bg-gray-200 disabled:opacity-40 disabled:pointer-events-none"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                        {application.description && (
                          <p className="text-xs text-muted-foreground mb-2 line-clamp-2">{application.description}</p>
                        )}
                        <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
                          <span className="inline-flex items-center"><Clock className="w-3 h-3 mr-1" />{application.hours_offered}h</span>
                          {application.task_date && (<span className="inline-flex items-center"><Calendar className="w-3 h-3 mr-1" />{new Date(application.task_date).toLocaleDateString()}</span>)}
                          {application.location && (<span className="inline-flex items-center"><MapPin className="w-3 h-3 mr-1" />{application.location}</span>)}
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
              <div className="min-w-0 flex flex-col">
                <h4 className="text-sm font-semibold text-muted-foreground mb-2">Rejected</h4>
                <div className="space-y-2 flex-1 flex flex-col">
                  {myApplications.filter(a => a.status === 'rejected').length === 0 && (
                    <EmptySectionCard
                      icon={X}
                      title="No rejected applications"
                      description="Declined task applications will be listed here."
                    />
                  )}
                  {myApplications.filter(a => a.status === 'rejected').map((application) => (
                    <Card key={application.id}>
                      <CardContent className="p-3 sm:p-4 pt-3 sm:pt-4 flex flex-col gap-2 h-auto sm:min-h-[110px]">
                        <div className="flex justify-between items-start mb-1">
                          <div className="text-sm sm:text-base font-medium text-foreground">{application.title}</div>
                          <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-red-100 text-red-800">Rejected</span>
                        </div>
                        {application.description && (
                          <p className="text-xs text-muted-foreground mb-2 line-clamp-2">{application.description}</p>
                        )}
                        <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
                          <span className="inline-flex items-center"><Clock className="w-3 h-3 mr-1" />{application.hours_offered}h</span>
                          {application.task_date && (<span className="inline-flex items-center"><Calendar className="w-3 h-3 mr-1" />{new Date(application.task_date).toLocaleDateString()}</span>)}
                          {application.location && (<span className="inline-flex items-center"><MapPin className="w-3 h-3 mr-1" />{application.location}</span>)}
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            </div>
          ) : activeTab === 'mytasks' && role === 'STUDENT' ? (
            <div className="col-span-full grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="min-w-0 flex flex-col">
                <h4 className="text-sm font-semibold text-muted-foreground mb-2">Approved</h4>
                <div className="space-y-2 flex-1 flex flex-col">
                  {myApplications.filter(a => a.status === 'approved').length === 0 && (
                    <EmptySectionCard
                      icon={ClipboardList}
                      title="No approved tasks"
                      description="Accepted tasks ready for you to work on will appear here."
                      actionLabel="Browse Available Tasks"
                      onAction={() => setActiveTab('available')}
                    />
                  )}
                  {myApplications.filter(a => a.status === 'approved').map((application) => (
                    <Card key={application.id}>
                      <CardContent className="p-3 sm:p-4 pt-3 sm:pt-4 flex flex-col space-y-2 h-auto sm:min-h-[110px]">
                      <div className="flex justify-between items-start mb-1">
                        <div className="text-sm sm:text-base font-medium text-foreground">{application.title}</div>
                        <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-green-100 text-green-800">Approved</span>
                      </div>
                      {application.description && (
                        <p className="text-xs text-muted-foreground mb-2 line-clamp-2">{application.description}</p>
                      )}
                      <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
                        <span className="inline-flex items-center"><Clock className="w-3 h-3 mr-1" />{application.hours_offered}h</span>
                        {application.task_date && (<span className="inline-flex items-center"><Calendar className="w-3 h-3 mr-1" />{new Date(application.task_date).toLocaleDateString()}</span>)}
                        {application.location && (<span className="inline-flex items-center"><MapPin className="w-3 h-3 mr-1" />{application.location}</span>)}
                      </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
              <div className="min-w-0 flex flex-col">
                <h4 className="text-sm font-semibold text-muted-foreground mb-2">Completed</h4>
                <div className="space-y-2 flex-1 flex flex-col">
                  {myApplications.filter(a => a.status === 'completed').length === 0 && (
                    <EmptySectionCard
                      icon={CheckCircle}
                      title="No completed tasks"
                      description="Finished tasks with credited service hours will appear here."
                    />
                  )}
                  {myApplications.filter(a => a.status === 'completed').map((application) => (
                    <Card key={application.id}>
                      <CardContent className="p-3 sm:p-4 pt-3 sm:pt-4 flex flex-col space-y-2 h-auto sm:min-h-[110px]">
                      <div className="flex justify-between items-start mb-1">
                        <div className="text-sm sm:text-base font-medium text-foreground">{application.title}</div>
                        <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-blue-100 text-blue-800">Completed</span>
                      </div>
                      {application.description && (
                        <p className="text-xs text-muted-foreground mb-2 line-clamp-2">{application.description}</p>
                      )}
                      <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
                        {(() => { const hrs = getRenderedHours(application); return hrs !== null ? (
                          <span className="inline-flex items-center"><Clock className="w-3 h-3 mr-1" />{`${hrs}h`}</span>
                        ) : null; })()}
                        {application.task_date && (<span className="inline-flex items-center"><Calendar className="w-3 h-3 mr-1" />{new Date(application.task_date).toLocaleDateString()}</span>)}
                        {application.location && (<span className="inline-flex items-center"><MapPin className="w-3 h-3 mr-1" />{application.location}</span>)}
                      </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            </div>
          ) : activeTab === 'applications' && (role === 'ADMIN' || role === 'FACULTY') ? (
            <div className="col-span-full grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-1">
              {[
                { key: 'pending', label: 'Pending', empty: 'No pending applications' },
                { key: 'approved', label: 'Approved', empty: 'No approved applications' },
                { key: 'completed', label: 'Completed', empty: 'No completed applications' },
                { key: 'rejected', label: 'Rejected', empty: 'No rejected applications' },
              ].map((col) => {
                const items = adminApplications.filter((a) => a.status === col.key);
                return (
                  <div key={col.key} className="min-w-0 flex flex-col lg:max-h-[560px]">
                    <div className="flex items-center justify-between mb-2.5 px-0.5">
                      <h4 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                        {col.label}
                      </h4>
                      <span className="inline-flex items-center justify-center min-w-[22px] h-5 px-1.5 rounded-full bg-muted text-[11px] font-medium text-muted-foreground tabular-nums">
                        {items.length}
                      </span>
                    </div>
                    <div className="space-y-3 lg:flex-1 lg:overflow-y-auto pr-0.5">
                      {items.length === 0 ? (
                        <Card className="rounded-2xl border border-dashed border-border/70 bg-card/60 shadow-none">
                          <CardContent className="p-5 flex items-center justify-center text-sm text-muted-foreground h-[160px] sm:h-[224px] text-center">
                            {col.empty}
                          </CardContent>
                        </Card>
                      ) : col.key === 'completed' || col.key === 'rejected' ? (
                        groupApplicationsByTask(items).map((group) => (
                          <GroupedApplicationCard key={group.key} group={group} status={col.key} />
                        ))
                      ) : (
                        items.map((app) => (
                          <AdminApplicationCard key={app.id} app={app} onUpdate={updateApplicationStatus} readOnly={isArchivedView} />
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : tasks.length === 0 ? (
            <Card className="col-span-full rounded-2xl border border-border/60 bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03),0_8px_24px_rgba(0,0,0,0.03)] dark:shadow-none">
              <CardContent className="py-14 px-6 text-center space-y-3">
                <ClipboardList className="w-9 h-9 text-muted-foreground/40 mx-auto" />
                <div>
                  <h3 className="text-base font-semibold text-foreground">
                    {activeTab === 'available' ? 'No available tasks' : 'No tasks created yet'}
                  </h3>
                  <p className="text-sm text-muted-foreground mt-1 max-w-md mx-auto">
                    {role === 'STUDENT'
                      ? 'Check back later for new community service opportunities.'
                      : 'Create a community service task so students can view hours and apply.'}
                  </p>
                </div>
                {user && role !== 'STUDENT' && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={isArchivedView}
                    className="rounded-full px-4 mt-1"
                    onClick={() => setShowTaskModal(true)}
                  >
                    <Plus className="w-3.5 h-3.5 mr-1.5" /> Create Task
                  </Button>
                )}
              </CardContent>
            </Card>
          ) : (
            tasks.map((task) => (
              <Card key={task.id} className="rounded-2xl border border-border/60 bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03),0_8px_24px_rgba(0,0,0,0.03)] dark:shadow-none">
                <CardContent className="p-5">
                <div className="flex justify-between items-start mb-3 gap-2">
                  <h3 className="text-base font-semibold text-foreground">{task.title}</h3>
                  <div className="flex items-center gap-2">
                    {(role === 'ADMIN' || role === 'FACULTY') && (
                      <div className="flex items-center gap-1">
                        <button
                          title="Edit task"
                          disabled={isArchivedView}
                          onClick={() => { setEditingTask(task); setShowEditModal(true); }}
                          className="p-1 text-muted-foreground hover:text-primary disabled:opacity-40 disabled:pointer-events-none"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button
                          title="Delete task"
                          disabled={isArchivedView}
                          onClick={() => { setTaskToDelete(task); setShowDeleteTask(true); }}
                          className="p-1 text-muted-foreground hover:text-destructive disabled:opacity-40 disabled:pointer-events-none"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                    {(() => {
                      const isClosedByApproval = (task.max_participants != null) && (Number(task.approved_count) >= Number(task.max_participants));
                      const displayStatus = isClosedByApproval ? 'closed' : task.status;
                      const badgeClass = displayStatus === 'open'
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                        : displayStatus === 'in_progress'
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                          : displayStatus === 'closed'
                            ? 'bg-muted text-muted-foreground'
                            : 'bg-muted text-muted-foreground';
                      return (
                        <span className={`px-2 py-1 text-xs font-medium rounded-full ${badgeClass}`}>
                          {displayStatus}
                        </span>
                      );
                    })()}
                  </div>
                </div>
                
                <p className="text-muted-foreground text-sm mb-3">{task.description}</p>
                
                <div className="space-y-2 text-sm text-muted-foreground mb-4">
                  <div className="flex items-center">
                    <Clock className="w-4 h-4 mr-2" />
                    {task.hours_offered} hours
                  </div>
                  <div className="flex items-center">
                    <Users className="w-4 h-4 mr-2" />
                    {task.max_participants == null
                      ? `${Number(task.approved_count || 0)} participants (no limit)`
                      : `${Number(task.approved_count || 0)}/${task.max_participants} participants`}
                  </div>
                  {task.task_date && (
                    <div className="flex items-center">
                      <Calendar className="w-4 h-4 mr-2" />
                      {new Date(task.task_date).toLocaleDateString()}
                    </div>
                  )}
                  {task.location && (
                    <div className="flex items-center">
                      <MapPin className="w-4 h-4 mr-2" />
                      {task.location}
                    </div>
                  )}
                </div>

                {(() => {
                  const isClosedByApproval = (task.max_participants != null) && (Number(task.approved_count) >= Number(task.max_participants));
                  return role === 'STUDENT' && task.status === 'open' && !isClosedByApproval && (task.max_participants == null || task.current_participants < task.max_participants) && (
                  <Button className="w-full rounded-full" onClick={() => applyForTask(task.id)} disabled={isArchivedView || !!applyingIds[task.id]}>
                    {applyingIds[task.id] ? 'Applying...' : 'Apply for Task'}
                  </Button>
                  );
                })()}
                </CardContent>
              </Card>
            ))
          )}
        </div>
      )}

      {showTaskModal && <TaskModal />}
      {showLogTaskModal && <LogCompletedTaskModal />}
      {showEditModal && editingTask && <EditTaskModal task={editingTask} />}

      {/* Delete Task Confirmation */}
      <AlertDialog open={showDeleteTask} onOpenChange={(o) => { setShowDeleteTask(o); if (!o) setTaskToDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete task?</AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. This will permanently delete the task "{taskToDelete?.title}".
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => taskToDelete && deleteTask(taskToDelete.id)}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Withdraw Application Confirmation */}
      <AlertDialog open={showWithdrawConfirm} onOpenChange={(o) => { setShowWithdrawConfirm(o); if (!o) setApplicationToWithdraw(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Withdraw application?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to withdraw your application{applicationToWithdraw?.title ? ` for "${applicationToWithdraw.title}"` : ''}?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => applicationToWithdraw && withdrawApplication(applicationToWithdraw.id)}>Withdraw</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

// Admin/Faculty application management card
const AdminApplicationCard = ({ app, onUpdate, readOnly = false }) => {
  const status = app.status;
  const offered = app.hours_rendered || app.hours_offered || 0;
  const [hoursInput, setHoursInput] = useState(String(offered || 1));

  return (
    <Card className="flex flex-col overflow-hidden rounded-2xl border border-border/60 bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03),0_8px_24px_rgba(0,0,0,0.03)] dark:shadow-none">
      <CardContent className="p-4 sm:p-5 flex flex-col gap-2.5 min-h-[180px] sm:h-[224px]">
        <div className="flex justify-between items-start gap-2">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-semibold text-foreground truncate" title={app.title}>
              {app.title}
            </h3>
            <p className="text-xs text-muted-foreground truncate mt-0.5">
              {app.first_name} {app.last_name} ({app.student_id || 'N/A'})
            </p>
          </div>
          <span className={`px-2 py-0.5 text-[11px] font-medium rounded-full shrink-0 capitalize ${
            status === 'approved' ? 'bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-400' :
            status === 'completed' ? 'bg-blue-100 text-blue-800 dark:bg-blue-500/15 dark:text-blue-400' :
            status === 'rejected' ? 'bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-400' :
            'bg-yellow-100 text-yellow-800 dark:bg-yellow-500/15 dark:text-yellow-400'
          }`}>
            {status}
          </span>
        </div>

        {app.is_impromptu && app.description && (
          <p className="text-xs text-muted-foreground line-clamp-2">{app.description}</p>
        )}

        <div className="text-xs text-muted-foreground space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span>
              {app.is_impromptu ? 'Requested: ' : 'Hours: '}
              <span className="font-semibold text-foreground tabular-nums">{offered}h</span>
            </span>
            {app.is_impromptu && (
              <span className="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-primary/15 text-primary">
                Student-Logged
              </span>
            )}
          </div>
          {app.is_impromptu && app.supervisor_name && (
            <div className="truncate">
              Supervisor: <span className="font-medium text-foreground">{app.supervisor_name}</span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 mt-auto">
          {status === 'pending' && app.is_impromptu && (
            <>
              <div className="flex items-center gap-1.5 mr-auto">
                <Label className="text-xs text-muted-foreground">Hours</Label>
                <Input
                  type="number"
                  min="1"
                  disabled={readOnly}
                  value={hoursInput}
                  onChange={(e) => setHoursInput(e.target.value)}
                  className="w-16 h-8 text-xs"
                />
              </div>
              <Button variant="ghost" size="sm" disabled={readOnly} onClick={() => onUpdate(app.id, 'rejected')}>Reject</Button>
              <Button
                size="sm"
                disabled={readOnly}
                onClick={() => onUpdate(app.id, 'completed', Math.max(1, parseInt(hoursInput, 10) || offered), 'Completed (student-logged task)')}
              >
                Approve &amp; Credit
              </Button>
            </>
          )}
          {status === 'pending' && !app.is_impromptu && (
            <>
              <Button variant="ghost" disabled={readOnly} onClick={() => onUpdate(app.id, 'rejected')}>Reject</Button>
              <Button disabled={readOnly} onClick={() => onUpdate(app.id, 'approved')}>Approve</Button>
            </>
          )}
          {status === 'approved' && (
            <Button disabled={readOnly} onClick={() => onUpdate(app.id, 'completed', offered, 'Completed (auto-deduct hours_offered)')}>
              Complete
            </Button>
          )}
          {status === 'completed' && (
            <div className="px-2 py-1 text-xs rounded bg-green-50 text-green-700 inline-flex items-center">
              <CheckCircle className="w-4 h-4 mr-1" /> Completed ({offered} hours)
            </div>
          )}
          {status === 'rejected' && (
            <div className="px-2 py-1 text-xs rounded bg-red-50 text-red-700 inline-flex items-center">
              Rejected
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
};

const groupApplicationsByTask = (items) => {
  const groups = new Map();
  for (const app of items) {
    const key = app.is_impromptu
      ? `impromptu:${String(app.title || '').trim().toLowerCase()}|${String(app.supervisor_name || '').trim().toLowerCase()}`
      : `task:${app.task_id || app.title}`;
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        title: app.title,
        description: app.description,
        is_impromptu: Boolean(app.is_impromptu),
        supervisor_name: app.supervisor_name,
        apps: [],
      });
    }
    groups.get(key).apps.push(app);
  }
  return Array.from(groups.values());
};

const GroupedApplicationCard = ({ group, status }) => {
  const [expanded, setExpanded] = useState(false);
  const { title, description, is_impromptu, supervisor_name, apps } = group;
  const hoursValues = apps.map((a) => Number(a.hours_rendered ?? a.hours_offered ?? 0));
  const sameHours = hoursValues.every((h) => h === hoursValues[0]);
  const hoursSummary = sameHours ? `${hoursValues[0]}h` : 'varied hrs';
  const isRejected = status === 'rejected';

  return (
    <Card className="flex flex-col overflow-hidden rounded-2xl border border-border/60 bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03),0_8px_24px_rgba(0,0,0,0.03)] dark:shadow-none">
      <CardContent className={`p-4 sm:p-5 flex flex-col gap-2.5 min-h-[180px] ${expanded ? 'sm:min-h-[224px]' : 'sm:h-[224px]'}`}>
        <div className="flex justify-between items-start gap-2">
          <h3 className="text-sm sm:text-base font-semibold text-foreground line-clamp-2" title={title}>
            {title}
          </h3>
          <span
            className={`px-2 py-0.5 text-[11px] font-medium rounded-full shrink-0 capitalize ${
              isRejected
                ? 'bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-400'
                : 'bg-blue-100 text-blue-800 dark:bg-blue-500/15 dark:text-blue-400'
            }`}
          >
            {status}
          </span>
        </div>

        {is_impromptu && description && (
          <p className="text-xs text-muted-foreground line-clamp-2">{description}</p>
        )}

        {(is_impromptu || supervisor_name) && (
          <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs text-muted-foreground">
            {supervisor_name ? (
              <span className="truncate">
                Supervisor: <span className="font-medium text-foreground">{supervisor_name}</span>
              </span>
            ) : <span />}
            {is_impromptu && (
              <span className="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-primary/15 text-primary shrink-0">
                Student-Logged
              </span>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="mt-auto w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-border/70 bg-muted/40 hover:bg-muted/70 text-xs font-medium text-foreground transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-primary shrink-0" />
            <span>
              {apps.length} {apps.length === 1 ? 'student' : 'students'} · {hoursSummary}
            </span>
          </span>
          <span className="inline-flex items-center gap-1 text-muted-foreground shrink-0">
            {expanded ? (
              <>Hide <ChevronUp className="w-3.5 h-3.5" /></>
            ) : (
              <>Show <ChevronDown className="w-3.5 h-3.5" /></>
            )}
          </span>
        </button>

        {expanded && (
          <div className="max-h-48 overflow-y-auto divide-y divide-border/60 rounded-xl border border-border/60 bg-background px-3">
            {apps.map((a) => {
              const hrs = Number(a.hours_rendered ?? a.hours_offered ?? 0);
              return (
                <div key={a.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0 truncate">
                    <span className="font-medium text-foreground">
                      {a.first_name} {a.last_name}
                    </span>
                    <span className="text-muted-foreground ml-1">
                      ({a.student_id || 'N/A'})
                    </span>
                  </div>
                  <span
                    className={`shrink-0 font-mono font-medium tabular-nums ${
                      isRejected
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {hrs}h
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default TaskManagement;
