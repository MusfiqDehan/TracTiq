"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Globe,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
  Ticket,
  User,
} from "lucide-react";
import { TracTiqLogo } from "@/components/brand/TracTiqLogo";
import { useTheme } from "@/components/theme/theme-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/auth-context";
import { ApiError, apiRequest } from "@/lib/api-client";
import type { InvitePreviewRead } from "@/lib/types";

const TIMEZONES = [
  "America/Chicago",
  "America/New_York",
  "America/Los_Angeles",
  "America/Denver",
  "Europe/London",
  "Europe/Berlin",
  "Asia/Dhaka",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
  "UTC",
];

function RegisterFormContent() {
  const { registerCompany, registerWithInvite, authConfig } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();
  const router = useRouter();
  const searchParams = useSearchParams();
  const inviteCode = searchParams.get("invite")?.trim() || "";

  const [inviteInfo, setInviteInfo] = useState<InvitePreviewRead | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [resolvedInviteCode, setResolvedInviteCode] = useState<string>("");

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [initialTeamName, setInitialTeamName] = useState("Leadership");
  const [timezone, setTimezone] = useState("America/Chicago");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const inviteLoading = Boolean(inviteCode) && resolvedInviteCode !== inviteCode;
  const activeInviteInfo = inviteCode && resolvedInviteCode === inviteCode ? inviteInfo : null;
  const activeInviteError = inviteCode && resolvedInviteCode === inviteCode ? inviteError : null;

  useEffect(() => {
    if (!inviteCode) return;
    let active = true;
    apiRequest<InvitePreviewRead>(`/api/auth/invites/${encodeURIComponent(inviteCode)}`, {
      skipAuth: true,
    })
      .then((res) => {
        if (!active) return;
        setInviteInfo(res.data);
        setInviteError(null);
        setResolvedInviteCode(inviteCode);
        if (res.data.email_hint) {
          setEmail(res.data.email_hint);
        }
      })
      .catch((err) => {
        if (!active) return;
        setInviteInfo(null);
        setInviteError(err instanceof ApiError ? err.message : "Invite link is invalid.");
        setResolvedInviteCode(inviteCode);
      });

    return () => {
      active = false;
    };
  }, [inviteCode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const profile = inviteCode
        ? await registerWithInvite({
            code: inviteCode,
            name: name.trim(),
            email: email.trim(),
            password,
          })
        : await registerCompany({
            name: name.trim(),
            email: email.trim(),
            password,
            company_name: companyName.trim(),
            timezone,
            initial_team_name: initialTeamName.trim() || "Leadership",
          });

      const firstTeam = profile.teams[0]?.id;
      router.push(firstTeam ? `/teams/${firstTeam}` : "/admin");
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Registration failed. Please check your details and try again.");
      }
      setSubmitting(false);
    }
  };

  const selfRegDisabled =
    !inviteCode && authConfig !== null && !authConfig.self_registration_enabled;

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] lg:flex-row">
      {/* Left Brand Editorial Panel */}
      <div className="hidden flex-col justify-between border-r border-[var(--border-default)] bg-[var(--accent-primary)] p-10 text-[#f7f7f5] lg:flex lg:w-[44%]">
        <Link href="/" className="inline-flex items-center">
          <TracTiqLogo variant="full" size="md" showTag />
        </Link>

        <div className="max-w-md space-y-5">
          <span className="inline-block rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold text-[#d8f3dc]">
            {inviteCode ? "Workspace Invitation" : "Multi-Tenant SaaS Onboarding"}
          </span>
          <h1 className="text-3xl font-bold leading-tight tracking-[-0.03em]">
            {inviteCode
              ? "Join your team on TracTiq in seconds."
              : "Spin up a dedicated EOS workspace for your entire organization."}
          </h1>
          <ul className="space-y-2.5 text-sm text-white/85">
            {[
              "Instant Company Admin panel with live feature toggles & KPIs",
              "Pre-configured Leadership team ready for your first L10 Meeting",
              "Built-in 50+ participant LiveKit audio, video & screen sharing",
              "Shareable team invite links with role-based permissions",
            ].map((item) => (
              <li key={item} className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#74c69d]" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex items-center gap-2 text-xs text-white/75">
          <ShieldCheck className="h-4 w-4 text-[#74c69d]" />
          <span>Strict company tenant isolation · Zero shared team visibility</span>
        </div>
      </div>

      {/* Right Form Column */}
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
            <Link href="/login">
              <Button variant="ghost" size="sm">
                Sign in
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

        <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-5 px-4 py-8 sm:px-6">
          <div className="space-y-1.5">
            <h2 className="type-h1 text-[var(--text-primary)]">
              {inviteCode ? "Accept workspace invite" : "Create your company workspace"}
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              {inviteCode
                ? "Create your credentials to join your organization."
                : "You'll be set up as the Company Admin with full control over teams and features."}
            </p>
          </div>

          {inviteCode && (
            <div className="rounded-[12px] border border-[var(--accent-border)] bg-[var(--accent-subtle)]/55 p-4 text-xs">
              {inviteLoading ? (
                <p className="text-[var(--text-secondary)]">Validating invite link...</p>
              ) : activeInviteError ? (
                <p className="font-semibold text-[var(--status-danger-text)]">
                  {activeInviteError}
                </p>
              ) : activeInviteInfo ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-bold text-[var(--text-primary)]">
                      <Ticket className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                      {activeInviteInfo.company_name}
                    </span>
                    <Badge variant={activeInviteInfo.valid ? "on-track" : "off-track"}>
                      {activeInviteInfo.valid
                        ? activeInviteInfo.role.replace("_", " ")
                        : "Unavailable"}
                    </Badge>
                  </div>
                  {activeInviteInfo.team_name && (
                    <p className="text-[var(--text-secondary)]">
                      Team assignment: <strong>{activeInviteInfo.team_name}</strong>
                    </p>
                  )}
                  {!activeInviteInfo.valid && activeInviteInfo.reason && (
                    <p className="font-semibold text-[var(--status-danger-text)]">
                      {activeInviteInfo.reason}
                    </p>
                  )}
                </div>
              ) : null}
            </div>
          )}

          {selfRegDisabled ? (
            <Card>
              <CardContent className="space-y-3 p-6 text-sm">
                <p className="font-semibold text-[var(--text-primary)]">
                  Public workspace registration is currently paused.
                </p>
                <p className="text-xs text-[var(--text-secondary)]">
                  The platform administrator has restricted new company signups. If you have a team
                  invite link, open it directly, or reach out to our team.
                </p>
                <Link href="/contact">
                  <Button variant="primary" size="sm">
                    Contact Us for Access
                  </Button>
                </Link>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="p-6">
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="reg-name"
                      className="block text-xs font-semibold text-[var(--text-secondary)]"
                    >
                      Full Name
                    </label>
                    <div className="relative">
                      <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                      <Input
                        id="reg-name"
                        required
                        minLength={2}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Maya Patel"
                        className="pl-9"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="reg-email"
                      className="block text-xs font-semibold text-[var(--text-secondary)]"
                    >
                      Work Email
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                      <Input
                        id="reg-email"
                        type="email"
                        required
                        disabled={Boolean(activeInviteInfo?.email_hint)}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="maya@northstar.io"
                        className="pl-9"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="reg-password"
                      className="block text-xs font-semibold text-[var(--text-secondary)]"
                    >
                      Password (min 8 characters)
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                      <Input
                        id="reg-password"
                        type="password"
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Create a strong password"
                        className="pl-9"
                      />
                    </div>
                  </div>

                  {!inviteCode && (
                    <>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <label
                            htmlFor="reg-company"
                            className="block text-xs font-semibold text-[var(--text-secondary)]"
                          >
                            Company Name
                          </label>
                          <div className="relative">
                            <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                            <Input
                              id="reg-company"
                              required
                              minLength={2}
                              value={companyName}
                              onChange={(e) => setCompanyName(e.target.value)}
                              placeholder="Northstar Ops"
                              className="pl-9"
                            />
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <label
                            htmlFor="reg-team"
                            className="block text-xs font-semibold text-[var(--text-secondary)]"
                          >
                            First Team Name
                          </label>
                          <Input
                            id="reg-team"
                            required
                            minLength={2}
                            value={initialTeamName}
                            onChange={(e) => setInitialTeamName(e.target.value)}
                            placeholder="Leadership"
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="reg-tz"
                          className="block text-xs font-semibold text-[var(--text-secondary)]"
                        >
                          Company Timezone (Scorecard &amp; Rocks clock)
                        </label>
                        <div className="relative">
                          <Globe className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                          <select
                            id="reg-tz"
                            value={timezone}
                            onChange={(e) => setTimezone(e.target.value)}
                            className="h-9 w-full rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-elevated)] pl-9 pr-3 text-sm text-[var(--text-primary)] focus:border-[var(--border-focus)] focus:outline-none"
                          >
                            {TIMEZONES.map((tz) => (
                              <option key={tz} value={tz}>
                                {tz}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </>
                  )}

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
                    disabled={
                      submitting ||
                      (Boolean(inviteCode) && (!activeInviteInfo || !activeInviteInfo.valid))
                    }
                    data-testid="register-submit-btn"
                  >
                    <span>
                      {submitting
                        ? "Creating workspace..."
                        : inviteCode
                          ? "Join Workspace"
                          : "Create Company Workspace"}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          <p className="text-center text-xs text-[var(--text-secondary)]">
            Already have an account?{" "}
            <Link
              href="/login"
              className="font-semibold text-[var(--accent-text)] hover:underline"
            >
              Sign in here
            </Link>
          </p>
        </main>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-[var(--bg-canvas)] text-sm text-[var(--text-muted)]">
          Loading registration...
        </div>
      }
    >
      <RegisterFormContent />
    </Suspense>
  );
}
