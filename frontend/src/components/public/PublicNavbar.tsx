"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowRight, Menu, Moon, ShieldCheck, Sun, X } from "lucide-react";
import { TracTiqLogo } from "@/components/brand/TracTiqLogo";
import { useTheme } from "@/components/theme/theme-provider";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth-context";

const NAV_ITEMS = [
  { label: "EOS System", href: "/#eos-pillars" },
  { label: "Realtime L10", href: "/#realtime-comms" },
  { label: "Governance", href: "/#governance" },
  { label: "Pricing", href: "/#pricing" },
  { label: "Contact", href: "/contact" },
];

export function PublicNavbar() {
  const { user } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);

  const workspaceHref = user?.teams[0]?.id ? `/teams/${user.teams[0].id}` : "/admin";

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/95 backdrop-blur-xs pt-safe">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          href="/"
          aria-label="TracTiq Home"
          className="inline-flex shrink-0 items-center rounded-[8px] focus-visible:outline-2 focus-visible:outline-[var(--border-focus)]"
        >
          <TracTiqLogo variant="full" size="md" showTag />
        </Link>

        <nav aria-label="Primary" className="hidden items-center gap-6 md:flex">
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="text-sm font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={toggleTheme}
            aria-label="Toggle color theme"
            title={`Switch to ${resolvedTheme === "dark" ? "light" : "dark"} mode`}
          >
            {resolvedTheme === "dark" ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </Button>

          {user ? (
            <div className="hidden items-center gap-2 sm:flex">
              {(user.role === "admin" || user.is_super_admin) && (
                <Link href="/admin">
                  <Button variant="secondary" size="sm">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>Admin</span>
                  </Button>
                </Link>
              )}
              <Link href={workspaceHref}>
                <Button variant="primary" size="sm">
                  <span>Open Workspace</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </div>
          ) : (
            <div className="hidden items-center gap-2 sm:flex">
              <Link href="/login">
                <Button variant="ghost" size="sm">
                  Log in
                </Button>
              </Link>
              <Link href="/register">
                <Button variant="primary" size="sm">
                  <span>Start Workspace</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </div>
          )}

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            className="md:hidden"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </Button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-4 md:hidden">
          <nav className="flex flex-col gap-2">
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="rounded-[8px] px-3 py-2 text-sm font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="mt-4 flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-4">
            {user ? (
              <>
                <Link href={workspaceHref} onClick={() => setMobileOpen(false)}>
                  <Button variant="primary" className="w-full">
                    Open Workspace
                  </Button>
                </Link>
                {(user.role === "admin" || user.is_super_admin) && (
                  <Link href="/admin" onClick={() => setMobileOpen(false)}>
                    <Button variant="secondary" className="w-full">
                      Admin Control Plane
                    </Button>
                  </Link>
                )}
              </>
            ) : (
              <>
                <Link href="/login" onClick={() => setMobileOpen(false)}>
                  <Button variant="secondary" className="w-full">
                    Log in
                  </Button>
                </Link>
                <Link href="/register" onClick={() => setMobileOpen(false)}>
                  <Button variant="primary" className="w-full">
                    Start Workspace
                  </Button>
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
