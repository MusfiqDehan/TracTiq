"use client";

import React, { useState } from "react";
import { Check, Copy, Link2, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { AdminTeamRead, CompanyInviteRead } from "@/lib/types";
import { formatChicagoTimestamp } from "@/lib/utils";

interface InvitesTabProps {
  teams: AdminTeamRead[];
  invites: CompanyInviteRead[];
  invitesFeatureEnabled: boolean;
  onCreateInvite: (payload: {
    team_id: string | null;
    role: "admin" | "team_member" | "observer";
    email: string | null;
    max_uses: number;
    expires_in_days: number;
  }) => Promise<void>;
  onRevokeInvite: (inviteId: string) => Promise<void>;
}

export function InvitesTab({
  teams,
  invites,
  invitesFeatureEnabled,
  onCreateInvite,
  onRevokeInvite,
}: InvitesTabProps) {
  const [teamId, setTeamId] = useState<string>(teams[0]?.id || "");
  const [role, setRole] = useState<"admin" | "team_member" | "observer">("team_member");
  const [email, setEmail] = useState("");
  const [maxUses, setMaxUses] = useState(10);
  const [expiresDays, setExpiresDays] = useState(7);
  const [creating, setCreating] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await onCreateInvite({
        team_id: teamId || null,
        role,
        email: email.trim() || null,
        max_uses: maxUses,
        expires_in_days: expiresDays,
      });
      setEmail("");
    } finally {
      setCreating(false);
    }
  };

  const copyInviteUrl = async (inv: CompanyInviteRead) => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const url = `${origin}/register?invite=${encodeURIComponent(inv.code)}`;
    await navigator.clipboard.writeText(url);
    setCopiedId(inv.id);
    setTimeout(() => setCopiedId((prev) => (prev === inv.id ? null : prev)), 2000);
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Link2 className="h-4 w-4 text-[var(--accent-text)]" />
            <span>Generate Team Invite Link</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {!invitesFeatureEnabled ? (
            <p className="text-xs text-[var(--status-warning-text)]">
              Team Invite Links are currently disabled under Feature Controls. Re-enable{" "}
              <code>team_invites</code> to issue new links.
            </p>
          ) : (
            <form onSubmit={handleCreate} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[var(--text-muted)]">
                  Target Team
                </label>
                <select
                  value={teamId}
                  onChange={(e) => setTeamId(e.target.value)}
                  className="h-9 w-full rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-elevated)] px-2.5 text-xs"
                >
                  <option value="">Default first team</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[var(--text-muted)]">
                  Assigned Role
                </label>
                <select
                  value={role}
                  onChange={(e) =>
                    setRole(e.target.value as "admin" | "team_member" | "observer")
                  }
                  className="h-9 w-full rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-elevated)] px-2.5 text-xs"
                >
                  <option value="team_member">Team Member</option>
                  <option value="observer">Observer (Read-only)</option>
                  <option value="admin">Company Admin</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[var(--text-muted)]">
                  Restrict Email (Optional)
                </label>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="any@company.com"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-[var(--text-muted)]">
                    Max Uses
                  </label>
                  <Input
                    type="number"
                    min={1}
                    max={500}
                    value={maxUses}
                    onChange={(e) => setMaxUses(Number(e.target.value) || 1)}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-[var(--text-muted)]">
                    Days Valid
                  </label>
                  <Input
                    type="number"
                    min={1}
                    max={90}
                    value={expiresDays}
                    onChange={(e) => setExpiresDays(Number(e.target.value) || 7)}
                  />
                </div>
              </div>

              <div className="flex items-end">
                <Button type="submit" variant="primary" className="w-full" disabled={creating}>
                  <Plus className="h-3.5 w-3.5" />
                  <span>{creating ? "Creating..." : "Create Invite"}</span>
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Active &amp; Historical Invites ({invites.length})</CardTitle>
        </CardHeader>
        <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
          {invites.length === 0 ? (
            <p className="p-6 text-center text-xs text-[var(--text-muted)]">
              No invite links created yet.
            </p>
          ) : (
            invites.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono font-semibold text-[var(--text-primary)]">
                      {inv.code}
                    </code>
                    <Badge variant={inv.is_active ? "on-track" : "neutral"}>
                      {inv.is_active ? "Active" : inv.revoked_at ? "Revoked" : "Expired / Used"}
                    </Badge>
                    <Badge variant="brand">{inv.role.replace("_", " ")}</Badge>
                    {inv.team_name && (
                      <span className="text-[var(--text-secondary)]">Team: {inv.team_name}</span>
                    )}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Uses: {inv.use_count} / {inv.max_uses} · Expires:{" "}
                    {formatChicagoTimestamp(inv.expires_at)}
                    {inv.email && ` · Locked to ${inv.email}`}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => copyInviteUrl(inv)}
                  >
                    {copiedId === inv.id ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[var(--status-on-track-text)]" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copy Link</span>
                      </>
                    )}
                  </Button>
                  {inv.is_active && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => onRevokeInvite(inv.id)}
                      title="Revoke invite"
                    >
                      <Trash2 className="h-3.5 w-3.5 text-[var(--status-danger-text)]" />
                    </Button>
                  )}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
