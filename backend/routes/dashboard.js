const express = require('express');
const db = require('../config/database');
const { authenticateToken } = require('../middleware/auth');
const { computeEventPenaltyDelta } = require('../utils/eventPenalty');
const { DEFAULT_POLICIES, getSetting, buildExemptSectionSet, isStudentFrcExempt } = require('../utils/appSettings');
const { resolveTerm } = require('../utils/termContext');

const router = express.Router();

const fullName = (u) => [u.first_name, u.last_name].filter(Boolean).join(' ').trim();

// GET /api/dashboard - role-aware dashboard payload
router.get('/', authenticateToken, async (req, res) => {
  try {
    const user = req.user;
    const { term, isArchived } = await resolveTerm(req);
    const termId = term.id;
    const policies = await getSetting('app_policies', DEFAULT_POLICIES);
    const exemptSet = buildExemptSectionSet(policies.frc_exempt_sections);

    // Upcoming events
    const upcomingEventsRes = await db.query(`
      SELECT id, name, type, event_date, start_time
      FROM events
      WHERE term_id = $1 AND event_date >= CURRENT_DATE
      ORDER BY event_date ASC, start_time ASC
      LIMIT 10
    `, [termId]);
    const upcomingEvents = upcomingEventsRes.rows;

    if (user.role === 'ADMIN' || user.role === 'FACULTY') {
      const [
        totalStudentsRes,
        recentTasksRes,
        attendanceSeriesRes,
        totalEventsRes,
        presentCountAllRes,
        renderedAggRes,
        penaltyAggRes,
        studentsRes,
        eventsForPenaltyRes
      ] = await Promise.all([
        isArchived
          ? db.query(`SELECT COUNT(*)::int AS count FROM term_users WHERE term_id = $1 AND LOWER(role) = 'student'`, [termId])
          : db.query(`SELECT COUNT(*)::int AS count FROM users WHERE LOWER(role) = 'student'`),
        db.query(`
          SELECT t.id, t.title, t.hours_offered, t.status, t.created_at, t.max_participants, t.current_participants,
                 u.first_name, u.last_name
          FROM tasks t
          LEFT JOIN users u ON t.created_by = u.id
          WHERE t.term_id = $1
          ORDER BY t.created_at DESC
          LIMIT 10
        `, [termId]),
        db.query(`
          SELECT e.id, e.name, e.type, e.event_date,
                 COALESCE(
                   array_agg(DISTINCT a.user_id) FILTER (WHERE LOWER(a.status) = 'present' AND LOWER(u.role) = 'student'),
                   '{}'
                 ) AS present_user_ids
          FROM events e
          LEFT JOIN attendance a ON e.id = a.event_id
          LEFT JOIN users u ON a.user_id = u.id
          WHERE e.term_id = $1 AND e.event_date <= CURRENT_DATE
          GROUP BY e.id, e.name, e.type, e.event_date, e.start_time
          ORDER BY e.event_date ASC, e.start_time ASC
        `, [termId]),
        db.query(`SELECT COUNT(*)::int AS count FROM events WHERE term_id = $1`, [termId]),
        db.query(`
          SELECT COUNT(*)::int AS count
          FROM attendance a
          JOIN users u ON a.user_id = u.id
          WHERE a.term_id = $1 AND LOWER(a.status) = 'present' AND LOWER(u.role) = 'student'
        `, [termId]),
        db.query(`SELECT COALESCE(SUM(hours), 0)::int AS total FROM service_hours WHERE term_id = $1 AND LOWER(type) = 'task'`, [termId]),
        db.query(`SELECT COALESCE(SUM(hours), 0)::int AS total FROM service_hours WHERE term_id = $1 AND LOWER(type) = 'penalty'`, [termId]),
        isArchived
          ? db.query(`SELECT user_id AS id, year_level, section FROM term_users WHERE term_id = $1 AND LOWER(role) = 'student'`, [termId])
          : db.query(`SELECT id, year_level, section FROM users WHERE LOWER(role) = 'student'`),
        db.query(`
          SELECT e.id, e.type, e.penalty_hours, e.deduction_hours,
                 COALESCE(e.is_mandatory, true) AS is_mandatory,
                 COALESCE(e.is_multi_session, true) AS is_multi_session,
                 COALESCE(e.allow_half_credit, false) AS allow_half_credit,
                 COALESCE(
                   json_agg(
                     json_build_object(
                       'user_id', a.user_id,
                       'status', a.status,
                       'am_in', a.am_in,
                       'am_out', a.am_out,
                       'pm_in', a.pm_in,
                       'pm_out', a.pm_out
                     )
                   ) FILTER (WHERE a.user_id IS NOT NULL),
                   '[]'::json
                 ) AS attendance_records
          FROM events e
          LEFT JOIN attendance a ON e.id = a.event_id
          WHERE e.term_id = $1
            AND (
              (COALESCE(e.is_mandatory, true) = true AND e.penalty_hours > 0)
              OR (COALESCE(e.is_mandatory, true) = false AND e.deduction_hours > 0)
            )
            AND e.event_date <= CURRENT_DATE
          GROUP BY e.id, e.type, e.penalty_hours, e.deduction_hours, e.is_mandatory, e.is_multi_session, e.allow_half_credit
        `, [termId])
      ]);

      const totalStudents = totalStudentsRes.rows[0]?.count || 0;
      const totalEvents = totalEventsRes.rows[0]?.count || 0;
      const presentCountAll = presentCountAllRes.rows[0]?.count || 0;
      const totalHoursRendered = renderedAggRes.rows[0]?.total || 0;
      const totalPenalty = penaltyAggRes.rows[0]?.total || 0;

      const recentTasks = recentTasksRes.rows.map(t => {
        const approved = Number(t.current_participants || 0);
        const max = t.max_participants == null ? null : Number(t.max_participants);
        let status = (t.status || '').toString().toLowerCase();
        if (max != null) {
          if (approved >= max) status = 'closed';
          else if (status === 'completed') status = 'open';
        }
        return {
          id: t.id,
          title: t.title,
          hours_offered: t.hours_offered,
          status,
          created_by_name: (t.first_name || t.last_name) ? `${t.first_name || ''} ${t.last_name || ''}`.trim() : 'Unknown'
        };
      });

      const students = studentsRes.rows;
      let extraExemptPresents = 0;
      const attendanceSeries = attendanceSeriesRes.rows.map(ev => {
        const presentSet = new Set(ev.present_user_ids || []);
        const dbPresent = presentSet.size;
        for (const s of students) {
          if (isStudentFrcExempt(s, ev, exemptSet)) {
            presentSet.add(s.id);
          }
        }
        const present = presentSet.size;
        extraExemptPresents += (present - dbPresent);
        return {
          id: ev.id,
          name: ev.name,
          type: ev.type,
          event_date: ev.event_date,
          present,
          absent: Math.max(0, totalStudents - present),
        };
      });

      const pastEventsCount = attendanceSeries.length;
      const effectivePresentAll = attendanceSeries.reduce((sum, ev) => sum + ev.present, 0);
      const overallAttendanceRate = (pastEventsCount > 0 && totalStudents > 0)
        ? Math.round((effectivePresentAll / (pastEventsCount * totalStudents)) * 100)
        : 0;

      const lastEvent = attendanceSeries.length > 0 ? attendanceSeries[attendanceSeries.length - 1] : null;
      const attendanceStats = lastEvent ? {
        lastEventName: lastEvent.name,
        lastEventType: lastEvent.type,
        lastEventDate: lastEvent.event_date,
        present: lastEvent.present,
        absent: lastEvent.absent,
        attendanceRate: totalStudents > 0 ? Math.round((lastEvent.present / totalStudents) * 100) : 0,
        overallAttendanceRate
      } : {
        lastEventName: null,
        lastEventType: null,
        lastEventDate: null,
        present: 0,
        absent: 0,
        attendanceRate: overallAttendanceRate,
        overallAttendanceRate
      };

      // Highest penalty calculation
      let highestPenaltyUserName = null;
      let highestPenaltyHours = 0;
      const eventsForPenalty = eventsForPenaltyRes.rows;

      if (students.length > 0 && eventsForPenalty.length > 0) {
        const penaltiesByUser = new Map(students.map(s => [s.id, 0]));
        for (const ev of eventsForPenalty) {
          const recByUser = new Map((ev.attendance_records || []).map(r => [r.user_id, r]));
          for (const s of students) {
            if (isStudentFrcExempt(s, ev, exemptSet)) continue;
            const delta = computeEventPenaltyDelta(ev, recByUser.get(s.id) || null);
            if (delta !== 0) {
              penaltiesByUser.set(s.id, (penaltiesByUser.get(s.id) || 0) + delta);
            }
          }
        }

        let maxUserId = null;
        for (const [uid, rawHours] of penaltiesByUser.entries()) {
          const hours = Math.max(0, rawHours);
          if (hours > highestPenaltyHours) {
            highestPenaltyHours = hours;
            maxUserId = uid;
          }
        }

        if (maxUserId != null) {
          const topUserRes = await db.query(
            'SELECT first_name, last_name FROM users WHERE id = $1',
            [maxUserId]
          );
          if (topUserRes.rows[0]) {
            highestPenaltyUserName = fullName(topUserRes.rows[0]);
          }
        }
      }

      const serviceHoursStats = {
        totalHoursRendered,
        totalPenalty,
        highestPenalty: highestPenaltyHours,
        highestPenaltyUserName,
      };

      return res.json({
        totalStudents,
        totalEvents,
        upcomingEvents,
        recentTasks,
        attendanceStats,
        attendanceSeries,
        serviceHoursStats,
      });
    }

    // Student dashboard
    const userId = user.id;

    const [availableTasksRes, recentAttendanceRes, renderedRes, penaltyRes, studentInfoRes] = await Promise.all([
      db.query(`
        SELECT t.id, t.title, t.hours_offered, t.max_participants, t.current_participants
        FROM tasks t
        WHERE t.term_id = $2
          AND LOWER(t.status) = 'open'
          AND (t.max_participants IS NULL OR COALESCE(t.current_participants, 0) < t.max_participants)
          AND t.id NOT IN (
            SELECT task_id FROM task_applications WHERE user_id = $1 AND LOWER(status) != 'rejected'
          )
        ORDER BY t.created_at DESC
        LIMIT 10
      `, [userId, termId]),
      db.query(`
        SELECT e.id, e.name AS event_name, e.type, e.event_date,
               COALESCE(a.status, 'absent') AS status
        FROM events e
        LEFT JOIN attendance a ON a.event_id = e.id AND a.user_id = $1
        WHERE e.term_id = $2 AND e.event_date <= CURRENT_DATE
        ORDER BY e.event_date DESC, e.start_time DESC
      `, [userId, termId]),
      db.query(`
        SELECT COALESCE(SUM(sh.hours), 0)::int AS total
        FROM service_hours sh
        JOIN tasks t ON sh.source_id = t.id
        WHERE sh.user_id = $1 AND sh.term_id = $2 AND LOWER(sh.type) = 'task' AND LOWER(sh.source_type) = 'task'
      `, [userId, termId]),
      db.query(`
        SELECT e.id, e.type, e.penalty_hours, e.deduction_hours,
               COALESCE(e.is_mandatory, true) AS is_mandatory,
               COALESCE(e.is_multi_session, true) AS is_multi_session,
               COALESCE(e.allow_half_credit, false) AS allow_half_credit,
               a.status, a.am_in, a.am_out, a.pm_in, a.pm_out
        FROM events e
        LEFT JOIN attendance a ON a.event_id = e.id AND a.user_id = $1
        WHERE e.term_id = $2
          AND (
            (COALESCE(e.is_mandatory, true) = true AND e.penalty_hours > 0 AND e.event_date <= CURRENT_DATE)
            OR (COALESCE(e.is_mandatory, true) = false AND e.deduction_hours > 0 AND a.user_id IS NOT NULL)
          )
      `, [userId, termId]),
      isArchived
        ? db.query(`SELECT year_level, section FROM term_users WHERE term_id = $1 AND user_id = $2 LIMIT 1`, [termId, userId])
        : db.query(`SELECT year_level, section FROM users WHERE id = $1 LIMIT 1`, [userId]),
    ]);

    const studentInfo = studentInfoRes.rows[0] || {
      year_level: user.yearLevel ?? null,
      section: user.yearSection ?? null,
    };

    const availableTasks = availableTasksRes.rows;
    const allPastAttendance = recentAttendanceRes.rows.map(r => {
      const baseStatus = (r.status || 'absent').toLowerCase();
      const status = isStudentFrcExempt(studentInfo, r, exemptSet) ? 'present' : baseStatus;
      return {
        id: r.id,
        status,
        event_name: r.event_name || 'Unknown',
        type: r.type || '',
        event_date: r.event_date || null
      };
    });
    const recentAttendance = allPastAttendance.slice(0, 5);

    const presentCount = allPastAttendance.filter(r => r.status === 'present').length;
    const attendanceSummary = {
      totalAbsents: allPastAttendance.filter(r => r.status === 'absent').length,
      totalEvents: allPastAttendance.length,
      attendanceRate: allPastAttendance.length > 0
        ? Math.round((presentCount / allPastAttendance.length) * 100)
        : 0
    };

    const studentPenaltyTotal = Math.max(
      0,
      (penaltyRes.rows || []).reduce((sum, row) => {
        if (isStudentFrcExempt(studentInfo, row, exemptSet)) return sum;
        return sum + computeEventPenaltyDelta(row, row.status ? row : null);
      }, 0)
    );

    const serviceHours = {
      rendered: renderedRes.rows[0]?.total || 0,
      penalty: studentPenaltyTotal
    };

    return res.json({
      serviceHours,
      upcomingEvents,
      availableTasks,
      recentAttendance,
      attendanceSummary,
    });
  } catch (error) {
    console.error('Dashboard error:', error);
    res.status(500).json({ error: 'Failed to fetch dashboard' });
  }
});

module.exports = router;
