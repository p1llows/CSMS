import axios from 'axios';
import { Eye, EyeOff, ArrowRight, ArrowLeft, Mail, Lock, CalendarCheck, CalendarDays, Briefcase, Copy, Check, KeyRound, ShieldCheck } from 'lucide-react';
import React, { useState, useEffect, useRef } from 'react';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

import AnnouncementBanner from '../components/Layout/AnnouncementBanner.jsx';
import ThemeToggle from '../components/Layout/ThemeToggle.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const SHOW_CONTACT_ADMIN = false;

const Login = () => {
  const { login, sessionExpired, clearSessionExpired } = useAuth();
  const [formData, setFormData] = useState({
    email: '',
    password: ''
  });
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showContact, setShowContact] = useState(false);
  const [adminEmail, setAdminEmail] = useState('');
  const [contactForm, setContactForm] = useState({ name: '', studentId: '', email: '', topic: 'Account Access', message: '' });
  const [contactSending, setContactSending] = useState(false);
  const [contactError, setContactError] = useState('');
  const [contactSuccess, setContactSuccess] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [announcement, setAnnouncement] = useState(null);

  // Forgot Password OTP state
  const [showForgot, setShowForgot] = useState(false);
  const [resetStep, setResetStep] = useState('email'); // 'email' | 'otp' | 'password' | 'success'
  const [resetEmail, setResetEmail] = useState('');
  const [resetOtp, setResetOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [resetError, setResetError] = useState('');
  const [resetInfo, setResetInfo] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const otpInputRefs = useRef([]);

  useEffect(() => {
    if (resetStep === 'otp') {
      const id = setTimeout(() => otpInputRefs.current[0]?.focus(), 50);
      return () => clearTimeout(id);
    }
    return undefined;
  }, [resetStep]);

  const handleOtpDigitChange = (index, rawValue) => {
    const digits = rawValue.replace(/\D/g, '');
    if (!digits) {
      const chars = resetOtp.padEnd(6, ' ').split('');
      chars[index] = ' ';
      setResetOtp(chars.join('').replace(/\s+$/, '').replace(/ /g, ''));
      return;
    }

    // Handle multi-digit paste or fast typing
    if (digits.length > 1) {
      const next = (resetOtp.slice(0, index) + digits).slice(0, 6);
      setResetOtp(next);
      const focusIdx = Math.min(next.length, 5);
      otpInputRefs.current[focusIdx]?.focus();
      return;
    }

    const chars = Array.from({ length: 6 }, (_, i) => resetOtp[i] || '');
    chars[index] = digits;
    setResetOtp(chars.join(''));
    if (index < 5) {
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index, e) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      const chars = Array.from({ length: 6 }, (_, i) => resetOtp[i] || '');
      if (chars[index]) {
        chars[index] = '';
        setResetOtp(chars.join(''));
      } else if (index > 0) {
        chars[index - 1] = '';
        setResetOtp(chars.join(''));
        otpInputRefs.current[index - 1]?.focus();
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      otpInputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 5) {
      e.preventDefault();
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpPaste = (e) => {
    const pasted = e.clipboardData?.getData('text')?.replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    setResetOtp(pasted);
    const focusIdx = Math.min(pasted.length, 5);
    otpInputRefs.current[focusIdx]?.focus();
  };

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const timer = setTimeout(() => setResendCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (!SHOW_CONTACT_ADMIN) return;
    axios.get('/api/auth/contact-info')
      .then((res) => { if (res.data?.adminEmail) setAdminEmail(res.data.adminEmail); })
      .catch(() => {});
  }, []);

  const openContactDialog = () => {
    setContactError('');
    setContactSuccess(false);
    setShowContact(true);
  };

  const handleSendContact = async (e) => {
    e.preventDefault();
    setContactError('');
    const name = contactForm.name.trim();
    const email = contactForm.email.trim();
    const message = contactForm.message.trim();
    if (!name) {
      setContactError('Please enter your name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setContactError('Please enter a valid email address.');
      return;
    }
    if (message.length < 5) {
      setContactError('Please enter a brief message (at least 5 characters).');
      return;
    }
    setContactSending(true);
    try {
      await axios.post('/api/auth/contact-admin', {
        name,
        studentId: contactForm.studentId.trim(),
        email,
        topic: contactForm.topic,
        message,
      });
      setContactSuccess(true);
      setContactForm({ name: '', studentId: '', email: '', topic: 'Account Access', message: '' });
    } catch (err) {
      setContactError(err?.response?.data?.error || 'Failed to send message. Please try again.');
    } finally {
      setContactSending(false);
    }
  };

  const openForgotDialog = () => {
    setResetStep('email');
    setResetEmail(formData.email || '');
    setResetOtp('');
    setNewPassword('');
    setConfirmPassword('');
    setShowNewPassword(false);
    setResetError('');
    setResetInfo('');
    setResendCooldown(0);
    setShowForgot(true);
  };

  const handleSendOtp = async (e) => {
    if (e) e.preventDefault();
    setResetLoading(true);
    setResetError('');
    setResetInfo('');
    try {
      const res = await axios.post('/api/auth/forgot-password/send-otp', {
        email: resetEmail.trim(),
      });
      setResetInfo(res.data?.message || 'Verification code sent.');
      setResendCooldown(60);
      setResetStep('otp');
    } catch (err) {
      const retryAfter = err?.response?.data?.retryAfter;
      if (retryAfter) setResendCooldown(Number(retryAfter));
      setResetError(err?.response?.data?.error || 'Failed to send verification code');
    } finally {
      setResetLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setResetLoading(true);
    setResetError('');
    try {
      await axios.post('/api/auth/forgot-password/verify-otp', {
        email: resetEmail.trim(),
        otp: resetOtp.trim(),
      });
      setResetStep('password');
    } catch (err) {
      setResetError(err?.response?.data?.error || 'Invalid verification code');
    } finally {
      setResetLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setResetError('');
    if (newPassword.length < 8) {
      setResetError('Password must be at least 8 characters');
      return;
    }
    if (newPassword !== confirmPassword) {
      setResetError('Passwords do not match');
      return;
    }
    setResetLoading(true);
    try {
      await axios.post('/api/auth/forgot-password/reset', {
        email: resetEmail.trim(),
        otp: resetOtp.trim(),
        newPassword,
      });
      setFormData((prev) => ({ ...prev, email: resetEmail.trim(), password: '' }));
      setResetStep('success');
    } catch (err) {
      setResetError(err?.response?.data?.error || 'Failed to reset password');
    } finally {
      setResetLoading(false);
    }
  };

  useEffect(() => {
    axios.get('/api/settings/announcement')
      .then((res) => setAnnouncement(res.data || null))
      .catch(() => {});
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    const result = await login(formData.email, formData.password);

    if (!result.success) {
      setError(result.error);
    } else {
      try {
        localStorage.setItem('activeTab', 'dashboard');
        localStorage.setItem('justLoggedIn', '1');
      } catch { }
    }

    setLoading(false);
  };

  return (
    <div className="min-h-[100dvh] bg-background text-foreground grid grid-cols-1 lg:grid-cols-12">
      {/* Left Editorial Panel (Desktop) */}
      <aside className="hidden lg:flex lg:col-span-7 relative flex-col justify-between p-12 xl:p-16 bg-gradient-to-br from-[#AD1457] via-[#E91E63] to-[#F06292] text-white overflow-hidden">
        {/* CCS Building Backdrop (right-anchored & edge-masked like reference) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-0 bottom-0 w-[72%] h-[78%] overflow-hidden"
          style={{
            WebkitMaskImage:
              'linear-gradient(to right, transparent 0%, rgba(0,0,0,0.85) 45%, black 100%), linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.9) 35%, black 100%)',
            WebkitMaskComposite: 'source-in',
            maskImage:
              'linear-gradient(to right, transparent 0%, rgba(0,0,0,0.85) 45%, black 100%), linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.9) 35%, black 100%)',
            maskComposite: 'intersect',
          }}
        >
          <img
            src="/ccs-building.jpg"
            alt=""
            className="w-full h-full object-cover object-center opacity-50 mix-blend-luminosity contrast-125 brightness-95"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#880E4F]/80 via-transparent to-transparent" />
        </div>
        {/* Subtle architectural grid */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />
        {/* Sweeping architectural ribbon / 3-curve wave (confined to upper sky above building) */}
        <svg
          aria-hidden="true"
          viewBox="0 0 800 420"
          preserveAspectRatio="xMaxYMin slice"
          className="pointer-events-none absolute top-0 right-0 w-full h-[46%]"
          fill="none"
        >
          <path
            d="M 360 -20 C 390 95, 510 55, 535 140 C 560 225, 675 155, 705 235 C 735 315, 785 265, 820 295 L 820 -20 Z"
            fill="url(#leftRibbonFill1)"
          />
          <path
            d="M 475 -20 C 505 70, 595 35, 618 108 C 640 180, 725 120, 752 188 C 775 245, 802 215, 820 232 L 820 -20 Z"
            fill="url(#leftRibbonFill2)"
          />
          <path
            d="M 332 -20 C 365 110, 490 70, 518 158 C 546 245, 662 172, 694 252 C 722 325, 780 282, 820 312"
            stroke="url(#leftRibbonStroke)"
            strokeWidth="1.5"
          />
          <defs>
            <linearGradient id="leftRibbonFill1" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.24" />
              <stop offset="65%" stopColor="#F48FB1" stopOpacity="0.14" />
              <stop offset="100%" stopColor="#AD1457" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="leftRibbonFill2" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F48FB1" stopOpacity="0.24" />
              <stop offset="100%" stopColor="#E91E63" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="leftRibbonStroke" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.42" />
              <stop offset="70%" stopColor="#F48FB1" stopOpacity="0.2" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
          </defs>
        </svg>

        <div className="relative z-10 flex items-center gap-4">
          <img src="/logo.png" alt="CSMS Logo" className="h-20 w-20 object-contain shrink-0" />
          <div>
            <span className="text-2xl font-bold tracking-tight text-white block leading-tight">
              CSMS
            </span>
            <span className="text-[11px] uppercase tracking-[0.2em] text-pink-100/85">
              College of Computer Science
            </span>
          </div>
        </div>

        <div className="relative z-10 max-w-xl space-y-5 my-auto py-12">
          <div className="flex items-center gap-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-pink-100/95">
              Community Service Monitoring System
            </p>
            <span className="h-px w-12 bg-white/40" />
          </div>
          <h1 className="text-4xl xl:text-[52px] font-semibold tracking-[-0.03em] leading-[1.06] text-white">
            Track service hours,{' '}
            <span className="text-pink-100/90 font-medium">events, and attendance in one place.</span>
          </h1>
          <p className="text-base text-pink-100/85 leading-relaxed max-w-md">
            Manage FRC and campus events, verify four-session attendance, and monitor community service progress across students and faculty.
          </p>
        </div>

        <div className="relative z-10 grid grid-cols-3 divide-x divide-white/20 pt-4">
          <div className="pr-5 flex items-start gap-3">
            <CalendarCheck className="w-5 h-5 text-pink-100/90 shrink-0 mt-0.5" />
            <div>
              <p className="text-[10px] uppercase tracking-[0.14em] text-pink-100/80">01 · Attendance</p>
              <p className="mt-1 text-sm font-medium text-white">4-Session Tracking</p>
            </div>
          </div>
          <div className="px-5 flex items-start gap-3">
            <CalendarDays className="w-5 h-5 text-pink-100/90 shrink-0 mt-0.5" />
            <div>
              <p className="text-[10px] uppercase tracking-[0.14em] text-pink-100/80">02 · Schedule</p>
              <p className="mt-1 text-sm font-medium text-white">Events &amp; FRC Calendar</p>
            </div>
          </div>
          <div className="pl-5 flex items-start gap-3">
            <Briefcase className="w-5 h-5 text-pink-100/90 shrink-0 mt-0.5" />
            <div>
              <p className="text-[10px] uppercase tracking-[0.14em] text-pink-100/80">03 · Service</p>
              <p className="mt-1 text-sm font-medium text-white">Hours &amp; Task Portal</p>
            </div>
          </div>
        </div>
      </aside>

      {/* Right Sign-In Column */}
      <main className="lg:col-span-5 relative flex flex-col justify-center items-center px-6 py-6 sm:py-12 sm:px-10 bg-white dark:bg-background overflow-hidden">
        {/* Full-height sweeping soft-pink curves on sign-in canvas */}
        <svg
          aria-hidden="true"
          viewBox="0 0 600 900"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 w-full h-full opacity-55 dark:opacity-[0.08]"
          fill="none"
        >
          <path
            d="M 380 -40 C 520 140, 220 340, 420 540 C 580 700, 480 840, 320 940 L 640 940 L 640 -40 Z"
            fill="url(#rightSoftRose)"
          />
          <path
            d="M 460 -40 C 590 180, 310 380, 490 580 C 610 710, 540 840, 420 940"
            stroke="#F48FB1"
            strokeWidth="56"
            strokeOpacity="0.32"
          />
          <defs>
            <linearGradient id="rightSoftRose" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F48FB1" stopOpacity="0.34" />
              <stop offset="50%" stopColor="#F48FB1" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#F48FB1" stopOpacity="0.3" />
            </linearGradient>
          </defs>
        </svg>
        <div className="absolute top-5 right-5 z-10">
          <ThemeToggle className="h-9 w-9 rounded-full hover:bg-muted" />
        </div>

        <div className="relative z-10 w-full max-w-[380px] space-y-5 sm:space-y-8">
          {/* Mobile Brand Header */}
          <div className="lg:hidden text-center space-y-1.5 sm:space-y-2.5">
            <img src="/logo.png" alt="CSMS Logo" className="mx-auto h-16 w-16 sm:h-24 sm:w-24 object-contain" />
            <p className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
              College of Computer Science
            </p>
          </div>

          <div className="space-y-1 sm:space-y-1.5 text-center lg:text-left">
            <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-foreground">
              Sign in to your account
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground">
              Enter your school email and password to continue.
            </p>
          </div>

          {announcement?.show_on_login && (
            <AnnouncementBanner announcement={announcement} />
          )}

          <form className="space-y-4 sm:space-y-5" onSubmit={handleSubmit}>
            <div className="space-y-4">
              <div>
                <Label htmlFor="email" className="text-xs font-medium text-muted-foreground mb-1.5 block">
                  Email Address
                </Label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    className="h-11 pl-10 rounded-xl bg-card"
                    placeholder="Enter your email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <Label htmlFor="password" className="text-xs font-medium text-muted-foreground">
                    Password
                  </Label>
                  <button
                    type="button"
                    className="text-xs font-medium text-primary hover:underline"
                    onClick={openForgotDialog}
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    id="password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    className="h-11 pl-10 pr-10 rounded-xl bg-card"
                    placeholder="Enter your password"
                    value={formData.password}
                    onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  />
                  <button
                    type="button"
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-muted-foreground hover:text-foreground"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            {sessionExpired && (
              <div className="flex items-center justify-between gap-2 bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 px-4 py-3 rounded-xl text-xs font-medium">
                <span>Your session has expired. Please sign in again.</span>
                <button
                  type="button"
                  onClick={clearSessionExpired}
                  className="text-xs opacity-70 hover:opacity-100 shrink-0 cursor-pointer"
                  aria-label="Dismiss session expired notice"
                >
                  ✕
                </button>
              </div>
            )}

            {error && (
              <div className="bg-destructive/10 border border-destructive/30 text-destructive px-4 py-3 rounded-xl text-xs font-medium">
                {error}
              </div>
            )}

            <div className="flex items-center justify-between text-xs">
              <label className="inline-flex items-center gap-2 select-none cursor-pointer">
                <input type="checkbox" className="h-4 w-4 rounded border-border accent-primary" />
                <span className="text-muted-foreground">Keep me signed in</span>
              </label>
            </div>

            <Button
              type="submit"
              disabled={loading}
              className="w-full h-11 rounded-full text-sm font-medium gap-2 bg-[#E91E63] hover:bg-[#D81B60] text-white shadow-sm"
            >
              {loading ? (
                <span className="animate-pulse">Signing in...</span>
              ) : (
                <>
                  <span>Sign In</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </Button>

            {SHOW_CONTACT_ADMIN && (
              <p className="text-center text-xs text-muted-foreground pt-1">
                Need an account?{' '}
                <button
                  type="button"
                  className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
                  onClick={() => {
                    if (formData.email && !contactForm.email) {
                      setContactForm((p) => ({ ...p, email: formData.email }));
                    }
                    openContactDialog();
                  }}
                >
                  Contact administrator
                </button>
              </p>
            )}
          </form>
        </div>

        <Dialog open={showForgot} onOpenChange={setShowForgot}>
          <DialogContent className="sm:max-w-[520px] rounded-2xl p-7 sm:p-8 gap-6">
            <DialogHeader className="space-y-4">
              <div className="flex items-start gap-4">
                <div
                  className={`h-12 w-12 rounded-xl flex items-center justify-center shrink-0 ${
                    resetStep === 'success'
                      ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                      : 'bg-[#E91E63]/10 text-[#E91E63]'
                  }`}
                >
                  {resetStep === 'success' ? (
                    <ShieldCheck className="w-6 h-6" />
                  ) : resetStep === 'otp' ? (
                    <Mail className="w-6 h-6" />
                  ) : resetStep === 'password' ? (
                    <Lock className="w-6 h-6" />
                  ) : (
                    <KeyRound className="w-6 h-6" />
                  )}
                </div>
                <div className="min-w-0">
                  <DialogTitle className="text-xl font-semibold tracking-tight">
                    {resetStep === 'email' && 'Reset your password'}
                    {resetStep === 'otp' && 'Check your email'}
                    {resetStep === 'password' && 'Create new password'}
                    {resetStep === 'success' && 'Password updated'}
                  </DialogTitle>
                  <DialogDescription className="text-sm mt-1">
                    {resetStep === 'email' && 'We will send a 6-digit verification code to your school email.'}
                    {resetStep === 'otp' && (
                      <>
                        Enter the 6-digit code sent to{' '}
                        <span className="font-medium text-foreground">{resetEmail}</span>.
                      </>
                    )}
                    {resetStep === 'password' && 'Set a strong password of at least 8 characters.'}
                    {resetStep === 'success' && 'Your password has been updated. You can now sign in.'}
                  </DialogDescription>
                </div>
              </div>

              {resetStep !== 'success' && (
                <div className="grid grid-cols-3 gap-2.5 pt-1" aria-label="Reset progress">
                  {[
                    { id: 'email', label: '1. Email' },
                    { id: 'otp', label: '2. Verify' },
                    { id: 'password', label: '3. Password' },
                  ].map((s, idx) => {
                    const currentIdx = ['email', 'otp', 'password'].indexOf(resetStep);
                    const isDone = idx < currentIdx;
                    const isActive = idx === currentIdx;
                    return (
                      <div key={s.id} className="space-y-1.5">
                        <div
                          className={`h-1.5 rounded-full transition-colors ${
                            isActive
                              ? 'bg-[#E91E63]'
                              : isDone
                              ? 'bg-[#E91E63]/50'
                              : 'bg-muted'
                          }`}
                        />
                        <p
                          className={`text-xs font-medium ${
                            isActive
                              ? 'text-foreground'
                              : isDone
                              ? 'text-muted-foreground'
                              : 'text-muted-foreground/60'
                          }`}
                        >
                          {s.label}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </DialogHeader>

            {resetStep === 'email' && (
              <form onSubmit={handleSendOtp} className="space-y-5">
                <div>
                  <Label htmlFor="reset-email" className="text-xs font-medium text-muted-foreground mb-2 block">
                    School Email Address
                  </Label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <Input
                      id="reset-email"
                      type="email"
                      required
                      autoFocus
                      className="h-12 pl-10 rounded-xl bg-card text-sm"
                      placeholder="Enter your email"
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                    />
                  </div>
                </div>

                {resetError && (
                  <div className="bg-destructive/10 border border-destructive/30 text-destructive px-4 py-3 rounded-xl text-sm font-medium">
                    {resetError}
                  </div>
                )}

                <div className="flex items-center justify-between pt-3 border-t border-border/50">
                  {SHOW_CONTACT_ADMIN ? (
                    <button
                      type="button"
                      className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-4"
                      onClick={() => {
                        setShowForgot(false);
                        setContactForm((p) => ({ ...p, email: resetEmail || p.email, topic: 'Password Reset' }));
                        openContactDialog();
                      }}
                    >
                      Contact administrator
                    </button>
                  ) : (
                    <span />
                  )}
                  <div className="flex gap-2">
                    <Button type="button" variant="ghost" size="sm" className="h-9 rounded-full px-4 text-xs" onClick={() => setShowForgot(false)}>
                      Cancel
                    </Button>
                    <Button type="submit" size="sm" disabled={resetLoading} className="h-9 rounded-full px-4 text-xs gap-1.5 bg-[#E91E63] hover:bg-[#D81B60] text-white">
                      {resetLoading ? (
                        <span className="animate-pulse">Sending...</span>
                      ) : (
                        <>
                          <span>Send Code</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              </form>
            )}

            {resetStep === 'otp' && (
              <form onSubmit={handleVerifyOtp} className="space-y-5">
                {resetInfo && (
                  <div className="bg-muted/50 border border-border/60 text-muted-foreground px-4 py-3 rounded-xl text-sm leading-relaxed">
                    {resetInfo} Codes expire in 10 minutes.
                  </div>
                )}

                <div className="space-y-2.5">
                  <Label className="text-xs font-medium text-muted-foreground block">
                    6-Digit Verification Code
                  </Label>
                  <div className="grid grid-cols-6 gap-2.5 sm:gap-3" onPaste={handleOtpPaste}>
                    {Array.from({ length: 6 }, (_, idx) => (
                      <input
                        key={idx}
                        ref={(el) => {
                          otpInputRefs.current[idx] = el;
                        }}
                        type="text"
                        inputMode="numeric"
                        autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                        maxLength={6}
                        aria-label={`Digit ${idx + 1}`}
                        value={resetOtp[idx] || ''}
                        onChange={(e) => handleOtpDigitChange(idx, e.target.value)}
                        onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                        className="h-14 w-full rounded-xl border border-input bg-card text-center text-xl font-mono font-semibold text-foreground shadow-xs transition-all focus:outline-none focus:border-[#E91E63] focus:ring-2 focus:ring-[#E91E63]/20"
                      />
                    ))}
                  </div>
                </div>

                {resetError && (
                  <div className="bg-destructive/10 border border-destructive/30 text-destructive px-4 py-3 rounded-xl text-sm font-medium">
                    {resetError}
                  </div>
                )}

                <div className="flex items-center justify-between text-xs sm:text-sm">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground"
                    onClick={() => {
                      setResetStep('email');
                      setResetOtp('');
                      setResetError('');
                    }}
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Change email
                  </button>
                  <button
                    type="button"
                    disabled={resendCooldown > 0 || resetLoading}
                    onClick={() => handleSendOtp()}
                    className="font-medium text-[#E91E63] hover:underline disabled:opacity-50 disabled:no-underline"
                  >
                    {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend code'}
                  </button>
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-border/50">
                  <Button type="button" variant="ghost" size="sm" className="h-9 rounded-full px-4 text-xs" onClick={() => setShowForgot(false)}>
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={resetLoading || resetOtp.length !== 6}
                    className="h-9 rounded-full px-4 text-xs gap-1.5 bg-[#E91E63] hover:bg-[#D81B60] text-white"
                  >
                    {resetLoading ? (
                      <span className="animate-pulse">Verifying...</span>
                    ) : (
                      <>
                        <span>Verify Code</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </>
                    )}
                  </Button>
                </div>
              </form>
            )}

            {resetStep === 'password' && (
              <form onSubmit={handleResetPassword} className="space-y-5">
                <div>
                  <Label htmlFor="new-password" className="text-xs font-medium text-muted-foreground mb-2 block">
                    New Password
                  </Label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <Input
                      id="new-password"
                      type={showNewPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoFocus
                      className="h-12 pl-10 pr-10 rounded-xl bg-card text-sm"
                      placeholder="At least 8 characters"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                    />
                    <button
                      type="button"
                      className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-muted-foreground hover:text-foreground"
                      onClick={() => setShowNewPassword((v) => !v)}
                      aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                    >
                      {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <Label htmlFor="confirm-password" className="text-xs font-medium text-muted-foreground mb-2 block">
                    Confirm New Password
                  </Label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <Input
                      id="confirm-password"
                      type={showNewPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      className="h-12 pl-10 rounded-xl bg-card text-sm"
                      placeholder="Re-enter your new password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-2 rounded-xl bg-muted/40 border border-border/50 px-4 py-3 text-xs sm:text-sm">
                  <div className={`flex items-center gap-2 ${newPassword.length >= 8 ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'}`}>
                    <Check className="w-4 h-4 shrink-0" />
                    <span>At least 8 characters</span>
                  </div>
                  <div className={`flex items-center gap-2 ${confirmPassword && newPassword === confirmPassword ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'}`}>
                    <Check className="w-4 h-4 shrink-0" />
                    <span>Passwords match</span>
                  </div>
                </div>

                {resetError && (
                  <div className="bg-destructive/10 border border-destructive/30 text-destructive px-4 py-3 rounded-xl text-sm font-medium">
                    {resetError}
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-3 border-t border-border/50">
                  <Button type="button" variant="ghost" size="sm" className="h-9 rounded-full px-4 text-xs" onClick={() => setShowForgot(false)}>
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={resetLoading || newPassword.length < 8 || newPassword !== confirmPassword}
                    className="h-9 rounded-full px-4 text-xs gap-1.5 bg-[#E91E63] hover:bg-[#D81B60] text-white"
                  >
                    {resetLoading ? (
                      <span className="animate-pulse">Updating...</span>
                    ) : (
                      <span>Update Password</span>
                    )}
                  </Button>
                </div>
              </form>
            )}

            {resetStep === 'success' && (
              <div className="flex justify-end pt-3 border-t border-border/50">
                <Button
                  type="button"
                  size="sm"
                  className="h-9 rounded-full px-5 text-xs bg-[#E91E63] hover:bg-[#D81B60] text-white"
                  onClick={() => setShowForgot(false)}
                >
                  Back to Sign In
                </Button>
              </div>
            )}
          </DialogContent>
        </Dialog>

        {SHOW_CONTACT_ADMIN && (
          <Dialog open={showContact} onOpenChange={(open) => {
          setShowContact(open);
          if (!open) {
            setContactError('');
            setContactSuccess(false);
          }
        }}>
          <DialogContent className="sm:max-w-lg rounded-2xl">
            <DialogHeader>
              <DialogTitle>Contact Administrator</DialogTitle>
              <DialogDescription>Send a support request or reach out to your administrator for account assistance.</DialogDescription>
            </DialogHeader>

            {contactSuccess ? (
              <div className="py-4 text-center space-y-4">
                <div className="h-12 w-12 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                  <Check className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h4 className="text-base font-semibold text-foreground">Message Sent</h4>
                  <p className="text-xs sm:text-sm text-muted-foreground">
                    Your request has been sent to the administrator. They will reply to your email soon.
                  </p>
                </div>
                <Button
                  type="button"
                  className="rounded-full px-6"
                  onClick={() => setShowContact(false)}
                >
                  Done
                </Button>
              </div>
            ) : (
              <form onSubmit={handleSendContact} className="space-y-4">
                {adminEmail && (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-muted/40 px-3.5 py-2.5">
                    <div className="min-w-0">
                      <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                        Administrator Email
                      </div>
                      <a
                        href={`mailto:${adminEmail}`}
                        className="text-sm font-medium text-primary hover:underline break-all"
                      >
                        {adminEmail}
                      </a>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="rounded-full h-8 px-3 text-xs gap-1.5 shrink-0"
                      onClick={() => {
                        navigator.clipboard?.writeText(adminEmail);
                        setCopiedEmail(true);
                        setTimeout(() => setCopiedEmail(false), 2000);
                      }}
                    >
                      {copiedEmail ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedEmail ? 'Copied' : 'Copy'}
                    </Button>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs text-muted-foreground mb-1.5 block">Full Name</Label>
                    <Input
                      type="text"
                      className="rounded-xl"
                      value={contactForm.name}
                      onChange={(e) => {
                        setContactForm((p) => ({ ...p, name: e.target.value }));
                        if (contactError) setContactError('');
                      }}
                      placeholder="Enter your full name"
                    />
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground mb-1.5 block">Student / School ID (Optional)</Label>
                    <Input
                      type="text"
                      className="rounded-xl"
                      value={contactForm.studentId}
                      onChange={(e) => setContactForm((p) => ({ ...p, studentId: e.target.value }))}
                      placeholder="e.g. 221-1003-3"
                    />
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground mb-1.5 block">Your Email</Label>
                    <Input
                      type="email"
                      className="rounded-xl"
                      value={contactForm.email}
                      onChange={(e) => {
                        setContactForm((p) => ({ ...p, email: e.target.value }));
                        if (contactError) setContactError('');
                      }}
                      placeholder="Enter your email address"
                    />
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground mb-1.5 block">Issue Type</Label>
                    <Select
                      value={contactForm.topic}
                      onValueChange={(val) => setContactForm((p) => ({ ...p, topic: val }))}
                    >
                      <SelectTrigger className="rounded-xl bg-background">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Account Access">Account Access</SelectItem>
                        <SelectItem value="Password Reset">Password Reset</SelectItem>
                        <SelectItem value="Missing Account">Missing Account</SelectItem>
                        <SelectItem value="Other">Other</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {contactForm.topic === 'Password Reset' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/20 bg-primary/5 px-3.5 py-2.5 text-xs text-muted-foreground">
                    <span>You can reset your password right away using our email verification flow.</span>
                    <button
                      type="button"
                      onClick={() => {
                        setShowContact(false);
                        openForgotDialog();
                      }}
                      className="font-semibold text-primary hover:underline shrink-0"
                    >
                      Use Forgot Password
                    </button>
                  </div>
                )}

                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">Message</Label>
                  <textarea
                    className="w-full border border-input bg-background text-foreground rounded-xl px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring resize-none"
                    rows="3"
                    value={contactForm.message}
                    onChange={(e) => {
                      setContactForm((p) => ({ ...p, message: e.target.value }));
                      if (contactError) setContactError('');
                    }}
                    placeholder="Briefly describe your issue (e.g. section, year level, or error message)"
                  />
                </div>

                {contactError && (
                  <div className="bg-destructive/10 border border-destructive/30 text-destructive px-3.5 py-2.5 rounded-xl text-xs font-medium">
                    {contactError}
                  </div>
                )}

                <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 pt-1">
                  <div className="flex items-center gap-2">
                    {adminEmail && (
                      <Button variant="outline" size="sm" className="rounded-full px-4 gap-1.5 w-full sm:w-auto" asChild>
                        <a
                          href={`mailto:${adminEmail}?subject=${encodeURIComponent(
                            `[CSMS] ${contactForm.topic}`
                          )}&body=${encodeURIComponent(
                            `Name: ${contactForm.name || 'Not provided'}\nID: ${contactForm.studentId || 'Not provided'}\nFrom: ${contactForm.email || 'Not provided'}\n\n${contactForm.message || 'Please describe your issue.'}`
                          )}`}
                        >
                          <Mail className="w-3.5 h-3.5" />
                          Open Email App
                        </a>
                      </Button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="ghost" type="button" className="rounded-full flex-1 sm:flex-initial" onClick={() => setShowContact(false)}>
                      Close
                    </Button>
                    <Button type="submit" disabled={contactSending} className="rounded-full px-5 gap-1.5 flex-1 sm:flex-initial">
                      <Mail className="w-3.5 h-3.5" />
                      {contactSending ? 'Sending...' : 'Send Message'}
                    </Button>
                  </div>
                </div>
              </form>
            )}
          </DialogContent>
        </Dialog>
        )}
      </main>
    </div>
  );
};

export default Login;
