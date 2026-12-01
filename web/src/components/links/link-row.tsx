"use client";

import NextLink from "next/link";
import { useRef, useState } from "react";
import { Sparkline } from "@/components/charts";
import { Chip } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { useCloneLink, useUpdateLink } from "@/lib/api/hooks";
import type { Link, LinkStatus } from "@/lib/api/types";
import { lifecycleSummary } from "@/lib/link-lifecycle";
import { isRepeatClick, toastCopy } from "@/lib/toasts";
import { plural } from "@/lib/plural";
import { cn, compact, copy, faviconFor, formatDate, relativeDate, shortUrlHref } from "@/lib/utils";

const STATUS: Record<LinkStatus, { tone: "good" | "warn" | "bad" | "default"; label: (l: Link) => string }> = {
  active: { tone: "good", label: () => "Active" },
  scheduled: {
    tone: "warn",
    label: (l) => (l.activatesAt ? `Live ${formatDate(l.activatesAt)}` : "Scheduled"),
  },
  expiring: { tone: "warn", label: (l) => (l.clickLimit ? `${compact(l.clicks)} of ${plural(l.clickLimit, "click", { format: compact })} used` : "Expiring") },
  expired: { tone: "bad", label: (l) => (l.expiresAt ? `Expired ${formatDate(l.expiresAt)}` : "Expired") },
  archived: { tone: "default", label: () => "Archived" },
};

const ACTION_BTN =
  "row-action opacity-0 group-hover:opacity-100 focus-visible:opacity-100 text-ink-3 text-[12px] px-[6px] py-[2px] rounded-[4px] hover:bg-surface-3 hover:text-ink transition-opacity";

const VERIFICATION_STATUS = { tone: "warn" as const, label: () => "Awaiting email verification" };

/** `list`: one wide row per link. `grid`: a stacked card (header / destination / footer) for the Grid view (#787). */
export function LinkRow({
  link,
  defaultOpen = false,
  variant = "list",
  awaitingVerification = false,
}: {
  link: Link;
  defaultOpen?: boolean;
  variant?: "list" | "grid";
  awaitingVerification?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [copied, setCopied] = useState(false);
  const cloneLink = useCloneLink();
  const updateLink = useUpdateLink();
  const toast = useToast();
  /* Set synchronously on click: `isPending` only reaches the button after a
     re-render, and a double click can land both clicks before that. */
  const inFlight = useRef(false);
  const status = awaitingVerification && link.status === "active" ? VERIFICATION_STATUS : STATUS[link.status];
  const archived = link.status === "archived";
  const grid = variant === "grid";

  async function onCopy() {
    const ok = await copy(shortUrlHref(link.domain, link.slug));
    setCopied(ok);
    setTimeout(() => setCopied(false), 1600);
  }

  /* Duplicate (#812). A clone whose resolved expiry is in the past is refused
     by the API with a 400 — the case that bites is cloning an already-expired
     link, which otherwise inherits its source's passed expiry. So when the
     source has already expired, pre-fill a fresh 30-day expiry on the clone;
     otherwise send no override and inherit the source's window as before. Any
     error (including a 400 the pre-fill didn't cover) is surfaced to the
     person rather than failing silently. No slug is sent — the server
     generates one, since a reused back-half would collide with the source. */
  async function onClone() {
    const input: { id: string; expiresAt?: string } = { id: link.id };
    if (link.status === "expired") {
      input.expiresAt = new Date(Date.now() + 30 * 86_400_000).toISOString();
    }
    try {
      await cloneLink.mutateAsync(input);
    } catch (err) {
      toast.show({ tone: "error", message: err instanceof Error ? err.message : "Couldn't duplicate this link." });
    }
  }

  /* Archive is reversible, so the confirmation carries an Undo (#757). The toast
     outlives this row -- the refetch removes it from the list -- so Undo is built
     from `updateLink.mutateAsync` alone and touches no component state. */
  async function setArchived(next: boolean) {
    await updateLink.mutateAsync({ id: link.id, archived: next });
  }

  async function toggleArchived(e: React.MouseEvent) {
    /* The row is removed on success, so the next one slides under the cursor: the
       second click of a double click must not archive that link too. */
    if (isRepeatClick(e.detail) || inFlight.current) return;
    inFlight.current = true;
    const next = !archived;
    try {
      await setArchived(next);
    } catch {
      toast.show({ tone: "error", message: next ? toastCopy.archiveFailed(link) : toastCopy.unarchiveFailed(link) });
      return;
    } finally {
      inFlight.current = false;
    }
    if (!next) {
      toast.show({ message: toastCopy.unarchived(link) });
      return;
    }
    toast.show({
      message: toastCopy.archived(link),
      action: {
        label: "Undo",
        run: () => {
          setArchived(false).then(
            () => toast.show({ message: toastCopy.restored(link) }),
            () => toast.show({ tone: "error", message: toastCopy.restoreFailed(link) }),
          );
        },
      },
    });
  }

  const meta = [
    `${link.redirectType} ${link.redirectType === "301" ? "permanent" : "temporary"}`,
    /* From the schedule fields, not `link.status`: an archived link's status is
       just "archived", which used to hide its schedule (#760). */
    lifecycleSummary(link),
    link.passwordProtected ? "Password protected" : null,
    link.deepLink ? "Deep linking on" : null,
    link.hideReferrer ? "Referrer hidden" : null,
    `Scanned ${relativeDate(link.safeBrowsing.checkedAt)}`,
  ].filter(Boolean) as string[];

  const favicon = (
    <span className="w-8 h-8 rounded-lg bg-surface-3 grid place-items-center text-[14px] shrink-0 border border-line">
      {faviconFor(link.destination)}
    </span>
  );

  /* One line, never wrapped: a hyphenated slug used to break after the hyphen
     ("qa-" / "full") and a long one stacked into a column (#787). `inline-flex`
     + `min-w-0 max-w-full` lets the link shrink and `truncate` cuts the slug
     with an ellipsis; the domain gives way first (weighted shrink) so the
     back-half, the part people recognise, stays readable. The full short link
     is in `title`. `aria-label` keeps the accessible name one unbroken
     "domain/slug": as flex items the two spans would otherwise be read with a
     space between them ("snap.to/ qa-full"). */
  const slugLink = (
    <NextLink
      href={`/links/${link.id}`}
      title={`${link.domain}/${link.slug}`}
      aria-label={`${link.domain}/${link.slug}`}
      className="inline-flex items-baseline min-w-0 max-w-full whitespace-nowrap font-mono text-[14px] font-semibold tracking-[-0.01em] hover:underline"
    >
      <span className="text-ink-3 font-normal min-w-0 shrink-[8] truncate">{link.domain}/</span>
      <span data-slot="slug" className="text-accent min-w-0 truncate">
        {link.slug}
      </span>
    </NextLink>
  );

  const chip = (
    <Chip tone={status.tone} dot className="shrink-0">
      {status.label(link)}
    </Chip>
  );

  /* The text sits in its own `truncate` span: `truncate` on the flex container
     never produced an ellipsis (its text is an anonymous flex item), so the end
     was clipped bare. The start (host) stays visible and the full URL is in
     `title`. */
  const destination = (
    <div data-slot="destination" className="flex items-center gap-[6px] min-w-0 text-[12.5px] text-ink-3">
      <span className="opacity-60 shrink-0">↳</span>
      <span data-slot="destination-text" title={link.destination} className="min-w-0 truncate">
        {link.destination.replace(/^https?:\/\//, "")}
      </span>
    </div>
  );

  const actions = (
    <>
      <button onClick={onCopy} aria-label={`Copy short link ${link.domain}/${link.slug}`} className={ACTION_BTN}>
        {copied ? "✓ copied" : "⧉ copy"}
      </button>
      {/* No slug is sent, so the server generates one — a duplicate that
          reused the back-half would collide with the link it came from.
          onClone pre-fills a fresh expiry when the source is expired (#812). */}
      <button
        onClick={onClone}
        disabled={cloneLink.isPending}
        aria-label={`Duplicate link ${link.domain}/${link.slug}`}
        title="Create a copy of this link with a new back-half"
        className={cn(ACTION_BTN, "disabled:opacity-50")}
      >
        {cloneLink.isPending ? "duplicating…" : "⧉⧉ duplicate"}
      </button>
      <button
        onClick={toggleArchived}
        disabled={updateLink.isPending}
        aria-label={archived ? `Unarchive link ${link.domain}/${link.slug}` : `Archive link ${link.domain}/${link.slug}`}
        title={archived ? "Move this link back to your active lists" : "Archive this link — it keeps working, just moves out of your active lists"}
        className={cn(ACTION_BTN, "disabled:opacity-50")}
      >
        {updateLink.isPending ? "…" : archived ? "⤴ unarchive" : "⤵ archive"}
      </button>
    </>
  );

  const tags = link.tags.slice(0, 2).map((t) => <Chip key={t}>{t}</Chip>);

  const clicks = (
    <div className="text-right shrink-0 min-w-[74px] tnum">
      <b className="font-display text-[16px] font-bold block tracking-[-0.02em]">{compact(link.clicks)}</b>
      <span className="text-[10.5px] text-ink-3 font-mono tracking-[0.06em] uppercase">clicks</span>
    </div>
  );

  const spark = <Sparkline values={link.sparkline} tone={link.status === "expired" ? "muted" : "accent"} />;

  const chevron = (
    <button
      onClick={() => setOpen((v) => !v)}
      aria-expanded={open}
      aria-label={open ? "Hide routing" : "Show routing"}
      className={cn(
        "text-ink-3 p-[5px] rounded-[5px] shrink-0 hover:bg-surface-3 hover:text-ink transition-transform",
        open && "rotate-180 text-accent",
      )}
    >
      ⌄
    </button>
  );

  return (
    <article
      data-variant={variant}
      className="bg-surface border border-line rounded-[var(--radius)] shadow-[var(--shadow-1)] overflow-hidden transition-[border-color,box-shadow] hover:border-line-2 hover:shadow-[var(--shadow-2)] group"
    >
      {grid ? (
        /* Grid card: the slug gets the whole header line, the actions share the
           footer with the numbers, so nothing competes with the slug for width
           and no hidden-until-hover control opens a gap beside it (#787). */
        <div className="flex flex-col gap-[7px] px-[15px] py-[calc(13px*var(--density))] min-w-0">
          <div className="flex items-center gap-[10px] min-w-0">
            {favicon}
            <div className="min-w-0 flex-1">{slugLink}</div>
            {chip}
            {chevron}
          </div>
          <div className="flex items-center gap-[10px] min-w-0">
            <div className="min-w-0 flex-1">{destination}</div>
            <div className="hidden md:flex gap-[5px] items-center shrink-0 max-w-[45%] overflow-hidden">{tags}</div>
          </div>
          <div className="flex items-center gap-x-3 gap-y-1 flex-wrap min-w-0">
            <div className="flex items-center gap-2 flex-wrap">{actions}</div>
            <div className="flex items-center gap-3 ml-auto shrink-0">
              <div className="hidden sm:block w-[96px] shrink-0">{spark}</div>
              {clicks}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-[14px] px-[15px] py-[calc(13px*var(--density))]">
          {favicon}

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              {slugLink}
              {/* On a phone the three always-on touch actions wrap together as a
                  compact group onto their own line under the slug (basis-full)
                  instead of crowding the slug + status chip. On md+ the group
                  collapses back to inline (md:basis-auto, md:contents) so the
                  buttons flow between the slug and chip exactly as before. */}
              <div className="flex items-center gap-2 flex-wrap basis-full order-last md:basis-auto md:order-none md:contents">
                {actions}
              </div>
              {chip}
            </div>
            <div className="mt-[3px]">{destination}</div>
          </div>

          <div className="hidden md:flex gap-[5px] items-center shrink-0">{tags}</div>

          <div className="hidden md:block w-[96px] shrink-0">{spark}</div>

          {clicks}

          {chevron}
        </div>
      )}

      {open ? (
        <div className="border-t border-line bg-surface-2 px-[15px] pt-[14px] pb-[15px]">
          <div className="font-mono text-[9.5px] tracking-[0.13em] uppercase text-ink-3 mb-[11px]">
            Routing chain — first match wins
          </div>
          <div className="flex items-stretch flex-wrap gap-y-2">
            {link.rules.length === 0 ? (
              <span className="text-[12px] text-ink-3">
                No rules — every visitor goes straight to the destination.
              </span>
            ) : (
              link.rules.map((rule, i) => {
                const isLast = i === link.rules.length - 1;
                const cond = rule.when.country
                  ? `If country is ${rule.when.country}`
                  : rule.when.device
                    ? `If device is ${rule.when.device}`
                    : "Everything else";
                return (
                  <div key={rule.id} className={cn("flex items-center", i > 0 && "ml-[26px] relative")}>
                    {i > 0 ? (
                      <span className="absolute -left-[20px] top-1/2 -translate-y-1/2 text-ink-3 text-[13px]">→</span>
                    ) : null}
                    <div
                      className={cn(
                        "flex items-center gap-[9px] px-3 py-2 rounded-[var(--radius-sm)] border",
                        isLast ? "border-dashed border-line bg-transparent" : "border-line bg-surface",
                      )}
                    >
                      <span className="text-[12px] text-ink-2">{cond}</span>
                      {rule.weight ? <Chip tone="accent">A/B {rule.weight}-{100 - rule.weight}</Chip> : null}
                      <span className="font-mono text-[11.5px] text-teal">{rule.then.replace(/^https?:\/\//, "")}</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
          <div className="flex gap-[18px] mt-3 flex-wrap text-[11.5px] text-ink-3">
            {meta.map((m) => (
              <span key={m}>
                <b className="text-ink-2 font-semibold">·</b> {m}
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </article>
  );
}
