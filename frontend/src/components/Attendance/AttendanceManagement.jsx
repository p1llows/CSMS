import axios from 'axios';
import { Search, Download, FileText, Printer, CheckCircle, XCircle, Eye, CheckSquare, ChevronLeft, ChevronRight, Clock, Check, X, Users, Calendar, Keyboard } from 'lucide-react';
import React, { useState, useEffect, useMemo, useRef } from 'react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

import { useAuth } from '../../context/AuthContext.jsx';
import { useTerm } from '../../context/TermContext.jsx';
import PrintableAttendanceSheet from './PrintableAttendanceSheet.jsx';

const AttendanceManagement = () => {
  const { user } = useAuth();
  const { isArchivedView } = useTerm();
  const [attendance, setAttendance] = useState([]);
  const [events, setEvents] = useState([]);
  const [students, setStudents] = useState([]);
  const [renderedHoursMap, setRenderedHoursMap] = useState({});
  const [searchTerm, setSearchTerm] = useState('');
  const [eventTypeFilter, setEventTypeFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState('list');
  const [studentsError, setStudentsError] = useState(null);
  const [yearFilter, setYearFilter] = useState('all'); // 'all' | '1' | '2' | '3' | '4'
  const [showAllStudents, setShowAllStudents] = useState(false);
  const printRef = useRef(null);

  const normalizedRole = (user?.role || '').toString().toUpperCase();
  const isFacultyRole = normalizedRole === 'FACULTY';
  const advisedSections = useMemo(
    () => (isFacultyRole && Array.isArray(user?.advisedSections) ? user.advisedSections : []),
    [isFacultyRole, user?.advisedSections]
  );
  const hasAdvisedSections = advisedSections.length > 0;
  const [printMode, setPrintMode] = useState('roster'); // 'roster' | 'iso'

  useEffect(() => {
    const handleAfterPrint = () => setPrintMode('roster');
    window.addEventListener('afterprint', handleAfterPrint);
    return () => window.removeEventListener('afterprint', handleAfterPrint);
  }, []);

  const onPrint = () => {
    setPrintMode('roster');
    setTimeout(() => window.print(), 60);
  };

  // DMMMSU-TM-F009 Word Attendance Sheet export state
  const [frcExemptSections, setFrcExemptSections] = useState([]);
  const [studentProfile, setStudentProfile] = useState(null);
  const [showDocxModal, setShowDocxModal] = useState(false);
  const markCellRefs = useRef(new Map());
  const [docxEventId, setDocxEventId] = useState('');
  const [docxTitle, setDocxTitle] = useState('');
  const [docxVenue, setDocxVenue] = useState('');
  const [docxDate, setDocxDate] = useState('');
  const [docxYear, setDocxYear] = useState('all');
  const [docxSection, setDocxSection] = useState('all');
  const [docxStatus, setDocxStatus] = useState('all');
  const [docxOccupation, setDocxOccupation] = useState('');
  const [docxAgency, setDocxAgency] = useState('');
  const [docxExtraBlankRows, setDocxExtraBlankRows] = useState('0');
  const [docxDownloading, setDocxDownloading] = useState(false);
  const [docxError, setDocxError] = useState(null);

  const applyDocxEventDefaults = (ev) => {
    if (!ev) return;
    setDocxTitle(ev.name || '');
    setDocxVenue(ev.location || '');
    setDocxDate(
      ev.event_date
        ? new Date(ev.event_date).toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
          })
        : ''
    );
  };

  const openDocxModal = () => {
    setDocxError(null);
    const defaultEv = events[0] || null;
    if (defaultEv) {
      setDocxEventId(String(defaultEv.id));
      applyDocxEventDefaults(defaultEv);
    } else {
      setDocxEventId('');
      setDocxTitle('');
      setDocxVenue('');
      setDocxDate('');
    }
    setDocxYear(yearFilter || 'all');
    setDocxSection('all');
    setDocxStatus('all');
    setDocxOccupation('');
    setDocxAgency('');
    setDocxExtraBlankRows('0');
    setShowDocxModal(true);
  };

  const handleDocxEventChange = (val) => {
    setDocxEventId(val);
    const ev = events.find((e) => String(e.id) === String(val));
    applyDocxEventDefaults(ev);
  };

  const submitDocxExport = async (e) => {
    e.preventDefault();
    if (!docxEventId) {
      setDocxError('Please select an event.');
      return;
    }
    try {
      setDocxDownloading(true);
      setDocxError(null);
      const res = await axios.get('/api/attendance/export-docx', {
        params: {
          eventId: docxEventId,
          yearLevel: docxYear,
          section: docxSection,
          status: docxStatus,
          title: docxTitle,
          venue: docxVenue,
          date: docxDate,
          occupation: docxOccupation,
          agency: docxAgency,
          extraBlankRows: docxExtraBlankRows,
        },
        responseType: 'blob',
      });
      const blob = new Blob([res.data], {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      const safeName = (docxTitle || 'attendance-sheet').replace(/[^a-zA-Z0-9_-]+/g, '-');
      link.href = url;
      link.download = `attendance-sheet-${safeName}.docx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      setShowDocxModal(false);
    } catch (err) {
      console.error('Failed to export attendance sheet:', err);
      setDocxError(err?.response?.data?.error || 'Failed to generate Word attendance sheet');
    } finally {
      setDocxDownloading(false);
    }
  };

  useEffect(() => {
    fetchAttendance();
    fetchEvents();
    fetchRenderedHours();
    axios.get('/api/settings/policies')
      .then((res) => setFrcExemptSections(Array.isArray(res.data?.frc_exempt_sections) ? res.data.frc_exempt_sections : []))
      .catch(() => {});
    // Only Admin/Faculty should fetch all students; normalize role to uppercase
    const role = (user?.role || '').toString().toUpperCase();
    if (role !== 'STUDENT') {
      fetchStudents();
    } else {
      axios.get('/api/auth/me')
        .then((res) => { if (res.data?.user) setStudentProfile(res.data.user); })
        .catch(() => {});
    }
  }, [user]);

  const makeSectionKey = (yearLevel, section) =>
    `${yearLevel ?? ''}|${String(section || '').trim().toLowerCase()}`;

  const frcExemptKeySet = useMemo(() => {
    return new Set(
      (frcExemptSections || []).map((s) => makeSectionKey(s?.year_level, s?.section))
    );
  }, [frcExemptSections]);

  const isStudentFrcExempt = (student, event) => {
    if (!student || !event) return false;
    if (String(event.type || '').toUpperCase() !== 'FRC') return false;
    const yr = student.year_level ?? student.yearLevel ?? null;
    const sec = student.section ?? student.yearSection ?? '';
    return frcExemptKeySet.has(makeSectionKey(yr, sec));
  };

  const fetchRenderedHours = async () => {
    try {
      const response = await axios.get('/api/attendance/rendered-hours');
      setRenderedHoursMap(response.data && typeof response.data === 'object' ? response.data : {});
    } catch (error) {
      console.error('Failed to fetch rendered hours:', error);
    }
  };

  const fetchAttendance = async () => {
    try {
      const params = { all: 'true' };
      const response = await axios.get('/api/attendance', { params });
      setAttendance(response.data);
    } catch (error) {
      console.error('Failed to fetch attendance:', error);
    } finally {
      setLoading(false);
    }
  };

  const [expandedEventIds, setExpandedEventIds] = useState({});
  const [mobileStatusTab, setMobileStatusTab] = useState('all');
  const [studentPage, setStudentPage] = useState(1);
  const [studentPageSize, setStudentPageSize] = useState(10);
  const [eventTimelineFilter, setEventTimelineFilter] = useState('all');

  useEffect(() => {
    setStudentPage(1);
  }, [searchTerm, eventTypeFilter, studentPageSize]);
  const SESSION_SLOTS = [
    { key: 'am_in', label: 'AM In' },
    { key: 'am_out', label: 'AM Out' },
    { key: 'pm_in', label: 'PM In' },
    { key: 'pm_out', label: 'PM Out' },
  ];
  const isMultiSessionEvent = (ev) =>
    ev?.is_multi_session !== undefined && ev?.is_multi_session !== null
      ? Boolean(ev.is_multi_session)
      : (ev?.type || '').toString().toUpperCase() !== 'FRC';
  const toggleExpandEvent = (eventId) => {
    setExpandedEventIds((prev) => ({ ...prev, [eventId]: !prev[eventId] }));
  };
  const getSessionCount = (rec) => {
    if (!rec) return 0;
    return SESSION_SLOTS.reduce((acc, s) => acc + (rec[s.key] ? 1 : 0), 0);
  };
  const hasHalfDayCredit = (ev, rec) => {
    if (!isMultiSessionEvent(ev) || !ev?.allow_half_credit || !rec) return false;
    const amComplete = Boolean(rec.am_in && rec.am_out);
    const pmComplete = Boolean(rec.pm_in && rec.pm_out);
    return amComplete !== pmComplete;
  };

  const attendanceMap = useMemo(() => {
    const map = new Map();
    for (const rec of attendance) {
      if (rec.user_id && rec.event_id) {
        map.set(`${rec.user_id}-${rec.event_id}`, {
          status: (rec.status || '').toString().toLowerCase(),
          am_in: Boolean(rec.am_in),
          am_out: Boolean(rec.am_out),
          pm_in: Boolean(rec.pm_in),
          pm_out: Boolean(rec.pm_out),
        });
      }
    }
    return map;
  }, [attendance]);

  const fetchEvents = async () => {
    try {
      // Fetch a larger set to cover all visible events in views
      const response = await axios.get('/api/events', { params: { page: 1, limit: 1000 } });
      setEvents(response.data);
    } catch (error) {
      console.error('Failed to fetch events:', error);
    }
  };

  const isUpcomingEvent = (ev) => {
    if (!ev?.event_date) return false;
    const match = String(ev.event_date).match(/^(\d{4})-(\d{2})-(\d{2})/);
    const evDate = match
      ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
      : new Date(ev.event_date);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return evDate > today;
  };

  const matchesTimelineFilter = (ev) => {
    if (eventTimelineFilter === 'held') return !isUpcomingEvent(ev);
    if (eventTimelineFilter === 'upcoming') return isUpcomingEvent(ev);
    return true;
  };

  const frcEventsSorted = useMemo(() => (
    events
      .filter(e => (e.type || '').toUpperCase() === 'FRC' && matchesTimelineFilter(e))
      .sort((a, b) => new Date(a.event_date) - new Date(b.event_date))
  ), [events, eventTimelineFilter]);

  const otherEventsSorted = useMemo(() => (
    events
      .filter(e => (e.type || '').toUpperCase() !== 'FRC' && matchesTimelineFilter(e))
      .sort((a, b) => new Date(a.event_date) - new Date(b.event_date))
  ), [events, eventTimelineFilter]);

  const eventsSorted = useMemo(() => ([...frcEventsSorted, ...otherEventsSorted]), [frcEventsSorted, otherEventsSorted]);
  const eventsToShow = useMemo(() => {
    if (eventTypeFilter === 'FRC') return frcEventsSorted;
    if (eventTypeFilter === 'Events') return otherEventsSorted;
    return eventsSorted;
  }, [eventTypeFilter, frcEventsSorted, otherEventsSorted, eventsSorted]);

  const computeTotalPenalty = (studentOrId) => {
    const studentObj = typeof studentOrId === 'object' && studentOrId !== null
      ? studentOrId
      : students.find((s) => s.id === studentOrId);
    const studentId = studentObj ? studentObj.id : studentOrId;
    let total = 0;
    for (const ev of eventsToShow) {
      if (isStudentFrcExempt(studentObj, ev)) continue;
      const key = `${studentId}-${ev.id}`;
      const recorded = attendanceMap.get(key);
      if (!recorded && isUpcomingEvent(ev)) continue;
      const status = (recorded?.status || 'absent').toLowerCase();
      if (ev.is_mandatory === false) {
        const ded = Number(ev.deduction_hours || 0);
        if (status === 'present') {
          total -= isNaN(ded) ? 0 : ded;
        } else if (hasHalfDayCredit(ev, recorded)) {
          total -= isNaN(ded) ? 0 : Math.floor(ded / 2);
        }
      } else if (status === 'absent') {
        const pen = Number(ev.penalty_hours || 0);
        if (hasHalfDayCredit(ev, recorded)) {
          total += isNaN(pen) ? 0 : Math.ceil(pen / 2);
        } else {
          total += isNaN(pen) ? 0 : pen;
        }
      }
    }
    return Math.max(0, total);
  };

  const fetchStudents = async () => {
    try {
      setStudentsError(null);
      const response = await axios.get('/api/users', { params: { role: 'STUDENT', all: 'true' } });
      const data = response.data;
      // Backend returns { users: [...], pagination: {...} }
      // Fallback to array if API shape differs
      const list = Array.isArray(data) ? data : (Array.isArray(data?.users) ? data.users : []);
      setStudents(list);
      if (!Array.isArray(list)) {
        setStudentsError('Unexpected response shape from /api/users');
      }
    } catch (error) {
      const status = error?.response?.status;
      setStudents([]);
      setStudentsError(status ? `Failed to fetch students (HTTP ${status})` : 'Failed to fetch students');
      console.error('Failed to fetch students:', error);
    }
  };

  // Name helpers: normalize and format names for display/sort/search
  // Some imported rows may have been split as: first_name = first token, last_name = rest (e.g., "Ben Harvey Galimba" -> fn: "Ben", ln: "Harvey Galimba").
  // For display, we reattach middle parts to the first name and keep the last token as the true last name.
  const normalizeNameParts = (s) => {
    const fnRaw = (s?.first_name || s?.firstName || '').toString().trim();
    const lnRaw = (s?.last_name || s?.lastName || '').toString().trim();
    if (!lnRaw) return { first: fnRaw, last: '' };
    const lnParts = lnRaw.split(/\s+/).filter(Boolean);
    if (lnParts.length > 1) {
      const last = lnParts[lnParts.length - 1];
      const middleAsFirst = lnParts.slice(0, -1).join(' ');
      const first = [fnRaw, middleAsFirst].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
      return { first, last };
    }
    return { first: fnRaw, last: lnRaw };
  };

  const getDisplayName = (s) => {
    const rawName = (s?.name || '').toString().trim();
    // If backend provided name already in 'Last, First Middle' (has comma), use it directly
    if (rawName.includes(',')) {
      return rawName.replace(/\s+/g, ' ').trim();
    }
    const { first, last } = normalizeNameParts(s);
    if (!last) return (first || '').trim();
    return `${last}, ${first}`.replace(/\s+/g, ' ').trim();
  };

  const getSortKey = (s) => {
    const rawName = (s?.name || '').toString().trim();
    if (rawName.includes(',')) {
      const [lastPart, rest] = rawName.split(',');
      return `${lastPart.trim().toLowerCase()} ${(rest || '').trim().toLowerCase()}`.trim();
    }
    const { first, last } = normalizeNameParts(s);
    return `${(last || '').toLowerCase()} ${(first || '').toLowerCase()}`.trim();
  };

  const getSearchBlob = (s) => {
    const { first, last } = normalizeNameParts(s);
    return `${first} ${last} ${s?.student_id || s?.schoolId || ''}`.toLowerCase();
  };

  const compareStudents = (a, b) => {
    const secA = (a.section || '').toString().toLowerCase();
    const secB = (b.section || '').toString().toLowerCase();
    if (secA !== secB) return secA.localeCompare(secB);
    const nameA = getSortKey(a);
    const nameB = getSortKey(b);
    return nameA.localeCompare(nameB);
  };

  const visibleStudents = useMemo(() => {
    if (!isFacultyRole || !hasAdvisedSections || showAllStudents) {
      return students;
    }
    return students.filter((s) => {
      const stuSec = (s.section || s.yearSection || '').toString().trim().toLowerCase();
      const stuYear = s.yearLevel ?? s.year_level ?? null;
      return advisedSections.some((adv) => {
        const advSec = (adv.section || '').toString().trim().toLowerCase();
        if (!advSec || advSec !== stuSec) return false;
        if (adv.year_level != null && stuYear != null) {
          return Number(adv.year_level) === Number(stuYear);
        }
        return true;
      });
    });
  }, [students, isFacultyRole, hasAdvisedSections, showAllStudents, advisedSections]);

  const availableSectionNames = useMemo(() => {
    const set = new Set();
    for (const s of visibleStudents) {
      if (docxYear !== 'all' && String(s.year_level ?? s.yearLevel ?? '') !== String(docxYear)) {
        continue;
      }
      const sec = (s.section || s.yearSection || '').toString().trim();
      if (sec) set.add(sec);
    }
    return Array.from(set).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
  }, [visibleStudents, docxYear]);

  const isoPrintStudents = useMemo(() => {
    const eid = Number(docxEventId);
    const list = visibleStudents
      .filter((s) => {
        if (docxYear !== 'all' && String(s.year_level ?? s.yearLevel ?? '') !== String(docxYear)) {
          return false;
        }
        if (docxSection !== 'all') {
          const sec = (s.section || s.yearSection || '').toString().trim().toLowerCase();
          if (sec !== docxSection.toString().trim().toLowerCase()) return false;
        }
        if (docxStatus !== 'all' && eid > 0) {
          const rec = attendanceMap.get(`${s.id}-${eid}`);
          const st = (rec?.status || 'absent').toString().toLowerCase();
          if (docxStatus === 'present' && st !== 'present') return false;
          if (docxStatus === 'absent' && st !== 'absent') return false;
        }
        return true;
      })
      .sort((a, b) => {
        const ya = Number(a.year_level ?? a.yearLevel ?? 99);
        const yb = Number(b.year_level ?? b.yearLevel ?? 99);
        if (ya !== yb) return ya - yb;
        const sa = (a.section || a.yearSection || '').toString().toLowerCase();
        const sb = (b.section || b.yearSection || '').toString().toLowerCase();
        if (sa !== sb) return sa.localeCompare(sb);
        return getDisplayName(a).toLowerCase().localeCompare(getDisplayName(b).toLowerCase());
      });

    return list.map((s) => ({
      name: getDisplayName(s),
      email: s.email || '',
    }));
  }, [visibleStudents, docxYear, docxSection, docxStatus, docxEventId, attendanceMap]);

  const handleBrowserPrintIso = () => {
    if (!docxEventId) {
      setDocxError('Please select an event.');
      return;
    }
    setDocxError(null);
    setPrintMode('iso');
    setShowDocxModal(false);
    setTimeout(() => window.print(), 100);
  };

  const groupedSections = useMemo(() => {
    const groups = new Map();
    for (const s of visibleStudents) {
      const key = (s.section || 'Unassigned').toString();
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(s);
    }
    const result = Array.from(groups.entries())
      .sort(([a], [b]) => a.toLowerCase().localeCompare(b.toLowerCase()))
      .map(([section, list]) => ({ section, students: list.sort((x, y) => {
        const nameX = getSortKey(x);
        const nameY = getSortKey(y);
        return nameX.localeCompare(nameY);
      }) }));
    return result;
  }, [visibleStudents]);

  // Group by Year Level (1-4) first, then by Section; for Admin/Faculty views
  const groupedYearSections = useMemo(() => {
    const yearMap = new Map(); // year(string) -> Map<section, students[]>
    for (const s of visibleStudents) {
      const raw = (s.yearLevel ?? s.year_level ?? null);
      let yl = null;
      if (typeof raw === 'number') yl = raw;
      else if (typeof raw === 'string' && raw.trim() !== '') yl = parseInt(raw, 10);
      // Only 1-4; others go to 'Unknown'
      const yearKey = (yl && yl >= 1 && yl <= 4) ? String(yl) : 'Unknown';
      if (!yearMap.has(yearKey)) yearMap.set(yearKey, new Map());
      const sec = (s.section || s.yearSection || 'Unassigned').toString();
      const secMap = yearMap.get(yearKey);
      if (!secMap.has(sec)) secMap.set(sec, []);
      secMap.get(sec).push(s);
    }
    const order = ['1', '2', '3', '4', 'Unknown'];
    const byYear = [];
    for (const year of order) {
      if (!yearMap.has(year)) continue;
      const secMap = yearMap.get(year);
      const sections = Array.from(secMap.entries())
        .sort(([a], [b]) => a.toLowerCase().localeCompare(b.toLowerCase()))
        .map(([section, list]) => ({
          section,
          students: list.sort((x, y) => {
            const nameX = getSortKey(x);
            const nameY = getSortKey(y);
            return nameX.localeCompare(nameY);
          })
        }));
      const total = Array.from(secMap.values()).reduce((acc, arr) => acc + arr.length, 0);
      byYear.push({ year, sections, total });
    }
    return byYear;
  }, [visibleStudents]);

  const filteredGroupedSections = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return groupedSections;
    return groupedSections
      .map(({ section, students }) => ({
        section,
        students: students.filter((s) => getSearchBlob(s).includes(term))
      }))
      .filter(({ students }) => students.length > 0);
  }, [groupedSections, searchTerm]);

  // Filtered Year -> Sections -> Students (for Admin/Faculty views)
  const filteredGroupedYearSections = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return groupedYearSections;
    return groupedYearSections
      .map(({ year, sections, total }) => {
        const filteredSections = sections
          .map(({ section, students }) => ({
            section,
            students: students.filter((s) => getSearchBlob(s).includes(term))
          }))
          .filter(({ students }) => students.length > 0);
        const newTotal = filteredSections.reduce((acc, s) => acc + s.students.length, 0);
        return { year, sections: filteredSections, total: newTotal };
      })
      .filter(({ sections }) => sections.length > 0);
  }, [groupedYearSections, searchTerm]);

  // Compute sections based on selected year tab and search term (for Admin/Faculty)
  const sectionsForAdmin = useMemo(() => {
    const selectedYears = yearFilter === 'all'
      ? groupedYearSections
      : groupedYearSections.filter((y) => String(y.year) === String(yearFilter));

    // Flatten sections across selected years
    let sections = [];
    for (const y of selectedYears) {
      sections = sections.concat(y.sections || []);
    }
    // Sort by section name
    sections.sort((a, b) => a.section.toLowerCase().localeCompare(b.section.toLowerCase()));
    // Apply search filter to student names
    const term = searchTerm.trim().toLowerCase();
    if (!term) return sections;
    return sections
      .map(({ section, students }) => ({
        section,
        students: students.filter((s) => getSearchBlob(s).includes(term))
      }))
      .filter(({ students }) => students.length > 0);
  }, [groupedYearSections, yearFilter, searchTerm]);

  const [sectionPage, setSectionPage] = useState(1);
  useEffect(() => {
    setSectionPage(1);
  }, [yearFilter, searchTerm, showAllStudents]);

  const paginatedSectionItems = useMemo(() => {
    if (yearFilter === 'all') {
      return filteredGroupedYearSections.flatMap(({ year, sections }) =>
        sections.map(({ section, students }) => ({ year, section, students }))
      );
    }
    return sectionsForAdmin.map(({ section, students }) => ({
      year: yearFilter,
      section,
      students,
    }));
  }, [yearFilter, filteredGroupedYearSections, sectionsForAdmin]);

  const totalSectionPages = Math.max(1, paginatedSectionItems.length);
  const safeSectionPage = Math.min(sectionPage, totalSectionPages);
  const currentSectionItem = paginatedSectionItems[safeSectionPage - 1] || null;

  const listSections = useMemo(() => {
    const role = (user?.role || '').toString().toUpperCase();
    if (role === 'STUDENT') {
      // Prefer the backend-provided name (may already be in 'Last, First Middle' format)
      const rawName = (user?.name || '').toString().trim();
      let firstName = (user?.firstName || '').toString().trim();
      let lastName = (user?.lastName || '').toString().trim();
      if (!firstName && !lastName && rawName) {
        const parts = rawName.split(/\s+/).filter(Boolean);
        if (parts.length === 1) {
          firstName = parts[0];
          lastName = '';
        } else if (parts.length > 1) {
          firstName = parts[0];
          lastName = parts.slice(1).join(' ');
        }
      }
      const composedFallback = [firstName, lastName].filter(Boolean).join(' ').trim();
      const stuObj = studentProfile || user;
      const stu = {
        id: stuObj.id,
        name: rawName || composedFallback,
        // Provide parsed first/last where possible to enable consistent 'Last, First' formatting
        first_name: firstName || undefined,
        last_name: lastName || undefined,
        student_id: stuObj.studentId || stuObj.schoolId || '',
        year_level: stuObj.year_level ?? stuObj.yearLevel ?? null,
        section: stuObj.section || stuObj.yearSection || 'Unassigned',
      };
      return [{ section: stu.section, students: [stu] }];
    }
    return groupedSections;
  }, [user, studentProfile, groupedSections]);

  const filteredListSections = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return listSections;
    return listSections
      .map(({ section, students }) => ({
        section,
        students: students.filter((s) => getSearchBlob(s).includes(term))
      }))
      .filter(({ students }) => students.length > 0);
  }, [listSections, searchTerm]);

  const recordAttendance = async (eventId, userId, status) => {
    if (isArchivedView) return;
    try {
      console.log('Recording attendance:', { eventId, userId, status });
      
      // Optimistic update first for immediate UI feedback
      const allFlag = status.toLowerCase() === 'present';
      setAttendance((curr) => {
        const next = [...curr];
        const idx = next.findIndex(r => r.user_id === userId && r.event_id === eventId);
        const patch = {
          status: status.toLowerCase(),
          am_in: allFlag,
          am_out: allFlag,
          pm_in: allFlag,
          pm_out: allFlag,
        };
        if (idx >= 0) {
          next[idx] = { ...next[idx], ...patch };
        } else {
          next.push({ user_id: userId, event_id: eventId, ...patch });
        }
        return next;
      });

      // Send to backend
      const response = await axios.post('/api/attendance', {
        eventId,
        userId,
        status
      });
      
      console.log('Backend call successful:', response.data);
    } catch (error) {
      console.error('Failed to record attendance:', error);
      // Revert optimistic update on error
      setAttendance((curr) => {
        const next = [...curr];
        const idx = next.findIndex(r => r.user_id === userId && r.event_id === eventId);
        if (idx >= 0) {
          const revertedStatus = status === 'present' ? 'absent' : 'present';
          next[idx] = { ...next[idx], status: revertedStatus };
        }
        return next;
      });
    }
  };

  const recordSessionAttendance = async (eventId, userId, slotKey, checked) => {
    if (isArchivedView) return;
    const key = `${userId}-${eventId}`;
    const prevRec = attendanceMap.get(key) || {
      status: 'absent',
      am_in: false,
      am_out: false,
      pm_in: false,
      pm_out: false,
    };
    const nextSessions = {
      am_in: prevRec.am_in,
      am_out: prevRec.am_out,
      pm_in: prevRec.pm_in,
      pm_out: prevRec.pm_out,
      [slotKey]: checked,
    };
    const nextStatus =
      nextSessions.am_in && nextSessions.am_out && nextSessions.pm_in && nextSessions.pm_out
        ? 'present'
        : 'absent';

    setAttendance((curr) => {
      const next = [...curr];
      const idx = next.findIndex((r) => r.user_id === userId && r.event_id === eventId);
      const updated = { user_id: userId, event_id: eventId, status: nextStatus, ...nextSessions };
      if (idx >= 0) next[idx] = { ...next[idx], ...updated };
      else next.push(updated);
      return next;
    });

    try {
      await axios.post('/api/attendance', {
        eventId,
        userId,
        ...nextSessions,
      });
    } catch (error) {
      console.error('Failed to record session attendance:', error);
      setAttendance((curr) => {
        const next = [...curr];
        const idx = next.findIndex((r) => r.user_id === userId && r.event_id === eventId);
        if (idx >= 0) {
          next[idx] = { ...next[idx], ...prevRec };
        }
        return next;
      });
    }
  };

  const getStatusBadge = (status, sessionCount = null, isHalfDay = false) => {
    if (isHalfDay && status === 'absent') {
      return (
        <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-amber-500/15 text-amber-700 dark:text-amber-400">
          <Clock className="w-3 h-3 mr-1" />
          {sessionCount !== null ? `Half · ${sessionCount}/4` : 'Half'}
        </span>
      );
    }
    const badges = {
      present: {
        icon: CheckCircle,
        class: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
        text: sessionCount !== null ? `Present · ${sessionCount}/4` : 'Present',
      },
      absent: {
        icon: XCircle,
        class: 'bg-rose-500/15 text-rose-700 dark:text-rose-400',
        text: sessionCount !== null ? `Absent · ${sessionCount}/4` : 'Absent',
      },
      upcoming: { icon: Clock, class: 'bg-muted text-muted-foreground', text: 'Upcoming' }
    };
    const badge = badges[status] || { icon: XCircle, class: 'bg-muted text-muted-foreground', text: 'Unknown' };
    const Icon = badge.icon;
    return (
      <span className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium ${badge.class}`}>
        <Icon className="w-3 h-3 mr-1" />
        {badge.text}
      </span>
    );
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="space-y-2">
          <Skeleton className="h-3 w-32" />
          <Skeleton className="h-7 w-48" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Skeleton className="h-10 rounded-xl" />
          <Skeleton className="h-10 rounded-xl" />
        </div>
        <Skeleton className="h-20 rounded-2xl" />
        <div className="space-y-2.5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-16 rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }

  const isStudentRole = (user?.role || '').toString().toUpperCase() === 'STUDENT';
  const isAdminRole = (user?.role || '').toString().toUpperCase() === 'ADMIN';
  const cardClass =
    'rounded-2xl border border-border/60 bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03),0_8px_24px_rgba(0,0,0,0.03)] dark:shadow-none overflow-hidden';

  const totalEventCols = eventsToShow.reduce(
    (sum, ev) => sum + (isMultiSessionEvent(ev) && expandedEventIds[ev.id] ? 4 : 1),
    0
  );
  const rosterPrintZoom = totalEventCols > 12
    ? Math.max(0.45, Number((12 / totalEventCols).toFixed(2)))
    : 1;

  const focusMarkCell = (rowIdx, colIdx, totalRows) => {
    if (totalRows <= 0 || totalEventCols <= 0) return;
    const r = Math.max(0, Math.min(totalRows - 1, rowIdx));
    const c = Math.max(0, Math.min(totalEventCols - 1, colIdx));
    const el = markCellRefs.current.get(`${r}-${c}`);
    if (el && typeof el.focus === 'function') {
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  };

  const handleMarkCellKeyDown = (e, { rowIdx, colIdx, totalRows, isDisabled, onToggle }) => {
    switch (e.key) {
      case 'ArrowUp':
        e.preventDefault();
        focusMarkCell(rowIdx - 1, colIdx, totalRows);
        break;
      case 'ArrowDown':
        e.preventDefault();
        focusMarkCell(rowIdx + 1, colIdx, totalRows);
        break;
      case 'ArrowLeft':
        e.preventDefault();
        focusMarkCell(rowIdx, colIdx - 1, totalRows);
        break;
      case 'ArrowRight':
        e.preventDefault();
        focusMarkCell(rowIdx, colIdx + 1, totalRows);
        break;
      case 'Home':
        e.preventDefault();
        focusMarkCell(rowIdx, 0, totalRows);
        break;
      case 'End':
        e.preventDefault();
        focusMarkCell(rowIdx, totalEventCols - 1, totalRows);
        break;
      case 'Enter':
        e.preventDefault();
        if (!isDisabled) onToggle();
        if (rowIdx + 1 < totalRows) {
          focusMarkCell(rowIdx + 1, colIdx, totalRows);
        }
        break;
      case ' ':
        if (isDisabled) e.preventDefault();
        break;
      case 'Escape':
        e.preventDefault();
        e.currentTarget.blur();
        break;
      default:
        break;
    }
  };

  const renderStudentRow = (student, isMatrix, rowIndex = 0, totalRows = 0) => {
    const penalty = computeTotalPenalty(student);
    const rendered = Number(renderedHoursMap[student.id] || 0);
    const remaining = Math.max(0, penalty - rendered);
    let colCursor = 0;
    return (
      <tr key={student.id} className="hover:bg-muted/35 transition-colors">
        <td className="sticky left-0 bg-card pl-4 pr-3 py-3 whitespace-nowrap z-10 min-w-[165px] sm:min-w-[190px] border-r border-border/60 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.06)] dark:shadow-none">
          <div className="text-sm font-medium text-foreground">{getDisplayName(student)}</div>
          <div className="text-xs text-muted-foreground font-mono tabular-nums">{student.student_id}</div>
        </td>
        {eventsToShow.map((event) => {
          const key = `${student.id}-${event.id}`;
          const rec = attendanceMap.get(key);
          const isMulti = isMultiSessionEvent(event);
          const isExpanded = isMulti && Boolean(expandedEventIds[event.id]);
          const isUpcoming = isUpcomingEvent(event);
          const upcomingUnrecorded = !rec && isUpcoming;
          const isExempt = isStudentFrcExempt(student, event);
          const status = upcomingUnrecorded
            ? 'upcoming'
            : isExempt
            ? 'present'
            : (rec?.status || 'absent').toLowerCase();
          const isMarkDisabled = isUpcoming || isArchivedView || isExempt;
          const markDisabledTitle = isArchivedView
            ? 'Archived term — read-only'
            : isUpcoming
            ? 'Upcoming event — attendance cannot be marked yet'
            : isExempt
            ? 'Section is exempt from FRC — marked Present by default'
            : undefined;

          if (isMulti && isExpanded) {
            return SESSION_SLOTS.map((slot) => {
              const slotChecked = isExempt && !upcomingUnrecorded ? true : Boolean(rec?.[slot.key]);
              if (isMatrix) {
                const cellColIdx = colCursor++;
                return (
                  <td key={`${event.id}-${slot.key}`} className="px-2 py-3 whitespace-nowrap text-center align-middle focus-within:bg-primary/5">
                    <input
                      ref={(el) => {
                        const refKey = `${rowIndex}-${cellColIdx}`;
                        if (el) markCellRefs.current.set(refKey, el);
                        else markCellRefs.current.delete(refKey);
                      }}
                      type="checkbox"
                      aria-disabled={isMarkDisabled || undefined}
                      title={markDisabledTitle}
                      className={`w-4 h-4 accent-primary border-border rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 ${
                        isMarkDisabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
                      }`}
                      checked={slotChecked}
                      onClick={(e) => { if (isMarkDisabled) e.preventDefault(); }}
                      onChange={(e) => { if (!isMarkDisabled) recordSessionAttendance(event.id, student.id, slot.key, e.target.checked); }}
                      onKeyDown={(e) => handleMarkCellKeyDown(e, {
                        rowIdx: rowIndex,
                        colIdx: cellColIdx,
                        totalRows,
                        isDisabled: isMarkDisabled,
                        onToggle: () => recordSessionAttendance(event.id, student.id, slot.key, !slotChecked),
                      })}
                      aria-label={`${slot.label} for ${getDisplayName(student)} in ${event.name}`}
                    />
                  </td>
                );
              }
              return (
                <td key={`${event.id}-${slot.key}`} className="px-2 py-3 whitespace-nowrap text-center align-middle">
                  {upcomingUnrecorded ? (
                    <span className="text-xs text-muted-foreground">—</span>
                  ) : slotChecked ? (
                    <span
                      title={`${slot.label}: Present`}
                      className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </span>
                  ) : (
                    <span
                      title={`${slot.label}: Missing`}
                      className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400"
                    >
                      <X className="w-3.5 h-3.5" />
                    </span>
                  )}
                </td>
              );
            });
          }

          if (isMulti && !isMatrix) {
            const cnt = getSessionCount(rec);
            const isHalf = !upcomingUnrecorded && hasHalfDayCredit(event, rec);
            return (
              <td
                key={event.id}
                onClick={() => toggleExpandEvent(event.id)}
                title="Click to expand 4 sessions (AM In, AM Out, PM In, PM Out)"
                className="px-2 py-3 whitespace-nowrap text-center align-middle cursor-pointer hover:bg-muted/40 transition-colors"
              >
                {getStatusBadge(status, upcomingUnrecorded ? null : cnt, isHalf)}
              </td>
            );
          }

          if (isMatrix) {
            const checked = status === 'present';
            const cnt = isMulti ? getSessionCount(rec) : null;
            const cellColIdx = colCursor++;
            return (
              <td key={event.id} className="px-3 py-3 whitespace-nowrap text-center align-middle focus-within:bg-primary/5">
                <div className="inline-flex flex-col items-center gap-0.5">
                  <input
                    ref={(el) => {
                      const refKey = `${rowIndex}-${cellColIdx}`;
                      if (el) markCellRefs.current.set(refKey, el);
                      else markCellRefs.current.delete(refKey);
                    }}
                    type="checkbox"
                    aria-disabled={isMarkDisabled || undefined}
                    title={markDisabledTitle}
                    className={`w-4 h-4 accent-primary border-border rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 ${
                      isMarkDisabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
                    }`}
                    checked={checked}
                    onClick={(e) => { if (isMarkDisabled) e.preventDefault(); }}
                    onChange={(e) => { if (!isMarkDisabled) recordAttendance(event.id, student.id, e.target.checked ? 'present' : 'absent'); }}
                    onKeyDown={(e) => handleMarkCellKeyDown(e, {
                      rowIdx: rowIndex,
                      colIdx: cellColIdx,
                      totalRows,
                      isDisabled: isMarkDisabled,
                      onToggle: () => recordAttendance(event.id, student.id, checked ? 'absent' : 'present'),
                    })}
                    aria-label={`Toggle attendance for ${getDisplayName(student)} in ${event.name}`}
                  />
                  {isMulti && !upcomingUnrecorded && cnt > 0 && cnt < 4 && (
                    <span className="text-[10px] font-medium text-amber-600 dark:text-amber-400 tabular-nums">
                      {cnt}/4
                    </span>
                  )}
                </div>
              </td>
            );
          }
          return (
            <td key={event.id} className="px-2 py-3 whitespace-nowrap text-center align-middle">
              {getStatusBadge(status)}
            </td>
          );
        })}
        <td className="sticky right-0 bg-card p-0 whitespace-nowrap align-middle w-[184px] min-w-[184px] z-10 border-l border-border/60 shadow-[-2px_0_6px_-2px_rgba(0,0,0,0.06)] dark:shadow-none">
          <div className="grid grid-cols-2 divide-x divide-border/60 h-full items-center">
            <div className="px-3 py-3 text-right">
              <span
                className={`inline-flex items-center justify-center px-2.5 py-0.5 rounded-full text-xs font-semibold tabular-nums ${
                  penalty > 0
                    ? 'bg-rose-500/15 text-rose-700 dark:text-rose-400'
                    : 'bg-muted text-muted-foreground'
                }`}
              >
                {penalty}h
              </span>
            </div>
            <div className="pl-3 pr-4 py-3 text-right">
              <span
                title={rendered > 0 ? `${penalty}h penalty - ${rendered}h rendered` : undefined}
                className={`inline-flex items-center justify-center px-2.5 py-0.5 rounded-full text-xs font-semibold tabular-nums ${
                  remaining > 0
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                    : penalty > 0
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                    : 'bg-muted text-muted-foreground'
                }`}
              >
                {remaining}h
              </span>
            </div>
          </div>
        </td>
      </tr>
    );
  };

  const renderSectionGroup = (year, section, students, modePrefix, isMatrix) => {
    const secKey = `${modePrefix}|${year}|${section}`;
    return (
      <React.Fragment key={`${modePrefix}-${secKey}`}>
        <tr className="bg-card">
          <td className="sticky left-0 bg-card pl-4 pr-3 py-2 text-xs font-medium text-muted-foreground z-20 border-r border-border/60">
            <div className="inline-flex items-center gap-1.5">
              <span className="text-foreground font-medium">Section {section}</span>
              <span className="text-muted-foreground tabular-nums">· {students.length}</span>
            </div>
          </td>
          {totalEventCols > 0 && <td colSpan={totalEventCols} className="bg-card px-3 py-2" />}
          <td className="sticky right-0 bg-card w-[184px] min-w-[184px] z-20 border-l border-border/60" />
        </tr>
        {students.map((student, idx) => renderStudentRow(student, isMatrix, idx, students.length))}
      </React.Fragment>
    );
  };

  const renderAttendanceTable = (isMatrix) => {
    const modePrefix = isMatrix ? 'tab' : 'list';
    const hasNoStudents = isStudentRole
      ? filteredListSections.length === 0
      : sectionsForAdmin.length === 0;
    const hasExpandedOther =
      eventTypeFilter !== 'FRC' && otherEventsSorted.some((ev) => isMultiSessionEvent(ev) && Boolean(expandedEventIds[ev.id]));
    const frcColSpan = frcEventsSorted.length;
    const otherColSpan = otherEventsSorted.reduce(
      (sum, ev) => sum + (isMultiSessionEvent(ev) && expandedEventIds[ev.id] ? 4 : 1),
      0
    );

    return (
      <div className="space-y-2.5">
        {isMatrix && !isArchivedView && totalEventCols > 0 && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5 rounded-xl bg-muted/60 border border-border/50 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
              <Keyboard className="w-3.5 h-3.5 text-primary" />
              Keyboard
            </span>
            <span><kbd className="px-1 py-0.5 rounded bg-background border border-border text-[10px] font-mono">↑ ↓ ← →</kbd> Move</span>
            <span><kbd className="px-1 py-0.5 rounded bg-background border border-border text-[10px] font-mono">Enter</kbd> Toggle &amp; next row</span>
            <span><kbd className="px-1 py-0.5 rounded bg-background border border-border text-[10px] font-mono">Space</kbd> Toggle in place</span>
            <span><kbd className="px-1 py-0.5 rounded bg-background border border-border text-[10px] font-mono">Esc</kbd> Clear focus</span>
          </div>
        )}
        <Card className={cardClass}>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-border/70 text-xs sm:text-sm">
            <thead className="bg-muted">
              <tr>
                <th
                  rowSpan={hasExpandedOther ? 3 : 2}
                  className="sticky left-0 bg-muted pl-4 pr-3 py-3 text-left text-[11px] font-semibold text-muted-foreground uppercase tracking-[0.12em] z-30 min-w-[165px] sm:min-w-[190px] border-r border-border/60 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.06)] dark:shadow-none"
                >
                  Student
                </th>
                {eventTypeFilter !== 'Events' && frcEventsSorted.length > 0 && (
                  <th
                    colSpan={frcColSpan}
                    className="px-2 py-2 text-center text-[11px] font-semibold text-muted-foreground uppercase tracking-[0.12em] border-b border-r border-border/50"
                  >
                    FRC
                  </th>
                )}
                {eventTypeFilter !== 'FRC' && otherEventsSorted.length > 0 && (
                  <th
                    colSpan={otherColSpan}
                    className="px-2 py-2 text-center text-[11px] font-semibold text-muted-foreground uppercase tracking-[0.12em] border-b border-border/50"
                  >
                    Events
                  </th>
                )}
                <th
                  rowSpan={hasExpandedOther ? 3 : 2}
                  className="sticky right-0 bg-muted p-0 w-[184px] min-w-[184px] z-30 border-l border-border/60 shadow-[-2px_0_6px_-2px_rgba(0,0,0,0.06)] dark:shadow-none"
                >
                  <div className="grid grid-cols-2 divide-x divide-border/60 h-full items-center text-[11px] font-semibold text-muted-foreground uppercase tracking-[0.12em]">
                    <div className="px-3 py-3 text-right">Penalty</div>
                    <div className="pl-3 pr-4 py-3 text-right">Remaining</div>
                  </div>
                </th>
              </tr>
              <tr>
                {eventTypeFilter !== 'Events' && frcEventsSorted.map((event) => (
                  <th
                    key={`${modePrefix}-frc-${event.id}`}
                    rowSpan={hasExpandedOther ? 2 : 1}
                    title={event.name}
                    className="px-2 py-1.5 text-center text-[10px] font-medium text-muted-foreground uppercase tracking-wider min-w-[92px] border-r border-border/30"
                  >
                    <div className="flex flex-col items-center gap-0.5">
                      <span className="truncate max-w-[140px] text-foreground font-medium">{event.name}</span>
                      <span className="text-[10px] text-muted-foreground tabular-nums">
                        {new Date(event.event_date).toLocaleDateString()}
                      </span>
                      {event.is_mandatory === false ? (
                        <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold tabular-nums">
                          {Number(event.deduction_hours || 0) > 0 ? `-${Number(event.deduction_hours)}h` : 'Optional'}
                        </span>
                      ) : (
                        <span className="text-[10px] text-rose-600 dark:text-rose-400 font-semibold tabular-nums">
                          {Number(event.penalty_hours || 0)}h
                        </span>
                      )}
                    </div>
                  </th>
                ))}
                {eventTypeFilter !== 'FRC' && otherEventsSorted.map((event) => {
                  const isMulti = isMultiSessionEvent(event);
                  const isExpanded = isMulti && Boolean(expandedEventIds[event.id]);
                  return (
                    <th
                      key={`${modePrefix}-evt-${event.id}`}
                      colSpan={isExpanded ? 4 : 1}
                      rowSpan={hasExpandedOther && !isExpanded ? 2 : 1}
                      onClick={isMulti ? () => toggleExpandEvent(event.id) : undefined}
                      title={
                        isMulti
                          ? `${event.name} — ${isExpanded ? 'Click to collapse sessions' : 'Click to expand 4 sessions'}`
                          : `${event.name} — Single session`
                      }
                      className={`px-2 py-1.5 text-center text-[10px] font-medium text-muted-foreground uppercase tracking-wider min-w-[96px] border-r border-border/30 ${
                        isMulti ? 'cursor-pointer hover:bg-accent transition-colors' : ''
                      }`}
                    >
                      <div className="flex flex-col items-center gap-0.5">
                        <span className="inline-flex items-center gap-1 text-foreground font-medium">
                          <span className="truncate max-w-[140px]">{event.name}</span>
                          {isMulti && <span className="text-[10px] text-primary">{isExpanded ? '▾' : '▸'}</span>}
                        </span>
                        <span className="text-[10px] text-muted-foreground tabular-nums">
                          {new Date(event.event_date).toLocaleDateString()}
                        </span>
                        {event.is_mandatory === false ? (
                          <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold tabular-nums">
                            {Number(event.deduction_hours || 0) > 0 ? `-${Number(event.deduction_hours)}h` : 'Optional'}
                          </span>
                        ) : (
                          <span className="text-[10px] text-rose-600 dark:text-rose-400 font-semibold tabular-nums">
                            {Number(event.penalty_hours || 0)}h{isMulti && event.allow_half_credit ? ' · ½' : ''}
                          </span>
                        )}
                      </div>
                    </th>
                  );
                })}
              </tr>
              {hasExpandedOther && (
                <tr className="border-t border-border/50 bg-muted/25">
                  {otherEventsSorted.map((event) =>
                    isMultiSessionEvent(event) && expandedEventIds[event.id]
                      ? SESSION_SLOTS.map((slot) => (
                          <th
                            key={`${modePrefix}-sub-${event.id}-${slot.key}`}
                            className="px-2 py-1.5 text-center text-[10px] font-semibold uppercase tracking-wider text-muted-foreground whitespace-nowrap"
                          >
                            {slot.label}
                          </th>
                        ))
                      : null
                  )}
                </tr>
              )}
            </thead>
            <tbody className="bg-card divide-y divide-border/60">
              {studentsError && (
                <tr>
                  <td className="px-6 py-4 text-sm text-destructive" colSpan={2 + totalEventCols}>
                    {studentsError}
                  </td>
                </tr>
              )}
              {!studentsError && hasNoStudents && (
                <tr>
                  <td className="px-6 py-10 text-sm text-muted-foreground text-center" colSpan={2 + totalEventCols}>
                    No students found.
                  </td>
                </tr>
              )}
              {isStudentRole && !isMatrix ? (
                filteredListSections.map(({ section, students }) => (
                  <React.Fragment key={section}>
                    {students.map((student) => renderStudentRow(student, false))}
                  </React.Fragment>
                ))
              ) : (modePrefix !== 'print' && !searchTerm.trim()) ? (
                currentSectionItem && (
                  <React.Fragment key={`${modePrefix}-year-${currentSectionItem.year}-sec-${currentSectionItem.section}`}>
                    <tr className="bg-muted">
                      <td className="sticky left-0 bg-muted pl-4 pr-3 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-foreground z-30 border-r border-border/60">
                        Year Level {currentSectionItem.year} <span className="text-muted-foreground font-normal">({currentSectionItem.students.length})</span>
                      </td>
                      {totalEventCols > 0 && <td colSpan={totalEventCols} className="bg-muted px-3 py-2" />}
                      <td className="sticky right-0 bg-muted w-[184px] min-w-[184px] z-30 border-l border-border/60" />
                    </tr>
                    {renderSectionGroup(
                      currentSectionItem.year,
                      currentSectionItem.section,
                      currentSectionItem.students,
                      modePrefix,
                      isMatrix
                    )}
                  </React.Fragment>
                )
              ) : yearFilter === 'all' ? (
                filteredGroupedYearSections.map(({ year, sections, total }) => (
                  <React.Fragment key={`${modePrefix}-year-${year}`}>
                    <tr className="bg-muted">
                      <td className="sticky left-0 bg-muted pl-4 pr-3 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-foreground z-30 border-r border-border/60">
                        Year Level {year} <span className="text-muted-foreground font-normal">({total})</span>
                      </td>
                      {totalEventCols > 0 && <td colSpan={totalEventCols} className="bg-muted px-3 py-2" />}
                      <td className="sticky right-0 bg-muted w-[184px] min-w-[184px] z-30 border-l border-border/60" />
                    </tr>
                    {sections.map(({ section, students }) =>
                      renderSectionGroup(year, section, students, modePrefix, isMatrix)
                    )}
                  </React.Fragment>
                ))
              ) : (
                sectionsForAdmin.map(({ section, students }) =>
                  renderSectionGroup(yearFilter, section, students, modePrefix, isMatrix)
                )
              )}
            </tbody>
          </table>
        </div>
        {!isStudentRole && modePrefix !== 'print' && !searchTerm.trim() && paginatedSectionItems.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-border/60 bg-card print:hidden">
            <div className="text-xs text-muted-foreground">
              Showing{' '}
              <span className="font-medium text-foreground">
                Year {currentSectionItem.year} · Section {currentSectionItem.section}
              </span>{' '}
              ({currentSectionItem.students.length} students) — Section{' '}
              <span className="font-medium text-foreground tabular-nums">{safeSectionPage}</span> of{' '}
              <span className="font-medium text-foreground tabular-nums">{totalSectionPages}</span>
            </div>
            <div className="flex items-center gap-2">
              <Select
                value={String(safeSectionPage)}
                onValueChange={(val) => setSectionPage(Number(val))}
              >
                <SelectTrigger className="h-8 w-[180px] text-xs rounded-lg bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {paginatedSectionItems.map((item, idx) => (
                    <SelectItem key={`${item.year}-${item.section}`} value={String(idx + 1)}>
                      Year {item.year} · Sec {item.section} ({item.students.length})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 rounded-lg px-2.5 text-xs"
                disabled={safeSectionPage <= 1}
                onClick={() => setSectionPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="w-3.5 h-3.5 mr-1" />
                Prev
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 rounded-lg px-2.5 text-xs"
                disabled={safeSectionPage >= totalSectionPages}
                onClick={() => setSectionPage((p) => Math.min(totalSectionPages, p + 1))}
              >
                Next
                <ChevronRight className="w-3.5 h-3.5 ml-1" />
              </Button>
            </div>
          </div>
        )}
        {eventsToShow.length === 0 && (
          <div className="px-4 py-2.5 border-t border-border/60 bg-muted/20 text-xs text-muted-foreground">
            No events recorded for the selected filter yet. Events will appear as columns here once scheduled.
          </div>
        )}
      </Card>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-end gap-4">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground mb-1">
            {isStudentRole ? 'Attendance Record' : 'Attendance Roster'}
          </p>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">
            {isStudentRole ? 'My Attendance' : 'Attendance Management'}
          </h2>
          {isFacultyRole && hasAdvisedSections && !showAllStudents && (
            <p className="text-xs text-muted-foreground mt-1">
              Filtered to your advisee section{advisedSections.length > 1 ? 's' : ''}:{' '}
              <span className="font-medium text-foreground">
                {advisedSections.map((s) => (s.year_level ? `${s.year_level}-${s.section}` : s.section)).join(', ')}
              </span>
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {isFacultyRole && hasAdvisedSections && (
            <Button
              type="button"
              variant={showAllStudents ? 'secondary' : 'outline'}
              size="sm"
              onClick={() => setShowAllStudents((prev) => !prev)}
              className="rounded-full px-4 gap-2"
            >
              <Users className="w-3.5 h-3.5" />
              {showAllStudents ? 'My Advisees Only' : 'View All Students'}
            </Button>
          )}
          {!isStudentRole && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={openDocxModal}
              className="rounded-full px-4 gap-2"
            >
              <FileText className="w-3.5 h-3.5" />
              Attendance Sheet (.docx)
            </Button>
          )}
          {isAdminRole && (
            <>
              <Button onClick={onPrint} size="sm" className="rounded-full px-4 gap-2">
                <Download className="w-3.5 h-3.5" />
                Print
              </Button>
              <div className="inline-flex items-center rounded-full bg-muted p-1">
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  aria-pressed={viewMode === 'list'}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                    viewMode === 'list'
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  View
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('matrix')}
                  aria-pressed={viewMode === 'matrix'}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                    viewMode === 'matrix'
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  Mark
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      <style>{`@media print {
        @page { size: landscape; margin: 6mm; }
        body * { visibility: hidden; }
        ${printMode === 'iso'
          ? `#iso-sheet-print, #iso-sheet-print * { visibility: visible; }
             #iso-sheet-print { position: absolute; left: 0; top: 0; width: 100%; display: block !important; }`
          : `#attendance-print, #attendance-print * { visibility: visible; }
             #attendance-print { position: absolute; left: 0; top: 0; width: ${rosterPrintZoom < 1 ? `${(100 / rosterPrintZoom).toFixed(2)}%` : '100%'}; zoom: ${rosterPrintZoom}; }
             #attendance-print > *, #attendance-print .overflow-x-auto { overflow: visible !important; border: none !important; box-shadow: none !important; }
             #attendance-print th.sticky, #attendance-print td.sticky { position: static !important; box-shadow: none !important; }
             #attendance-print table { width: 100% !important; min-width: 0 !important; table-layout: fixed !important; font-size: 8px !important; }
             #attendance-print th, #attendance-print td { padding: 3px 3px !important; min-width: 0 !important; width: auto !important; white-space: normal !important; word-break: normal !important; overflow-wrap: break-word !important; }
             #attendance-print th:first-child, #attendance-print td:first-child { width: 155px !important; }
             #attendance-print th:last-child, #attendance-print td:last-child { width: 112px !important; white-space: nowrap !important; }
             #attendance-print th:last-child *, #attendance-print td:last-child * { white-space: nowrap !important; font-size: 8px !important; }
             #attendance-print td span, #attendance-print td button, #attendance-print td div { font-size: 7.5px !important; line-height: 1.2 !important; }
             #attendance-print th .truncate { white-space: normal !important; overflow: visible !important; max-width: none !important; }`
        }
      }`}</style>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
        <div className="w-full sm:flex-1">
          <Label htmlFor="attendance-search" className="text-xs font-medium text-muted-foreground mb-1.5 block">
            Search
          </Label>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground w-4 h-4" />
            <Input
              id="attendance-search"
              type="text"
              placeholder={isStudentRole ? 'Search events...' : 'Search students...'}
              className="pl-9 rounded-xl bg-card"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
        </div>
        <div className="w-full sm:w-auto">
          <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">Event</Label>
          <Select value={eventTypeFilter} onValueChange={setEventTypeFilter}>
            <SelectTrigger className="w-full sm:w-[130px] rounded-xl bg-card">
              <SelectValue placeholder="Filter events" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              <SelectItem value="FRC">FRC</SelectItem>
              <SelectItem value="Events">Events</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {!isStudentRole && (
          <div className="w-full sm:w-auto">
            <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">Schedule</Label>
            <Select value={eventTimelineFilter} onValueChange={setEventTimelineFilter}>
              <SelectTrigger className="w-full sm:w-[140px] rounded-xl bg-card">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Dates</SelectItem>
                <SelectItem value="held">Past &amp; Today</SelectItem>
                <SelectItem value="upcoming">Upcoming</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}
        {!isStudentRole && (
          <div className="w-full sm:w-auto">
            <Tabs value={yearFilter} onValueChange={setYearFilter}>
              <TabsList className="rounded-full bg-muted p-1 text-muted-foreground h-10 max-w-full overflow-x-auto">
                <TabsTrigger value="all" aria-label="All years" className="rounded-full px-3 h-8 text-xs font-medium data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-sm">
                  All
                </TabsTrigger>
                <TabsTrigger value="1" aria-label="1st Years" className="rounded-full px-3 h-8 text-xs font-medium data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-sm">
                  <span className="md:hidden">1st</span>
                  <span className="hidden md:inline">1st Years</span>
                </TabsTrigger>
                <TabsTrigger value="2" aria-label="2nd Years" className="rounded-full px-3 h-8 text-xs font-medium data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-sm">
                  <span className="md:hidden">2nd</span>
                  <span className="hidden md:inline">2nd Years</span>
                </TabsTrigger>
                <TabsTrigger value="3" aria-label="3rd Years" className="rounded-full px-3 h-8 text-xs font-medium data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-sm">
                  <span className="md:hidden">3rd</span>
                  <span className="hidden md:inline">3rd Years</span>
                </TabsTrigger>
                <TabsTrigger value="4" aria-label="4th Years" className="rounded-full px-3 h-8 text-xs font-medium data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-sm">
                  <span className="md:hidden">4th</span>
                  <span className="hidden md:inline">4th Years</span>
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
        )}
      </div>

      <div id="attendance-print" ref={printRef}>
        {isStudentRole ? (
          <>
            <div className="lg:hidden">
              {(() => {
                const studentId = user?.id;
                const term = searchTerm.trim().toLowerCase();
                let presentCount = 0;
                let absentCount = 0;
                let totalPenalty = 0;

                const enriched = eventsToShow.map((ev) => {
                  const rec = attendanceMap.get(`${studentId}-${ev.id}`);
                  const isMulti = isMultiSessionEvent(ev);
                  const isUpcoming = isUpcomingEvent(ev);
                  const upcomingUnrecorded = !rec && isUpcoming;
                  const isExempt = isStudentFrcExempt(studentProfile || user, ev);
                  const status = upcomingUnrecorded
                    ? 'upcoming'
                    : isExempt
                    ? 'present'
                    : (rec?.status || 'absent').toLowerCase();
                  const isHalf = !upcomingUnrecorded && !isExempt && hasHalfDayCredit(ev, rec);
                  if (status === 'present') {
                    presentCount += 1;
                    if (ev.is_mandatory === false) {
                      totalPenalty -= Number(ev.deduction_hours || 0);
                    }
                  }
                  if (status === 'absent') {
                    absentCount += 1;
                    if (ev.is_mandatory === false) {
                      if (isHalf) totalPenalty -= Math.floor(Number(ev.deduction_hours || 0) / 2);
                    } else {
                      const pen = Number(ev.penalty_hours || 0);
                      totalPenalty += isHalf ? Math.ceil(pen / 2) : pen;
                    }
                  }
                  return { ev, rec, isMulti, upcomingUnrecorded, status, isHalf };
                });
                totalPenalty = Math.max(0, totalPenalty);
                const renderedHours = Number(renderedHoursMap[studentId] || 0);
                const remainingHours = Math.max(0, totalPenalty - renderedHours);

                const filteredCards = enriched
                  .filter(({ ev, status }) => {
                    if (term) {
                      const hay = `${ev.name || ''} ${ev.type || ''}`.toLowerCase();
                      if (!hay.includes(term)) return false;
                    }
                    if (mobileStatusTab === 'missed' && status !== 'absent') return false;
                    if (mobileStatusTab === 'upcoming' && status !== 'upcoming') return false;
                    return true;
                  })
                  .sort((a, b) => {
                    const da = a.ev.event_date ? new Date(a.ev.event_date).getTime() : 0;
                    const db = b.ev.event_date ? new Date(b.ev.event_date).getTime() : 0;
                    if (db !== da) return db - da;
                    return Number(b.ev.id || 0) - Number(a.ev.id || 0);
                  });

                return (
                  <div className="space-y-4">
                    {/* 4-Stat Summary Strip */}
                    <div className="grid grid-cols-4 rounded-2xl border border-border/60 bg-card divide-x divide-border/60 text-center py-3 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-none">
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Present</div>
                        <div className="text-lg font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">{presentCount}</div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Absent</div>
                        <div className="text-lg font-semibold text-rose-600 dark:text-rose-400 tabular-nums">{absentCount}</div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Penalty</div>
                        <div className="text-lg font-semibold text-foreground tabular-nums">{totalPenalty}h</div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Remaining</div>
                        <div className="text-lg font-semibold text-primary tabular-nums">{remainingHours}h</div>
                      </div>
                    </div>

                    {/* All | Missed | Upcoming Pill Tabs */}
                    <div className="grid grid-cols-3 w-full items-center rounded-full bg-muted p-1">
                      {[
                        { id: 'all', label: 'All' },
                        { id: 'missed', label: 'Missed' },
                        { id: 'upcoming', label: 'Upcoming' },
                      ].map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setMobileStatusTab(tab.id)}
                          className={`px-3 py-1.5 rounded-full text-xs font-medium text-center transition-colors ${
                            mobileStatusTab === tab.id
                              ? 'bg-card text-foreground shadow-sm'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    {/* Event Timeline Cards */}
                    {filteredCards.length === 0 ? (
                      <Card className="rounded-2xl border border-dashed border-border/80 bg-card/60 shadow-none">
                        <div className="py-8 px-4 flex flex-col items-center justify-center text-center gap-2.5">
                          <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center text-muted-foreground">
                            <Calendar className="w-4 h-4" />
                          </div>
                          <div className="space-y-0.5 max-w-xs">
                            <p className="text-sm font-medium text-foreground">No matching events</p>
                            <p className="text-xs text-muted-foreground">
                              {mobileStatusTab !== 'all' || term || eventTypeFilter !== 'all'
                                ? 'Try clearing your search or switching filters.'
                                : 'Attendance records for events this term will appear here.'}
                            </p>
                          </div>
                          {(mobileStatusTab !== 'all' || term || eventTypeFilter !== 'all') && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="rounded-full px-3.5 h-7 text-xs mt-0.5"
                              onClick={() => {
                                setMobileStatusTab('all');
                                setSearchTerm('');
                                setEventTypeFilter('all');
                              }}
                            >
                              Reset Filters
                            </Button>
                          )}
                        </div>
                      </Card>
                    ) : (
                      <div className="space-y-2.5">
                        {filteredCards.map(({ ev, rec, isMulti, upcomingUnrecorded, status, isHalf }) => {
                          const isExpanded = isMulti && Boolean(expandedEventIds[ev.id]);
                          const borderCol =
                            status === 'present'
                              ? 'border-l-emerald-500'
                              : isHalf
                              ? 'border-l-amber-500'
                              : status === 'absent'
                              ? 'border-l-rose-500'
                              : 'border-l-muted-foreground/40';
                          const penHours = Number(ev.penalty_hours || 0);
                          const dedHours = Number(ev.deduction_hours || 0);
                          const isOptional = ev.is_mandatory === false;
                          const penaltyTag = isOptional
                            ? status === 'present'
                              ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                                  -{dedHours}h deduction
                                </span>
                              )
                              : isHalf
                              ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums bg-amber-500/15 text-amber-700 dark:text-amber-400">
                                  -{Math.floor(dedHours / 2)}h (½ day)
                                </span>
                              )
                              : status === 'absent'
                              ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium tabular-nums bg-muted text-muted-foreground">
                                  0h penalty
                                </span>
                              )
                              : (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium tabular-nums bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                                  -{dedHours}h if attended
                                </span>
                              )
                            : isHalf
                              ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums bg-amber-500/15 text-amber-700 dark:text-amber-400">
                                  +{Math.ceil(penHours / 2)}h (½ day)
                                </span>
                              )
                            : status === 'absent'
                              ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums bg-rose-500/15 text-rose-600 dark:text-rose-400">
                                  +{penHours}h penalty
                                </span>
                              )
                              : status === 'present'
                              ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium tabular-nums bg-muted text-muted-foreground">
                                  0h penalty
                                </span>
                              )
                              : (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium tabular-nums bg-muted text-muted-foreground">
                                  {penHours}h if missed
                                </span>
                              );

                          return (
                            <div
                              key={`mob-${ev.id}`}
                              onClick={isMulti ? () => toggleExpandEvent(ev.id) : undefined}
                              className={`rounded-xl border border-border/60 border-l-4 ${borderCol} bg-card p-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-none ${
                                isMulti ? 'cursor-pointer hover:bg-muted/30 transition-colors' : ''
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-sm font-medium text-foreground flex items-center gap-1.5">
                                    <span className="truncate">{ev.name}</span>
                                    {isMulti && (
                                      <span className="text-[10px] text-primary shrink-0">
                                        {isExpanded ? '▾' : '▸'}
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-xs text-muted-foreground tabular-nums mt-0.5">
                                    {ev.type} · {new Date(ev.event_date).toLocaleDateString()}
                                  </div>
                                </div>
                                <div className="flex flex-col items-end gap-1 shrink-0">
                                  {getStatusBadge(status, isMulti && !upcomingUnrecorded ? getSessionCount(rec) : null, isHalf)}
                                  {penaltyTag}
                                </div>
                              </div>

                              {isMulti && isExpanded && (
                                <div className="mt-3 pt-2.5 border-t border-border/60 grid grid-cols-4 gap-1.5">
                                  {SESSION_SLOTS.map((slot) => {
                                    if (upcomingUnrecorded) {
                                      return (
                                        <div
                                          key={`mob-slot-${ev.id}-${slot.key}`}
                                          className="text-center py-1.5 rounded-lg bg-muted/60 text-[10px] text-muted-foreground"
                                        >
                                          <div>{slot.label}</div>
                                          <div className="font-semibold mt-0.5">—</div>
                                        </div>
                                      );
                                    }
                                    const ok = Boolean(rec?.[slot.key]);
                                    return (
                                      <div
                                        key={`mob-slot-${ev.id}-${slot.key}`}
                                        className={`text-center py-1.5 rounded-lg text-[10px] ${
                                          ok
                                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                            : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                        }`}
                                      >
                                        <div>{slot.label}</div>
                                        <div className="font-bold mt-0.5">{ok ? '✓' : '✕'}</div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
            <div className="hidden lg:block">
              {(() => {
                const studentId = user?.id;
                const term = searchTerm.trim().toLowerCase();
                let presentCount = 0;
                let absentCount = 0;
                let totalPenalty = 0;

                const enriched = eventsToShow.map((ev) => {
                  const rec = attendanceMap.get(`${studentId}-${ev.id}`);
                  const isMulti = isMultiSessionEvent(ev);
                  const isUpcoming = isUpcomingEvent(ev);
                  const upcomingUnrecorded = !rec && isUpcoming;
                  const isExempt = isStudentFrcExempt(studentProfile || user, ev);
                  const status = upcomingUnrecorded
                    ? 'upcoming'
                    : isExempt
                    ? 'present'
                    : (rec?.status || 'absent').toLowerCase();
                  const isHalf = !upcomingUnrecorded && !isExempt && hasHalfDayCredit(ev, rec);

                  if (status === 'present') {
                    presentCount += 1;
                    if (ev.is_mandatory === false) {
                      totalPenalty -= Number(ev.deduction_hours || 0);
                    }
                  }
                  if (status === 'absent') {
                    absentCount += 1;
                    if (ev.is_mandatory === false) {
                      if (isHalf) totalPenalty -= Math.floor(Number(ev.deduction_hours || 0) / 2);
                    } else {
                      const pen = Number(ev.penalty_hours || 0);
                      totalPenalty += isHalf ? Math.ceil(pen / 2) : pen;
                    }
                  }
                  return { ev, rec, isMulti, upcomingUnrecorded, isExempt, status, isHalf };
                });

                totalPenalty = Math.max(0, totalPenalty);
                const renderedHours = Number(renderedHoursMap[studentId] || 0);
                const remainingHours = Math.max(0, totalPenalty - renderedHours);

                const filteredRows = enriched
                  .filter(({ ev }) => {
                    if (!term) return true;
                    const hay = `${ev.name || ''} ${ev.type || ''}`.toLowerCase();
                    return hay.includes(term);
                  })
                  .sort((a, b) => {
                    const da = a.ev.event_date ? new Date(a.ev.event_date).getTime() : 0;
                    const db = b.ev.event_date ? new Date(b.ev.event_date).getTime() : 0;
                    if (db !== da) return db - da;
                    return Number(b.ev.id || 0) - Number(a.ev.id || 0);
                  });

                const pageSize = studentPageSize;
                const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
                const currentPage = Math.min(studentPage, totalPages);
                const startIdx = (currentPage - 1) * pageSize;
                const paginatedRows = filteredRows.slice(startIdx, startIdx + pageSize);

                return (
                  <div className="space-y-4">
                    {/* 4-Card Summary Strip (matches mobile: Present, Absent, Penalty, Remaining) */}
                    <div className="grid grid-cols-4 gap-3.5">
                      <div className="rounded-2xl border border-border/60 bg-card p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-none">
                        <div className="text-xs text-muted-foreground">Present</div>
                        <div className="text-2xl font-bold mt-1 tabular-nums text-emerald-600 dark:text-emerald-400">
                          {presentCount}
                        </div>
                        <div className="text-xs text-muted-foreground mt-0.5">Events attended</div>
                      </div>
                      <div className="rounded-2xl border border-border/60 bg-card p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-none">
                        <div className="text-xs text-muted-foreground">Absent</div>
                        <div className="text-2xl font-bold mt-1 tabular-nums text-rose-600 dark:text-rose-400">
                          {absentCount}
                        </div>
                        <div className="text-xs text-muted-foreground mt-0.5">Events missed</div>
                      </div>
                      <div className="rounded-2xl border border-border/60 bg-card p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-none">
                        <div className="text-xs text-muted-foreground">Penalty</div>
                        <div className="text-2xl font-bold mt-1 tabular-nums text-foreground">{totalPenalty} hrs</div>
                        <div className="text-xs text-muted-foreground mt-0.5">Total required</div>
                      </div>
                      <div className="rounded-2xl border border-border/60 bg-card p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-none">
                        <div className="text-xs text-muted-foreground">Remaining</div>
                        <div className="text-2xl font-bold mt-1 tabular-nums text-primary">{remainingHours} hrs</div>
                        <div className="text-xs text-muted-foreground mt-0.5 tabular-nums">
                          {renderedHours} hrs rendered
                        </div>
                      </div>
                    </div>

                    {/* Vertical Event Table */}
                    <Card className="rounded-2xl border border-border/60 bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03),0_8px_24px_rgba(0,0,0,0.03)] dark:shadow-none overflow-hidden">
                      {filteredRows.length === 0 ? (
                        <div className="py-12 text-center text-sm text-muted-foreground">
                          {eventsToShow.length === 0 ? 'No events recorded yet' : 'No matching events found'}
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="border-b border-border/70 bg-muted/30 text-[11px] uppercase tracking-wider text-muted-foreground">
                                <th className="py-3 px-4 font-semibold">Event</th>
                                <th className="py-3 px-4 font-semibold">Type</th>
                                <th className="py-3 px-4 font-semibold">Date</th>
                                <th className="py-3 px-4 font-semibold">Sessions</th>
                                <th className="py-3 px-4 font-semibold">Status</th>
                                <th className="py-3 px-4 font-semibold text-right">Penalty</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border/60">
                              {paginatedRows.map(({ ev, rec, isMulti, upcomingUnrecorded, isExempt, status, isHalf }) => {
                                const penHours = Number(ev.penalty_hours || 0);
                                const dedHours = Number(ev.deduction_hours || 0);
                                const penaltyCell = ev.is_mandatory === false
                                  ? status === 'present'
                                    ? <span className="text-emerald-600 dark:text-emerald-400 font-semibold">-{dedHours}h</span>
                                    : isHalf
                                    ? <span className="text-emerald-600 dark:text-emerald-400 font-semibold">-{Math.floor(dedHours / 2)}h</span>
                                    : <span className="text-muted-foreground">0h</span>
                                  : isHalf
                                  ? <span className="text-amber-600 dark:text-amber-400 font-semibold">+{Math.ceil(penHours / 2)}h (½)</span>
                                  : status === 'absent'
                                  ? <span className="text-rose-600 dark:text-rose-400 font-semibold">+{penHours}h</span>
                                  : <span className="text-muted-foreground">0h</span>;

                                return (
                                  <tr key={`desk-${ev.id}`} className="hover:bg-muted/30 transition-colors">
                                    <td className="py-3.5 px-4 font-medium text-sm text-foreground">
                                      <span>{ev.name}</span>
                                    </td>
                                    <td className="py-3.5 px-4">
                                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-muted text-muted-foreground font-medium">
                                        {ev.type}
                                      </span>
                                    </td>
                                    <td className="py-3.5 px-4 text-muted-foreground tabular-nums whitespace-nowrap">
                                      {new Date(ev.event_date).toLocaleDateString()}
                                    </td>
                                    <td className="py-3.5 px-4">
                                      {isMulti && !upcomingUnrecorded && !isExempt ? (
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          {SESSION_SLOTS.map((slot) => {
                                            const val = rec?.[slot.key];
                                            const isOk = val === true;
                                            const isNo = val === false || (val == null && status === 'absent');
                                            return (
                                              <span
                                                key={slot.key}
                                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-medium ${
                                                  isOk
                                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                                                    : isNo
                                                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                                    : 'bg-muted text-muted-foreground'
                                                }`}
                                              >
                                                {isOk ? '✓' : isNo ? '✕' : '•'} {slot.label}
                                              </span>
                                            );
                                          })}
                                        </div>
                                      ) : (
                                        <span className="text-muted-foreground">
                                          {isMulti ? '4 sessions' : 'Single session'}
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-3.5 px-4 whitespace-nowrap">
                                      {getStatusBadge(status, isMulti && !upcomingUnrecorded ? getSessionCount(rec) : null, isHalf)}
                                    </td>
                                    <td className="py-3.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                                      {penaltyCell}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                      {filteredRows.length > 0 && (
                        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-border/60 bg-muted/20 text-xs text-muted-foreground">
                          <div className="flex items-center gap-3">
                            <span className="tabular-nums">
                              Showing {startIdx + 1}–{Math.min(startIdx + pageSize, filteredRows.length)} of {filteredRows.length} events
                            </span>
                            <label className="inline-flex items-center gap-1.5">
                              <span>Rows:</span>
                              <select
                                value={studentPageSize}
                                onChange={(e) => setStudentPageSize(Number(e.target.value))}
                                aria-label="Rows per page"
                                className="h-7 rounded-lg border border-border/70 bg-background px-2 text-xs text-foreground focus:outline-none"
                              >
                                <option value={5}>5</option>
                                <option value={10}>10</option>
                                <option value={25}>25</option>
                                <option value={50}>50</option>
                              </select>
                            </label>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={currentPage <= 1}
                              onClick={() => setStudentPage((p) => Math.max(1, p - 1))}
                              className="h-8 px-2.5 rounded-lg text-xs"
                            >
                              <ChevronLeft className="w-3.5 h-3.5 mr-1" />
                              Prev
                            </Button>
                            <span className="px-2 tabular-nums font-medium text-foreground">
                              Page {currentPage} of {totalPages}
                            </span>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={currentPage >= totalPages}
                              onClick={() => setStudentPage((p) => Math.min(totalPages, p + 1))}
                              className="h-8 px-2.5 rounded-lg text-xs"
                            >
                              Next
                              <ChevronRight className="w-3.5 h-3.5 ml-1" />
                            </Button>
                          </div>
                        </div>
                      )}
                    </Card>
                  </div>
                );
              })()}
            </div>
          </>
        ) : (
          renderAttendanceTable(viewMode === 'matrix')
        )}
      </div>

      {/* DMMMSU-TM-F009 Word Attendance Sheet Export Dialog */}
      <Dialog open={showDocxModal} onOpenChange={setShowDocxModal}>
        <DialogContent className="sm:max-w-2xl rounded-2xl">
          <DialogHeader>
            <DialogTitle>Export Event Attendance Sheet (.docx)</DialogTitle>
            <DialogDescription>
              Generates the official DMMMSU-TM-F009 Word attendance sheet pre-populated with student names and emails as contact details.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitDocxExport} className="space-y-5">
            {docxError && <div className="text-sm text-destructive">{docxError}</div>}

            <div className="space-y-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Activity Details
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <Label className="text-xs text-muted-foreground">Event</Label>
                  <Select value={docxEventId} onValueChange={handleDocxEventChange}>
                    <SelectTrigger className="mt-1 rounded-xl">
                      <SelectValue placeholder="Select an event" />
                    </SelectTrigger>
                    <SelectContent>
                      {events.map((ev) => (
                        <SelectItem key={ev.id} value={String(ev.id)}>
                          {ev.name} ({new Date(ev.event_date).toLocaleDateString()})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="sm:col-span-2">
                  <Label className="text-xs text-muted-foreground">Title of Activity</Label>
                  <Input
                    className="mt-1 rounded-xl"
                    value={docxTitle}
                    onChange={(e) => setDocxTitle(e.target.value)}
                    placeholder="Activity title"
                  />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">Venue</Label>
                  <Input
                    className="mt-1 rounded-xl"
                    value={docxVenue}
                    onChange={(e) => setDocxVenue(e.target.value)}
                    placeholder="Event venue"
                  />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">Date</Label>
                  <Input
                    className="mt-1 rounded-xl"
                    value={docxDate}
                    onChange={(e) => setDocxDate(e.target.value)}
                    placeholder="Event date"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-3 pt-3 border-t border-border/60">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Student Filter
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <Label className="text-xs text-muted-foreground">Year Level</Label>
                  <Select
                    value={docxYear}
                    onValueChange={(val) => {
                      setDocxYear(val);
                      setDocxSection('all');
                    }}
                  >
                    <SelectTrigger className="mt-1 rounded-xl">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Years</SelectItem>
                      <SelectItem value="1">1st Year</SelectItem>
                      <SelectItem value="2">2nd Year</SelectItem>
                      <SelectItem value="3">3rd Year</SelectItem>
                      <SelectItem value="4">4th Year</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">Section</Label>
                  <Select value={docxSection} onValueChange={setDocxSection}>
                    <SelectTrigger className="mt-1 rounded-xl">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Sections</SelectItem>
                      {availableSectionNames.map((sec) => (
                        <SelectItem key={sec} value={sec}>
                          Section {sec}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">Students</Label>
                  <Select value={docxStatus} onValueChange={setDocxStatus}>
                    <SelectTrigger className="mt-1 rounded-xl">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Students</SelectItem>
                      <SelectItem value="present">Present Only</SelectItem>
                      <SelectItem value="absent">Absent Only</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>

            <div className="space-y-3 pt-3 border-t border-border/60">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Sheet Options
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <Label className="text-xs text-muted-foreground">Occupation / Position</Label>
                  <Input
                    className="mt-1 rounded-xl"
                    value={docxOccupation}
                    onChange={(e) => setDocxOccupation(e.target.value)}
                    placeholder="Optional (blank)"
                  />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">Agency</Label>
                  <Input
                    className="mt-1 rounded-xl"
                    value={docxAgency}
                    onChange={(e) => setDocxAgency(e.target.value)}
                    placeholder="Optional (blank)"
                  />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">Extra Blank Rows</Label>
                  <Input
                    className="mt-1 rounded-xl"
                    type="number"
                    min="0"
                    max="50"
                    value={docxExtraBlankRows}
                    onChange={(e) => setDocxExtraBlankRows(e.target.value)}
                  />
                </div>
              </div>
            </div>

            <DialogFooter className="flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 pt-2 border-t border-border/60">
              <Button type="button" variant="ghost" className="rounded-full" onClick={() => setShowDocxModal(false)}>
                Cancel
              </Button>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleBrowserPrintIso}
                  className="rounded-full gap-2"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print in Browser
                </Button>
                <Button type="submit" disabled={docxDownloading} className="rounded-full px-5 gap-2">
                  <Download className="w-3.5 h-3.5" />
                  {docxDownloading ? 'Generating…' : 'Download Word Sheet (.docx)'}
                </Button>
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <PrintableAttendanceSheet
        title={docxTitle}
        venue={docxVenue}
        date={docxDate}
        students={isoPrintStudents}
        occupation={docxOccupation}
        agency={docxAgency}
        extraBlankRows={docxExtraBlankRows}
      />
    </div>
  );
};

export default AttendanceManagement;
