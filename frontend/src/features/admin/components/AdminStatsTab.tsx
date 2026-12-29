"use client";

import React from "react";
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Flag,
  MessageSquare,
  MonitorUp,
  Radio,
  Star,
  Target,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { CompanyStatsRead } from "@/lib/types";
import { formatChicagoTimestamp } from "@/lib/utils";

interface AdminStatsTabProps {
  stats: CompanyStatsRead;
}

export function AdminStatsTab({ stats }: AdminStatsTabProps) {
  const ratingPoints = stats.recent_meeting_ratings;
  const maxRating = 10;

  return (
    <div className="space-y-6">
      {/* Primary KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>Scorecard Attainment</span>
              <BarChart3 className="h-4 w-4 text-[var(--accent-text)]" />
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
              {stats.scorecard_attainment_pct.toFixed(1)}%
            </div>
            <div className="mt-1 text-xs text-[var(--text-muted)]">
              {stats.scores_evaluated} weekly cells evaluated
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>Quarterly Rocks</span>
              <Target className="h-4 w-4 text-[var(--accent-text)]" />
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
              {stats.rocks_on_track + stats.rocks_complete} / {stats.rocks_total}
            </div>
            <div className="mt-1 flex items-center gap-2 text-xs">
              <span className="text-[var(--status-on-track-text)]">
                {stats.rocks_on_track} on track
              </span>
              <span className="text-[var(--text-muted)]">·</span>
              <span className="text-[var(--status-danger-text)]">
                {stats.rocks_off_track} off track
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>To-Do Completion</span>
              <CheckCircle2 className="h-4 w-4 text-[var(--accent-text)]" />
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
              {stats.todo_completion_pct.toFixed(1)}%
            </div>
            <div className="mt-1 text-xs text-[var(--text-muted)]">
              {stats.todos_done} done · {stats.todos_open} open (
              <span className={stats.todos_overdue > 0 ? "text-[var(--status-danger-text)] font-semibold" : ""}>
                {stats.todos_overdue} overdue
              </span>
              )
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>Avg L10 Rating</span>
              <Star className="h-4 w-4 text-[var(--status-warning-dot)]" />
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
              {stats.avg_meeting_rating !== null ? `${stats.avg_meeting_rating} / 10` : "—"}
            </div>
            <div className="mt-1 text-xs text-[var(--text-muted)]">
              {stats.meetings_total} meetings ({stats.meetings_active} live now)
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Realtime Comms & Organization Telemetry Row */}
      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Realtime Comms &amp; SFU Telemetry</CardTitle>
            <Badge variant="brand">
              {stats.media_provider === "local_webrtc"
                ? "Local WebRTC"
                : stats.media_provider === "livekit"
                  ? "LiveKit SFU"
                  : "Cloudflare Realtime"}
            </Badge>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3">
            <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
              <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                <Radio className="h-3.5 w-3.5 text-[var(--status-on-track-dot)]" />
                <span>Live Calls</span>
              </div>
              <div className="mt-1 text-xl font-bold tabular-nums">{stats.active_calls}</div>
              <div className="text-[11px] text-[var(--text-muted)]">
                {stats.total_calls} total sessions
              </div>
            </div>

            <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
              <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                <Users className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                <span>Peak Concurrency</span>
              </div>
              <div className="mt-1 text-xl font-bold tabular-nums">
                {stats.peak_concurrent_participants}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">max simultaneous seats</div>
            </div>

            <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
              <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                <MonitorUp className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                <span>Screen Shares</span>
              </div>
              <div className="mt-1 text-xl font-bold tabular-nums">
                {stats.screen_share_calls}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">sessions with presenting</div>
            </div>

            <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
              <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                <MessageSquare className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                <span>Chat Messages</span>
              </div>
              <div className="mt-1 text-xl font-bold tabular-nums">
                {stats.total_chat_messages}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                {stats.team_chat_messages} team · {stats.meeting_chat_messages} L10
              </div>
            </div>
          </CardContent>
        </Card>

        {/* L10 Ratings Trend SVG Chart */}
        <Card className="lg:col-span-7">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Recent L10 Meeting Rating Trend</CardTitle>
            <div className="flex items-center gap-3 text-xs text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1">
                <Flag className="h-3.5 w-3.5" />
                {stats.issues_solved} solved / {stats.issues_open} open issues
              </span>
            </div>
          </CardHeader>
          <CardContent>
            {ratingPoints.length === 0 ? (
              <div className="flex h-44 items-center justify-center rounded-[10px] border border-dashed border-[var(--border-default)] text-xs text-[var(--text-muted)]">
                Conclude Level 10 meetings with ratings to populate the trend chart.
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex h-40 items-end gap-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 pb-3 pt-6">
                  {ratingPoints.map((pt) => {
                    const pct = Math.max(8, Math.round((pt.avg_rating / maxRating) * 100));
                    return (
                      <div
                        key={pt.meeting_id}
                        className="flex flex-1 flex-col items-center gap-1.5"
                        title={`${pt.team_name}: ${pt.avg_rating}/10 (${formatChicagoTimestamp(pt.ended_at)})`}
                      >
                        <span className="text-[11px] font-bold tabular-nums text-[var(--text-primary)]">
                          {pt.avg_rating.toFixed(1)}
                        </span>
                        <div className="flex h-24 w-full max-w-[44px] items-end rounded-[6px] bg-[var(--bg-subtle)] p-0.5">
                          <div
                            style={{ height: `${pct}%` }}
                            className="w-full rounded-[4px] bg-[var(--accent-primary)] transition-all"
                          />
                        </div>
                        <span className="max-w-[72px] truncate text-[10px] text-[var(--text-muted)]">
                          {pt.team_name}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                  <span>
                    Users: <strong className="text-[var(--text-primary)]">{stats.users_active}</strong> active / {stats.users_total} total ({stats.admins_count} admin, {stats.members_count} members, {stats.observers_count} observers)
                  </span>
                  <span>Timezone: {stats.company_timezone}</span>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Per-Team Health Breakdown */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Team Health Breakdown ({stats.teams_total} Teams)</CardTitle>
          <Activity className="h-4 w-4 text-[var(--accent-text)]" />
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
                <th className="px-4 py-2.5 font-semibold">Team</th>
                <th className="px-3 py-2.5 font-semibold">Members</th>
                <th className="px-3 py-2.5 font-semibold">Measurables</th>
                <th className="px-3 py-2.5 font-semibold">Rocks</th>
                <th className="px-3 py-2.5 font-semibold">Issues</th>
                <th className="px-3 py-2.5 font-semibold">To-Dos</th>
                <th className="px-3 py-2.5 font-semibold">L10 Avg</th>
                <th className="px-3 py-2.5 font-semibold">Chat / Calls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {stats.per_team.map((t) => (
                <tr key={t.team_id} className="hover:bg-[var(--bg-hover)]/35">
                  <td className="px-4 py-3 font-semibold text-[var(--text-primary)]">
                    {t.team_name}
                  </td>
                  <td className="px-3 py-3 tabular-nums">{t.member_count}</td>
                  <td className="px-3 py-3 tabular-nums">{t.measurables_count}</td>
                  <td className="px-3 py-3 tabular-nums">
                    <span className="text-[var(--status-on-track-text)]">{t.rocks_on_track} on</span>
                    {" / "}
                    <span className={t.rocks_off_track > 0 ? "text-[var(--status-danger-text)]" : "text-[var(--text-muted)]"}>
                      {t.rocks_off_track} off
                    </span>
                  </td>
                  <td className="px-3 py-3 tabular-nums">
                    {t.open_issues} open · {t.solved_issues} solved
                  </td>
                  <td className="px-3 py-3 tabular-nums">
                    {t.open_todos} open
                    {t.overdue_todos > 0 && (
                      <span className="ml-1 font-semibold text-[var(--status-danger-text)]">
                        ({t.overdue_todos} overdue)
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-3 tabular-nums">
                    {t.avg_meeting_rating !== null ? `${t.avg_meeting_rating}/10` : "—"}
                  </td>
                  <td className="px-3 py-3 tabular-nums">
                    {t.chat_messages} msgs
                    {t.active_calls > 0 && (
                      <Badge variant="on-track" className="ml-1.5">
                        {t.active_calls} live
                      </Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
