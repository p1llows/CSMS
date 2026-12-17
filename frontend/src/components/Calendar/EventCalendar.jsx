import axios from 'axios';
import { format, isSameDay, startOfMonth, endOfMonth, startOfWeek, endOfWeek, addDays, isSameMonth, subMonths, addMonths } from 'date-fns';
import { Plus, Edit, Trash2, MapPin, Clock, Calendar, Eye } from 'lucide-react';
import React, { useState, useEffect, useMemo } from 'react';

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
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';

import { useAuth } from '../../context/AuthContext.jsx';
import { useTerm } from '../../context/TermContext.jsx';

const parseLocalDate = (val) => {
  if (!val) return new Date(NaN);
  if (val instanceof Date) return val;
  const match = String(val).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }
  return new Date(val);
};

const EventCalendar = () => {
  const { user } = useAuth();
  const [date, setDate] = useState(new Date());
  const [events, setEvents] = useState([]);
  const [selectedDateEvents, setSelectedDateEvents] = useState([]);
  const [showEventModal, setShowEventModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState(null);
  const [viewingEvent, setViewingEvent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showDelete, setShowDelete] = useState(false);
  const [eventToDelete, setEventToDelete] = useState(null);
  const [allEventsStatus, setAllEventsStatus] = useState('all');
  const [allEventsType, setAllEventsType] = useState('all');
  const [policies, setPolicies] = useState({
    default_frc_penalty: 3,
    default_event_penalty: 10,
    default_allow_half_credit: false,
  });

  useEffect(() => {
    fetchEvents();
    axios.get('/api/settings/policies')
      .then((res) => { if (res.data) setPolicies((p) => ({ ...p, ...res.data })); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const dayEvents = events.filter(event => 
      isSameDay(parseLocalDate(event.event_date), date)
    );
    setSelectedDateEvents(dayEvents);
  }, [date, events]);

  const fetchEvents = async () => {
    try {
      // Load all events (no date filter) so we can list all and populate the calendar
      const params = {
        page: 1,
        limit: 1000
      };
      const response = await axios.get('/api/events', { params });
      const loadedEvents = response.data || [];
      setEvents(loadedEvents);

      try {
        const rawFocus = sessionStorage.getItem('csms_focus_event');
        if (rawFocus) {
          sessionStorage.removeItem('csms_focus_event');
          const { id, event_date } = JSON.parse(rawFocus);
          const matched = loadedEvents.find((ev) => String(ev.id) === String(id));
          const targetDate = matched?.event_date || event_date;
          if (targetDate) {
            const parsed = parseLocalDate(targetDate);
            if (!Number.isNaN(parsed.getTime())) setDate(parsed);
          }
        }
      } catch {}
    } catch (error) {
      console.error('Failed to fetch events:', error);
    } finally {
      setLoading(false);
    }
  };

  const EventModal = () => {
    const [formData, setFormData] = useState({
      name: '',
      type: 'Events',
      eventDate: format(date, 'yyyy-MM-dd'),
      startTime: '',
      endTime: '',
      location: '',
      description: '',
      penaltyHours: policies.default_event_penalty ?? 10,
      deductionHours: 0,
      isMandatory: true,
      isMultiSession: true,
      allowHalfCredit: Boolean(policies.default_allow_half_credit)
    });
    const [submitLoading, setSubmitLoading] = useState(false);
    const [submitError, setSubmitError] = useState('');

    useEffect(() => {
      if (editingEvent) {
        const eventDateStr = format(parseLocalDate(editingEvent.event_date), 'yyyy-MM-dd');
        const displayType = editingEvent.type === 'FRC' ? 'FRC' : 'Events';
        const isMulti = editingEvent.is_multi_session ?? (displayType !== 'FRC');
        const base = {
          name: editingEvent.name,
          type: displayType,
          eventDate: eventDateStr,
          startTime: editingEvent.start_time || '',
          endTime: editingEvent.end_time || '',
          location: editingEvent.location || '',
          description: editingEvent.description || '',
          penaltyHours: editingEvent.penalty_hours || 0,
          deductionHours: editingEvent.deduction_hours || 0,
          isMandatory: editingEvent.is_mandatory ?? true,
          isMultiSession: isMulti,
          allowHalfCredit: isMulti && Boolean(editingEvent.allow_half_credit)
        };
        setFormData(displayType === 'FRC' ? { ...base, name: eventDateStr, isMultiSession: false, allowHalfCredit: false } : base);
      }
    }, [editingEvent]);

    const handleSubmit = async (e) => {
      e.preventDefault();
      setSubmitError('');
      setSubmitLoading(true);
      try {
        const backendType = formData.type;
        const ensuredDate = formData.eventDate && formData.eventDate.trim() !== ''
          ? formData.eventDate
          : format(new Date(), 'yyyy-MM-dd');
        const payload = { ...formData, type: backendType, eventDate: ensuredDate };
        
        if (!payload.startTime) delete payload.startTime;
        if (!payload.endTime) delete payload.endTime;
        if (!payload.location) delete payload.location;
        if (!payload.description) delete payload.description;

        if (editingEvent) {
          await axios.put(`/api/events/${editingEvent.id}`, payload);
        } else {
          await axios.post('/api/events', payload);
        }
        await fetchEvents();
        setShowEventModal(false);
        setEditingEvent(null);
      } catch (error) {
        console.error('Failed to save event:', error);
        const msg = error?.response?.data?.error
          || (Array.isArray(error?.response?.data?.errors) ? error.response.data.errors.map(e => e.msg).join(', ') : '')
          || error.message
          || 'Failed to save event';
        setSubmitError(msg);
      } finally {
        setSubmitLoading(false);
      }
    };

    return (
      <Dialog open={showEventModal} onOpenChange={(open) => { setShowEventModal(open); if (!open) setEditingEvent(null); }}>
        <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingEvent ? 'Edit Event' : 'Create New Event'}</DialogTitle>
            <DialogDescription>Fill out the details below and save to {editingEvent ? 'update' : 'create'} the event.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <Label className="mb-1 inline-block">Event Name</Label>
                <Input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({...formData, name: e.target.value})}
                  required
                />
              </div>

              <div>
                <Label className="mb-1 inline-block">Type</Label>
                <Select
                  value={formData.type}
                  onValueChange={(nextType) => {
                    const defaultPenalty = nextType === 'FRC'
                      ? (policies.default_frc_penalty ?? 3)
                      : (policies.default_event_penalty ?? 10);
                    const nextName = nextType === 'FRC' ? formData.eventDate : formData.name;
                    setFormData({
                      ...formData,
                      type: nextType,
                      penaltyHours: formData.isMandatory ? defaultPenalty : 0,
                      isMultiSession: nextType !== 'FRC',
                      allowHalfCredit: nextType !== 'FRC' ? formData.allowHalfCredit : false,
                      name: nextName
                    });
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Events">Events</SelectItem>
                    <SelectItem value="FRC">FRC</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="mb-1 inline-block">Date</Label>
                <Input
                  type="date"
                  value={formData.eventDate}
                  onChange={(e) => {
                    const newDate = e.target.value;
                    if (formData.type === 'FRC') {
                      setFormData({ ...formData, eventDate: newDate, name: newDate });
                    } else {
                      setFormData({ ...formData, eventDate: newDate });
                    }
                  }}
                />
              </div>

              <div>
                <Label className="mb-1 inline-block">Start Time (optional)</Label>
                <Input
                  type="time"
                  value={formData.startTime}
                  onChange={(e) => setFormData({...formData, startTime: e.target.value})}
                />
              </div>

              <div>
                <Label className="mb-1 inline-block">End Time (optional)</Label>
                <Input
                  type="time"
                  value={formData.endTime}
                  onChange={(e) => setFormData({...formData, endTime: e.target.value})}
                />
              </div>

              <div className="sm:col-span-2">
                <Label className="mb-1 inline-block">Location</Label>
                <Input
                  type="text"
                  value={formData.location}
                  onChange={(e) => setFormData({...formData, location: e.target.value})}
                />
              </div>

              <div className="sm:col-span-2">
                <Label className="mb-1 inline-block">Description</Label>
                <textarea
                  className="w-full border border-input bg-background text-foreground rounded-md px-3 py-2 text-sm"
                  rows="2"
                  value={formData.description}
                  onChange={(e) => setFormData({...formData, description: e.target.value})}
                />
              </div>

              {formData.type === 'Events' && (
                <div>
                  <Label className="mb-1 inline-block">Attendance Format</Label>
                  <Select
                    value={formData.isMultiSession ? 'four_session' : 'single'}
                    onValueChange={(val) => {
                      const nextMulti = val === 'four_session';
                      setFormData({
                        ...formData,
                        isMultiSession: nextMulti,
                        allowHalfCredit: nextMulti ? formData.allowHalfCredit : false
                      });
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="four_session">4-Session (AM/PM In &amp; Out)</SelectItem>
                      <SelectItem value="single">Single Session (Present / Absent)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className={formData.type === 'Events' ? '' : 'sm:col-span-2'}>
                {formData.isMandatory ? (
                  <>
                    <Label className="mb-1 inline-block">Penalty Hours (for absence)</Label>
                    <Input
                      type="number"
                      min="0"
                      value={formData.penaltyHours}
                      onChange={(e) => setFormData({ ...formData, penaltyHours: Math.max(0, parseInt(e.target.value, 10) || 0) })}
                    />
                  </>
                ) : (
                  <>
                    <Label className="mb-1 inline-block">Penalty Deduction Hours (if present)</Label>
                    <Input
                      type="number"
                      min="0"
                      value={formData.deductionHours}
                      onChange={(e) => setFormData({ ...formData, deductionHours: Math.max(0, parseInt(e.target.value, 10) || 0) })}
                    />
                  </>
                )}
              </div>

              <div className="sm:col-span-2 rounded-lg border border-border/60 bg-muted/35 p-3 space-y-2">
                <div className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    id="mandatory"
                    checked={formData.isMandatory}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setFormData({
                        ...formData,
                        isMandatory: checked,
                        penaltyHours: checked ? (formData.penaltyHours || (formData.type === 'FRC' ? 3 : 10)) : 0,
                        deductionHours: checked ? 0 : (formData.deductionHours || 0)
                      });
                    }}
                    className="h-4 w-4 mt-0.5"
                  />
                  <div>
                    <Label htmlFor="mandatory" className="cursor-pointer">Mandatory Event</Label>
                    {!formData.isMandatory && (
                      <p className="text-[11px] text-muted-foreground">
                        Optional: attending deducts from penalty hours; absence adds no penalty.
                      </p>
                    )}
                  </div>
                </div>

                {formData.type === 'Events' && formData.isMultiSession && (
                  <div className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      id="allowHalfCredit"
                      checked={formData.allowHalfCredit}
                      onChange={(e) => setFormData({ ...formData, allowHalfCredit: e.target.checked })}
                      className="h-4 w-4 mt-0.5"
                    />
                    <div>
                      <Label htmlFor="allowHalfCredit" className="cursor-pointer">
                        Allow Half-Day Credit
                      </Label>
                      <p className="text-[11px] text-muted-foreground">
                        Completing either full Morning (AM In &amp; Out) or full Afternoon (PM In &amp; Out) halves the penalty.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {submitError && (
              <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded p-2">
                {submitError}
              </div>
            )}

            <div className="flex justify-end space-x-3 pt-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => { setShowEventModal(false); setEditingEvent(null); }}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitLoading}>
                {submitLoading ? 'Saving...' : (editingEvent ? 'Update' : 'Create')} Event
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    );
  };

  const deleteEvent = async (eventId) => {
    try {
      await axios.delete(`/api/events/${eventId}`);
      await fetchEvents();
    } catch (error) {
      console.error('Failed to delete event:', error);
    } finally {
      setShowDelete(false);
      setEventToDelete(null);
    }
  };

  const frcEventsSorted = useMemo(() => (
    events
      .filter(e => (e.type || '').toUpperCase() === 'FRC')
      .sort((a, b) => new Date(a.event_date) - new Date(b.event_date))
  ), [events]);

  const otherEventsSorted = useMemo(() => (
    events
      .filter(e => (e.type || '').toUpperCase() !== 'FRC')
      .sort((a, b) => new Date(a.event_date) - new Date(b.event_date))
  ), [events]);

  const { upcomingEvents, pastEvents } = useMemo(() => {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const toDate = (d) => parseLocalDate(d);

    const upcoming = events
      .filter(e => toDate(e.event_date) >= todayStart)
      .sort((a, b) => toDate(b.event_date) - toDate(a.event_date));

    const past = events
      .filter(e => toDate(e.event_date) < todayStart)
      .sort((a, b) => toDate(b.event_date) - toDate(a.event_date));

    return { upcomingEvents: upcoming, pastEvents: past };
  }, [events]);

  const eventTypes = useMemo(() => {
    // Normalize to two buckets: 'FRC' and 'Events' (everything else)
    const hasFrc = events.some(e => (e.type || '').toUpperCase() === 'FRC');
    const hasNonFrc = events.some(e => (e.type || '').toUpperCase() !== 'FRC');
    const types = [];
    if (hasFrc) types.push({ key: 'FRC', label: 'FRC' });
    if (hasNonFrc) types.push({ key: 'EVENTS', label: 'Events' });
    return types;
  }, [events]);

  const gridColsClass = useMemo(() => {
    const n = eventTypes.length;
    if (n >= 3) return 'md:grid-cols-3';
    if (n === 2) return 'md:grid-cols-2';
    return 'md:grid-cols-1';
  }, [eventTypes]);

  const cardClass =
    'rounded-2xl border border-border/60 bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03),0_8px_24px_rgba(0,0,0,0.03)] dark:shadow-none';
  const { isArchivedView } = useTerm();
  const isAdmin = (user?.role || '').toString().toUpperCase() === 'ADMIN';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-end gap-4">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground mb-1">
            Schedule &amp; Events
          </p>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">
            Event Calendar
          </h2>
        </div>
        {isAdmin && (
          <Button onClick={() => { setEditingEvent(null); setShowEventModal(true); }} disabled={isArchivedView} size="sm" className="rounded-full px-4 gap-1.5">
            <Plus className="w-3.5 h-3.5" />
            Add Event
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <Card className={`${cardClass} overflow-hidden`}>
            {loading ? (
              <div className="p-4 sm:p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <Skeleton className="h-6 w-36" />
                  <div className="flex gap-2">
                    <Skeleton className="h-8 w-16 rounded-full" />
                    <Skeleton className="h-8 w-28 rounded-full" />
                  </div>
                </div>
                <div className="grid grid-cols-7 gap-2">
                  {Array.from({ length: 35 }).map((_, i) => (
                    <Skeleton key={i} className="h-12 sm:h-20 rounded-xl" />
                  ))}
                </div>
              </div>
            ) : (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-3.5 sm:py-4 border-b border-border/60">
                  <h3 className="text-base sm:text-lg font-semibold tracking-tight text-foreground">
                    {format(date, 'MMMM yyyy')}
                  </h3>
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      className="rounded-full px-3 h-8 text-xs"
                      onClick={() => setDate(new Date())}
                    >
                      Today
                    </Button>
                    <div className="inline-flex items-center rounded-full bg-muted p-0.5">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="rounded-full h-7 px-2.5 text-xs"
                        onClick={() => setDate(prev => subMonths(prev, 1))}
                      >
                        ‹ Prev
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="rounded-full h-7 px-2.5 text-xs"
                        onClick={() => setDate(prev => addMonths(prev, 1))}
                      >
                        Next ›
                      </Button>
                    </div>
                  </div>
                </div>

                <div>
                  <div className="grid grid-cols-7 bg-muted/40 border-b border-border/60 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                    {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => (
                      <div key={d} className="text-center py-2 sm:py-2.5">
                        <span className="sm:hidden">{d[0]}</span>
                        <span className="hidden sm:inline">{d}</span>
                      </div>
                    ))}
                  </div>

                  {(() => {
                    const monthStart = startOfMonth(date);
                    const monthEnd = endOfMonth(date);
                    const startDate = startOfWeek(monthStart, { weekStartsOn: 0 });
                    const endDate = endOfWeek(monthEnd, { weekStartsOn: 0 });

                    const rows = [];
                    let day = startDate;
                    while (day <= endDate) {
                      const days = [];
                      for (let i = 0; i < 7; i++) {
                        const dayDate = day;
                        const inMonth = isSameMonth(dayDate, monthStart);
                        const isToday = isSameDay(dayDate, new Date());
                        const isSelected = isSameDay(dayDate, date);
                        const dayEvents = events.filter(ev => isSameDay(parseLocalDate(ev.event_date), dayDate));
                        days.push(
                          <div
                            key={dayDate.toISOString()}
                            onClick={() => setDate(dayDate)}
                            onDoubleClick={() => {
                              setDate(dayDate);
                              if (isAdmin && !isArchivedView) {
                                setEditingEvent(null);
                                setShowEventModal(true);
                              }
                            }}
                            className={`relative p-1.5 sm:p-2.5 min-h-[54px] sm:min-h-[96px] cursor-pointer transition-colors ${
                              inMonth ? 'bg-card' : 'bg-muted/25'
                            } ${
                              isSelected ? 'bg-primary/[0.04]' : 'hover:bg-muted/40'
                            }`}
                          >
                            {isSelected && (
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-0.5 sm:inset-1 rounded-lg sm:rounded-xl ring-1 ring-primary/60"
                              />
                            )}
                            <div className="flex items-center justify-center sm:justify-between text-xs mb-1 sm:mb-1.5">
                              <span
                                className={`inline-flex items-center justify-center w-6 h-6 rounded-full tabular-nums text-xs ${
                                  isToday
                                    ? 'bg-primary text-primary-foreground font-semibold'
                                    : inMonth
                                    ? 'text-foreground font-medium'
                                    : 'text-muted-foreground/60'
                                }`}
                              >
                                {format(dayDate, 'd')}
                              </span>
                              {dayEvents.length > 0 && (
                                <span className="hidden sm:inline-block h-1.5 w-1.5 rounded-full bg-primary" />
                              )}
                            </div>
                            {dayEvents.length > 0 && (
                              <div className="flex sm:hidden items-center justify-center gap-0.5 pt-0.5">
                                {dayEvents.slice(0, 3).map((ev) => (
                                  <span key={ev.id} className="h-1.5 w-1.5 rounded-full bg-primary" />
                                ))}
                                {dayEvents.length > 3 && (
                                  <span className="text-[9px] font-semibold text-primary leading-none">+</span>
                                )}
                              </div>
                            )}
                            <div className="hidden sm:block space-y-1">
                              {dayEvents.slice(0, 3).map(ev => (
                                <button
                                  key={ev.id}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (user?.role !== 'STUDENT') {
                                      setEditingEvent(ev);
                                      setShowEventModal(true);
                                    } else {
                                      setDate(dayDate);
                                      setViewingEvent(ev);
                                    }
                                  }}
                                  className="w-full text-left text-[11px] font-medium truncate px-2 py-0.5 rounded-md bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground transition-colors"
                                  title={ev.name}
                                >
                                  {ev.name}
                                </button>
                              ))}
                              {dayEvents.length > 3 && (
                                <div className="text-[10px] text-muted-foreground pl-1">+{dayEvents.length - 3} more</div>
                              )}
                            </div>
                          </div>
                        );
                        day = addDays(day, 1);
                      }
                      rows.push(
                        <div key={day.toISOString()} className="grid grid-cols-7 divide-x divide-border/50">
                          {days}
                        </div>
                      );
                    }
                    return <div className="divide-y divide-border/50">{rows}</div>;
                  })()}
                </div>
              </div>
            )}
          </Card>
        </div>

        <Card className={cardClass}>
          <CardContent className="p-5 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-foreground">
                Events on {format(date, 'MMM dd, yyyy')}
              </h3>
              {selectedDateEvents.length > 0 && (
                <span className="text-xs text-muted-foreground tabular-nums">
                  {selectedDateEvents.length}
                </span>
              )}
            </div>
            {selectedDateEvents.length > 0 ? (
              <div className="divide-y divide-border/70">
                {selectedDateEvents.map((event) => (
                  <div key={event.id} className="py-3.5 first:pt-0 last:pb-0">
                    <div className="flex justify-between items-start gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <h4 className="text-sm font-semibold text-foreground truncate">{event.name}</h4>
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-muted text-muted-foreground">
                            {event.type}
                          </span>
                        </div>
                        <div className="mt-1.5 space-y-1">
                          {event.start_time && (
                            <div className="flex items-center text-xs text-muted-foreground tabular-nums">
                              <Clock className="w-3 h-3 mr-1.5" />
                              {event.start_time}{event.end_time ? ` – ${event.end_time}` : ''}
                            </div>
                          )}
                          {event.location && (
                            <div className="flex items-center text-xs text-muted-foreground">
                              <MapPin className="w-3 h-3 mr-1.5" />
                              {event.location}
                            </div>
                          )}
                          {event.is_mandatory === false ? (
                            <div className="text-xs text-emerald-600 dark:text-emerald-400 font-medium tabular-nums">
                              {Number(event.deduction_hours || 0) > 0
                                ? `Deduction: -${event.deduction_hours}h`
                                : 'Optional (no penalty)'}
                            </div>
                          ) : Number(event.penalty_hours || 0) > 0 && (
                            <div className="text-xs text-rose-600 dark:text-rose-400 font-medium tabular-nums">
                              Penalty: {event.penalty_hours}h
                              {event.is_multi_session && event.allow_half_credit ? ' (½ day credit)' : ''}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => setViewingEvent(event)}
                          className="p-1.5 rounded-lg text-muted-foreground hover:text-primary hover:bg-muted transition-colors"
                          aria-label="View event details"
                          title="View details"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {user?.role !== 'STUDENT' && (
                          <>
                            <button
                              disabled={isArchivedView}
                              onClick={() => {
                                setEditingEvent(event);
                                setShowEventModal(true);
                              }}
                              className="p-1.5 rounded-lg text-muted-foreground hover:text-primary hover:bg-muted transition-colors disabled:opacity-40 disabled:pointer-events-none"
                              aria-label="Edit event"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </button>
                            <button
                              disabled={isArchivedView}
                              onClick={() => { setEventToDelete(event); setShowDelete(true); }}
                              className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors disabled:opacity-40 disabled:pointer-events-none"
                              aria-label="Delete event"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-12 text-center space-y-3">
                <Calendar className="w-8 h-8 text-muted-foreground/40 mx-auto" />
                <div>
                  <p className="text-sm font-medium text-foreground">No events scheduled</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Select another date or schedule a new event.
                  </p>
                </div>
                {isAdmin && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={isArchivedView}
                    className="rounded-full px-4"
                    onClick={() => { setEditingEvent(null); setShowEventModal(true); }}
                  >
                    <Plus className="w-3.5 h-3.5 mr-1.5" /> Add Event
                  </Button>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className={cardClass}>
        <CardContent className="p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <h3 className="text-base font-semibold text-foreground">All Events</h3>
              {events?.length > 0 && (
                <span className="text-xs text-muted-foreground tabular-nums">({events.length})</span>
              )}
            </div>
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 w-full sm:w-auto">
              <div className="grid grid-cols-3 sm:inline-flex items-center rounded-full bg-muted p-1 w-full sm:w-auto">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'upcoming', label: 'Upcoming' },
                  { id: 'past', label: 'Past' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setAllEventsStatus(tab.id)}
                    className={`px-3 py-1 rounded-full text-xs font-medium text-center transition-colors ${
                      allEventsStatus === tab.id
                        ? 'bg-card text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-3 sm:inline-flex items-center rounded-full bg-muted p-1 w-full sm:w-auto">
                {[
                  { id: 'all', label: 'All Types' },
                  { id: 'FRC', label: 'FRC' },
                  { id: 'EVENTS', label: 'Events' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setAllEventsType(tab.id)}
                    className={`px-3 py-1 rounded-full text-xs font-medium text-center transition-colors ${
                      allEventsType === tab.id
                        ? 'bg-card text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-14 w-full rounded-xl" />
              ))}
            </div>
          ) : (() => {
            const todayStart = new Date();
            todayStart.setHours(0, 0, 0, 0);
            const filteredAllEvents = (events || [])
              .filter((e) => {
                const evDate = parseLocalDate(e.event_date);
                if (allEventsStatus === 'upcoming' && evDate < todayStart) return false;
                if (allEventsStatus === 'past' && evDate >= todayStart) return false;
                const isFrc = (e.type || '').toUpperCase() === 'FRC';
                if (allEventsType === 'FRC' && !isFrc) return false;
                if (allEventsType === 'EVENTS' && isFrc) return false;
                return true;
              })
              .sort((a, b) => parseLocalDate(b.event_date) - parseLocalDate(a.event_date));

            if (filteredAllEvents.length === 0) {
              const hasActiveFilter = allEventsStatus !== 'all' || allEventsType !== 'all';
              return (
                <div className="py-10 text-center space-y-2.5">
                  <Calendar className="w-8 h-8 text-muted-foreground/40 mx-auto" />
                  <p className="text-sm font-medium text-foreground">No matching events</p>
                  <p className="text-xs text-muted-foreground">
                    {user?.role === 'STUDENT'
                      ? 'Try switching filters or check back later for new events.'
                      : 'Try switching filters or schedule a new event.'}
                  </p>
                  {hasActiveFilter && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="rounded-full px-4 mt-1"
                      onClick={() => { setAllEventsStatus('all'); setAllEventsType('all'); }}
                    >
                      Reset Filters
                    </Button>
                  )}
                </div>
              );
            }

            return (
              <>
                {/* Mobile card list */}
                <div className="sm:hidden divide-y divide-border/60">
                  {filteredAllEvents.map((e) => {
                    const evDate = parseLocalDate(e.event_date);
                    const isUpcoming = evDate >= todayStart;
                    return (
                      <div
                        key={e.id}
                        onClick={() => { setDate(evDate); setViewingEvent(e); }}
                        className="py-3.5 first:pt-0 last:pb-0 space-y-1.5 cursor-pointer"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-foreground">{e.name}</p>
                            <div className="flex flex-wrap items-center gap-1.5 mt-1">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-muted text-muted-foreground">
                                {e.type}
                              </span>
                              {e.is_mandatory === false ? (
                                <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium tabular-nums">
                                  {Number(e.deduction_hours || 0) > 0 ? `-${e.deduction_hours}h` : 'Optional'}
                                </span>
                              ) : Number(e.penalty_hours || 0) > 0 && (
                                <span className="text-[11px] text-rose-600 dark:text-rose-400 font-medium tabular-nums">
                                  {e.penalty_hours}h{e.is_multi_session && e.allow_half_credit ? ' · ½' : ''}
                                </span>
                              )}
                            </div>
                          </div>
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium shrink-0 ${
                              isUpcoming
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                                : 'bg-muted text-muted-foreground'
                            }`}
                          >
                            {isUpcoming ? 'Upcoming' : 'Past'}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                            <span>{format(evDate, 'MMM dd, yyyy')}{e.start_time ? ` · ${e.start_time}${e.end_time ? `–${e.end_time}` : ''}` : ''}</span>
                            {e.location && <span className="truncate">{e.location}</span>}
                          </div>
                          <div className="inline-flex items-center gap-1" onClick={(ev) => ev.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => setViewingEvent(e)}
                              className="p-1.5 rounded-lg text-muted-foreground hover:text-primary hover:bg-muted transition-colors"
                              aria-label="View event details"
                              title="View details"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            {user?.role !== 'STUDENT' && (
                              <>
                                <button
                                  type="button"
                                  disabled={isArchivedView}
                                  onClick={() => {
                                    setEditingEvent(e);
                                    setShowEventModal(true);
                                  }}
                                  className="p-1.5 rounded-lg text-muted-foreground hover:text-primary hover:bg-muted transition-colors disabled:opacity-40 disabled:pointer-events-none"
                                  aria-label="Edit event"
                                >
                                  <Edit className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={isArchivedView}
                                  onClick={() => { setEventToDelete(e); setShowDelete(true); }}
                                  className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors disabled:opacity-40 disabled:pointer-events-none"
                                  aria-label="Delete event"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop table */}
                <div className="hidden sm:block overflow-x-auto">
                <table className="min-w-full divide-y divide-border/70">
                  <thead>
                    <tr>
                      <th className="py-2.5 pr-4 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                        Event
                      </th>
                      <th className="py-2.5 px-4 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                        Date &amp; Time
                      </th>
                      <th className="py-2.5 px-4 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                        Location
                      </th>
                      <th className="py-2.5 px-4 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                        Status
                      </th>
                      <th className="py-2.5 pl-4 text-right text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {filteredAllEvents.map((e) => {
                      const evDate = parseLocalDate(e.event_date);
                      const isUpcoming = evDate >= todayStart;
                      return (
                        <tr
                          key={e.id}
                          onClick={() => { setDate(evDate); setViewingEvent(e); }}
                          className="hover:bg-muted/35 transition-colors cursor-pointer"
                        >
                          <td className="py-3.5 pr-4">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-medium text-foreground">{e.name}</span>
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-muted text-muted-foreground">
                                {e.type}
                              </span>
                              {e.is_mandatory === false ? (
                                <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium tabular-nums">
                                  {Number(e.deduction_hours || 0) > 0 ? `-${e.deduction_hours}h` : 'Optional'}
                                </span>
                              ) : Number(e.penalty_hours || 0) > 0 && (
                                <span className="text-[11px] text-rose-600 dark:text-rose-400 font-medium tabular-nums">
                                  {e.penalty_hours}h{e.is_multi_session && e.allow_half_credit ? ' · ½' : ''}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap text-sm tabular-nums text-muted-foreground">
                            <div className="text-foreground">{format(evDate, 'MMM dd, yyyy')}</div>
                            {e.start_time && (
                              <div className="text-xs text-muted-foreground">
                                {e.start_time}{e.end_time ? ` – ${e.end_time}` : ''}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-sm text-muted-foreground">
                            {e.location || '—'}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium ${
                                isUpcoming
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                                  : 'bg-muted text-muted-foreground'
                              }`}
                            >
                              {isUpcoming ? 'Upcoming' : 'Past'}
                            </span>
                          </td>
                          <td
                            className="py-3.5 pl-4 whitespace-nowrap text-right"
                            onClick={(ev) => ev.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setViewingEvent(e)}
                                className="p-1.5 rounded-lg text-muted-foreground hover:text-primary hover:bg-muted transition-colors"
                                aria-label="View event details"
                                title="View details"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              {user?.role !== 'STUDENT' && (
                                <>
                                  <button
                                    type="button"
                                    disabled={isArchivedView}
                                    onClick={() => {
                                      setEditingEvent(e);
                                      setShowEventModal(true);
                                    }}
                                    className="p-1.5 rounded-lg text-muted-foreground hover:text-primary hover:bg-muted transition-colors disabled:opacity-40 disabled:pointer-events-none"
                                    aria-label="Edit event"
                                  >
                                    <Edit className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isArchivedView}
                                    onClick={() => { setEventToDelete(e); setShowDelete(true); }}
                                    className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors disabled:opacity-40 disabled:pointer-events-none"
                                    aria-label="Delete event"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                </div>
              </>
            );
          })()}
        </CardContent>
      </Card>

      {showEventModal && <EventModal />}

      {/* Event Details Modal */}
      <Dialog open={Boolean(viewingEvent)} onOpenChange={(open) => { if (!open) setViewingEvent(null); }}>
        <DialogContent className="sm:max-w-lg">
          {viewingEvent && (() => {
            const evDate = parseLocalDate(viewingEvent.event_date);
            const todayStart = new Date();
            todayStart.setHours(0, 0, 0, 0);
            const isUpcoming = evDate >= todayStart;
            const isMulti = viewingEvent.is_multi_session ?? (viewingEvent.type !== 'FRC');

            return (
              <>
                <DialogHeader>
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-muted text-muted-foreground">
                      {viewingEvent.type}
                    </span>
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium ${
                        isUpcoming
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                          : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {isUpcoming ? 'Upcoming' : 'Past'}
                    </span>
                  </div>
                  <DialogTitle className="text-lg">{viewingEvent.name}</DialogTitle>
                  <DialogDescription>
                    Full details and attendance rules for this event.
                  </DialogDescription>
                </DialogHeader>

                <div className="space-y-4 pt-1 text-sm">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-border/60 bg-muted/25 p-3.5">
                    <div className="flex items-start gap-2.5">
                      <Calendar className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                      <div>
                        <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Date</p>
                        <p className="font-medium text-foreground">{format(evDate, 'MMMM dd, yyyy')}</p>
                      </div>
                    </div>

                    <div className="flex items-start gap-2.5">
                      <Clock className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                      <div>
                        <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Time</p>
                        <p className="font-medium text-foreground tabular-nums">
                          {viewingEvent.start_time
                            ? `${viewingEvent.start_time}${viewingEvent.end_time ? ` – ${viewingEvent.end_time}` : ''}`
                            : 'All day'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-2.5 sm:col-span-2">
                      <MapPin className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                      <div>
                        <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Location</p>
                        <p className="font-medium text-foreground">{viewingEvent.location || 'No location specified'}</p>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-border/60 p-3.5 space-y-2">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                      Attendance &amp; Penalty
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {viewingEvent.is_mandatory === false ? (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-medium">
                          {Number(viewingEvent.deduction_hours || 0) > 0
                            ? `Optional · Deduction: -${viewingEvent.deduction_hours}h`
                            : 'Optional (no penalty)'}
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-rose-500/10 text-rose-700 dark:text-rose-400 font-medium tabular-nums">
                          Mandatory · Penalty: {viewingEvent.penalty_hours || 0}h
                          {isMulti && viewingEvent.allow_half_credit ? ' (½ day credit)' : ''}
                        </span>
                      )}
                      <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-muted text-muted-foreground font-medium">
                        {isMulti ? 'Multi-session (AM / PM)' : 'Single session'}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                      Description
                    </p>
                    <div className="rounded-xl border border-border/60 bg-background p-3.5 text-sm text-foreground whitespace-pre-wrap leading-relaxed min-h-[72px]">
                      {viewingEvent.description?.trim() || 'No description provided.'}
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    {user?.role !== 'STUDENT' && !isArchivedView && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="rounded-full px-4"
                        onClick={() => {
                          const target = viewingEvent;
                          setViewingEvent(null);
                          setEditingEvent(target);
                          setShowEventModal(true);
                        }}
                      >
                        <Edit className="w-3.5 h-3.5 mr-1.5" />
                        Edit Event
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      className="rounded-full px-5"
                      onClick={() => setViewingEvent(null)}
                    >
                      Close
                    </Button>
                  </div>
                </div>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog open={showDelete} onOpenChange={(o) => { setShowDelete(o); if (!o) setEventToDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete event?</AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. This will permanently delete the event "{eventToDelete?.name}".
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => eventToDelete && deleteEvent(eventToDelete.id)}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default EventCalendar;
