'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { ImageSlider } from '@/components/ui/image-slider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export default function LoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [statusMsg, setStatusMsg] = React.useState<string | null>(null);
  const [isError, setIsError] = React.useState(false);

  const images = ['/assets/login-bg.jpg', '/assets/register-bg.jpg'];

  const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: 0.15,
        delayChildren: 0.2,
      },
    },
  };

  const itemVariants = {
    hidden: { y: 20, opacity: 0 },
    visible: {
      y: 0,
      opacity: 1,
      transition: {
        type: 'spring' as const,
        stiffness: 100,
        damping: 12,
      },
    },
  };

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
        setStatusMsg(json.message ?? 'Authentication failed');
        return;
      }
      setStatusMsg(`Welcome, ${json.user.username}! Redirecting to dashboard...`);
      setTimeout(() => {
        router.push('/');
      }, 600);
    } catch {
      setIsError(true);
      setStatusMsg('API server is unreachable.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex h-screen min-h-[700px] w-full items-center justify-center bg-white p-4">
      <motion.div
        className="grid h-[700px] w-full max-w-5xl grid-cols-1 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl lg:grid-cols-2"
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.5, ease: 'easeOut' }}
      >
        {/* Left side: Image Slider */}
        <div className="hidden h-full lg:block">
          <ImageSlider images={images} interval={4000} />
        </div>

        {/* Right side: Login Form (White Background + bKash Magenta Accent) */}
        <div className="flex h-full w-full flex-col items-center justify-center bg-white p-8 text-slate-900 md:p-12">
          <motion.div
            className="w-full max-w-sm"
            variants={containerVariants}
            initial="hidden"
            animate="visible"
          >
            <motion.div
              variants={itemVariants}
              className="mb-4 h-1.5 w-14 rounded-full bg-[#E2136E]"
            />
            <motion.h1
              variants={itemVariants}
              className="mb-2 text-3xl font-bold tracking-tight text-slate-900"
            >
              Welcome Back
            </motion.h1>
            <motion.p
              variants={itemVariants}
              className="mb-8 text-sm text-slate-500"
            >
              Enter your credentials to access your account.
            </motion.p>

            <motion.form
              variants={itemVariants}
              onSubmit={handleSubmit}
              className="space-y-6"
            >
              <div className="space-y-2">
                <Label htmlFor="email" className="text-slate-700">
                  Email or Username
                </Label>
                <Input
                  id="email"
                  type="text"
                  placeholder="yousuf91013@gmail.com"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus-visible:ring-[#E2136E]"
                  required
                />
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password" className="text-slate-700">
                    Password
                  </Label>
                  <Link
                    href="#"
                    className="text-sm font-medium text-[#E2136E] hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
                <Input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus-visible:ring-[#E2136E]"
                  required
                />
              </div>
              {statusMsg && (
                <p
                  className={`text-xs ${
                    isError ? 'text-rose-600' : 'text-emerald-600'
                  }`}
                >
                  {statusMsg}
                </p>
              )}
              <Button
                type="submit"
                disabled={isSubmitting}
                className="w-full bg-[#E2136E] font-semibold text-white shadow-lg shadow-[#E2136E]/25 hover:bg-[#c81061] disabled:opacity-60"
              >
                {isSubmitting ? 'Logging in...' : 'Log In'}
              </Button>
            </motion.form>

            <motion.p
              variants={itemVariants}
              className="mt-8 text-center text-sm text-slate-500"
            >
              Don&apos;t have an account?{' '}
              <Link
                href="/onboarding"
                className="font-semibold text-[#E2136E] hover:underline"
              >
                Registration
              </Link>
            </motion.p>
          </motion.div>
        </div>
      </motion.div>
    </div>
  );
}
