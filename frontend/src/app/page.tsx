"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Flag,
  Layers,
  Lock,
  MessageSquare,
  MonitorUp,
  Radio,
  ShieldCheck,
  Sliders,
  Target,
  Users,
  Video,
} from "lucide-react";
import { PublicFooter } from "@/components/public/PublicFooter";
import { PublicNavbar } from "@/components/public/PublicNavbar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type PreviewTab = "l10" | "scorecard" | "admin";

const EOS_PILLARS = [
  {
    icon: BarChart3,
    title: "13-Week Trailing Scorecards",
    description:
      "Track weekly Measurables with strict goal rules (at least, at most, between), automatic off-track highlights, and one-click Make-an-Issue escalation.",
  },
  {
    icon: Target,
    title: "Quarterly Rocks & Milestones",
    description:
      "Keep 90-day leadership priorities visible with milestone progress bars, past-due date detection, and deterministic company-timezone rollups.",
  },
  {
    icon: Flag,
    title: "IDS Issue Solving",
    description:
      "Rank issues #1–#3, resolve root causes live during Level 10 meetings, record durable resolution notes, and spawn 7-day To-Dos in one click.",
  },
  {
    icon: CheckCircle2,
    title: "7-Day To-Dos & Completion Rate",
    description:
      "Auto-anchored 7-day commitments with clear 90% completion targets, overdue flags, and full ownership accountability across every team.",
  },
  {
    icon: Video,
    title: "50+ Participant Native Audio, Video & Screen Share",
    description:
      "SFU-powered Simulcast & Dynacast rooms built straight into Level 10 meetings and Team Huddles — zero Zoom link switching, crisp 1080p screen sharing.",
  },
  {
    icon: Sliders,
    title: "Two-Tier Admin Control Plane",
    description:
      "Toggle every module live per company or globally, monitor real-time EOS & call telemetry, manage team roles, and issue expiring invite links.",
  },
];

const PRICING_TIERS = [
  {
    name: "Starter",
    price: "$0",
    period: "/ workspace",
    summary: "Everything a founding leadership team needs to run disciplined weekly L10s.",
    ctaLabel: "Create Free Workspace",
    ctaHref: "/register",
    highlighted: false,
    bullets: [
      "Up to 2 teams & 15 active members",
      "13-week Scorecard, Rocks, IDS & To-Dos",
      "Live synchronized Level 10 timer & summaries",
      "Persistent Team & Meeting chat",
      "Native audio, video & screen sharing",
    ],
  },
  {
    name: "Growth",
    price: "$18",
    period: "/ member / mo",
    summary: "Built for scaling EOS organizations with department teams and town halls.",
    ctaLabel: "Start Growth Workspace",
    ctaHref: "/register",
    highlighted: true,
    bullets: [
      "Unlimited teams, Scorecards & quarterly Rocks",
      "50+ participant SFU rooms with Simulcast",
      "Observer listen-only mode + Raise Hand promotion",
      "Company Admin feature flags & analytics dashboard",
      "Role-scoped shareable invite links & audit logs",
    ],
  },
  {
    name: "Enterprise",
    price: "Custom",
    period: "/ annual",
    summary: "Dedicated media routing, custom governance, and self-hosted or cloud SFU.",
    ctaLabel: "Talk to Architecture Team",
    ctaHref: "/contact",
    highlighted: false,
    bullets: [
      "Self-hosted LiveKit, LiveKit Cloud, or Cloudflare Realtime",
      "Platform Super-Admin multi-company control plane",
      "Global feature kill-switches & live stream revocation",
      "Dedicated onboarding & EOS Implementer workspace tools",
      "Priority SLA support & custom security reviews",
    ],
  },
];

const FAQS = [
  {
    q: "How does TracTiq handle large 15–50+ person meetings with screen sharing?",
    a: "TracTiq uses a pluggable SFU (Selective Forwarding Unit) architecture powered by LiveKit with Simulcast and Dynacast. Each presenter uploads a single adaptive stream while off-page participant tiles automatically pause video delivery, keeping 1080p screen sharing sharp even on modest laptops.",
  },
  {
    q: "Can Observers attend Level 10 meetings without disrupting the leadership team?",
    a: "Yes. Observers are strictly read-only on EOS data and join live calls in listen/watch-only mode with Raise Hand and Chat enabled. The L10 Facilitator or Company Admin can promote an Observer to Speaker live without anyone reconnecting.",
  },
  {
    q: "How do Company Admins control which features are active?",
    a: "Every major capability—Scorecard, Rocks, Issues, To-Dos, L10 Meetings, Audio/Video, Screen Share, Team Chat, and Invites—is backed by a two-tier feature flag enforced simultaneously at the FastAPI API, WebSocket/SFU grant layer, and UI.",
  },
  {
    q: "Can we switch media infrastructure later without rewriting our workflows?",
    a: "Yes. Both backend token/moderation calls and the frontend media hook sit behind a provider-agnostic adapter layer supporting Self-Hosted LiveKit, LiveKit Cloud, and future Cloudflare Realtime via environment configuration.",
  },
];

export default function LandingPage() {
  const [previewTab, setPreviewTab] = useState<PreviewTab>("l10");
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <PublicNavbar />

      <main className="flex-1">
        {/* HERO SECTION */}
        <section className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
          <div className="mx-auto grid w-full max-w-6xl items-center gap-10 px-4 py-14 sm:px-6 md:py-20 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-[var(--accent-border)] bg-[var(--accent-subtle)] px-3 py-1 text-xs font-semibold text-[var(--accent-text)]">
                <Radio className="h-3.5 w-3.5" />
                <span>EOS Level 10 OS + Native 50+ Participant SFU Comms</span>
              </div>

              <h1 className="text-4xl font-bold tracking-[-0.035em] text-[var(--text-primary)] sm:text-5xl sm:leading-[1.08]">
                Run disciplined Level 10 meetings where every metric, issue, and voice lives in one room.
              </h1>

              <p className="max-w-xl text-base leading-relaxed text-[var(--text-secondary)]">
                TracTiq unifies your weekly Scorecard, quarterly Rocks, IDS Issues, and 7-day
                To-Dos with native low-latency audio, video, 1080p screen sharing, and persistent
                team chat—governed by a live two-tier Admin Control Plane.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link href="/register">
                  <Button size="lg" variant="primary" data-testid="landing-cta-register">
                    <span>Create Company Workspace</span>
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
                <Link href="/contact">
                  <Button size="lg" variant="secondary" data-testid="landing-cta-contact">
                    Book Architecture Demo
                  </Button>
                </Link>
              </div>

              <div className="grid grid-cols-3 gap-4 border-t border-[var(--border-subtle)] pt-6">
                <div>
                  <div className="text-xl font-bold tabular-nums text-[var(--text-primary)]">
                    90 min
                  </div>
                  <div className="text-xs text-[var(--text-muted)]">
                    Server-synced L10 cadence
                  </div>
                </div>
                <div>
                  <div className="text-xl font-bold tabular-nums text-[var(--text-primary)]">
                    50+ seats
                  </div>
                  <div className="text-xs text-[var(--text-muted)]">
                    Simulcast SFU + Observers
                  </div>
                </div>
                <div>
                  <div className="text-xl font-bold tabular-nums text-[var(--text-primary)]">
                    10 flags
                  </div>
                  <div className="text-xs text-[var(--text-muted)]">
                    Live 2-tier feature controls
                  </div>
                </div>
              </div>
            </div>

            {/* Interactive Executive Product Preview */}
            <div className="lg:col-span-6">
              <div className="overflow-hidden rounded-[14px] border border-[var(--border-default)] bg-[var(--bg-canvas)] shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-[var(--status-on-track-dot)]" />
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      Leadership Team · Live Workspace Preview
                    </span>
                  </div>
                  <div className="flex items-center gap-1 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5">
                    {(
                      [
                        { id: "l10", label: "L10 + Call" },
                        { id: "scorecard", label: "Scorecard" },
                        { id: "admin", label: "Admin" },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setPreviewTab(tab.id)}
                        className={cn(
                          "rounded-[6px] px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer",
                          previewTab === tab.id
                            ? "bg-[var(--bg-elevated)] text-[var(--accent-text)] shadow-xs"
                            : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        )}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-4 sm:p-5">
                  {previewTab === "l10" && (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between rounded-[10px] border border-[var(--accent-border)] bg-[var(--accent-subtle)]/55 px-3.5 py-2.5">
                        <div>
                          <div className="text-xs font-semibold text-[var(--accent-text)]">
                            IDS — Identify, Discuss, Solve
                          </div>
                          <div className="text-xs text-[var(--text-secondary)]">
                            Facilitator: Blake Brooks · 18 Participants (4 Observers)
                          </div>
                        </div>
                        <div className="rounded-[6px] bg-[var(--bg-elevated)] px-2.5 py-1 text-sm font-bold tabular-nums text-[var(--text-primary)]">
                          47:12
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2.5">
                        {[
                          { name: "Blake B.", role: "Facilitator", active: true, badge: "Presenting" },
                          { name: "Alex A.", role: "Admin", active: false, badge: "HD Video" },
                          { name: "Ellis E.", role: "Observer", active: false, badge: "Hand Raised" },
                        ].map((tile) => (
                          <div
                            key={tile.name}
                            className={cn(
                              "flex flex-col justify-between rounded-[10px] border p-3 h-24",
                              tile.active
                                ? "border-[var(--accent-primary)] bg-[var(--bg-elevated)]"
                                : "border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
                            )}
                          >
                            <div className="flex items-center justify-between">
                              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--accent-subtle)] text-xs font-bold text-[var(--accent-text)]">
                                {tile.name.slice(0, 2)}
                              </span>
                              <Badge variant={tile.active ? "on-track" : "neutral"}>
                                {tile.badge}
                              </Badge>
                            </div>
                            <div>
                              <div className="text-xs font-semibold text-[var(--text-primary)]">
                                {tile.name}
                              </div>
                              <div className="text-[11px] text-[var(--text-muted)]">
                                {tile.role}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[var(--text-primary)]">
                            #1 Enterprise onboarding SLA slipped to 11d
                          </span>
                          <Badge variant="brand">In IDS</Badge>
                        </div>
                        <p className="mt-1 text-xs text-[var(--text-muted)]">
                          Linked from Scorecard week of Nov 2 · 2 new 7-day To-Dos assigned
                        </p>
                      </div>
                    </div>
                  )}

                  {previewTab === "scorecard" && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                        <span>13-Week Trailing Matrix · America/Chicago</span>
                        <Badge variant="on-track">84.6% On Track</Badge>
                      </div>
                      <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
                        {[
                          { name: "New deals closed", goal: "≥ 12", val: "14", ok: true },
                          { name: "Weekly qualified pipeline", goal: "≥ $180k", val: "$195k", ok: true },
                          { name: "Avg ticket first response", goal: "≤ 2h", val: "3.4h", ok: false },
                          { name: "Customer NPS pulse", goal: "≥ 65", val: "71", ok: true },
                        ].map((row) => (
                          <div
                            key={row.name}
                            className="flex items-center justify-between px-3.5 py-2.5 text-xs"
                          >
                            <div>
                              <div className="font-semibold text-[var(--text-primary)]">
                                {row.name}
                              </div>
                              <div className="text-[11px] text-[var(--text-muted)]">
                                Goal {row.goal}
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold tabular-nums">{row.val}</span>
                              <Badge variant={row.ok ? "on-track" : "off-track"}>
                                {row.ok ? "On Track" : "Off Track"}
                              </Badge>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {previewTab === "admin" && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-3 gap-2">
                        {[
                          { label: "L10 Avg Rating", val: "9.1 / 10" },
                          { label: "Active Calls", val: "3 live" },
                          { label: "To-Do Rate", val: "92.4%" },
                        ].map((kpi) => (
                          <div
                            key={kpi.label}
                            className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3"
                          >
                            <div className="text-[11px] text-[var(--text-muted)]">{kpi.label}</div>
                            <div className="mt-0.5 text-base font-bold tabular-nums text-[var(--text-primary)]">
                              {kpi.val}
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
                        {[
                          { name: "Realtime Audio & Video", state: "Active · LiveKit SFU", on: true },
                          { name: "1080p Screen Sharing", state: "Active · Company Enabled", on: true },
                          { name: "Team Invite Links", state: "Active · 4 open invites", on: true },
                        ].map((flag) => (
                          <div
                            key={flag.name}
                            className="flex items-center justify-between px-3.5 py-2.5 text-xs"
                          >
                            <div>
                              <div className="font-semibold text-[var(--text-primary)]">
                                {flag.name}
                              </div>
                              <div className="text-[11px] text-[var(--text-muted)]">
                                {flag.state}
                              </div>
                            </div>
                            <Badge variant={flag.on ? "on-track" : "neutral"}>Enabled</Badge>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* EOS BUSINESS PILLARS */}
        <section id="eos-pillars" className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 md:py-20">
          <div className="max-w-2xl space-y-3">
            <span className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--accent-text)]">
              Built for Real EOS Discipline
            </span>
            <h2 className="type-display text-[var(--text-primary)]">
              Every EOS ritual, engineered without spreadsheet drift.
            </h2>
            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
              Replace fragmented sheets, static slide decks, and disconnected video links with one
              authoritative operating rhythm across Leadership, Sales, and Operations.
            </p>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {EOS_PILLARS.map((item) => {
              const Icon = item.icon;
              return (
                <Card key={item.title} className="h-full">
                  <CardContent className="flex h-full flex-col gap-3 p-5">
                    <div className="inline-flex h-10 w-10 items-center justify-center rounded-[10px] border border-[var(--accent-border)] bg-[var(--accent-subtle)] text-[var(--accent-text)]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="text-base font-bold text-[var(--text-primary)]">
                      {item.title}
                    </h3>
                    <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                      {item.description}
                    </p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>

        {/* NATIVE REALTIME COMMS SECTION */}
        <section
          id="realtime-comms"
          className="border-y border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
        >
          <div className="mx-auto grid w-full max-w-6xl items-center gap-10 px-4 py-16 sm:px-6 md:py-20 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-5">
              <span className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--accent-text)]">
                Native Dual-Plane Realtime Engine
              </span>
              <h2 className="type-display text-[var(--text-primary)]">
                Audio, video, screen share, and team chat built into the workspace.
              </h2>
              <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                Engineered for 15–50+ person meetings using a pluggable SFU architecture (LiveKit
                Self-Hosted, LiveKit Cloud, and Cloudflare Realtime ready) alongside persistent
                PostgreSQL-backed chat.
              </p>

              <ul className="space-y-3 pt-1 text-sm text-[var(--text-secondary)]">
                {[
                  {
                    icon: MonitorUp,
                    text: "Adaptive Simulcast & Dynacast keeps 1080p screen shares smooth without straining laptops.",
                  },
                  {
                    icon: Users,
                    text: "Role-mapped media grants: Observers join listen-only, raise hands, and can be promoted live.",
                  },
                  {
                    icon: MessageSquare,
                    text: "Persistent Team Workspace & Meeting Chat with live typing indicators and soft-delete moderation.",
                  },
                  {
                    icon: Clock,
                    text: "Instant Team Huddles directly from your Scorecard or Rocks view without leaving context.",
                  },
                ].map((bullet) => {
                  const Icon = bullet.icon;
                  return (
                    <li key={bullet.text} className="flex items-start gap-2.5">
                      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-text)]" />
                      <span>{bullet.text}</span>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:col-span-7">
              {[
                {
                  badge: "Media Plane",
                  title: "Pluggable SFU Transport",
                  desc: "Run Self-Hosted LiveKit out-of-the-box in Docker, flip to LiveKit Cloud with 3 env vars, or connect Cloudflare Realtime via the adapter interface.",
                  icon: Layers,
                },
                {
                  badge: "Moderation",
                  title: "Facilitator Floor Control",
                  desc: "Server-signed room grants enforce who publishes mic, camera, and screen share. Facilitators can mute individual speakers, Mute All, or promote raised hands.",
                  icon: ShieldCheck,
                },
                {
                  badge: "Control Plane",
                  title: "Persistent Team & L10 Chat",
                  desc: "Dedicated WebSocket + Postgres persistence delivers typing indicators, chronological history, and live hand-raise queues even outside active calls.",
                  icon: MessageSquare,
                },
                {
                  badge: "Live Sync",
                  title: "Instant Feature Enforcement",
                  desc: "Disable Screen Share or Audio/Video in the Admin Panel and active rooms update immediately across every connected tab.",
                  icon: Activity,
                },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <Card key={card.title}>
                    <CardContent className="space-y-2.5 p-5">
                      <div className="flex items-center justify-between">
                        <Badge variant="brand">{card.badge}</Badge>
                        <Icon className="h-4 w-4 text-[var(--text-muted)]" />
                      </div>
                      <h3 className="text-sm font-bold text-[var(--text-primary)]">
                        {card.title}
                      </h3>
                      <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                        {card.desc}
                      </p>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>

        {/* GOVERNANCE & TWO-TIER ADMIN */}
        <section id="governance" className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 md:py-20">
          <div className="grid items-center gap-8 rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-elevated)] p-6 sm:p-10 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              <Badge variant="neutral">Two-Tier Control Plane</Badge>
              <h2 className="type-h1 text-[var(--text-primary)]">
                Complete visibility and feature governance for Company Admins and Platform Operators.
              </h2>
              <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                Every company gets an isolated multi-tenant workspace with real-time EOS health
                analytics, team/role administration, and granular feature toggles—while Platform
                Super-Admins govern global kill-switches, cross-tenant health, and inbound enterprise
                requests.
              </p>
              <div className="grid gap-3 pt-2 sm:grid-cols-2">
                {[
                  "Argon2id password hashing + HS256 JWT rotation",
                  "Strict cross-tenant & cross-team 404 boundary isolation",
                  "Server-side 403 FEATURE_DISABLED enforcement",
                  "Expiring, role-scoped, revocable invite links",
                ].map((line) => (
                  <div
                    key={line}
                    className="flex items-center gap-2 text-xs font-medium text-[var(--text-primary)]"
                  >
                    <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                    <span>{line}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-3 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-5 lg:col-span-5">
              <div className="text-xs font-bold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                Feature Precedence Model
              </div>
              <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 font-mono text-xs text-[var(--text-primary)]">
                effective_enabled = platform_flag &amp;&amp; company_flag
              </div>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                Toggle any module per company inside <code className="font-semibold">/admin</code>.
                If a Platform Super-Admin engages a global kill-switch, it immediately overrides all
                workspaces and notifies connected clients over WebSocket.
              </p>
              <div className="pt-1">
                <Link href="/register">
                  <Button variant="primary" size="sm" className="w-full">
                    <span>Launch Your Admin Panel</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* PRICING */}
        <section
          id="pricing"
          className="border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
        >
          <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 md:py-20">
            <div className="mx-auto max-w-2xl space-y-3 text-center">
              <span className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--accent-text)]">
                Transparent Plans
              </span>
              <h2 className="type-display text-[var(--text-primary)]">
                Start with one leadership team, scale across the entire company.
              </h2>
            </div>

            <div className="mt-10 grid gap-6 lg:grid-cols-3">
              {PRICING_TIERS.map((tier) => (
                <Card
                  key={tier.name}
                  className={cn(
                    "flex h-full flex-col",
                    tier.highlighted && "border-[var(--accent-primary)] ring-1 ring-[var(--accent-primary)]"
                  )}
                >
                  <CardContent className="flex h-full flex-col justify-between gap-6 p-6">
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <h3 className="text-lg font-bold text-[var(--text-primary)]">
                          {tier.name}
                        </h3>
                        {tier.highlighted && <Badge variant="brand">Most Popular</Badge>}
                      </div>
                      <div className="flex items-baseline gap-1">
                        <span className="text-3xl font-bold tabular-nums text-[var(--text-primary)]">
                          {tier.price}
                        </span>
                        <span className="text-xs text-[var(--text-muted)]">{tier.period}</span>
                      </div>
                      <p className="text-sm text-[var(--text-secondary)]">{tier.summary}</p>
                      <ul className="space-y-2.5 border-t border-[var(--border-subtle)] pt-4 text-sm text-[var(--text-secondary)]">
                        {tier.bullets.map((b) => (
                          <li key={b} className="flex items-start gap-2">
                            <Check className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-text)]" />
                            <span>{b}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <Link href={tier.ctaHref}>
                      <Button
                        variant={tier.highlighted ? "primary" : "secondary"}
                        className="w-full"
                      >
                        {tier.ctaLabel}
                      </Button>
                    </Link>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section className="mx-auto w-full max-w-4xl px-4 py-16 sm:px-6 md:py-20">
          <div className="space-y-2 text-center">
            <span className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--accent-text)]">
              Frequently Asked Questions
            </span>
            <h2 className="type-h1 text-[var(--text-primary)]">
              Architecture, security &amp; EOS workflow answers
            </h2>
          </div>

          <div className="mt-8 divide-y divide-[var(--border-subtle)] overflow-hidden rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-elevated)]">
            {FAQS.map((faq, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={faq.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-hover)]/50 cursor-pointer"
                  >
                    <span>{faq.q}</span>
                    <ChevronDown
                      className={cn(
                        "h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform",
                        isOpen && "rotate-180"
                      )}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-4 text-sm leading-relaxed text-[var(--text-secondary)]">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Closing CTA */}
          <div className="mt-12 flex flex-col items-center justify-between gap-4 rounded-[14px] border border-[var(--accent-border)] bg-[var(--accent-subtle)]/55 p-6 text-center sm:flex-row sm:text-left">
            <div className="space-y-1">
              <h3 className="text-lg font-bold text-[var(--text-primary)]">
                Ready for your highest-rated Level 10 Meeting?
              </h3>
              <p className="text-sm text-[var(--text-secondary)]">
                Spin up your company workspace in under 30 seconds or speak with our team.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2.5">
              <Link href="/register">
                <Button variant="primary">Create Workspace</Button>
              </Link>
              <Link href="/contact">
                <Button variant="secondary">Contact Us</Button>
              </Link>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
