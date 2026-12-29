"use client";

import React from "react";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { TracTiqLogo } from "@/components/brand/TracTiqLogo";

export function PublicFooter() {
  return (
    <footer className="border-t border-[var(--border-default)] bg-[var(--bg-elevated)] pb-safe">
      <div className="mx-auto grid w-full max-w-6xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-4">
        <div className="space-y-3 md:col-span-2">
          <TracTiqLogo variant="full" size="md" showTag />
          <p className="max-w-md text-sm text-[var(--text-secondary)]">
            The unified EOS Operating System for leadership teams: 13-week Scorecards,
            quarterly Rocks, IDS Issue solving, 7-day To-Dos, and native 50+ participant
            Level 10 audio, video, and screen-sharing rooms.
          </p>
          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)]">
            <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-text)]" />
            Multi-tenant isolation · Role-mapped SFU permissions · Full audit trails
          </p>
        </div>

        <div className="space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-[0.06em] text-[var(--text-muted)]">
            Product
          </h3>
          <ul className="space-y-2 text-sm text-[var(--text-secondary)]">
            <li>
              <Link href="/#eos-pillars" className="hover:text-[var(--text-primary)]">
                Scorecards &amp; Rocks
              </Link>
            </li>
            <li>
              <Link href="/#realtime-comms" className="hover:text-[var(--text-primary)]">
                Native LiveKit L10 Rooms
              </Link>
            </li>
            <li>
              <Link href="/#governance" className="hover:text-[var(--text-primary)]">
                Two-Tier Admin Control
              </Link>
            </li>
            <li>
              <Link href="/#pricing" className="hover:text-[var(--text-primary)]">
                Plans &amp; Deployment
              </Link>
            </li>
          </ul>
        </div>

        <div className="space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-[0.06em] text-[var(--text-muted)]">
            Company
          </h3>
          <ul className="space-y-2 text-sm text-[var(--text-secondary)]">
            <li>
              <Link href="/register" className="hover:text-[var(--text-primary)]">
                Create Workspace
              </Link>
            </li>
            <li>
              <Link href="/login" className="hover:text-[var(--text-primary)]">
                Sign In
              </Link>
            </li>
            <li>
              <Link href="/contact" className="hover:text-[var(--text-primary)]">
                Contact &amp; Book Demo
              </Link>
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-[var(--border-subtle)]">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-[var(--text-muted)] sm:px-6">
          <span>© {new Date().getFullYear()} TracTiq Systems. All rights reserved.</span>
          <span>Built for high-accountability EOS Leadership &amp; Department Teams</span>
        </div>
      </div>
    </footer>
  );
}
