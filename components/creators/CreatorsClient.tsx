"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { LiveActionLoader } from "@/components/LiveActionLoader";
import { CopyButton } from "@/components/studio/shared";
import { AdaptiveSheet } from "@/components/ui/AdaptiveSheet";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { HorizontalChipTabs } from "@/components/ui/HorizontalChipTabs";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { PageHeader } from "@/components/ui/PageHeader";
import { gmailComposeUrl, mailtoUrl } from "@/lib/creators/links";
import { platformLabel } from "@/lib/creators/url";
import { cn } from "@/lib/cn";
import { usePersistedViewState } from "@/lib/ui/usePersistedViewState";
import { notifyToast } from "@/lib/ui/toast";
import {
  CREATOR_OUTREACH_STATUSES,
  CREATOR_PLATFORMS,
  isCreatorOutreachStatus,
  type CreatorLead,
  type CreatorOutreachStatus,
  type CreatorPlatform,
} from "@/lib/types";
import type { ProgressStage } from "@/lib/ui/useDynamicProgress";

type FilterId = "all" | "email" | "dm" | "pitched" | "partnered";
type RunMode = "discover" | "enrich" | "pitch" | null;

const FILTERS: { id: FilterId; label: string }[] = [
  { id: "all", label: "All" },
  { id: "email", label: "Has Email" },
  { id: "dm", label: "DM Only" },
  { id: "pitched", label: "Pitched" },
  { id: "partnered", label: "Partnered" },
];

const DISCOVER_STAGES: ProgressStage[] = [
  {
    key: "read",
    label: "Reading the niche and platform filters…",
    detail: "Building bounded search queries with no invented handles.",
    expectedSeconds: 3,
  },
  {
    key: "search",
    label: "Searching public creator profiles…",
    detail: "Tavily → Exa → Serper → Firecrawl → DuckDuckGo, plus YouTube if configured.",
    expectedSeconds: 11,
  },
  {
    key: "score",
    label: "Scoring niche fit from real titles and bios…",
    detail: "Fit comes from the page text only. Unknown follower counts stay blank.",
    expectedSeconds: 4,
  },
  {
    key: "save",
    label: "Saving real profiles to your outreach list…",
    detail: "Duplicate profile URLs are merged, not copied.",
    expectedSeconds: 3,
  },
];

function enrichStages(handle: string): ProgressStage[] {
  return [
    {
      key: "fetch",
      label: `Fetching ${handle}'s public page…`,
      detail: "Only public http(s) pages are fetched.",
      expectedSeconds: 4,
    },
    {
      key: "links",
      label: "Reading link-in-bio and website links…",
      detail: "Linktree, Beacons, Stan Store, and the creator's own site.",
      expectedSeconds: 5,
    },
    {
      key: "mx",
      label: "Checking the email domain for an MX record…",
      detail: "A real DNS lookup decides verified vs unverified.",
      expectedSeconds: 3,
    },
    {
      key: "save",
      label: "Saving the verified contact…",
      detail: "If no public email exists, the lead stays DM only.",
      expectedSeconds: 2,
    },
  ];
}

const PITCH_STAGES: ProgressStage[] = [
  {
    key: "match",
    label: "Matching your ebook to this creator…",
    detail: "Using the outline, promise, and your saved voice profile.",
    expectedSeconds: 4,
  },
  {
    key: "write",
    label: "Writing the pitch, follow-up, and DM…",
    detail: "Specific, short, no flattery filler.",
    expectedSeconds: 7,
  },
  {
    key: "clean",
    label: "Removing placeholders and unverified links…",
    detail: "Only links you actually own survive.",
    expectedSeconds: 3,
  },
];

const STATUS_LABEL: Record<CreatorOutreachStatus, string> = {
  found: "Found",
  pitched: "Pitched",
  replied: "Replied",
  partnered: "Partnered",
  passed: "Passed",
};

function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  return fetch(url, {
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers ?? {}),
    },
  }).then(async (res) => {
    const type = res.headers.get("content-type") ?? "";
    const data = type.includes("application/json") ? await res.json() : null;
    if (!res.ok) {
      throw new Error((data as { error?: string } | null)?.error || `Request failed (${res.status}).`);
    }
    return data as T;
  });
}

function contactBadge(lead: CreatorLead) {
  if (lead.contactStatus === "verified_email") {
    return { label: "Verified email · MX ✓", tone: "ok" as const };
  }
  if (lead.contactStatus === "unverified") {
    return { label: "Email found · MX unverified", tone: "warn" as const };
  }
  return { label: "DM only", tone: "muted" as const };
}

export function CreatorsClient({
  initialCreators,
  projects,
  storeMode,
}: {
  initialCreators: CreatorLead[];
  projects: { id: string; title: string }[];
  storeMode: "local" | "supabase";
}) {
  const [creators, setCreators] = useState(initialCreators);
  const [view, setView] = usePersistedViewState("kwyre:creators:view", {
    filter: "all" as FilterId,
    query: "",
  });
  const filter = view.filter;
  const setFilter = (next: FilterId) =>
    setView((previous) => ({ ...previous, filter: next }));
  const [niche, setNiche] = useState("");
  const [platform, setPlatform] = useState<CreatorPlatform | "any">("any");
  const [minFollowers, setMinFollowers] = useState("");
  const [maxFollowers, setMaxFollowers] = useState("");
  const [projectId, setProjectId] = useState("");
  const [mode, setMode] = useState<RunMode>(null);
  const [activeHandle, setActiveHandle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [addUrl, setAddUrl] = useState("");
  const [addNiche, setAddNiche] = useState("");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; handle: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const selected = useMemo(
    () => creators.find((lead) => lead.id === selectedId) ?? null,
    [creators, selectedId],
  );

  const counts = useMemo(
    () => ({
      all: creators.length,
      email: creators.filter((lead) => Boolean(lead.email)).length,
      dm: creators.filter((lead) => !lead.email).length,
      pitched: creators.filter((lead) => lead.outreachStatus === "pitched").length,
      partnered: creators.filter((lead) => lead.outreachStatus === "partnered").length,
    }),
    [creators],
  );

  const visible = useMemo(() => {
    const list =
      filter === "email"
        ? creators.filter((lead) => Boolean(lead.email))
        : filter === "dm"
          ? creators.filter((lead) => !lead.email)
          : filter === "pitched"
            ? creators.filter((lead) => lead.outreachStatus === "pitched")
            : filter === "partnered"
              ? creators.filter((lead) => lead.outreachStatus === "partnered")
              : creators;
    const query = view.query.trim().toLowerCase();
    const searched = query
      ? list.filter((lead) =>
          [lead.name, lead.handle, lead.niche, lead.email, lead.bioSnippet]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
            .includes(query),
        )
      : list;
    return [...searched].sort((a, b) => b.fitScore - a.fitScore);
  }, [creators, filter, view.query]);

  function mergeLead(updated: CreatorLead) {
    setCreators((previous) => {
      const exists = previous.some((lead) => lead.id === updated.id);
      if (!exists) return [updated, ...previous];
      return previous.map((lead) => (lead.id === updated.id ? updated : lead));
    });
  }

  async function discover() {
    if (niche.trim().length < 2) {
      setError("Add a niche or topic first.");
      return;
    }
    setMode("discover");
    setActiveHandle("");
    setError(null);
    setNotice(null);
    try {
      const data = await requestJson<{
        creators: CreatorLead[];
        meta: { providersUsed: string[]; warnings: string[]; youtube: boolean; apify: boolean };
      }>("/api/creators/discover", {
        method: "POST",
        body: JSON.stringify({
          niche: niche.trim(),
          platform,
          minFollowers: minFollowers.trim() || null,
          maxFollowers: maxFollowers.trim() || null,
          projectId: projectId || null,
        }),
      });

      setCreators((previous) => {
        const map = new Map(previous.map((lead) => [lead.id, lead]));
        for (const lead of data.creators) map.set(lead.id, lead);
        return Array.from(map.values());
      });

      const providers = data.meta.providersUsed.length
        ? data.meta.providersUsed.join(", ")
        : "no search provider";
      setNotice(
        `${data.creators.length} real profile${data.creators.length === 1 ? "" : "s"} found via ${providers}.${
          data.meta.youtube ? " YouTube Data API included." : ""
        }`,
      );
      if (data.meta.warnings.length > 0) setError(data.meta.warnings.slice(0, 2).join(" "));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setMode(null);
    }
  }

  async function enrich(lead: CreatorLead) {
    setMode("enrich");
    setActiveHandle(lead.handle);
    setBusyId(lead.id);
    setError(null);
    setNotice(null);
    try {
      const data = await requestJson<{
        creator: CreatorLead;
        result: { notes: string[]; secondaryLinks: { platform: string; url: string }[] };
      }>(`/api/creators/${lead.id}/enrich`, { method: "POST" });
      mergeLead(data.creator);
      const badge =
        data.creator.contactStatus === "verified_email"
          ? "verified email (MX confirmed)"
          : data.creator.contactStatus === "unverified"
            ? "email found, MX not confirmed"
            : "DM only — no public email found";
      setNotice(`${data.creator.handle}: ${badge}.`);
      if (data.result.notes.length > 0) setError(null);
    } catch (err) {
      setError(`${lead.handle}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setMode(null);
      setBusyId(null);
      setActiveHandle("");
    }
  }

  async function generatePitch(lead: CreatorLead, overrideProjectId?: string) {
    const targetProject = overrideProjectId || lead.projectId || projectId;
    if (!targetProject) {
      setError("Link an ebook project first, then generate the pitch.");
      return;
    }
    setMode("pitch");
    setActiveHandle(lead.handle);
    setBusyId(lead.id);
    setError(null);
    setNotice(null);
    try {
      const data = await requestJson<{ creator: CreatorLead }>(
        `/api/creators/${lead.id}/pitch`,
        { method: "POST", body: JSON.stringify({ projectId: targetProject }) },
      );
      mergeLead(data.creator);
      setNotice(`Pitch ready for ${data.creator.handle}. Copy it or open Gmail.`);
    } catch (err) {
      setError(`${lead.handle}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setMode(null);
      setBusyId(null);
      setActiveHandle("");
    }
  }

  async function updateLead(lead: CreatorLead, patch: { outreachStatus?: CreatorOutreachStatus; projectId?: string | null }) {
    setBusyId(lead.id);
    setError(null);
    try {
      const data = await requestJson<{ creator: CreatorLead }>(`/api/creators/${lead.id}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      mergeLead(data.creator);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  }

  async function addCreator() {
    if (!addUrl.trim()) {
      setAddError("Paste a public creator profile URL.");
      return;
    }
    setAdding(true);
    setAddError(null);
    try {
      const data = await requestJson<{ creator: CreatorLead }>("/api/creators", {
        method: "POST",
        body: JSON.stringify({
          profileUrl: addUrl.trim(),
          niche: addNiche.trim(),
          projectId: projectId || null,
        }),
      });
      mergeLead(data.creator);
      setAddOpen(false);
      setAddUrl("");
      setAddNiche("");
      notifyToast(`Added ${data.creator.handle}.`);
    } catch (err) {
      setAddError(err instanceof Error ? err.message : String(err));
    } finally {
      setAdding(false);
    }
  }

  async function deleteCreator() {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const response = await fetch(`/api/creators/${deleteTarget.id}`, { method: "DELETE" });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || `Delete failed (HTTP ${response.status}).`);
      }
      setCreators((previous) => previous.filter((lead) => lead.id !== deleteTarget.id));
      if (selectedId === deleteTarget.id) setSelectedId(null);
      notifyToast(`Removed ${deleteTarget.handle}.`);
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : String(err));
    } finally {
      setDeleting(false);
    }
  }

  const loaderTitle =
    mode === "discover"
      ? "Finding real micro-creators"
      : mode === "enrich"
        ? `Verifying ${activeHandle || "creator"} contact`
        : "Writing a partnership pitch";

  const stages =
    mode === "discover"
      ? DISCOVER_STAGES
      : mode === "enrich"
        ? enrichStages(activeHandle || "this creator")
        : PITCH_STAGES;

  return (
    <div className="pb-4">
      <PageHeader
        title="Micro-creator finder."
        subtitle="Real public profiles from live search and the YouTube Data API. Public emails only — verified with a DNS MX check, or left empty and marked DM only."
        primary={
          <button
            type="button"
            className="btn-primary w-full sm:w-auto"
            onClick={() => void discover()}
            disabled={mode !== null}
          >
            {mode === "discover" ? "Searching…" : "Discover Creators"}
          </button>
        }
        secondary={
          <button
            type="button"
            className="btn-secondary w-full sm:w-auto"
            onClick={() => {
              setAddError(null);
              setAddOpen(true);
            }}
          >
            + Add Creator
          </button>
        }
        more={
          <ActionMenu
            items={[
              {
                label: "Export to Knowrevo (CSV)",
                onSelect: () => {
                  const suffix =
                    filter === "email" ? "&contact=email" : filter === "dm" ? "&contact=dm" : "";
                  window.location.href = `/api/creators/export?format=csv${suffix}`;
                },
              },
              {
                label: "Export JSON",
                onSelect: () => {
                  window.location.href = "/api/creators/export?format=json";
                },
              },
            ]}
          />
        }
      />

      <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-muted">
        <span className="badge">{creators.length} leads</span>
        <span className="badge">{counts.email} with email</span>
        <span className="badge">{counts.dm} DM only</span>
        <span className="badge">{storeMode === "local" ? "Local workspace" : "Cloud workspace"}</span>
      </div>

      {mode ? (
        <LiveActionLoader title={loaderTitle} stages={stages} isRunning className="mt-4" />
      ) : null}

      {error ? (
        <div className="mt-4 flex items-start justify-between gap-3 rounded-lg border border-[#E6C9C4] bg-[#FBF0EE] px-3 py-2.5 text-sm text-[#8C3A2B]">
          <span className="min-w-0 break-words">{error}</span>
          <button type="button" className="shrink-0 text-xs font-semibold" onClick={() => setError(null)}>
            Dismiss
          </button>
        </div>
      ) : null}
      {notice ? (
        <div className="mt-4 flex items-start justify-between gap-3 rounded-lg border border-[#BFDCCF] bg-accentSoft px-3 py-2.5 text-sm text-accent">
          <span className="min-w-0 break-words">{notice}</span>
          <button type="button" className="shrink-0 text-xs font-semibold" onClick={() => setNotice(null)}>
            Dismiss
          </button>
        </div>
      ) : null}

      <section className="card mt-4 min-w-0 p-4 sm:p-5">
        <h2 className="font-serif text-lg">Find creators</h2>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-xs font-medium text-muted sm:col-span-2">
            Niche or topic
            <input
              className="input mt-1"
              value={niche}
              onChange={(event) => setNiche(event.target.value)}
              placeholder="freelance pricing for designers"
            />
          </label>
          <label className="block text-xs font-medium text-muted">
            Platform
            <select
              className="input mt-1"
              value={platform}
              onChange={(event) => setPlatform(event.target.value as CreatorPlatform | "any")}
            >
              <option value="any">Any platform</option>
              {CREATOR_PLATFORMS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-medium text-muted">
            Link to ebook (optional)
            <select
              className="input mt-1"
              value={projectId}
              onChange={(event) => setProjectId(event.target.value)}
            >
              <option value="">No project yet</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.title}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-medium text-muted">
            Min followers
            <input
              className="input mt-1"
              inputMode="numeric"
              value={minFollowers}
              onChange={(event) => setMinFollowers(event.target.value.replace(/[^0-9]/g, ""))}
              placeholder="10000"
            />
          </label>
          <label className="block text-xs font-medium text-muted">
            Max followers
            <input
              className="input mt-1"
              inputMode="numeric"
              value={maxFollowers}
              onChange={(event) => setMaxFollowers(event.target.value.replace(/[^0-9]/g, ""))}
              placeholder="100000"
            />
          </label>
        </div>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
          <button
            type="button"
            className="btn-primary w-full sm:w-auto"
            onClick={() => void discover()}
            disabled={mode !== null}
          >
            {mode === "discover" ? "Searching…" : "Discover creators"}
          </button>
          <p className="text-[11px] leading-5 text-muted">
            Follower counts appear only when a real source states one. Unknown counts are left blank.
          </p>
        </div>
      </section>

      <label htmlFor="creator-search" className="mt-5 block text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
        Search saved creators
        <input
          id="creator-search"
          className="input mt-1.5"
          value={view.query}
          onChange={(event) =>
            setView((previous) => ({ ...previous, query: event.target.value }))
          }
          placeholder="Name, handle, niche, or email"
        />
      </label>

      <HorizontalChipTabs
        className="mt-3"
        value={filter}
        onChange={setFilter}
        tabs={FILTERS.map((item) => ({
          id: item.id,
          label: item.label,
          count: counts[item.id],
        }))}
      />

      {visible.length === 0 ? (
        <div className="card mt-4 flex flex-col items-start gap-3 p-6">
          <h3 className="font-serif text-lg">No creators in this view.</h3>
          <p className="max-w-xl text-sm leading-6 text-muted">
            Run a discovery above, or clear the filter. Enrichment only adds an email when it is
            literally published on the creator&apos;s public page.
          </p>
        </div>
      ) : (
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          {visible.map((lead) => {
            const badge = contactBadge(lead);
            return (
              <article key={lead.id} className="card min-w-0 max-w-full overflow-hidden p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-accent">
                      {platformLabel(lead.platform)}
                    </p>
                    <h3 className="mt-0.5 line-clamp-2 break-words font-serif text-lg leading-snug">
                      {lead.name || lead.handle}
                    </h3>
                    <p className="break-all text-xs text-muted">{lead.handle}</p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="badge">Fit {lead.fitScore}</span>
                    <span
                      className={cn(
                        "rounded-full border px-2.5 py-1 text-[10px] font-semibold",
                        badge.tone === "ok"
                          ? "border-[#BFDCCF] bg-accentSoft text-accent"
                          : badge.tone === "warn"
                            ? "border-[#E6D9BF] bg-[#FBF6EC] text-[#7A5A25]"
                            : "border-line bg-[#F6F4F0] text-muted",
                      )}
                    >
                      {badge.label}
                    </span>
                  </div>
                </div>

                {lead.bioSnippet ? (
                  <p className="mt-2 line-clamp-3 break-words text-xs leading-5 text-muted">
                    {lead.bioSnippet}
                  </p>
                ) : null}

                <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] text-muted">
                  {lead.followerHint ? (
                    <span className="badge">{lead.followerHint} followers</span>
                  ) : (
                    <span className="badge">Follower count not stated</span>
                  )}
                  {lead.email ? <span className="badge max-w-full break-all">{lead.email}</span> : null}
                  <span className="badge">{STATUS_LABEL[lead.outreachStatus]}</span>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn-primary w-full sm:w-auto"
                    onClick={() => setSelectedId(lead.id)}
                  >
                    View &amp; pitch
                  </button>
                  <button
                    type="button"
                    className="btn-secondary w-full sm:w-auto"
                    onClick={() => void enrich(lead)}
                    disabled={mode !== null || busyId === lead.id}
                  >
                    {busyId === lead.id && mode === "enrich" ? "Checking contact…" : "Find contact"}
                  </button>
                  <a
                    href={lead.profileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-secondary w-full sm:w-auto"
                  >
                    Profile ↗
                  </a>
                  <ActionMenu
                    items={[
                      { label: "Open details", onSelect: () => setSelectedId(lead.id) },
                      ...CREATOR_OUTREACH_STATUSES.filter(
                        (status) => status !== lead.outreachStatus,
                      ).map((status) => ({
                        label: `Mark ${STATUS_LABEL[status].toLowerCase()}`,
                        onSelect: () => void updateLead(lead, { outreachStatus: status }),
                      })),
                      {
                        label: "Delete lead",
                        tone: "danger" as const,
                        onSelect: () => {
                          setDeleteError(null);
                          setDeleteTarget({ id: lead.id, handle: lead.handle });
                        },
                      },
                    ]}
                  />
                </div>
              </article>
            );
          })}
        </div>
      )}

      {selected ? (
        <AdaptiveSheet
          open
          onClose={() => setSelectedId(null)}
          title={selected.name || selected.handle}
          footer={
            <div className="flex flex-col gap-2">
              {selected.pitch && selected.email ? (
                <a
                  href={gmailComposeUrl({
                    to: selected.email,
                    subject: selected.pitch.emailSubject,
                    body: selected.pitch.emailBody,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-primary w-full"
                >
                  Open in Gmail
                </a>
              ) : null}
              {selected.pitch ? (
                <CopyButton
                  className="w-full"
                  label="Copy DM"
                  text={selected.pitch.dmMessage}
                />
              ) : null}
              {selected.pitch ? (
                <Link
                  href={`/ebooks/${selected.pitch.projectId}?tab=voice&creator=${selected.id}`}
                  className="btn-secondary w-full"
                >
                  Adapt Ebook to Voice →
                </Link>
              ) : null}
              {!selected.pitch ? (
                <p className="text-[11px] leading-5 text-muted">
                  Generate a pitch in this sheet to unlock Gmail, DM copy, and voice adaptation.
                </p>
              ) : null}
            </div>
          }
        >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-accent">
                  {platformLabel(selected.platform)} · Fit {selected.fitScore}
                </p>
                <p className="mt-1 break-all text-xs text-muted">{selected.handle}</p>
              </div>
              <ActionMenu
                items={[
                  {
                    label: "Delete lead",
                    tone: "danger",
                    onSelect: () => {
                      setDeleteError(null);
                      setDeleteTarget({ id: selected.id, handle: selected.handle });
                    },
                  },
                ]}
              />
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5 text-[10px] text-muted">
              <span className="badge">{STATUS_LABEL[selected.outreachStatus]}</span>
              <span className="badge">
                {selected.followerHint
                  ? `${selected.followerHint} followers`
                  : "Follower count not stated"}
              </span>
              <span className="badge max-w-full break-all">
                {selected.email ?? "No public email — DM only"}
              </span>
              {selected.email ? (
                <span className="badge">MX {selected.mxVerified ? "verified" : "not verified"}</span>
              ) : null}
            </div>

            {selected.bioSnippet ? (
              <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-ink">
                {selected.bioSnippet}
              </p>
            ) : null}

            <div className="mt-3 space-y-1.5 text-xs leading-5">
              <a
                href={selected.profileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center break-all font-semibold text-accent hover:underline"
              >
                Proof: public profile ↗
              </a>
              {selected.contactSourceUrl && selected.contactSourceUrl !== selected.profileUrl ? (
                <a
                  href={selected.contactSourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center break-all font-semibold text-accent hover:underline"
                >
                  Proof: where the email was published ↗
                </a>
              ) : null}
              {selected.website ? (
                <a
                  href={selected.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center break-all font-semibold text-accent hover:underline"
                >
                  Website ↗
                </a>
              ) : null}
            </div>

            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <label className="block text-xs font-medium text-muted">
                Outreach status
                <select
                  className="input mt-1"
                  value={selected.outreachStatus}
                  disabled={busyId === selected.id}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (isCreatorOutreachStatus(value)) {
                      void updateLead(selected, { outreachStatus: value });
                    }
                  }}
                >
                  {CREATOR_OUTREACH_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {STATUS_LABEL[status]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-medium text-muted">
                Ebook project
                <select
                  className="input mt-1"
                  value={selected.projectId ?? ""}
                  disabled={busyId === selected.id}
                  onChange={(event) =>
                    void updateLead(selected, { projectId: event.target.value || null })
                  }
                >
                  <option value="">Not linked</option>
                  {projects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.title}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <button
              type="button"
              className="btn-primary mt-3 w-full"
              onClick={() => void generatePitch(selected)}
              disabled={mode !== null || busyId === selected.id}
            >
              {busyId === selected.id && mode === "pitch"
                ? "Writing pitch…"
                : selected.pitch
                  ? "Regenerate pitch"
                  : "Generate pitch"}
            </button>

            {selected.pitch ? (
              <div className="mt-4 space-y-3">
                <div className="rounded-lg border border-line bg-paper p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                    Email 1
                  </p>
                  <p className="mt-1 break-words text-sm font-semibold">{selected.pitch.emailSubject}</p>
                  <pre className="mt-1 whitespace-pre-wrap break-words font-sans text-xs leading-6 text-ink">
                    {selected.pitch.emailBody}
                  </pre>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {selected.email ? (
                      <>
                        <a
                          href={gmailComposeUrl({
                            to: selected.email,
                            subject: selected.pitch.emailSubject,
                            body: selected.pitch.emailBody,
                          })}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-primary w-full sm:w-auto"
                        >
                          Open in Gmail
                        </a>
                        <a
                          href={mailtoUrl({
                            to: selected.email,
                            subject: selected.pitch.emailSubject,
                            body: selected.pitch.emailBody,
                          })}
                          className="btn-secondary w-full sm:w-auto"
                        >
                          Mail app
                        </a>
                      </>
                    ) : (
                      <span className="badge">No public email — DM only, use Copy DM</span>
                    )}
                    <CopyButton
                      label="Copy pitch"
                      text={`Subject: ${selected.pitch.emailSubject}\n\n${selected.pitch.emailBody}`}
                    />
                  </div>
                </div>

                <div className="rounded-lg border border-line bg-paper p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                    Day-4 follow-up
                  </p>
                  <p className="mt-1 break-words text-sm font-semibold">
                    {selected.pitch.followUpSubject}
                  </p>
                  <pre className="mt-1 whitespace-pre-wrap break-words font-sans text-xs leading-6 text-ink">
                    {selected.pitch.followUpBody}
                  </pre>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <CopyButton
                      label="Copy follow-up"
                      text={`Subject: ${selected.pitch.followUpSubject}\n\n${selected.pitch.followUpBody}`}
                    />
                    {selected.email ? (
                      <a
                        href={gmailComposeUrl({
                          to: selected.email,
                          subject: selected.pitch.followUpSubject,
                          body: selected.pitch.followUpBody,
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-secondary w-full sm:w-auto"
                      >
                        Send follow-up in Gmail
                      </a>
                    ) : null}
                  </div>
                </div>

                <div className="rounded-lg border border-line bg-paper p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                    DM version
                  </p>
                  <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-6 text-ink">
                    {selected.pitch.dmMessage}
                  </p>
                  <CopyButton className="mt-2 w-full sm:w-auto" label="Copy DM" text={selected.pitch.dmMessage} />
                </div>

                <div className="flex flex-wrap gap-2">
                  <Link
                    href={`/ebooks/${selected.pitch.projectId}?tab=voice&creator=${selected.id}`}
                    className="btn-secondary w-full sm:w-auto"
                  >
                    Adapt ebook to this creator&apos;s voice →
                  </Link>
                  <button
                    type="button"
                    className="btn-secondary w-full sm:w-auto"
                    onClick={() => {
                      window.location.href = "/api/creators/export?format=csv";
                    }}
                  >
                    Export list
                  </button>
                </div>
                <p className="text-[11px] leading-5 text-muted">
                  Send 10–30 personal emails a day from your own inbox. Nothing is sent automatically
                  and no third-party sending service is required.
                </p>
              </div>
            ) : (
              <p className="mt-3 text-xs leading-5 text-muted">
                No pitch yet. Link a project, then generate one. Pitches are sanitized: only links
                you own survive.
              </p>
            )}
        </AdaptiveSheet>
      ) : null}

      <AdaptiveSheet
        open={addOpen}
        onClose={() => {
          if (!adding) setAddOpen(false);
        }}
        title="Add a creator manually"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              className="btn-secondary min-h-11 w-full sm:w-auto"
              disabled={adding}
              onClick={() => setAddOpen(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary min-h-11 w-full sm:w-auto"
              disabled={adding}
              onClick={() => void addCreator()}
            >
              {adding ? "Adding…" : "Add creator"}
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          <p className="text-sm leading-6 text-muted">
            Paste a real Instagram, TikTok, YouTube, newsletter, or website profile. The handle and
            platform are read from the URL — nothing is invented.
          </p>
          <div>
            <label htmlFor="add-profile" className="label">
              Public profile URL
            </label>
            <input
              id="add-profile"
              className="input mt-1.5"
              value={addUrl}
              maxLength={300}
              disabled={adding}
              onChange={(event) => setAddUrl(event.target.value)}
              placeholder="https://instagram.com/handle"
            />
          </div>
          <div>
            <label htmlFor="add-niche" className="label">
              Niche (optional)
            </label>
            <input
              id="add-niche"
              className="input mt-1.5"
              value={addNiche}
              maxLength={160}
              disabled={adding}
              onChange={(event) => setAddNiche(event.target.value)}
              placeholder="freelance pricing for designers"
            />
          </div>
          <div>
            <label htmlFor="add-project" className="label">
              Link to ebook (optional)
            </label>
            <select
              id="add-project"
              className="input mt-1.5"
              value={projectId}
              disabled={adding}
              onChange={(event) => setProjectId(event.target.value)}
            >
              <option value="">No project yet</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.title}
                </option>
              ))}
            </select>
          </div>
          {addError ? (
            <p className="rounded-lg border border-[#E6C9C4] bg-[#FBF0EE] px-3 py-2 text-xs text-[#8C3A2B]">
              {addError}
            </p>
          ) : null}
        </div>
      </AdaptiveSheet>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={deleteTarget ? `Delete ${deleteTarget.handle}?` : "Delete lead?"}
        description="This removes the saved lead and its generated pitch. Linked ebooks are not changed."
        confirmLabel="Delete Lead"
        destructive
        loading={deleting}
        onCancel={() => {
          if (!deleting) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
        onConfirm={() => void deleteCreator()}
      />
      {deleteError ? (
        <p className="mt-3 rounded-lg border border-[#E6C9C4] bg-[#FBF0EE] px-3 py-2 text-xs text-[#8C3A2B]">
          {deleteError}
        </p>
      ) : null}
    </div>
  );
}
