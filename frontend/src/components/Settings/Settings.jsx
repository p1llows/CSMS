import axios from 'axios';
import { Monitor, Moon, Sun, Check, X, Mail, ArrowRight, Eye, EyeOff, RotateCcw, Hash, GraduationCap, ShieldCheck, Copy } from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

import { useAuth } from '../../context/AuthContext.jsx';
import { getInitials } from '../../lib/utils';
import { useTerm } from '../../context/TermContext.jsx';
import { useTheme } from '../../context/ThemeContext.jsx';

const Settings = () => {
  const { user, setUser } = useAuth();
  const { isArchivedView } = useTerm();
  const { theme, setTheme } = useTheme();
  const role = useMemo(() => (user?.role || '').toString().toUpperCase(), [user]);

  const emptyProfile = {
    first_name: '',
    middle_name: '',
    last_name: '',
    email: user?.email || '',
    phone: '',
    address: '',
    gender: '',
  };
  const [profile, setProfile] = useState(emptyProfile);
  const [savedProfile, setSavedProfile] = useState(emptyProfile);
  const [meMeta, setMeMeta] = useState({ schoolId: user?.schoolId || '', yearLevel: null, yearSection: user?.yearSection || '' });
  const [copiedId, setCopiedId] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState(null);
  const [profileSuccess, setProfileSuccess] = useState('');

  const [pwd, setPwd] = useState({ current: '', next: '', confirm: '' });
  const [showPwd, setShowPwd] = useState({ current: false, next: false, confirm: false });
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
    if (user && !savedProfile.first_name && user.name) {
      const parts = user.name.trim().split(/\s+/);
      const last = parts.length > 1 ? parts.pop() : '';
      const first = parts.join(' ');
      setProfile((prev) => ({
        ...prev,
        first_name: prev.first_name || first,
        last_name: prev.last_name || last,
        email: prev.email || user.email || '',
      }));
    }
  }, [user, savedProfile.first_name]);

  useEffect(() => {
    const loadMe = async () => {
      try {
        const res = await axios.get('/api/me');
        const me = res.data || {};
        const fallbackParts = (me.name || '').trim().split(/\s+/);
        const fallbackLast = fallbackParts.length > 1 ? fallbackParts.pop() : '';
        const fallbackFirst = fallbackParts.join(' ');
        const loaded = {
          first_name: me.firstName ?? fallbackFirst,
          middle_name: me.middleName ?? '',
          last_name: me.lastName ?? fallbackLast,
          email: me.email || '',
          phone: me.phone || '',
          address: me.address || '',
          gender: me.gender || '',
        };
        setProfile(loaded);
        setSavedProfile(loaded);
        setMeMeta({
          schoolId: me.schoolId || '',
          yearLevel: me.yearLevel || null,
          yearSection: me.yearSection || '',
        });
      } catch { }
    };
    loadMe();
  }, []);

  const isProfileDirty =
    profile.first_name.trim() !== savedProfile.first_name.trim() ||
    profile.middle_name.trim() !== savedProfile.middle_name.trim() ||
    profile.last_name.trim() !== savedProfile.last_name.trim() ||
    profile.email.trim() !== savedProfile.email.trim() ||
    profile.phone.trim() !== savedProfile.phone.trim() ||
    profile.address.trim() !== savedProfile.address.trim() ||
    profile.gender.trim() !== savedProfile.gender.trim();

  const handleCopyId = async () => {
    if (!meMeta.schoolId) return;
    try {
      await navigator.clipboard.writeText(String(meMeta.schoolId));
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    } catch {}
  };

  const isPwdLengthValid = pwd.next.length >= 8;
  const isPwdMatch = pwd.confirm.length > 0 && pwd.next === pwd.confirm;
  const canSubmitPwd = Boolean(pwd.current) && isPwdLengthValid && isPwdMatch;

  const saveProfile = async () => {
    const trimmedFirst = profile.first_name.trim();
    const trimmedEmail = profile.email.trim();
    if (!trimmedFirst) {
      setProfileError('First name cannot be empty');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setProfileError('Please enter a valid email address');
      return;
    }
    setSavingProfile(true);
    setProfileError(null);
    setProfileSuccess('');
    try {
      const payload = {
        first_name: trimmedFirst,
        middle_name: profile.middle_name.trim(),
        last_name: profile.last_name.trim(),
        email: trimmedEmail,
        phone: profile.phone.trim(),
        address: profile.address.trim(),
        gender: profile.gender.trim(),
      };
      const res = await axios.put('/api/me', payload);
      const updated = res.data || payload;
      const nextSaved = {
        first_name: updated.firstName ?? payload.first_name,
        middle_name: updated.middleName ?? payload.middle_name,
        last_name: updated.lastName ?? payload.last_name,
        email: updated.email || payload.email,
        phone: updated.phone ?? payload.phone,
        address: updated.address ?? payload.address,
        gender: updated.gender ?? payload.gender,
      };
      setProfile(nextSaved);
      setSavedProfile(nextSaved);
      const fullName = [nextSaved.first_name, nextSaved.middle_name, nextSaved.last_name].filter(Boolean).join(' ').trim();
      try { setUser && setUser((prev) => ({ ...(prev || {}), name: fullName, email: nextSaved.email })); } catch { }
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

  const displayFullName = [profile.first_name, profile.middle_name, profile.last_name].filter(Boolean).join(' ').trim();
  const initials = getInitials(displayFullName || user?.name, profile.first_name, profile.last_name);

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
              <div className="grid grid-cols-3 w-full sm:w-auto sm:inline-flex items-center rounded-full bg-muted p-1">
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
                      className={`inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors ${active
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
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6 items-start pt-5 sm:pt-6 border-t border-border/60">
        <div>
          <h3 className="text-base font-semibold text-foreground">User Account</h3>
          <p className="text-sm text-muted-foreground mt-1">
            Update your personal information and contact details. Changes apply across the app.
          </p>
        </div>
        <div className="lg:col-span-2">
          <Card className={cardClass}>
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-border/60">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
                  <span className="text-sm font-semibold text-primary">{initials}</span>
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-foreground truncate">
                      {displayFullName || 'User'}
                    </p>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-primary/10 text-primary">
                      <ShieldCheck className="w-3 h-3" />
                      {role}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground truncate mt-0.5">
                    {savedProfile.email || profile.email}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                {meMeta.schoolId && (
                  <button
                    type="button"
                    onClick={handleCopyId}
                    title="Copy ID"
                    className="inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full text-[11px] sm:text-xs whitespace-nowrap bg-muted/60 hover:bg-muted text-muted-foreground border border-border/60 transition-colors cursor-pointer"
                  >
                    <Hash className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                    <span className="font-mono text-foreground">{meMeta.schoolId}</span>
                    {copiedId ? (
                      <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400 font-medium ml-0.5">
                        <Check className="w-3 h-3" /> Copied
                      </span>
                    ) : (
                      <Copy className="w-3 h-3 ml-0.5 opacity-70 shrink-0" />
                    )}
                  </button>
                )}
                {(meMeta.yearLevel || meMeta.yearSection) && (
                  <span className="inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full text-[11px] sm:text-xs whitespace-nowrap bg-muted/60 text-muted-foreground border border-border/60">
                    <GraduationCap className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                    <span className="text-foreground">
                      {[meMeta.yearLevel ? `Year ${meMeta.yearLevel}` : '', meMeta.yearSection ? `Section ${meMeta.yearSection}` : '']
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">First Name</Label>
                  <Input
                    className="rounded-xl"
                    value={profile.first_name}
                    onChange={(e) => {
                      setProfile((p) => ({ ...p, first_name: e.target.value }));
                      if (profileSuccess) setProfileSuccess('');
                      if (profileError) setProfileError(null);
                    }}
                    placeholder="Enter first name"
                  />
                </div>
                <div>
                  <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">Middle Name</Label>
                  <Input
                    className="rounded-xl"
                    value={profile.middle_name}
                    onChange={(e) => {
                      setProfile((p) => ({ ...p, middle_name: e.target.value }));
                      if (profileSuccess) setProfileSuccess('');
                      if (profileError) setProfileError(null);
                    }}
                    placeholder="Enter middle name (optional)"
                  />
                </div>
                <div>
                  <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">Last Name</Label>
                  <Input
                    className="rounded-xl"
                    value={profile.last_name}
                    onChange={(e) => {
                      setProfile((p) => ({ ...p, last_name: e.target.value }));
                      if (profileSuccess) setProfileSuccess('');
                      if (profileError) setProfileError(null);
                    }}
                    placeholder="Enter last name"
                  />
                </div>
              </div>
              <div>
                <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">Email Address</Label>
                <Input
                  type="email"
                  className="rounded-xl"
                  value={profile.email}
                  onChange={(e) => {
                    setProfile((p) => ({ ...p, email: e.target.value }));
                    if (profileSuccess) setProfileSuccess('');
                    if (profileError) setProfileError(null);
                  }}
                  placeholder="Enter email address"
                />
              </div>
              <div>
                <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">Contact Number</Label>
                <Input
                  type="tel"
                  className="rounded-xl"
                  value={profile.phone}
                  onChange={(e) => {
                    setProfile((p) => ({ ...p, phone: e.target.value }));
                    if (profileSuccess) setProfileSuccess('');
                    if (profileError) setProfileError(null);
                  }}
                  placeholder="09XX XXX XXXX"
                />
              </div>
              <div>
                <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">Gender at Birth</Label>
                <Select
                  value={profile.gender}
                  onValueChange={(val) => {
                    setProfile((p) => ({ ...p, gender: val }));
                    if (profileSuccess) setProfileSuccess('');
                    if (profileError) setProfileError(null);
                  }}
                >
                  <SelectTrigger className="rounded-xl bg-background">
                    <SelectValue placeholder="Select gender at birth" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Male">Male</SelectItem>
                    <SelectItem value="Female">Female</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">Address</Label>
                <Input
                  className="rounded-xl"
                  value={profile.address}
                  onChange={(e) => {
                    setProfile((p) => ({ ...p, address: e.target.value }));
                    if (profileSuccess) setProfileSuccess('');
                    if (profileError) setProfileError(null);
                  }}
                  placeholder="Barangay, Municipality, Province"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
              <div className="text-xs">
                {profileError && <span className="text-destructive">{profileError}</span>}
                {profileSuccess && (
                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                    <Check className="w-3.5 h-3.5" /> {profileSuccess}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 w-full sm:w-auto">
                {isProfileDirty && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setProfile(savedProfile);
                      setProfileError(null);
                      setProfileSuccess('');
                    }}
                    className="rounded-full px-4 gap-1.5 flex-1 sm:flex-initial"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset
                  </Button>
                )}
                <Button
                  onClick={saveProfile}
                  disabled={savingProfile || isArchivedView || !isProfileDirty}
                  size="sm"
                  className="rounded-full px-5 flex-1 sm:flex-initial"
                >
                  {savingProfile ? 'Saving...' : 'Update Profile'}
                </Button>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Section: Login Credentials + Password card */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6 items-start pt-5 sm:pt-6 border-t border-border/60">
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
                <div className="relative">
                  <Input
                    type={showPwd.current ? 'text' : 'password'}
                    className="rounded-xl pr-9"
                    value={pwd.current}
                    onChange={(e) => {
                      setPwd((p) => ({ ...p, current: e.target.value }));
                      if (pwdSuccess) setPwdSuccess('');
                      if (pwdError) setPwdError(null);
                    }}
                    placeholder="Current password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((s) => ({ ...s, current: !s.current }))}
                    aria-label={showPwd.current ? 'Hide current password' : 'Show current password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showPwd.current ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div>
                <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">New Password</Label>
                <div className="relative">
                  <Input
                    type={showPwd.next ? 'text' : 'password'}
                    className="rounded-xl pr-9"
                    value={pwd.next}
                    onChange={(e) => {
                      setPwd((p) => ({ ...p, next: e.target.value }));
                      if (pwdSuccess) setPwdSuccess('');
                      if (pwdError) setPwdError(null);
                    }}
                    placeholder="New password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((s) => ({ ...s, next: !s.next }))}
                    aria-label={showPwd.next ? 'Hide new password' : 'Show new password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showPwd.next ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div>
                <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">Confirm New Password</Label>
                <div className="relative">
                  <Input
                    type={showPwd.confirm ? 'text' : 'password'}
                    className={`rounded-xl pr-9 ${
                      pwd.confirm.length > 0
                        ? isPwdMatch
                          ? 'border-emerald-500 focus-visible:ring-emerald-500/20'
                          : 'border-destructive focus-visible:ring-destructive/20'
                        : ''
                    }`}
                    value={pwd.confirm}
                    onChange={(e) => {
                      setPwd((p) => ({ ...p, confirm: e.target.value }));
                      if (pwdSuccess) setPwdSuccess('');
                      if (pwdError) setPwdError(null);
                    }}
                    placeholder="Confirm password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((s) => ({ ...s, confirm: !s.confirm }))}
                    aria-label={showPwd.confirm ? 'Hide confirm password' : 'Show confirm password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showPwd.confirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>
            {(pwd.next.length > 0 || pwd.confirm.length > 0) && (
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <span className={`inline-flex items-center gap-1 ${isPwdLengthValid ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-muted-foreground'}`}>
                  <Check className="w-3.5 h-3.5" /> At least 8 characters
                </span>
                {pwd.confirm.length > 0 && !isPwdMatch ? (
                  <span className="inline-flex items-center gap-1 text-destructive font-medium">
                    <X className="w-3.5 h-3.5" /> Passwords do not match
                  </span>
                ) : (
                  <span className={`inline-flex items-center gap-1 ${isPwdMatch ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-muted-foreground'}`}>
                    <Check className="w-3.5 h-3.5" /> Passwords match
                  </span>
                )}
              </div>
            )}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
              <div className="text-xs">
                {pwdError && <span className="text-destructive">{pwdError}</span>}
                {pwdSuccess && (
                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                    <Check className="w-3.5 h-3.5" /> {pwdSuccess}
                  </span>
                )}
              </div>
              <Button onClick={changePassword} disabled={savingPwd || sendingPwdOtp || isArchivedView || !canSubmitPwd} size="sm" className="rounded-full px-5 w-full sm:w-auto">
                {sendingPwdOtp ? 'Sending OTP...' : savingPwd ? 'Updating...' : 'Change Password'}
              </Button>
            </div>
          </Card>
        </div>
      </div>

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
                  <span className="animate-pulse">Updating...</span>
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
