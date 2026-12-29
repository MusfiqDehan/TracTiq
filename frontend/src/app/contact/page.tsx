"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Building2,
  CheckCircle2,
  Clock,
  Mail,
  MessageSquare,
  Send,
  ShieldCheck,
} from "lucide-react";
import { PublicFooter } from "@/components/public/PublicFooter";
import { PublicNavbar } from "@/components/public/PublicNavbar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ApiError, apiRequest } from "@/lib/api-client";
import type { ContactSubmitResponse, ContactTopic } from "@/lib/types";
import { cn } from "@/lib/utils";

const TOPICS: Array<{ value: ContactTopic; label: string; desc: string }> = [
  { value: "demo", label: "Product Demo", desc: "Live EOS & L10 walkthrough" },
  { value: "enterprise", label: "Enterprise & SFU", desc: "Self-hosted LiveKit or Cloud" },
  { value: "support", label: "Technical Support", desc: "Workspace or billing help" },
  { value: "partnership", label: "EOS Implementer", desc: "Multi-client partner program" },
  { value: "general", label: "General Inquiry", desc: "Questions & press" },
];

const TEAM_SIZES = ["1-10", "11-25", "26-50", "51-200", "200+"];

export default function ContactPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [teamSize, setTeamSize] = useState("11-25");
  const [topic, setTopic] = useState<ContactTopic>("demo");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState(""); // hidden honeypot
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ContactSubmitResponse | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<ContactSubmitResponse>("/api/contact", {
        method: "POST",
        skipAuth: true,
        body: {
          name: name.trim(),
          email: email.trim(),
          company_name: companyName.trim() || null,
          team_size: teamSize || null,
          topic,
          message: message.trim(),
          website: website || null,
        },
      });
      setReceipt(res.data);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Unable to submit your inquiry right now. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <PublicNavbar />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-12 sm:px-6 md:py-16">
        <div className="max-w-2xl space-y-3">
          <Badge variant="brand">Contact &amp; Solutions Architecture</Badge>
          <h1 className="type-display text-[var(--text-primary)]">
            Talk with the TracTiq team
          </h1>
          <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
            Whether you are rolling out EOS across leadership and department teams, planning a
            50+ seat town hall on LiveKit / Cloudflare Realtime, or evaluating self-hosted
            deployment, we respond to every inquiry within one business day.
          </p>
        </div>

        <div className="mt-10 grid gap-8 lg:grid-cols-12">
          {/* Contact Form */}
          <div className="lg:col-span-8">
            <Card>
              <CardHeader>
                <CardTitle>Send an Inquiry</CardTitle>
              </CardHeader>
              <CardContent>
                {receipt ? (
                  <div
                    data-testid="contact-confirmation"
                    className="space-y-4 rounded-[12px] border border-[var(--status-on-track-border)] bg-[var(--status-on-track-bg)] p-6"
                  >
                    <div className="flex items-start gap-3">
                      <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-[var(--status-on-track-text)]" />
                      <div className="space-y-1">
                        <h2 className="text-base font-bold text-[var(--text-primary)]">
                          Inquiry received — thank you, {name}!
                        </h2>
                        <p className="text-sm text-[var(--text-secondary)]">
                          Your request has been logged directly into our operations queue under
                          reference{" "}
                          <code className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-xs font-semibold">
                            {receipt.id}
                          </code>
                          . We&apos;ll follow up at <strong>{email}</strong>.
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2 pt-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setReceipt(null);
                          setMessage("");
                        }}
                      >
                        Send another message
                      </Button>
                      <Link href="/register">
                        <Button variant="primary" size="sm">
                          Start Free Workspace Now
                        </Button>
                      </Link>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} className="space-y-5">
                    {/* Honeypot field hidden from human users */}
                    <input
                      type="text"
                      name="website"
                      value={website}
                      onChange={(e) => setWebsite(e.target.value)}
                      tabIndex={-1}
                      autoComplete="off"
                      aria-hidden="true"
                      className="hidden"
                    />

                    <div className="space-y-2">
                      <label className="block text-xs font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                        How can we help?
                      </label>
                      <div className="grid gap-2 sm:grid-cols-3">
                        {TOPICS.map((item) => (
                          <button
                            key={item.value}
                            type="button"
                            onClick={() => setTopic(item.value)}
                            className={cn(
                              "rounded-[10px] border p-3 text-left transition-colors cursor-pointer",
                              topic === item.value
                                ? "border-[var(--accent-primary)] bg-[var(--accent-subtle)]/65"
                                : "border-[var(--border-default)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)]/45"
                            )}
                          >
                            <div className="text-xs font-bold text-[var(--text-primary)]">
                              {item.label}
                            </div>
                            <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                              {item.desc}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="contact-name"
                          className="block text-xs font-semibold text-[var(--text-secondary)]"
                        >
                          Full Name *
                        </label>
                        <Input
                          id="contact-name"
                          required
                          minLength={2}
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Jordan Taylor"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="contact-email"
                          className="block text-xs font-semibold text-[var(--text-secondary)]"
                        >
                          Work Email *
                        </label>
                        <Input
                          id="contact-email"
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="jordan@company.com"
                        />
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="contact-company"
                          className="block text-xs font-semibold text-[var(--text-secondary)]"
                        >
                          Company / Organization
                        </label>
                        <Input
                          id="contact-company"
                          value={companyName}
                          onChange={(e) => setCompanyName(e.target.value)}
                          placeholder="Acme Holdings"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="contact-team-size"
                          className="block text-xs font-semibold text-[var(--text-secondary)]"
                        >
                          Estimated Team Size
                        </label>
                        <select
                          id="contact-team-size"
                          value={teamSize}
                          onChange={(e) => setTeamSize(e.target.value)}
                          className="h-9 w-full rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--border-focus)] focus:outline-none"
                        >
                          {TEAM_SIZES.map((sz) => (
                            <option key={sz} value={sz}>
                              {sz} people
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="contact-message"
                        className="block text-xs font-semibold text-[var(--text-secondary)]"
                      >
                        Tell us about your teams &amp; goals *
                      </label>
                      <textarea
                        id="contact-message"
                        required
                        minLength={10}
                        rows={5}
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        placeholder="Share how many teams run weekly L10 meetings, expected call sizes, and any governance requirements..."
                        className="w-full rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-focus)] focus:outline-none"
                      />
                    </div>

                    {error && (
                      <div className="rounded-[8px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--status-danger-text)]">
                        {error}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <span className="text-xs text-[var(--text-muted)]">
                        Stored securely &amp; triaged directly by our engineering &amp; solutions team.
                      </span>
                      <Button
                        type="submit"
                        variant="primary"
                        disabled={submitting}
                        data-testid="contact-submit-btn"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>{submitting ? "Sending..." : "Submit Inquiry"}</span>
                      </Button>
                    </div>
                  </form>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Direct Channels & SLA Sidebar */}
          <div className="space-y-4 lg:col-span-4">
            <Card>
              <CardContent className="space-y-4 p-5">
                <div className="flex items-start gap-3">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-text)]" />
                  <div>
                    <div className="text-sm font-bold text-[var(--text-primary)]">
                      Response SLA
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      Under 4 business hours for Enterprise &amp; Security inquiries; within 1
                      business day for all product demos.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 border-t border-[var(--border-subtle)] pt-4">
                  <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-text)]" />
                  <div>
                    <div className="text-sm font-bold text-[var(--text-primary)]">
                      Direct Architecture Desk
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      solutions@tractiq.io · Chicago, IL (America/Chicago)
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 border-t border-[var(--border-subtle)] pt-4">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-text)]" />
                  <div>
                    <div className="text-sm font-bold text-[var(--text-primary)]">
                      Deployment Flexibility
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      Supports Docker self-hosted LiveKit SFU, LiveKit Cloud, or Cloudflare
                      Realtime with strict company-level data isolation.
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="space-y-3 p-5">
                <div className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                  <Building2 className="h-4 w-4 text-[var(--accent-text)]" />
                  <span>Prefer to try it right now?</span>
                </div>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  Launch a brand-new multi-tenant company workspace in seconds—complete with your
                  own Admin Panel and live Level 10 Meeting room.
                </p>
                <div className="flex flex-col gap-2">
                  <Link href="/register">
                    <Button variant="primary" size="sm" className="w-full">
                      Create Workspace
                    </Button>
                  </Link>
                  <Link href="/login">
                    <Button variant="secondary" size="sm" className="w-full">
                      <MessageSquare className="h-3.5 w-3.5" />
                      <span>Sign in to Existing Account</span>
                    </Button>
                  </Link>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
