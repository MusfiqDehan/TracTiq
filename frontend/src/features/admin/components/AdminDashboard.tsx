"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  Globe,
  Link2,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Users,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { AdminStatsTab } from "@/features/admin/components/AdminStatsTab";
import { FeatureFlagsTab } from "@/features/admin/components/FeatureFlagsTab";
import { InvitesTab } from "@/features/admin/components/InvitesTab";
import { PlatformAdminTab } from "@/features/admin/components/PlatformAdminTab";
import { TeamsUsersTab } from "@/features/admin/components/TeamsUsersTab";
import { useAuth } from "@/features/auth/auth-context";
import { apiRequest } from "@/lib/api-client";
import type {
  AdminTeamRead,
  AdminUserRead,
  CompanyFeatureFlagRead,
  CompanyInviteRead,
  CompanyStatsRead,
  ContactStatus,
  ContactSubmissionRead,
  PlatformFeatureFlagRead,
  PlatformStatsRead,
} from "@/lib/types";
import { cn } from "@/lib/utils";

type AdminTabId = "stats" | "features" | "teams" | "invites" | "platform";

export function AdminDashboard() {
  const { user, accessToken, loading, refreshProfile, hasFeature } = useAuth();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const [selectedTab, setSelectedTab] = useState<AdminTabId | null>(null);
  const [busyCompanyFlag, setBusyCompanyFlag] = useState<string | null>(null);
  const [busyPlatformFlag, setBusyPlatformFlag] = useState<string | null>(null);
  const [busyMediaProvider, setBusyMediaProvider] = useState(false);

  const isCompanyAdmin = Boolean(user && (user.role === "admin" || user.is_super_admin));
  const isSuperAdmin = Boolean(user?.is_super_admin);
  const tab: AdminTabId =
    selectedTab ?? (isSuperAdmin && (user?.teams.length ?? 0) === 0 ? "platform" : "stats");

  const statsQuery = useQuery({
    queryKey: ["admin-company-stats", user?.company_id],
    queryFn: async () => (await apiRequest<CompanyStatsRead>("/api/admin/company/stats")).data,
    enabled: Boolean(isCompanyAdmin && accessToken),
  });

  const companyFlagsQuery = useQuery({
    queryKey: ["admin-company-features", user?.company_id],
    queryFn: async () =>
      (await apiRequest<CompanyFeatureFlagRead[]>("/api/admin/company/features")).data,
    enabled: Boolean(isCompanyAdmin && accessToken),
  });

  const teamsQuery = useQuery({
    queryKey: ["admin-company-teams", user?.company_id],
    queryFn: async () => (await apiRequest<AdminTeamRead[]>("/api/admin/company/teams")).data,
    enabled: Boolean(isCompanyAdmin && accessToken),
  });

  const usersQuery = useQuery({
    queryKey: ["admin-company-users", user?.company_id],
    queryFn: async () => (await apiRequest<AdminUserRead[]>("/api/admin/company/users")).data,
    enabled: Boolean(isCompanyAdmin && accessToken),
  });

  const invitesQuery = useQuery({
    queryKey: ["admin-company-invites", user?.company_id],
    queryFn: async () =>
      (await apiRequest<CompanyInviteRead[]>("/api/admin/company/invites")).data,
    enabled: Boolean(isCompanyAdmin && accessToken),
  });

  const platformStatsQuery = useQuery({
    queryKey: ["admin-platform-stats"],
    queryFn: async () => (await apiRequest<PlatformStatsRead>("/api/admin/platform/stats")).data,
    enabled: Boolean(isSuperAdmin && accessToken),
  });

  const platformFlagsQuery = useQuery({
    queryKey: ["admin-platform-features"],
    queryFn: async () =>
      (await apiRequest<PlatformFeatureFlagRead[]>("/api/admin/platform/features")).data,
    enabled: Boolean(isSuperAdmin && accessToken),
  });

  const contactsQuery = useQuery({
    queryKey: ["admin-platform-contacts"],
    queryFn: async () =>
      (await apiRequest<ContactSubmissionRead[]>("/api/admin/platform/contacts")).data,
    enabled: Boolean(isSuperAdmin && accessToken),
  });

  if (loading) {
    return (
      <AppShell>
        <div className="py-12 text-center text-sm text-[var(--text-muted)]">
          Loading Admin Control Plane...
        </div>
      </AppShell>
    );
  }

  if (!user) {
    return (
      <AppShell>
        <Card className="mx-auto max-w-md">
          <CardContent className="space-y-4 p-6 text-center">
            <ShieldAlert className="mx-auto h-8 w-8 text-[var(--status-warning-text)]" />
            <h1 className="type-h2">Administrator sign-in required</h1>
            <p className="text-xs text-[var(--text-secondary)]">
              Please sign in with an Admin account to access the control plane.
            </p>
            <Link href="/login">
              <Button variant="primary">Sign In</Button>
            </Link>
          </CardContent>
        </Card>
      </AppShell>
    );
  }

  if (!isCompanyAdmin) {
    return (
      <AppShell>
        <Card className="mx-auto max-w-md">
          <CardContent className="space-y-4 p-6 text-center">
            <ShieldAlert className="mx-auto h-8 w-8 text-[var(--status-danger-text)]" />
            <h1 className="type-h2">Admin privileges required</h1>
            <p className="text-xs text-[var(--text-secondary)]">
              Your current role is <strong>{user.role.replace("_", " ")}</strong>. Only Company
              Admins and Platform Super-Admins can manage features and statistics.
            </p>
            {user.teams[0] && (
              <Link href={`/teams/${user.teams[0].id}`}>
                <Button variant="secondary">Return to Team Workspace</Button>
              </Link>
            )}
          </CardContent>
        </Card>
      </AppShell>
    );
  }

  const handleToggleCompanyFlag = async (featureKey: string, enabled: boolean) => {
    setBusyCompanyFlag(featureKey);
    try {
      await apiRequest(`/api/admin/company/features/${featureKey}`, {
        method: "PATCH",
        body: { enabled },
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin-company-features"] }),
        queryClient.invalidateQueries({ queryKey: ["admin-company-stats"] }),
        refreshProfile(),
      ]);
      pushToast({
        title: `${featureKey} ${enabled ? "enabled" : "disabled"}`,
        variant: "success",
      });
    } catch (err) {
      pushToast({
        title: "Failed to toggle feature",
        description: err instanceof Error ? err.message : "Error",
        variant: "error",
      });
    } finally {
      setBusyCompanyFlag(null);
    }
  };

  const handleToggleGlobalFlag = async (featureKey: string, enabled: boolean) => {
    setBusyPlatformFlag(featureKey);
    try {
      await apiRequest(`/api/admin/platform/features/${featureKey}`, {
        method: "PATCH",
        body: { enabled },
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin-platform-features"] }),
        queryClient.invalidateQueries({ queryKey: ["admin-company-features"] }),
        queryClient.invalidateQueries({ queryKey: ["admin-platform-stats"] }),
        refreshProfile(),
      ]);
      pushToast({
        title: `Global flag ${featureKey} ${enabled ? "enabled" : "killed"}`,
        variant: "success",
      });
    } catch (err) {
      pushToast({
        title: "Failed to toggle global flag",
        description: err instanceof Error ? err.message : "Error",
        variant: "error",
      });
    } finally {
      setBusyPlatformFlag(null);
    }
  };

  const tabs: Array<{ id: AdminTabId; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }> = [
    { id: "stats", label: "Analytics & Stats", icon: BarChart3 },
    { id: "features", label: "Feature Controls", icon: Sliders },
    { id: "teams", label: "Teams & Members", icon: Users },
    { id: "invites", label: "Invite Links", icon: Link2 },
    ...(isSuperAdmin
      ? [
          {
            id: "platform" as const,
            label: "Platform Super-Admin",
            icon: Globe,
            badge: platformStatsQuery.data?.pending_contacts || undefined,
          },
        ]
      : []),
  ];

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="type-h1 text-[var(--text-primary)]">Admin Control Plane</h1>
              <Badge variant="brand">
                <ShieldCheck className="mr-1 h-3 w-3" />
                {isSuperAdmin ? "Platform Super-Admin" : "Company Admin"}
              </Badge>
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {user.company_name} · Govern EOS modules, LiveKit SFU communications, roles, and live
              metrics.
            </p>
          </div>
          {user.teams[0] && (
            <Link href={`/teams/${user.teams[0].id}`}>
              <Button variant="secondary" size="sm">
                Open {user.teams[0].name} Workspace
              </Button>
            </Link>
          )}
        </div>

        {/* Navigation Tabs */}
        <div
          role="tablist"
          aria-label="Admin sections"
          className="flex flex-wrap gap-1.5 border-b border-[var(--border-subtle)] pb-3"
        >
          {tabs.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`admin-tab-${item.id}`}
                onClick={() => setSelectedTab(item.id)}
                className={cn(
                  "inline-flex items-center gap-2 rounded-[8px] border px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer",
                  active
                    ? "border-[var(--accent-border)] bg-[var(--accent-subtle)] text-[var(--accent-text)]"
                    : "border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
                {item.badge !== undefined && item.badge > 0 && (
                  <Badge variant="warning">{item.badge}</Badge>
                )}
              </button>
            );
          })}
        </div>

        {/* Active Tab Content */}
        {tab === "stats" && statsQuery.data && <AdminStatsTab stats={statsQuery.data} />}

        {tab === "features" && companyFlagsQuery.data && (
          <FeatureFlagsTab
            flags={companyFlagsQuery.data}
            busyKey={busyCompanyFlag}
            onToggle={handleToggleCompanyFlag}
          />
        )}

        {tab === "teams" && teamsQuery.data && usersQuery.data && (
          <TeamsUsersTab
            teams={teamsQuery.data}
            users={usersQuery.data}
            currentUserId={user.id}
            onCreateTeam={async (name) => {
              await apiRequest("/api/admin/company/teams", {
                method: "POST",
                body: { name },
              });
              await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["admin-company-teams"] }),
                queryClient.invalidateQueries({ queryKey: ["admin-company-stats"] }),
                refreshProfile(),
              ]);
              pushToast({ title: `Team "${name}" created`, variant: "success" });
            }}
            onUpdateUser={async (userId, patch) => {
              try {
                await apiRequest(`/api/admin/company/users/${userId}`, {
                  method: "PATCH",
                  body: patch,
                });
                await Promise.all([
                  queryClient.invalidateQueries({ queryKey: ["admin-company-users"] }),
                  queryClient.invalidateQueries({ queryKey: ["admin-company-teams"] }),
                  queryClient.invalidateQueries({ queryKey: ["admin-company-stats"] }),
                ]);
                pushToast({ title: "Member updated", variant: "success" });
              } catch (err) {
                pushToast({
                  title: "Update rejected",
                  description: err instanceof Error ? err.message : "Error",
                  variant: "error",
                });
              }
            }}
          />
        )}

        {tab === "invites" && teamsQuery.data && invitesQuery.data && (
          <InvitesTab
            teams={teamsQuery.data}
            invites={invitesQuery.data}
            invitesFeatureEnabled={hasFeature("team_invites")}
            onCreateInvite={async (payload) => {
              await apiRequest("/api/admin/company/invites", {
                method: "POST",
                body: payload,
              });
              await queryClient.invalidateQueries({ queryKey: ["admin-company-invites"] });
              pushToast({ title: "Invite link created", variant: "success" });
            }}
            onRevokeInvite={async (inviteId) => {
              await apiRequest(`/api/admin/company/invites/${inviteId}`, {
                method: "DELETE",
              });
              await queryClient.invalidateQueries({ queryKey: ["admin-company-invites"] });
              pushToast({ title: "Invite revoked", variant: "success" });
            }}
          />
        )}

        {tab === "platform" &&
          isSuperAdmin &&
          platformStatsQuery.data &&
          platformFlagsQuery.data &&
          contactsQuery.data && (
            <PlatformAdminTab
              stats={platformStatsQuery.data}
              flags={platformFlagsQuery.data}
              contacts={contactsQuery.data}
              busyFlagKey={busyPlatformFlag}
              busyProvider={busyMediaProvider}
              onSelectMediaProvider={async (provider) => {
                setBusyMediaProvider(true);
                try {
                  await apiRequest("/api/admin/platform/media-provider", {
                    method: "PATCH",
                    body: { provider },
                  });
                  await Promise.all([
                    queryClient.invalidateQueries({ queryKey: ["admin-platform-stats"] }),
                    queryClient.invalidateQueries({ queryKey: ["admin-company-stats"] }),
                  ]);
                  pushToast({
                    title: `Media provider switched to ${provider}`,
                    variant: "success",
                  });
                } catch (err) {
                  pushToast({
                    title: "Could not switch media provider",
                    description: err instanceof Error ? err.message : "Error",
                    variant: "error",
                  });
                } finally {
                  setBusyMediaProvider(false);
                }
              }}
              onToggleGlobalFlag={handleToggleGlobalFlag}
              onUpdateContact={async (id, patch: { status?: ContactStatus; admin_notes?: string }) => {
                await apiRequest(`/api/admin/platform/contacts/${id}`, {
                  method: "PATCH",
                  body: patch,
                });
                await Promise.all([
                  queryClient.invalidateQueries({ queryKey: ["admin-platform-contacts"] }),
                  queryClient.invalidateQueries({ queryKey: ["admin-platform-stats"] }),
                ]);
                pushToast({ title: "Inquiry updated", variant: "success" });
              }}
            />
          )}
      </div>
    </AppShell>
  );
}
