import axios from 'axios';
import { Check } from 'lucide-react';
import React, { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useTerm } from '../../context/TermContext.jsx';

const PoliciesSettings = () => {
  const { isArchivedView } = useTerm();
  const [policies, setPolicies] = useState({
    default_frc_penalty: 3,
    default_event_penalty: 10,
    default_allow_half_credit: false,
    allow_student_logged_tasks: true,
    max_impromptu_hours: 8,
    lock_past_attendance: false,
    frc_exempt_sections: [],
  });
  const [availableSections, setAvailableSections] = useState([]);
  const [loadingSections, setLoadingSections] = useState(true);
  const [savingPolicies, setSavingPolicies] = useState(false);
  const [policyError, setPolicyError] = useState('');
  const [policySuccess, setPolicySuccess] = useState('');

  const cardClass =
    'rounded-2xl border border-border/60 bg-card p-5 sm:p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03),0_8px_24px_rgba(0,0,0,0.03)] dark:shadow-none space-y-5';

  useEffect(() => {
    axios.get('/api/settings/policies')
      .then((res) => { if (res.data) setPolicies((prev) => ({ ...prev, ...res.data })); })
      .catch((err) => console.error('Failed to fetch policies:', err));

    axios.get('/api/users/sections')
      .then((res) => setAvailableSections(res.data?.sections || []))
      .catch((err) => console.error('Failed to fetch sections:', err))
      .finally(() => setLoadingSections(false));
  }, []);

  const makeSecKey = (yearLevel, section) =>
    `${yearLevel ?? ''}|${String(section || '').trim().toLowerCase()}`;

  const exemptList = Array.isArray(policies.frc_exempt_sections) ? policies.frc_exempt_sections : [];
  const exemptKeySet = new Set(exemptList.map((s) => makeSecKey(s.year_level, s.section)));

  const toggleSectionExempt = (yearLevel, section) => {
    const key = makeSecKey(yearLevel, section);
    const exists = exemptKeySet.has(key);
    const next = exists
      ? exemptList.filter((s) => makeSecKey(s.year_level, s.section) !== key)
      : [...exemptList, { year_level: yearLevel ?? null, section: String(section || '').trim() }];
    setPolicies({ ...policies, frc_exempt_sections: next });
  };

  const setYearExempt = (yearLevel, yearSections, shouldExempt) => {
    const yearKeys = new Set(yearSections.map((s) => makeSecKey(s.year_level, s.section)));
    const remaining = exemptList.filter((s) => !yearKeys.has(makeSecKey(s.year_level, s.section)));
    const next = shouldExempt
      ? [
          ...remaining,
          ...yearSections.map((s) => ({
            year_level: s.year_level ?? null,
            section: String(s.section || '').trim(),
          })),
        ]
      : remaining;
    setPolicies({ ...policies, frc_exempt_sections: next });
  };

  // Merge live sections with any already-saved exempt sections so saved rules remain visible
  const mergedSectionsMap = new Map();
  [...availableSections, ...exemptList].forEach((item) => {
    const sec = String(item?.section || '').trim();
    if (!sec) return;
    const yr = item?.year_level ?? null;
    const key = makeSecKey(yr, sec);
    if (!mergedSectionsMap.has(key)) {
      mergedSectionsMap.set(key, { year_level: yr, section: sec });
    }
  });

  const sectionsByYear = Array.from(mergedSectionsMap.values()).reduce((acc, item) => {
    const yrKey = item.year_level ?? 'Unassigned';
    if (!acc[yrKey]) acc[yrKey] = [];
    acc[yrKey].push(item);
    return acc;
  }, {});

  const sortedYearKeys = Object.keys(sectionsByYear).sort((a, b) => {
    if (a === 'Unassigned') return 1;
    if (b === 'Unassigned') return -1;
    return Number(a) - Number(b);
  });

  const savePolicies = async () => {
    setSavingPolicies(true);
    setPolicyError('');
    setPolicySuccess('');
    try {
      const res = await axios.put('/api/settings/policies', policies);
      setPolicies(res.data);
      setPolicySuccess('Policies saved.');
    } catch (err) {
      setPolicyError(err?.response?.data?.error || 'Failed to save policies.');
    } finally {
      setSavingPolicies(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground mb-1">
          Configuration
        </p>
        <h2 className="text-2xl font-semibold tracking-tight text-foreground">
          Policies &amp; Defaults
        </h2>
      </div>

      {/* Section 1: Default Hours & Limits */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start pt-6 border-t border-border/60">
        <div>
          <h3 className="text-base font-semibold text-foreground">Default Hours &amp; Limits</h3>
          <p className="text-sm text-muted-foreground mt-1">
            Configure default penalty hours for new events and limits for student-logged tasks without editing code.
          </p>
        </div>
        <div className="lg:col-span-2">
          <Card className={cardClass}>
            <fieldset disabled={isArchivedView} className="grid grid-cols-1 sm:grid-cols-3 gap-4 disabled:opacity-60">
              <div>
                <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">Default FRC Penalty (hrs)</Label>
                <Input
                  type="number"
                  min="0"
                  className="rounded-xl"
                  value={policies.default_frc_penalty}
                  onChange={(e) => setPolicies({ ...policies, default_frc_penalty: Number(e.target.value) })}
                />
              </div>
              <div>
                <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">Default Event Penalty (hrs)</Label>
                <Input
                  type="number"
                  min="0"
                  className="rounded-xl"
                  value={policies.default_event_penalty}
                  onChange={(e) => setPolicies({ ...policies, default_event_penalty: Number(e.target.value) })}
                />
              </div>
              <div>
                <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">Max Hours per Student-Logged Task</Label>
                <Input
                  type="number"
                  min="1"
                  className="rounded-xl"
                  value={policies.max_impromptu_hours}
                  onChange={(e) => setPolicies({ ...policies, max_impromptu_hours: Number(e.target.value) })}
                />
              </div>
            </fieldset>
          </Card>
        </div>
      </div>

      {/* Section 2: Workflow Rules */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start pt-6 border-t border-border/60">
        <div>
          <h3 className="text-base font-semibold text-foreground">Workflow Rules</h3>
          <p className="text-sm text-muted-foreground mt-1">
            Control attendance locking, half-day credit defaults, and whether students can submit completed tasks.
          </p>
        </div>
        <div className="lg:col-span-2">
          <Card className={cardClass}>
            <fieldset disabled={isArchivedView} className="divide-y divide-border/60 disabled:opacity-60">
              <label className="flex items-start gap-3 pb-4 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(policies.default_allow_half_credit)}
                  onChange={(e) => setPolicies({ ...policies, default_allow_half_credit: e.target.checked })}
                  className="mt-1 h-4 w-4 accent-primary"
                />
                <div>
                  <div className="text-sm font-medium text-foreground">Default Half-Day Credit on New 4-Session Events</div>
                  <div className="text-xs text-muted-foreground mt-0.5">
                    Pre-checks Allow Half-Day Credit when creating new 4-session events.
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-3 py-4 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(policies.allow_student_logged_tasks)}
                  onChange={(e) => setPolicies({ ...policies, allow_student_logged_tasks: e.target.checked })}
                  className="mt-1 h-4 w-4 accent-primary"
                />
                <div>
                  <div className="text-sm font-medium text-foreground">Allow Students to Log Completed Tasks</div>
                  <div className="text-xs text-muted-foreground mt-0.5">
                    Controls whether students see and can submit the Log Completed Task form.
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-3 pt-4 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(policies.lock_past_attendance)}
                  onChange={(e) => setPolicies({ ...policies, lock_past_attendance: e.target.checked })}
                  className="mt-1 h-4 w-4 accent-primary"
                />
                <div>
                  <div className="text-sm font-medium text-foreground">Lock Past Event Attendance for Non-Admins</div>
                  <div className="text-xs text-muted-foreground mt-0.5">
                    Prevents faculty from modifying attendance for events prior to today.
                  </div>
                </div>
              </label>
            </fieldset>
          </Card>
        </div>
      </div>

      {/* Section 3: FRC Section Exemptions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start pt-6 border-t border-border/60">
        <div>
          <h3 className="text-base font-semibold text-foreground">FRC Section Exemptions</h3>
          <p className="text-sm text-muted-foreground mt-1">
            Select Year &amp; Section groups not required to attend FRC events (e.g., no FRC or no 8:00 AM class). Exempt students receive 0h penalty for FRC events.
          </p>
        </div>
        <div className="lg:col-span-2">
          <Card className={cardClass}>
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border/60">
              <div>
                <div className="text-sm font-medium text-foreground">Exempt Sections for FRC</div>
                <div className="text-xs text-muted-foreground mt-0.5">
                  {exemptList.length === 0
                    ? 'No sections are currently exempt.'
                    : `${exemptList.length} section${exemptList.length === 1 ? '' : 's'} currently exempt from FRC`}
                </div>
              </div>
              {exemptList.length > 0 && !isArchivedView && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setPolicies({ ...policies, frc_exempt_sections: [] })}
                  className="h-7 px-2.5 text-xs text-muted-foreground hover:text-foreground"
                >
                  Clear All
                </Button>
              )}
            </div>

            <fieldset disabled={isArchivedView} className="space-y-4 disabled:opacity-60">
              {loadingSections ? (
                <div className="text-xs text-muted-foreground py-2">Loading sections...</div>
              ) : sortedYearKeys.length === 0 ? (
                <div className="text-xs text-muted-foreground py-2">
                  No student sections found yet. Sections appear automatically once students are added.
                </div>
              ) : (
                sortedYearKeys.map((yrKey) => {
                  const yearSections = [...sectionsByYear[yrKey]].sort((a, b) =>
                    a.section.localeCompare(b.section)
                  );
                  const allYearExempt = yearSections.every((s) =>
                    exemptKeySet.has(makeSecKey(s.year_level, s.section))
                  );
                  const yearLabel = yrKey === 'Unassigned' ? 'Unassigned Year' : `Year Level ${yrKey}`;

                  return (
                    <div key={yrKey} className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          {yearLabel}
                        </span>
                        {!isArchivedView && (
                          <button
                            type="button"
                            onClick={() => setYearExempt(yrKey === 'Unassigned' ? null : Number(yrKey), yearSections, !allYearExempt)}
                            className="text-xs font-medium text-primary hover:underline"
                          >
                            {allYearExempt ? 'Clear' : 'Select All'}
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {yearSections.map((s) => {
                          const key = makeSecKey(s.year_level, s.section);
                          const isExempt = exemptKeySet.has(key);
                          return (
                            <button
                              key={key}
                              type="button"
                              onClick={() => toggleSectionExempt(s.year_level, s.section)}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                                isExempt
                                  ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                                  : 'bg-background text-foreground border-border hover:bg-muted/60'
                              }`}
                            >
                              <span>Section {s.section}</span>
                              {isExempt && <Check className="w-3 h-3" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
            </fieldset>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border/60">
              <div className="text-xs">
                {policyError && <span className="text-destructive">{policyError}</span>}
                {policySuccess && (
                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                    <Check className="w-3.5 h-3.5" /> {policySuccess}
                  </span>
                )}
              </div>
              <Button onClick={savePolicies} disabled={savingPolicies || isArchivedView} size="sm" className="rounded-full px-5">
                {savingPolicies ? 'Saving...' : 'Save Policies'}
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default PoliciesSettings;
