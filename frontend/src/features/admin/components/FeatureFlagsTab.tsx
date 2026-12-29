"use client";

import React from "react";
import { ShieldAlert, Sliders } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { CompanyFeatureFlagRead } from "@/lib/types";
import { cn } from "@/lib/utils";

interface FeatureFlagsTabProps {
  flags: CompanyFeatureFlagRead[];
  busyKey: string | null;
  onToggle: (featureKey: string, enabled: boolean) => void;
}

export function FeatureFlagsTab({ flags, busyKey, onToggle }: FeatureFlagsTabProps) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-[var(--accent-text)]" />
            <span>Company Feature Controls</span>
          </CardTitle>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Changes take effect immediately across REST APIs, LiveKit room permissions, and all
            connected browser tabs. Effective status = Platform Flag AND Company Toggle.
          </p>
        </div>
      </CardHeader>
      <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
        {flags.map((flag) => {
          const isBusy = busyKey === flag.feature_key;
          const lockedByPlatform = !flag.global_enabled;
          return (
            <div
              key={flag.feature_key}
              className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-[var(--text-primary)]">
                    {flag.label}
                  </span>
                  <code className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                    {flag.feature_key}
                  </code>
                  {flag.effective_enabled ? (
                    <Badge variant="on-track">Active</Badge>
                  ) : lockedByPlatform ? (
                    <Badge variant="off-track">
                      <ShieldAlert className="mr-1 h-3 w-3" />
                      Disabled Globally
                    </Badge>
                  ) : (
                    <Badge variant="warning">Disabled by Company</Badge>
                  )}
                </div>
                <p className="text-xs text-[var(--text-secondary)]">{flag.description}</p>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={flag.company_enabled}
                aria-label={`Toggle ${flag.label}`}
                data-testid={`company-flag-${flag.feature_key}`}
                disabled={isBusy}
                onClick={() => onToggle(flag.feature_key, !flag.company_enabled)}
                className={cn(
                  "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-50",
                  flag.company_enabled
                    ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]"
                    : "border-[var(--border-strong)] bg-[var(--bg-subtle)]"
                )}
              >
                <span
                  className={cn(
                    "inline-block h-4 w-4 rounded-full bg-white transition-transform",
                    flag.company_enabled ? "translate-x-5.5" : "translate-x-1"
                  )}
                />
              </button>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
