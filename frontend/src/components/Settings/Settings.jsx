import axios from 'axios';
import { Monitor, Moon, Sun, Check, Mail, ArrowRight } from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

import { useAuth } from '../../context/AuthContext.jsx';
import { useTerm } from '../../context/TermContext.jsx';
import { useTheme } from '../../context/ThemeContext.jsx';

const Settings = () => {
  const { user, setUser } = useAuth();
  const { isArchivedView } = useTerm();
  const { theme, setTheme } = useTheme();
  const role = useMemo(() => (user?.role || '').toString().toUpperCase(), [user]);

  const [profile, setProfile] = useState(() => ({ name: user?.name || '', email: user?.email || '' }));
  const [meMeta, setMeMeta] = useState({ schoolId: user?.schoolId || '', yearSection: user?.yearSection || '' });
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState(null);
  const [profileSuccess, setProfileSuccess] = useState('');

  const [pwd, setPwd] = useState({ current: '', next: '', confirm: '' });
  const [savingPwd, setSavingPwd] = useState(false);
  const [pwdError, setPwdError] = useState(null);
  const [pwdSuccess, setPwdSuccess] = useState('');
  const [showPwdOtpModal, setShowPwdOtpModal] = useState(false);
  const [pwdOtp, setPwdOtp] = useState('');
  const [pwdOtpError, setPwdOtpError] = useState('');
  const [pwdOtpTargetEmail, setPwdOtpTargetEmail] = useState('');
  const [sendingPwdOtp, setSendingPwdOtp] = useState(false);
  const [pwdResendCooldown, setPwdResendCooldown] = useState(0);
  const pwdOtpRefs = useRef([]);

  useEffect(() => {
    if (pwdResendCooldown <= 0) return undefined;
    const timer = setTimeout(() => setPwdResendCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(timer);
  }, [pwdResendCooldown]);

  useEffect(() => {
    if (showPwdOtpModal) {
      const id = setTimeout(() => pwdOtpRefs.current[0]?.focus(), 50);
      return () => clearTimeout(id);
    }
    return undefined;
  }, [showPwdOtpModal]);

  const [acad, setAcad] = useState({ year: '', term: '', start_date: '', end_date: '' });
  const [savingAcad, setSavingAcad] = useState(false);
  const [acadError, setAcadError] = useState(null);
  const [acadSuccess, setAcadSuccess] = useState('');

  useEffect(() => {
    if (user) {
      setProfile(prev => ({
        name: (prev?.name && prev.name.trim().length > 0) ? prev.name : (user.name || ''),
        email: (prev?.email && prev.email.trim().length > 0) ? prev.email : (user.email || ''),
      }));
    }
  }, [user]);

  useEffect(() => {
    const loadMe = async () => {
      try {
        const res = await axios.get('/api/me');
        const me = res.data || {};
        setProfile({ name: me.name || '', email: me.email || '' });
        setMeMeta({ schoolId: me.schoolId || '', yearSection: me.yearSection || '' });
      } catch { }
    };
    loadMe();
  }, []);

  useEffect(() => {
    const loadAcad = async () => {
      if (role !== 'ADMIN') return;
      try {
        const res = await axios.get('/api/settings/academic-year');
        const s = res.data || {};
        setAcad({
          year: s.year || '',
          term: s.term || '',
          start_date: s.start_date ? s.start_date.slice(0, 10) : '',
          end_date: s.end_date ? s.end_date.slice(0, 10) : ''
        });
      } catch { }
    };
    loadAcad();
  }, [role]);

  const saveProfile = async () => {
    setSavingProfile(true);
    setProfileError(null);
    setProfileSuccess('');
    try {
      const payload = { name: profile.name, email: profile.email };
      const res = await axios.put('/api/me', payload);
      const updated = res.data || payload;
      setProfile({ name: updated.name || payload.name, email: updated.email || payload.email });
      try { setUser && setUser((prev) => ({ ...(prev || {}), name: updated.name, email: updated.email })); } catch { }
      setProfileSuccess('Profile updated');
    } catch (e) {
      setProfileError(e?.response?.data?.error || 'Failed to save profile');
    } finally {
      setSavingProfile(false);
    }
  };

  const sendPasswordOtp = async ({ openModal = true } = {}) => {
    setSendingPwdOtp(true);
    setPwdError(null);
    setPwdOtpError('');
    try {
      const res = await axios.post('/api/me/password/send-otp');
      setPwdOtpTargetEmail(res.data?.email || profile.email || user?.email || '');
      setPwdResendCooldown(60);
      if (openModal) {
        setPwdOtp('');
        setShowPwdOtpModal(true);
      }
    } catch (e) {
      const retryAfter = e?.response?.data?.retryAfter;
      if (retryAfter) setPwdResendCooldown(Number(retryAfter));
      const msg = e?.response?.data?.error || 'Failed to send verification code';
      if (showPwdOtpModal) {
        setPwdOtpError(msg);
      } else {
        setPwdError(msg);
      }
    } finally {
      setSendingPwdOtp(false);
    }
  };

  const changePassword = async () => {
    setPwdError(null);
    setPwdSuccess('');
    if (!pwd.current) {
      setPwdError('Current password is required');
      return;
    }
    if (!pwd.next || pwd.next.length < 8) {
      setPwdError('New password must be at least 8 characters');
      return;
    }
    if (pwd.next !== pwd.confirm) {
      setPwdError('Passwords do not match');
      return;
    }
    await sendPasswordOtp({ openModal: true });
  };

  const confirmPasswordChangeWithOtp = async (e) => {
    e.preventDefault();
    setSavingPwd(true);
    setPwdOtpError('');
    setPwdError(null);
    try {
      await axios.put('/api/me/password', {
        current: pwd.current,
        next: pwd.next,
        otp: pwdOtp.trim(),
      });
      setShowPwdOtpModal(false);
      setPwd({ current: '', next: '', confirm: '' });
      setPwdOtp('');
      setPwdSuccess('Password updated');
    } catch (e) {
      const msg = e?.response?.data?.error || 'Failed to update password';
      if (msg.toLowerCase().includes('current password')) {
        setShowPwdOtpModal(false);
        setPwdError(msg);
      } else {
        setPwdOtpError(msg);
      }
    } finally {
      setSavingPwd(false);
    }
  };

  const handlePwdOtpChange = (index, rawValue) => {
    const digits = rawValue.replace(/\D/g, '');
    if (!digits) {
      const chars = Array.from({ length: 6 }, (_, i) => pwdOtp[i] || '');
      chars[index] = '';
      setPwdOtp(chars.join(''));
      return;
    }
    if (digits.length > 1) {
      const next = (pwdOtp.slice(0, index) + digits).slice(0, 6);
      setPwdOtp(next);
      pwdOtpRefs.current[Math.min(next.length, 5)]?.focus();
      return;
    }
    const chars = Array.from({ length: 6 }, (_, i) => pwdOtp[i] || '');
    chars[index] = digits;
    setPwdOtp(chars.join(''));
    if (index < 5) pwdOtpRefs.current[index + 1]?.focus();
  };

  const handlePwdOtpKeyDown = (index, e) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      const chars = Array.from({ length: 6 }, (_, i) => pwdOtp[i] || '');
      if (chars[index]) {
        chars[index] = '';
        setPwdOtp(chars.join(''));
      } else if (index > 0) {
        chars[index - 1] = '';
        setPwdOtp(chars.join(''));
        pwdOtpRefs.current[index - 1]?.focus();
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      pwdOtpRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 5) {
      e.preventDefault();
      pwdOtpRefs.current[index + 1]?.focus();
    }
  };

  const handlePwdOtpPaste = (e) => {
    const pasted = e.clipboardData?.getData('text')?.replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    setPwdOtp(pasted);
    pwdOtpRefs.current[Math.min(pasted.length, 5)]?.focus();
  };

  const saveAcad = async () => {
    setSavingAcad(true);
    setAcadError(null);
    setAcadSuccess('');
    try {
      const payload = {
        year: acad.year,
        term: acad.term || undefined,
        start_date: acad.start_date || undefined,
        end_date: acad.end_date || undefined,
      };
      await axios.put('/api/settings/academic-year', payload);
      setAcadSuccess('Saved');
      window.dispatchEvent(new Event('settings:academic-updated'));
    } catch (e) {
      setAcadError(e?.response?.data?.error || 'Failed to save academic year');
    } finally {
      setSavingAcad(false);
    }
  };

  const initials = (
    (profile.name || user?.name || '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0])
      .join('') || 'U'
  ).toUpperCase();

  const cardClass =
    'p-5 sm:p-6 space-y-5 rounded-2xl border border-border/60 bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03),0_8px_24px_rgba(0,0,0,0.03)] dark:shadow-none';

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground mb-1">
          Account &amp; Preferences
        </p>
        <h2 className="text-2xl font-semibold tracking-tight text-foreground">
          Settings
        </h2>
      </div>

      {/* Section: Appearance */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div>
          <h3 className="text-base font-semibold text-foreground">Appearance</h3>
          <p className="text-sm text-muted-foreground mt-1">
            Choose how CSMS looks on your device.
          </p>
        </div>
        <div className="lg:col-span-2">
          <Card className={cardClass}>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h4 className="text-sm font-semibold text-foreground">Theme</h4>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Switch between light, dark, or match your system.
                </p>
              </div>
              <div className="inline-flex items-center rounded-full bg-muted p-1">
                {[
                  { id: 'light', label: 'Light', icon: Sun },
                  { id: 'dark', label: 'Dark', icon: Moon },
                  { id: 'system', label: 'System', icon: Monitor },
                ].map((opt) => {
                  const Icon = opt.icon;
                  const active = theme === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={(e) => setTheme(opt.id, e)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors ${active
                          ? 'bg-card text-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                        }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Section: User Account + Profile card */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start pt-6 border-t border-border/60">
        <div>
          <h3 className="text-base font-semibold text-foreground">User Account</h3>
          <p className="text-sm text-muted-foreground mt-1">
            Update your name and email. Changes apply across the app.
          </p>
        </div>
        <div className="lg:col-span-2">
          <Card className={cardClass}>
            <div className="flex items-center gap-3.5 pb-4 border-b border-border/60">
              <div className="w-11 h-11 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
                <span className="text-sm font-semibold text-primary">{initials}</span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold text-foreground truncate">
                    {profile.name || 'User'}
                  </p>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-muted text-muted-foreground">
                    {role}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground truncate mt-0.5">
                  {meMeta.schoolId ? `ID ${meMeta.schoolId}` : profile.email}
                  {meMeta.yearSection ? ` · Section ${meMeta.yearSection}` : ''}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">Name</Label>
                <Input
                  className="rounded-xl"
                  value={profile.name}
                  onChange={(e) => setProfile((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Full name"
                />
              </div>
              <div>
                <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">Email</Label>
                <Input
                  type="email"
                  className="rounded-xl"
                  value={profile.email}
                  onChange={(e) => setProfile((p) => ({ ...p, email: e.target.value }))}
                  placeholder="name@example.com"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="text-xs">
                {profileError && <span className="text-destructive">{profileError}</span>}
                {profileSuccess && (
                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                    <Check className="w-3.5 h-3.5" /> {profileSuccess}
                  </span>
                )}
              </div>
              <Button onClick={saveProfile} disabled={savingProfile || isArchivedView} size="sm" className="rounded-full px-5">
                {savingProfile ? 'Saving...' : 'Update Profile'}
              </Button>
            </div>
          </Card>
        </div>
      </div>

      {/* Section: Login Credentials + Password card */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start pt-6 border-t border-border/60">
        <div>
          <h3 className="text-base font-semibold text-foreground">Login Credentials</h3>
          <p className="text-sm text-muted-foreground mt-1">
            Change your password. Use at least 8 characters.
          </p>
        </div>
        <div className="lg:col-span-2">
          <Card className={cardClass}>
            <h4 className="text-sm font-semibold text-foreground">Change Password</h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">Current Password</Label>
                <Input
                  type="password"
                  className="rounded-xl"
                  value={pwd.current}
                  onChange={(e) => setPwd((p) => ({ ...p, current: e.target.value }))}
                  placeholder="Current password"
                />
              </div>
              <div>
                <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">New Password</Label>
                <Input
                  type="password"
                  className="rounded-xl"
                  value={pwd.next}
                  onChange={(e) => setPwd((p) => ({ ...p, next: e.target.value }))}
                  placeholder="New password"
                />
              </div>
              <div>
                <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">Confirm New Password</Label>
                <Input
                  type="password"
                  className="rounded-xl"
                  value={pwd.confirm}
                  onChange={(e) => setPwd((p) => ({ ...p, confirm: e.target.value }))}
                  placeholder="Confirm password"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="text-xs">
                {pwdError && <span className="text-destructive">{pwdError}</span>}
                {pwdSuccess && (
                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                    <Check className="w-3.5 h-3.5" /> {pwdSuccess}
                  </span>
                )}
              </div>
              <Button onClick={changePassword} disabled={savingPwd || sendingPwdOtp || isArchivedView} size="sm" className="rounded-full px-5">
                {sendingPwdOtp ? 'Sending OTP...' : savingPwd ? 'Updating...' : 'Change Password'}
              </Button>
            </div>
          </Card>
        </div>
      </div>

      {role === 'ADMIN' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start pt-6 border-t border-border/60">
          <div>
            <h3 className="text-base font-semibold text-foreground">Academic Year</h3>
            <p className="text-sm text-muted-foreground mt-1">
              Configure the active academic year and term shown across the system.
            </p>
          </div>
          <div className="lg:col-span-2">
            <Card className={cardClass}>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">Academic Year</Label>
                  <Input
                    className="rounded-xl"
                    value={acad.year}
                    onChange={(e) => setAcad((p) => ({ ...p, year: e.target.value }))}
                    placeholder="e.g. 2025-2026"
                  />
                </div>
                <div>
                  <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">Term / Semester</Label>
                  <Input
                    className="rounded-xl"
                    value={acad.term}
                    onChange={(e) => setAcad((p) => ({ ...p, term: e.target.value }))}
                    placeholder="e.g. 1st Semester"
                  />
                </div>
                <div>
                  <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">Start Date (Optional)</Label>
                  <Input
                    type="date"
                    className="rounded-xl"
                    value={acad.start_date}
                    onChange={(e) => setAcad((p) => ({ ...p, start_date: e.target.value }))}
                  />
                </div>
                <div>
                  <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">End Date (Optional)</Label>
                  <Input
                    type="date"
                    className="rounded-xl"
                    value={acad.end_date}
                    onChange={(e) => setAcad((p) => ({ ...p, end_date: e.target.value }))}
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="text-xs">
                  {acadError && <span className="text-destructive">{acadError}</span>}
                  {acadSuccess && (
                    <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                      <Check className="w-3.5 h-3.5" /> {acadSuccess}
                    </span>
                  )}
                </div>
                <Button onClick={saveAcad} disabled={savingAcad || isArchivedView} size="sm" className="rounded-full px-5">
                  {savingAcad ? 'Saving...' : 'Save Academic Year'}
                </Button>
              </div>
            </Card>
          </div>
        </div>
      )}

      <Dialog open={showPwdOtpModal} onOpenChange={setShowPwdOtpModal}>
        <DialogContent className="sm:max-w-[520px] rounded-2xl p-7 sm:p-8 gap-6">
          <DialogHeader>
            <div className="flex items-start gap-4">
              <div className="h-12 w-12 rounded-xl flex items-center justify-center shrink-0 bg-[#E91E63]/10 text-[#E91E63]">
                <Mail className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-xl font-semibold tracking-tight">
                  Verify password change
                </DialogTitle>
                <DialogDescription className="text-sm mt-1">
                  Enter the 6-digit verification code sent to{' '}
                  <span className="font-medium text-foreground">{pwdOtpTargetEmail}</span>.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <form onSubmit={confirmPasswordChangeWithOtp} className="space-y-5">
            <div className="bg-muted/50 border border-border/60 text-muted-foreground px-4 py-3 rounded-xl text-sm leading-relaxed">
              For your security, please confirm this password change with the code sent to your email. Codes expire in 10 minutes.
            </div>

            <div className="space-y-2.5">
              <Label className="text-xs font-medium text-muted-foreground block">
                6-Digit Verification Code
              </Label>
              <div className="grid grid-cols-6 gap-2.5 sm:gap-3" onPaste={handlePwdOtpPaste}>
                {Array.from({ length: 6 }, (_, idx) => (
                  <input
                    key={idx}
                    ref={(el) => {
                      pwdOtpRefs.current[idx] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                    maxLength={6}
                    aria-label={`Digit ${idx + 1}`}
                    value={pwdOtp[idx] || ''}
                    onChange={(e) => handlePwdOtpChange(idx, e.target.value)}
                    onKeyDown={(e) => handlePwdOtpKeyDown(idx, e)}
                    className="h-14 w-full rounded-xl border border-input bg-card text-center text-xl font-mono font-semibold text-foreground shadow-xs transition-all focus:outline-none focus:border-[#E91E63] focus:ring-2 focus:ring-[#E91E63]/20"
                  />
                ))}
              </div>
            </div>

            {pwdOtpError && (
              <div className="bg-destructive/10 border border-destructive/30 text-destructive px-4 py-3 rounded-xl text-sm font-medium">
                {pwdOtpError}
              </div>
            )}

            <div className="flex items-center justify-end text-xs sm:text-sm">
              <button
                type="button"
                disabled={pwdResendCooldown > 0 || sendingPwdOtp}
                onClick={() => sendPasswordOtp({ openModal: false })}
                className="font-medium text-[#E91E63] hover:underline disabled:opacity-50 disabled:no-underline"
              >
                {pwdResendCooldown > 0 ? `Resend in ${pwdResendCooldown}s` : 'Resend code'}
              </button>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-border/50">
              <Button type="button" variant="ghost" size="sm" className="h-9 rounded-full px-4 text-xs" onClick={() => setShowPwdOtpModal(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={savingPwd || pwdOtp.length !== 6}
                className="h-9 rounded-full px-4 text-xs gap-1.5 bg-[#E91E63] hover:bg-[#D81B60] text-white"
              >
                {savingPwd ? (
                  <div className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-white" />
                ) : (
                  <>
                    <span>Verify &amp; Update</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Settings;
