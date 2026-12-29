"use client";

import React, { useState } from "react";
import { Building2, Globe, Inbox, Radio, ShieldAlert, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type {
  ContactStatus,
  ContactSubmissionRead,
  MediaProviderType,
  PlatformFeatureFlagRead,
  PlatformStatsRead,
} from "@/lib/types";
import { cn, formatChicagoTimestamp } from "@/lib/utils";

interface PlatformAdminTabProps {
  stats: PlatformStatsRead;
  flags: PlatformFeatureFlagRead[];
  contacts: ContactSubmissionRead[];
  busyFlagKey: string | null;
  busyProvider?: boolean;
  onSelectMediaProvider: (provider: MediaProviderType) => Promise<void>;
  onToggleGlobalFlag: (featureKey: string, enabled: boolean) => Promise<void>;
  onUpdateContact: (
    id: string,
    patch: { status?: ContactStatus; admin_notes?: string }
  ) => Promise<void>;
}

const PROVIDER_OPTIONS: Array<{
  id: MediaProviderType;
  label: string;
  desc: string;
}> = [
  {
    id: "local_webrtc",
    label: "Local WebRTC (Built-in)",
    desc: "Zero-dependency browser-to-browser WebRTC over FastAPI WS signaling. Best for local dev & small huddles.",
  },
  {
    id: "livekit",
    label: "LiveKit SFU (Self-Hosted / Cloud)",
    desc: "Simulcast + Dynacast SFU for 15–50+ seat L10s and town halls (Docker :7880 or LiveKit Cloud).",
  },
  {
    id: "cloudflare_realtime",
    label: "Cloudflare Realtime",
    desc: "Pluggable Cloudflare Calls / RealtimeKit edge SFU adapter (requires CF credentials).",
  },
];

export function PlatformAdminTab({
  stats,
  flags,
  contacts,
  busyFlagKey,
  busyProvider = false,
  onSelectMediaProvider,
  onToggleGlobalFlag,
  onUpdateContact,
}: PlatformAdminTabProps) {
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [savingContactId, setSavingContactId] = useState<string | null>(null);

  const filteredContacts =
    statusFilter === "all"
      ? contacts
      : contacts.filter((c) => c.status === statusFilter);

  return (
    <div className="space-y-6">
      {/* Platform Global KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>Companies</span>
              <Building2 className="h-4 w-4 text-[var(--accent-text)]" />
            </div>
            <div className="mt-1.5 text-2xl font-bold tabular-nums">{stats.total_companies}</div>
            <div className="text-xs text-[var(--text-muted)]">{stats.total_teams} teams total</div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>Platform Users</span>
              <Users className="h-4 w-4 text-[var(--accent-text)]" />
            </div>
            <div className="mt-1.5 text-2xl font-bold tabular-nums">{stats.active_users}</div>
            <div className="text-xs text-[var(--text-muted)]">
              {stats.total_users} registered accounts
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>Live L10 &amp; SFU Calls</span>
              <Radio className="h-4 w-4 text-[var(--status-on-track-dot)]" />
            </div>
            <div className="mt-1.5 text-2xl font-bold tabular-nums">
              {stats.active_calls} calls
            </div>
            <div className="text-xs text-[var(--text-muted)]">
              {stats.active_meetings} active L10s · {stats.total_chat_messages} chats
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>Contact Inbox</span>
              <Inbox className="h-4 w-4 text-[var(--status-warning-dot)]" />
            </div>
            <div className="mt-1.5 text-2xl font-bold tabular-nums">
              {stats.pending_contacts} pending
            </div>
            <div className="text-xs text-[var(--text-muted)]">
              {stats.total_contacts} total inquiries · Provider: {stats.media_provider}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Pluggable Realtime Media Provider Selector */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Radio className="h-4 w-4 text-[var(--accent-text)]" />
              <span>Active Realtime Media Transport Provider</span>
            </CardTitle>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Switch new audio/video/screen-share sessions live without restarting servers.
            </p>
          </div>
          <Badge variant="brand">{stats.media_provider}</Badge>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          {PROVIDER_OPTIONS.map((opt) => {
            const selected = stats.media_provider === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={busyProvider}
                data-testid={`media-provider-${opt.id}`}
                onClick={() => onSelectMediaProvider(opt.id)}
                className={cn(
                  "rounded-[10px] border p-3.5 text-left transition-colors cursor-pointer disabled:opacity-50",
                  selected
                    ? "border-[var(--accent-primary)] bg-[var(--accent-subtle)]/65"
                    : "border-[var(--border-default)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)]/45"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[var(--text-primary)]">
                    {opt.label}
                  </span>
                  {selected && <Badge variant="on-track">Active</Badge>}
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  {opt.desc}
                </p>
              </button>
            );
          })}
        </CardContent>
      </Card>

      {/* Global Kill-Switches */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-[var(--status-danger-text)]" />
            <span>Global Platform Kill-Switches (All Companies)</span>
          </CardTitle>
          <p className="text-xs text-[var(--text-secondary)]">
            Disabling a global flag overrides every company&apos;s local setting immediately and
            revokes active SFU media rooms if audio/video or screen share is turned off.
          </p>
        </CardHeader>
        <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
          {flags.map((flag) => {
            const isBusy = busyFlagKey === flag.feature_key;
            return (
              <div
                key={flag.feature_key}
                className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-[var(--text-primary)]">
                      {flag.label}
                    </span>
                    <Badge variant={flag.scope === "platform" ? "brand" : "neutral"}>
                      {flag.scope === "platform" ? "Global Only" : "Global Default"}
                    </Badge>
                    <Badge variant={flag.enabled ? "on-track" : "off-track"}>
                      {flag.enabled ? "Enabled Globally" : "Killed Globally"}
                    </Badge>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">{flag.description}</p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={flag.enabled}
                  aria-label={`Global toggle ${flag.label}`}
                  data-testid={`platform-flag-${flag.feature_key}`}
                  disabled={isBusy}
                  onClick={() => onToggleGlobalFlag(flag.feature_key, !flag.enabled)}
                  className={cn(
                    "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-50",
                    flag.enabled
                      ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]"
                      : "border-[var(--status-danger-solid)] bg-[var(--status-danger-solid)]"
                  )}
                >
                  <span
                    className={cn(
                      "inline-block h-4 w-4 rounded-full bg-white transition-transform",
                      flag.enabled ? "translate-x-5.5" : "translate-x-1"
                    )}
                  />
                </button>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* Contact Inquiries Inbox */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="flex items-center gap-2">
            <Inbox className="h-4 w-4 text-[var(--accent-text)]" />
            <span>Inbound Contact &amp; Demo Inquiries ({contacts.length})</span>
          </CardTitle>
          <div className="flex flex-wrap gap-1.5">
            {["all", "new", "in_review", "resolved", "archived"].map((st) => (
              <Button
                key={st}
                type="button"
                size="sm"
                variant={statusFilter === st ? "primary" : "secondary"}
                onClick={() => setStatusFilter(st)}
              >
                {st.replace("_", " ")}
              </Button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
          {filteredContacts.length === 0 ? (
            <p className="p-6 text-center text-xs text-[var(--text-muted)]">
              No contact inquiries in this filter.
            </p>
          ) : (
            filteredContacts.map((c) => {
              const noteVal = draftNotes[c.id] ?? c.admin_notes ?? "";
              return (
                <div
                  key={c.id}
                  data-testid={`contact-row-${c.id}`}
                  className="space-y-3 px-5 py-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[var(--text-primary)]">
                          {c.name}
                        </span>
                        <span className="text-xs text-[var(--text-secondary)]">{c.email}</span>
                        <Badge variant="brand">{c.topic}</Badge>
                        <Badge
                          variant={
                            c.status === "new"
                              ? "warning"
                              : c.status === "resolved"
                                ? "on-track"
                                : "neutral"
                          }
                        >
                          {c.status.replace("_", " ")}
                        </Badge>
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {c.company_name ? `${c.company_name}` : "No company"}
                        {c.team_size ? ` · Team size: ${c.team_size}` : ""}
                        {" · "}
                        {formatChicagoTimestamp(c.created_at)}
                      </div>
                    </div>

                    <select
                      aria-label={`Status for ${c.name}`}
                      value={c.status}
                      disabled={savingContactId === c.id}
                      onChange={async (e) => {
                        setSavingContactId(c.id);
                        try {
                          await onUpdateContact(c.id, {
                            status: e.target.value as ContactStatus,
                          });
                        } finally {
                          setSavingContactId(null);
                        }
                      }}
                      className="h-8 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-elevated)] px-2 text-xs"
                    >
                      <option value="new">New</option>
                      <option value="in_review">In Review</option>
                      <option value="resolved">Resolved</option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>

                  <p className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs leading-relaxed text-[var(--text-primary)]">
                    {c.message}
                  </p>

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={noteVal}
                      onChange={(e) =>
                        setDraftNotes((prev) => ({ ...prev, [c.id]: e.target.value }))
                      }
                      placeholder="Add internal triage notes..."
                      className="h-8 flex-1 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)]"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={savingContactId === c.id}
                      onClick={async () => {
                        setSavingContactId(c.id);
                        try {
                          await onUpdateContact(c.id, { admin_notes: noteVal });
                        } finally {
                          setSavingContactId(null);
                        }
                      }}
                    >
                      Save Note
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {/* Multi-Tenant Company Directory */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-[var(--accent-text)]" />
            <span>Tenant Directory ({stats.companies.length} Companies)</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
                <th className="px-4 py-2.5 font-semibold">Company</th>
                <th className="px-3 py-2.5 font-semibold">Timezone</th>
                <th className="px-3 py-2.5 font-semibold">Users</th>
                <th className="px-3 py-2.5 font-semibold">Teams</th>
                <th className="px-3 py-2.5 font-semibold">Meetings</th>
                <th className="px-3 py-2.5 font-semibold">Chats / Live Calls</th>
                <th className="px-3 py-2.5 font-semibold">Disabled Flags</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {stats.companies.map((co) => (
                <tr key={co.id} className="hover:bg-[var(--bg-hover)]/30">
                  <td className="px-4 py-3 font-semibold text-[var(--text-primary)]">
                    {co.name}
                    <span className="ml-1.5 font-mono text-[10px] text-[var(--text-muted)]">
                      {co.id}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-[var(--text-secondary)]">{co.timezone}</td>
                  <td className="px-3 py-3 tabular-nums">{co.users_count}</td>
                  <td className="px-3 py-3 tabular-nums">{co.teams_count}</td>
                  <td className="px-3 py-3 tabular-nums">{co.meetings_count}</td>
                  <td className="px-3 py-3 tabular-nums">
                    {co.chat_messages} msgs · {co.active_calls} live
                  </td>
                  <td className="px-3 py-3 tabular-nums">{co.disabled_features_count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
