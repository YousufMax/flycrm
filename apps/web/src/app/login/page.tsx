'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { ImageSlider } from '@/components/ui/image-slider';
import { useCompanySettings } from '@/lib/company-settings';
import { clearPermissionsCache } from '@/lib/permissions';
import { useI18n } from '@/lib/i18n';
import { LocaleCode } from '@fly-foreign/shared';
import { ArrowRight, Eye, EyeOff, Lock, Mail } from 'lucide-react';

export default function LoginPage() {
  const router = useRouter();
  const { settings: company } = useCompanySettings();
  const { locale, toggleLocale } = useI18n();
  const bn = locale === LocaleCode.BN;
  const [identifier, setIdentifier] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [statusMsg, setStatusMsg] = React.useState<string | null>(null);
  const [isError, setIsError] = React.useState(false);

  const images = ['/assets/login-bg.jpg', '/assets/register-bg.jpg'];

  // If visitor already has a valid session cookie, send them straight to their dashboard
  React.useEffect(() => {
    let active = true;
    const apiBase =
      process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';
    fetch(`${apiBase}/rbac/me`, { credentials: 'include' })
      .then((res) => {
        if (active && res.ok) {
          router.replace('/');
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    setIsError(false);
    setIsSubmitting(true);
    try {
      const apiBase =
        process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';
      const res = await fetch(`${apiBase}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ identifier: identifier.trim(), password }),
      });
      const json = await res.json();
      if (!res.ok) {
        setIsError(true);
        const msg = json.message ?? 'Invalid email or password.';
        setStatusMsg(
          bn && /invalid credentials|invalid email or password/i.test(String(msg))
            ? 'ভুল ইমেইল বা পাসওয়ার্ড।'
            : msg,
        );
        return;
      }
      clearPermissionsCache();
      setStatusMsg(
        bn
          ? `স্বাগতম, ${json.user.username}! ড্যাশবোর্ডে নিয়ে যাওয়া হচ্ছে...`
          : `Welcome, ${json.user.username}! Redirecting...`,
      );
      router.replace('/');
    } catch {
      setIsError(true);
      setStatusMsg(
        bn
          ? 'সার্ভারের সাথে সংযোগ করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।'
          : 'Unable to reach server. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-[100dvh] w-full items-center justify-center bg-gradient-to-br from-slate-50 via-white to-pink-50/40 px-4 py-6 sm:px-6 lg:px-8">
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
        className="grid w-full max-w-5xl grid-cols-1 overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_24px_70px_-24px_rgba(15,23,42,0.18)] lg:min-h-[620px] lg:grid-cols-2"
      >
        {/* Left side: Photo Slider (Desktop) */}
        <div className="hidden h-full min-h-[620px] lg:block">
          <ImageSlider images={images} interval={4000} />
        </div>

        {/* Right side: Login Form (Mobile + Tablet + Desktop) */}
        <div className="relative flex w-full flex-col items-center justify-center bg-white px-6 py-9 sm:px-10 sm:py-12 lg:px-12">
          <button
            type="button"
            onClick={toggleLocale}
            className="absolute right-5 top-5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-bold text-slate-700 transition hover:border-[#E2136E] hover:text-[#E2136E]"
          >
            {bn ? 'EN' : 'বাংলা'}
          </button>
          <div className="w-full max-w-sm">
            {/* Big Smart Fly Foreign Logo (Image Only) */}
            <div className="mb-6 flex justify-center">
              <img
                src={company.logoUrl || '/assets/fly-foreign-logo.png'}
                alt={company.companyName}
                className="h-16 w-auto max-w-[260px] object-contain sm:h-20"
              />
            </div>

            <h1 className="mb-7 text-center text-2xl font-extrabold tracking-tight text-slate-900 sm:text-[26px]">
              {bn ? `${company.companyName} লগইন` : `${company.companyName} Login`}
            </h1>

            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="space-y-1.5">
                <label
                  htmlFor="email"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {bn ? 'ইমেইল অথবা ইউজারনেম' : 'Email or Username'}
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="email"
                    type="text"
                    autoComplete="username"
                    placeholder="Enter your email or username"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    required
                    className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-[#E2136E] focus:bg-white focus:ring-4 focus:ring-[#E2136E]/10"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="password"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    {bn ? 'পাসওয়ার্ড' : 'Password'}
                  </label>
                  <Link
                    href="/forgot-password"
                    className="text-xs font-semibold text-[#E2136E] hover:underline"
                  >
                    {bn ? 'পাসওয়ার্ড ভুলে গেছেন?' : 'Forgot Password?'}
                  </Link>
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-10 pr-10 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-[#E2136E] focus:bg-white focus:ring-4 focus:ring-[#E2136E]/10"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                  >
                    {showPassword ? (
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
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#E2136E] px-5 text-sm font-semibold text-white shadow-md shadow-[#E2136E]/25 transition hover:bg-[#c8105f] active:scale-[0.99] disabled:opacity-60"
              >
                <span>
                  {isSubmitting
                    ? bn
                      ? 'লগইন হচ্ছে...'
                      : 'Signing In...'
                    : bn
                      ? 'লগইন করুন'
                      : 'Log In'}
                </span>
                {!isSubmitting && <ArrowRight className="h-4 w-4" />}
              </button>
            </form>

            <p className="mt-7 text-center text-xs text-slate-500 sm:text-sm">
              {bn ? 'অ্যাকাউন্ট নেই?' : "Don't have an account?"}{' '}
              <Link
                href="/onboarding"
                className="font-semibold text-[#E2136E] hover:underline"
              >
                {bn ? 'নতুন কর্মী রেজিস্ট্রেশন' : 'Register New Staff'}
              </Link>
            </p>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
