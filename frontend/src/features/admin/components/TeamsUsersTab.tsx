"use client";

import React, { useState } from "react";
import { Plus, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { AdminTeamRead, AdminUserRead } from "@/lib/types";

interface TeamsUsersTabProps {
  teams: AdminTeamRead[];
  users: AdminUserRead[];
  currentUserId: string;
  onCreateTeam: (name: string) => Promise<void>;
  onUpdateUser: (
    userId: string,
    patch: { role?: "admin" | "team_member" | "observer"; is_active?: boolean; team_ids?: string[] }
  ) => Promise<void>;
}

export function TeamsUsersTab({
  teams,
  users,
  currentUserId,
  onCreateTeam,
  onUpdateUser,
}: TeamsUsersTabProps) {
  const [newTeamName, setNewTeamName] = useState("");
  const [creatingTeam, setCreatingTeam] = useState(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const handleAddTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTeamName.trim()) return;
    setCreatingTeam(true);
    try {
      await onCreateTeam(newTeamName.trim());
      setNewTeamName("");
    } finally {
      setCreatingTeam(false);
    }
  };

  const handleToggleMembership = async (u: AdminUserRead, teamId: string) => {
    setBusyUserId(u.id);
    try {
      const next = u.team_ids.includes(teamId)
        ? u.team_ids.filter((id) => id !== teamId)
        : [...u.team_ids, teamId];
      await onUpdateUser(u.id, { team_ids: next });
    } finally {
      setBusyUserId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Teams Management */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[var(--accent-text)]" />
            <span>Company Teams ({teams.length})</span>
          </CardTitle>
          <form onSubmit={handleAddTeam} className="flex items-center gap-2">
            <Input
              value={newTeamName}
              onChange={(e) => setNewTeamName(e.target.value)}
              placeholder="New team name (e.g. Engineering)"
              className="w-56"
            />
            <Button type="submit" size="sm" variant="primary" disabled={creatingTeam}>
              <Plus className="h-3.5 w-3.5" />
              <span>Add Team</span>
            </Button>
          </form>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {teams.map((t) => (
            <div
              key={t.id}
              className="flex items-center justify-between rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3"
            >
              <div>
                <div className="text-sm font-bold text-[var(--text-primary)]">{t.name}</div>
                <div className="text-xs text-[var(--text-muted)]">
                  {t.member_count} assigned {t.member_count === 1 ? "member" : "members"}
                </div>
              </div>
              <Badge variant="neutral">{t.id}</Badge>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Users & Roles */}
      <Card>
        <CardHeader>
          <CardTitle>Members, Roles &amp; Team Assignments ({users.length})</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
                <th className="px-4 py-2.5 font-semibold">User</th>
                <th className="px-3 py-2.5 font-semibold">Role</th>
                <th className="px-3 py-2.5 font-semibold">Teams</th>
                <th className="px-3 py-2.5 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {users.map((u) => {
                const isBusy = busyUserId === u.id;
                return (
                  <tr key={u.id} className="hover:bg-[var(--bg-hover)]/30">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                        <span>{u.name}</span>
                        {u.id === currentUserId && <Badge variant="brand">You</Badge>}
                        {u.is_super_admin && <Badge variant="neutral">Super-Admin</Badge>}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">{u.email}</div>
                    </td>
                    <td className="px-3 py-3">
                      <select
                        aria-label={`Role for ${u.name}`}
                        disabled={isBusy}
                        value={u.role}
                        onChange={async (e) => {
                          setBusyUserId(u.id);
                          try {
                            await onUpdateUser(u.id, {
                              role: e.target.value as "admin" | "team_member" | "observer",
                            });
                          } finally {
                            setBusyUserId(null);
                          }
                        }}
                        className="h-8 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-elevated)] px-2 text-xs text-[var(--text-primary)]"
                      >
                        <option value="admin">Admin</option>
                        <option value="team_member">Team Member</option>
                        <option value="observer">Observer (Read-only)</option>
                      </select>
                    </td>
                    <td className="px-3 py-3">
                      {u.role === "admin" ? (
                        <span className="text-[11px] text-[var(--text-muted)]">
                          All teams (Admin access)
                        </span>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {teams.map((t) => {
                            const member = u.team_ids.includes(t.id);
                            return (
                              <button
                                key={t.id}
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleToggleMembership(u, t.id)}
                                className={
                                  member
                                    ? "rounded-full border border-[var(--accent-border)] bg-[var(--accent-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-text)] cursor-pointer"
                                    : "rounded-full border border-[var(--border-default)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                                }
                              >
                                {member ? "✓ " : "+ "}
                                {t.name}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <Button
                        type="button"
                        size="sm"
                        variant={u.is_active ? "secondary" : "primary"}
                        disabled={isBusy}
                        onClick={async () => {
                          setBusyUserId(u.id);
                          try {
                            await onUpdateUser(u.id, { is_active: !u.is_active });
                          } finally {
                            setBusyUserId(null);
                          }
                        }}
                      >
                        {u.is_active ? "Deactivate" : "Reactivate"}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
