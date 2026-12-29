"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ChevronDown,
  Eye,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
  UserCheck,
} from "lucide-react";
import { TracTiqLogo } from "@/components/brand/TracTiqLogo";
import { useTheme } from "@/components/theme/theme-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/auth-context";
import { ApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";

export default function LoginPage() {
  const {
    user,
    seededUsers,
    demoModeEnabled,
    loginWithPassword,
    switchUser,
  } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showDemo, setShowDemo] = useState(false);
  const [switchingId, setSwitchingId] = useState<string | null>(null);

  const navigateAfterAuth = (profile: { teams: Array<{ id: string }>; role: string }) => {
    const firstTeam = profile.teams[0]?.id;
    if (firstTeam) {
      router.push(`/teams/${firstTeam}`);
    } else if (profile.role === "admin") {
      router.push("/admin");
    } else {
      router.push("/");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const profile = await loginWithPassword(email.trim(), password);
      navigateAfterAuth(profile);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Sign in failed. Check your email and password.");
      }
      setSubmitting(false);
    }
  };

  const handleDemoSwitch = async (userId: string) => {
    setSwitchingId(userId);
    setError(null);
    try {
      const profile = await switchUser(userId);
      navigateAfterAuth(profile);
    } catch {
      setError("Demo switch failed.");
      setSwitchingId(null);
    }
  };

  const primaryTeam = user?.teams[0];

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] lg:flex-row">
      {/* Left Brand Editorial Panel */}
      <div className="hidden flex-col justify-between border-r border-[var(--border-default)] bg-[var(--accent-primary)] p-10 text-[#f7f7f5] lg:flex lg:w-[44%]">
        <div className="flex items-center justify-between">
          <Link href="/" className="inline-flex items-center">
            <TracTiqLogo variant="full" size="md" showTag />
          </Link>
        </div>

        <div className="max-w-md space-y-5">
          <span className="inline-block rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold text-[#d8f3dc]">
            EOS Level 10 Operating System
          </span>
          <h1 className="text-3xl font-bold leading-tight tracking-[-0.03em]">
            Welcome back to your team&apos;s weekly operating cadence.
          </h1>
          <p className="text-sm leading-relaxed text-white/80">
            Sign in with your work credentials to review Scorecards, update quarterly Rocks,
            facilitate live 50+ seat Level 10 audio/video rooms, and govern workspace features.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-white/75">
          <ShieldCheck className="h-4 w-4 text-[#74c69d]" />
          <span>Argon2id authentication · Tenant-scoped JWT · Role-enforced SFU rooms</span>
        </div>
      </div>

      {/* Right Auth Column */}
      <div className="flex flex-1 flex-col">
        <header className="flex h-16 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 sm:px-8 lg:border-b-0 lg:bg-transparent">
          <Link href="/" className="inline-flex items-center lg:hidden">
            <TracTiqLogo variant="full" size="sm" showTag />
          </Link>
          <div className="hidden text-xs text-[var(--text-muted)] lg:block">
            <Link href="/" className="hover:text-[var(--text-primary)]">
              ← Back to TracTiq home
            </Link>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/register">
              <Button variant="ghost" size="sm">
                Create Workspace
              </Button>
            </Link>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
            >
              {resolvedTheme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </Button>
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-8 sm:px-6">
          <div className="space-y-1.5">
            <h2 className="type-h1 text-[var(--text-primary)]">Sign in to TracTiq</h2>
            <p className="text-sm text-[var(--text-secondary)]">
              Enter your work email and password to access your workspace.
            </p>
          </div>

          {user && primaryTeam && (
            <div className="flex items-center justify-between gap-3 rounded-[10px] border border-[var(--accent-border)] bg-[var(--accent-subtle)]/55 px-3.5 py-2.5 text-xs">
              <span className="truncate text-[var(--text-secondary)]">
                Signed in as <strong className="text-[var(--text-primary)]">{user.name}</strong>
              </span>
              <Link href={`/teams/${primaryTeam.id}`}>
                <Button size="sm" variant="primary">
                  Continue
                </Button>
              </Link>
            </div>
          )}

          <Card>
            <CardContent className="p-6">
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="login-email"
                    className="block text-xs font-semibold text-[var(--text-secondary)]"
                  >
                    Work Email
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                    <Input
                      id="login-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="alex@acme.example"
                      className="pl-9"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-semibold text-[var(--text-secondary)]"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                    <Input
                      id="login-password"
                      type="password"
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••••••"
                      className="pl-9"
                    />
                  </div>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="rounded-[8px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs font-medium text-[var(--status-danger-text)]"
                  >
                    {error}
                  </div>
                )}

                <Button
                  type="submit"
                  variant="primary"
                  className="w-full"
                  disabled={submitting}
                  data-testid="login-submit-btn"
                >
                  <span>{submitting ? "Signing in..." : "Sign in"}</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>
            </CardContent>
          </Card>

          <p className="text-center text-xs text-[var(--text-secondary)]">
            New to TracTiq?{" "}
            <Link
              href="/register"
              className="font-semibold text-[var(--accent-text)] hover:underline"
            >
              Create a company workspace
            </Link>{" "}
            or{" "}
            <Link
              href="/contact"
              className="font-semibold text-[var(--accent-text)] hover:underline"
            >
              contact sales
            </Link>
            .
          </p>

          {/* Optional Dev/Demo Quick-Access Drawer */}
          {demoModeEnabled && seededUsers.length > 0 && (
            <div className="overflow-hidden rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-elevated)]">
              <button
                type="button"
                onClick={() => setShowDemo((v) => !v)}
                data-testid="toggle-demo-accounts-btn"
                className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]/45 cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <UserCheck className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                  <span>Demo Workspace Quick-Access ({seededUsers.length} accounts)</span>
                </span>
                <ChevronDown
                  className={cn(
                    "h-4 w-4 text-[var(--text-muted)] transition-transform",
                    showDemo && "rotate-180"
                  )}
                />
              </button>

              {showDemo && (
                <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
                  <div className="space-y-2 bg-[var(--accent-subtle)]/45 px-4 py-3 text-[11px]">
                    <div className="font-bold uppercase tracking-[0.04em] text-[var(--accent-text)]">
                      Admin Panel Test Credentials
                    </div>
                    <div className="grid gap-1.5 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEmail("superadmin@tractiq.io");
                          setPassword("SuperAdmin!2026");
                        }}
                        className="rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-elevated)] p-2 text-left hover:border-[var(--accent-primary)] cursor-pointer"
                      >
                        <div className="font-bold text-[var(--text-primary)]">
                          Platform Super-Admin
                        </div>
                        <div className="font-mono text-[10px] text-[var(--text-secondary)]">
                          superadmin@tractiq.io
                        </div>
                        <div className="font-mono text-[10px] text-[var(--text-muted)]">
                          SuperAdmin!2026
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setEmail("tenantadmin@acme.test");
                          setPassword("TenantAdmin!2026");
                        }}
                        className="rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-elevated)] p-2 text-left hover:border-[var(--accent-primary)] cursor-pointer"
                      >
                        <div className="font-bold text-[var(--text-primary)]">
                          Tenant Admin (Acme)
                        </div>
                        <div className="font-mono text-[10px] text-[var(--text-secondary)]">
                          tenantadmin@acme.test
                        </div>
                        <div className="font-mono text-[10px] text-[var(--text-muted)]">
                          TenantAdmin!2026
                        </div>
                      </button>
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)]">
                      Click a card to autofill login, or use other seeded users with password{" "}
                      <code className="font-mono font-semibold text-[var(--text-primary)]">
                        tractiq-demo-2026
                      </code>
                      .
                    </div>
                  </div>
                  {seededUsers.map((su) => (
                    <div
                      key={su.id}
                      className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-[var(--text-primary)]">
                            {su.name}
                          </span>
                          <Badge
                            variant={
                              su.role === "admin"
                                ? "neutral"
                                : su.role === "observer"
                                  ? "warning"
                                  : "brand"
                            }
                          >
                            {su.is_super_admin ? "super admin" : su.role.replace("_", " ")}
                          </Badge>
                        </div>
                        <div className="truncate text-[11px] text-[var(--text-muted)]">
                          {su.email}
                        </div>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={switchingId !== null}
                        onClick={() => handleDemoSwitch(su.id)}
                        data-testid={`enter-as-${su.id}`}
                      >
                        {su.role === "observer" && <Eye className="h-3 w-3" />}
                        <span>{switchingId === su.id ? "..." : "Enter"}</span>
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
