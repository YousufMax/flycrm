'use client';

import * as React from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { ImageSlider } from '@/components/ui/image-slider';
import { useCompanySettings } from '@/lib/company-settings';
import { useI18n } from '@/lib/i18n';
import { LocaleCode } from '@fly-foreign/shared';

type Step = 'email' | 'otp' | 'reset' | 'success';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getPasswordStrength(password: string) {
  const checks = {
    length: password.length >= 8,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    number: /\d/.test(password),
  };
  const score = Object.values(checks).filter(Boolean).length;
  return { checks, score, valid: score === 4 };
}

export default function ForgotPasswordPage() {
  const { settings: company } = useCompanySettings();
  const { locale, toggleLocale } = useI18n();
  const bn = locale === LocaleCode.BN;
  const apiBase =
    process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

  const [step, setStep] = React.useState<Step>('email');
  const [email, setEmail] = React.useState('');
  const [otpDigits, setOtpDigits] = React.useState<string[]>(['', '', '', '', '', '']);
  const [resetToken, setResetToken] = React.useState('');
  const [newPassword, setNewPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [showNewPassword, setShowNewPassword] = React.useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = React.useState(false);

  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [isResending, setIsResending] = React.useState(false);
  const [resendCooldown, setResendCooldown] = React.useState(0);
  const [statusMsg, setStatusMsg] = React.useState<string | null>(null);
  const [isError, setIsError] = React.useState(false);

  const otpRefs = React.useRef<Array<HTMLInputElement | null>>([]);
  const images = ['/assets/login-bg.jpg', '/assets/register-bg.jpg'];

  React.useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  React.useEffect(() => {
    if (step === 'otp') {
      otpRefs.current[0]?.focus();
    }
  }, [step]);

  const setBanner = (msg: string | null, err = false) => {
    setStatusMsg(msg);
    setIsError(err);
  };

  const handleRequestOtp = async (e?: React.FormEvent, isResend = false) => {
    e?.preventDefault();
    const trimmed = email.trim().toLowerCase();
    if (!EMAIL_RE.test(trimmed)) {
      setBanner(
        bn
          ? 'অনুগ্রহ করে একটি সঠিক ইমেইল ঠিকানা লিখুন।'
          : 'Please enter a valid email address.',
        true,
      );
      return;
    }

    setBanner(null);
    if (isResend) {
      setIsResending(true);
    } else {
      setIsSubmitting(true);
    }

    try {
      const res = await fetch(`${apiBase}/auth/forgot-password/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmed }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner(
          json.message ??
            (bn
              ? 'ভেরিফিকেশন কোড পাঠানো যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।'
              : 'Unable to send verification code. Please try again.'),
          true,
        );
        return;
      }
      setEmail(trimmed);
      setOtpDigits(['', '', '', '', '', '']);
      setResendCooldown(Number(json.resendAfterSeconds ?? 60));
      setStep('otp');
      setBanner(
        bn
          ? 'এই ইমেইলে অ্যাকাউন্ট থাকলে ৬-ডিজিটের একটি ভেরিফিকেশন কোড পাঠানো হয়েছে।'
          : (json.message ??
            'If an account with this email exists, a 6-digit verification code has been sent.'),
        false,
      );
    } catch {
      setBanner('Unable to reach server. Please try again.', true);
    } finally {
      setIsSubmitting(false);
      setIsResending(false);
    }
  };

  const handleOtpChange = (index: number, raw: string) => {
    const digitsOnly = raw.replace(/\D/g, '');
    if (!digitsOnly) {
      setOtpDigits((prev) => {
        const next = [...prev];
        next[index] = '';
        return next;
      });
      return;
    }

    if (digitsOnly.length > 1) {
      const next = [...otpDigits];
      for (let i = 0; i < digitsOnly.length && index + i < 6; i++) {
        next[index + i] = digitsOnly[i];
      }
      setOtpDigits(next);
      const focusIdx = Math.min(index + digitsOnly.length, 5);
      otpRefs.current[focusIdx]?.focus();
      return;
    }

    setOtpDigits((prev) => {
      const next = [...prev];
      next[index] = digitsOnly;
      return next;
    });
    if (index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (
    index: number,
    e: React.KeyboardEvent<HTMLInputElement>,
  ) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      otpRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 5) {
      e.preventDefault();
      otpRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    const next = ['', '', '', '', '', ''];
    for (let i = 0; i < pasted.length; i++) {
      next[i] = pasted[i];
    }
    setOtpDigits(next);
    otpRefs.current[Math.min(pasted.length, 5)]?.focus();
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const otp = otpDigits.join('');
    if (!/^\d{6}$/.test(otp)) {
      setBanner('Please enter the complete 6-digit verification code.', true);
      return;
    }

    setBanner(null);
    setIsSubmitting(true);
    try {
      const res = await fetch(`${apiBase}/auth/forgot-password/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, otp }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner(json.message ?? 'Invalid or expired verification code.', true);
        return;
      }
      setResetToken(json.resetToken);
      setBanner(null);
      setStep('reset');
    } catch {
      setBanner('Unable to reach server. Please try again.', true);
    } finally {
      setIsSubmitting(false);
    }
  };

  const strength = getPasswordStrength(newPassword);

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!strength.valid) {
      setBanner(
        'Password must be at least 8 characters and include uppercase, lowercase, and a number.',
        true,
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setBanner('Passwords do not match.', true);
      return;
    }

    setBanner(null);
    setIsSubmitting(true);
    try {
      const res = await fetch(`${apiBase}/auth/forgot-password/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resetToken, newPassword }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner(
          json.message ?? 'Unable to reset password. Please start over.',
          true,
        );
        return;
      }
      setResetToken('');
      setNewPassword('');
      setConfirmPassword('');
      setBanner(null);
      setStep('success');
    } catch {
      setBanner('Unable to reach server. Please try again.', true);
    } finally {
      setIsSubmitting(false);
    }
  };

  const stepIndex =
    step === 'email' ? 1 : step === 'otp' ? 2 : step === 'reset' ? 3 : 4;

  return (
    <div className="flex min-h-[100dvh] w-full items-center justify-center bg-gradient-to-br from-slate-50 via-white to-pink-50/40 px-4 py-6 sm:px-6 lg:px-8">
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
        className="grid w-full max-w-5xl grid-cols-1 overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_24px_70px_-24px_rgba(15,23,42,0.18)] lg:min-h-[620px] lg:grid-cols-2"
      >
        <div className="hidden h-full min-h-[620px] lg:block">
          <ImageSlider images={images} interval={4000} />
        </div>

        <div className="relative flex w-full flex-col items-center justify-center bg-white px-6 py-9 sm:px-10 sm:py-12 lg:px-12">
          <button
            type="button"
            onClick={toggleLocale}
            className="absolute right-5 top-5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-bold text-slate-700 transition hover:border-[#E2136E] hover:text-[#E2136E]"
          >
            {bn ? 'EN' : 'বাংলা'}
          </button>
          <div className="w-full max-w-sm">
            <div className="mb-5 flex justify-center">
              <img
                src={company.logoUrl || '/assets/fly-foreign-logo.png'}
                alt={company.companyName}
                className="h-14 w-auto max-w-[240px] object-contain sm:h-16"
              />
            </div>

            {step !== 'success' && (
              <div className="mb-6 flex items-center justify-center gap-2">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className={`h-1.5 rounded-full transition-all ${
                      n === stepIndex
                        ? 'w-8 bg-[#E2136E]'
                        : n < stepIndex
                          ? 'w-4 bg-emerald-500'
                          : 'w-4 bg-slate-200'
                    }`}
                  />
                ))}
              </div>
            )}

            {step === 'email' && (
              <>
                <div className="mb-6 text-center">
                  <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-pink-50 text-[#E2136E]">
                    <KeyRound className="h-5 w-5" />
                  </div>
                  <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
                    {bn ? 'পাসওয়ার্ড ভুলে গেছেন?' : 'Forgot Password?'}
                  </h1>
                  <p className="mt-1.5 text-xs text-slate-500 sm:text-sm">
                    {bn
                      ? '৬ সংখ্যার ভেরিফিকেশন কোড পেতে আপনার নিবন্ধিত ইমেইল লিখুন।'
                      : 'Enter your registered email address to receive a 6-digit verification code.'}
                  </p>
                </div>

                <form onSubmit={(e) => handleRequestOtp(e, false)} className="space-y-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="reset-email"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      {bn ? 'নিবন্ধিত ইমেইল ঠিকানা' : 'Registered Email Address'}
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="reset-email"
                        type="email"
                        autoComplete="email"
                        placeholder="you@company.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                        className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-[#E2136E] focus:bg-white focus:ring-4 focus:ring-[#E2136E]/10"
                      />
                    </div>
                  </div>

                  {statusMsg && (
                    <div
                      className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                        isError
                          ? 'border-rose-200 bg-rose-50 text-rose-700'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {statusMsg}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#E2136E] px-5 text-sm font-semibold text-white shadow-md shadow-[#E2136E]/25 transition hover:bg-[#c8105f] disabled:opacity-60"
                  >
                    <span>
                      {isSubmitting
                        ? bn
                          ? 'কোড পাঠানো হচ্ছে...'
                          : 'Sending Code...'
                        : bn
                          ? 'ভেরিফিকেশন কোড পাঠান'
                          : 'Send Verification Code'}
                    </span>
                    {!isSubmitting && <ArrowRight className="h-4 w-4" />}
                  </button>
                </form>
              </>
            )}

            {step === 'otp' && (
              <>
                <div className="mb-6 text-center">
                  <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-pink-50 text-[#E2136E]">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
                    {bn ? 'ওটিপি কোড যাচাই করুন' : 'Verify OTP Code'}
                  </h1>
                  <p className="mt-1.5 text-xs text-slate-500 sm:text-sm">
                    {bn ? (
                      <>
                        <span className="font-semibold text-slate-800">{email}</span>-এ পাঠানো ৬ সংখ্যার কোড লিখুন। মেয়াদ ৫ মিনিট।
                      </>
                    ) : (
                      <>
                        Enter the 6-digit code sent to{' '}
                        <span className="font-semibold text-slate-800">{email}</span>.
                        Code expires in 5 minutes.
                      </>
                    )}
                  </p>
                </div>

                <form onSubmit={handleVerifyOtp} className="space-y-5">
                  <div className="flex justify-center gap-2 sm:gap-2.5">
                    {otpDigits.map((digit, i) => (
                      <input
                        key={i}
                        ref={(el) => {
                          otpRefs.current[i] = el;
                        }}
                        type="text"
                        inputMode="numeric"
                        autoComplete={i === 0 ? 'one-time-code' : 'off'}
                        maxLength={1}
                        aria-label={`OTP digit ${i + 1}`}
                        value={digit}
                        onChange={(e) => handleOtpChange(i, e.target.value)}
                        onKeyDown={(e) => handleOtpKeyDown(i, e)}
                        onPaste={handleOtpPaste}
                        className="h-12 w-11 rounded-xl border border-slate-200 bg-slate-50/50 text-center text-lg font-extrabold text-slate-900 outline-none transition focus:border-[#E2136E] focus:bg-white focus:ring-4 focus:ring-[#E2136E]/10 sm:h-13 sm:w-12"
                      />
                    ))}
                  </div>

                  {statusMsg && (
                    <div
                      className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                        isError
                          ? 'border-rose-200 bg-rose-50 text-rose-700'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {statusMsg}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isSubmitting || otpDigits.join('').length !== 6}
                    className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#E2136E] px-5 text-sm font-semibold text-white shadow-md shadow-[#E2136E]/25 transition hover:bg-[#c8105f] disabled:opacity-60"
                  >
                    <span>
                      {isSubmitting
                        ? bn
                          ? 'যাচাই হচ্ছে...'
                          : 'Verifying...'
                        : bn
                          ? 'ওটিপি যাচাই করুন'
                          : 'Verify OTP'}
                    </span>
                    {!isSubmitting && <ArrowRight className="h-4 w-4" />}
                  </button>

                  <div className="flex items-center justify-between text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setBanner(null);
                        setStep('email');
                      }}
                      className="font-semibold text-slate-500 hover:text-slate-800"
                    >
                      {bn ? 'ইমেইল পরিবর্তন' : 'Change Email'}
                    </button>
                    <button
                      type="button"
                      disabled={resendCooldown > 0 || isResending}
                      onClick={() => handleRequestOtp(undefined, true)}
                      className="inline-flex items-center gap-1 font-semibold text-[#E2136E] disabled:cursor-not-allowed disabled:text-slate-400"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      {resendCooldown > 0
                        ? bn
                          ? `${resendCooldown} সে. পর পুনরায়`
                          : `Resend in ${resendCooldown}s`
                        : isResending
                          ? bn
                            ? 'পাঠানো হচ্ছে...'
                            : 'Sending...'
                          : bn
                            ? 'পুনরায় পাঠান'
                            : 'Resend OTP'}
                    </button>
                  </div>
                </form>
              </>
            )}

            {step === 'reset' && (
              <>
                <div className="mb-6 text-center">
                  <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-pink-50 text-[#E2136E]">
                    <Lock className="h-5 w-5" />
                  </div>
                  <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
                    {bn ? 'নতুন পাসওয়ার্ড তৈরি করুন' : 'Create New Password'}
                  </h1>
                  <p className="mt-1.5 text-xs text-slate-500 sm:text-sm">
                    {bn
                      ? 'আপনার অ্যাকাউন্টের জন্য একটি শক্তিশালী পাসওয়ার্ড দিন।'
                      : 'Choose a strong password for your account.'}
                  </p>
                </div>

                <form onSubmit={handleResetPassword} className="space-y-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="new-password"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      New Password
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="new-password"
                        type={showNewPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        placeholder="Enter new password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        required
                        className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-10 pr-10 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-[#E2136E] focus:bg-white focus:ring-4 focus:ring-[#E2136E]/10"
                      />
                      <button
                        type="button"
                        aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                        onClick={() => setShowNewPassword((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      >
                        {showNewPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1 pt-1 text-[11px]">
                      {[
                        { ok: strength.checks.length, label: '8+ characters' },
                        { ok: strength.checks.upper, label: '1 uppercase letter' },
                        { ok: strength.checks.lower, label: '1 lowercase letter' },
                        { ok: strength.checks.number, label: '1 number' },
                      ].map((item) => (
                        <span
                          key={item.label}
                          className={
                            item.ok
                              ? 'font-semibold text-emerald-600'
                              : 'text-slate-400'
                          }
                        >
                          {item.ok ? '✓' : '•'} {item.label}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="confirm-password"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Confirm Password
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="confirm-password"
                        type={showConfirmPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        placeholder="Confirm new password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        required
                        className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-10 pr-10 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-[#E2136E] focus:bg-white focus:ring-4 focus:ring-[#E2136E]/10"
                      />
                      <button
                        type="button"
                        aria-label={
                          showConfirmPassword ? 'Hide password' : 'Show password'
                        }
                        onClick={() => setShowConfirmPassword((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      >
                        {showConfirmPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {statusMsg && (
                    <div
                      className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                        isError
                          ? 'border-rose-200 bg-rose-50 text-rose-700'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {statusMsg}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#E2136E] px-5 text-sm font-semibold text-white shadow-md shadow-[#E2136E]/25 transition hover:bg-[#c8105f] disabled:opacity-60"
                  >
                    <span>{isSubmitting ? 'Updating...' : 'Update Password'}</span>
                    {!isSubmitting && <ArrowRight className="h-4 w-4" />}
                  </button>
                </form>
              </>
            )}

            {step === 'success' && (
              <div className="space-y-5 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                  <CheckCircle2 className="h-8 w-8" />
                </div>
                <div>
                  <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
                    {bn ? 'পাসওয়ার্ড আপডেট হয়েছে' : 'Password Updated'}
                  </h1>
                  <p className="mt-2 text-sm text-slate-600">
                    {bn
                      ? 'আপনার পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে।'
                      : 'Your password has been reset successfully.'}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {bn
                      ? 'নিরাপত্তার জন্য আগের সব সেশন লগ আউট করা হয়েছে।'
                      : 'All previous sessions have been signed out for security.'}
                  </p>
                </div>
                <Link
                  href="/login"
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#E2136E] px-5 text-sm font-semibold text-white shadow-md shadow-[#E2136E]/25 transition hover:bg-[#c8105f]"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>{bn ? 'লগইনে ফিরে যান' : 'Back to Login'}</span>
                </Link>
              </div>
            )}

            {step !== 'success' && (
              <p className="mt-6 text-center text-xs text-slate-500 sm:text-sm">
                <Link
                  href="/login"
                  className="inline-flex items-center gap-1.5 font-semibold text-slate-600 hover:text-[#E2136E]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  {bn ? 'লগইনে ফিরে যান' : 'Back to Login'}
                </Link>
              </p>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
