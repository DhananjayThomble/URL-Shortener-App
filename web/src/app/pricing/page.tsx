import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/marketing/site-header";
import { SiteFooter } from "@/components/marketing/site-footer";
import { Card, CardBody, Chip, SectionLabel } from "@/components/ui/display";

export const metadata: Metadata = {
  title: "Pricing",
  description:
    "Start free on the shared SnapURL domain with short links, dynamic QR codes, and cookieless analytics.",
};

const FREE_FEATURES = [
  "Short links and custom aliases",
  "Shared SnapURL domain",
  "Dynamic QR codes",
  "Destination edits",
  "Tags and folders",
  "Cookieless analytics",
];

export default function PricingPage() {
  return (
    <div className="max-w-[1080px] mx-auto px-6 pb-[90px]">
      <SiteHeader />

      <main>
        <header className="pt-[56px] pb-8 text-center">
          <div className="inline-flex items-center gap-2 px-[13px] py-[5px] rounded-full bg-accent-wash text-accent text-[12px] font-semibold mb-[22px]">
            <span className="w-[6px] h-[6px] rounded-full bg-current" />
            No card required
          </div>
          <h1 className="text-[clamp(32px,5vw,54px)] leading-[1.05] font-extrabold tracking-[-0.03em]">
            Start with <em className="not-italic text-accent">SnapURL Free</em>.
          </h1>
          <p className="text-[16.5px] text-ink-2 max-w-[58ch] mx-auto mt-5">
            Create short links and dynamic QR codes on the shared SnapURL domain, and see how they perform with
            cookieless analytics.
          </p>
        </header>

        <div className="max-w-[460px] mx-auto mt-8">
          <Card className="shadow-[var(--shadow-2)]">
            <CardBody className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-mono text-[10px] tracking-[0.11em] uppercase text-ink-3">Free</div>
                  <div className="font-display text-[40px] font-bold tracking-[-0.03em] leading-none mt-2">
                    $0
                    <span className="text-[15px] text-ink-3 font-medium tracking-normal"> / month</span>
                  </div>
                </div>
                <Chip tone="good" dot>Live</Chip>
              </div>
              <p className="mt-4 text-[13px] text-ink-2 leading-[1.6]">
                Your workspace shares SnapURL’s short domain. Custom domains require a paid plan.
              </p>
              <ul className="mt-5 flex flex-col gap-[9px]">
                {FREE_FEATURES.map((item) => (
                  <li key={item} className="flex items-start gap-[9px] text-[13px] text-ink-2">
                    <span className="mt-[1px] w-[17px] h-[17px] rounded-full bg-wash-good text-good grid place-items-center text-[10px] shrink-0">
                      ✓
                    </span>
                    <span className="leading-[1.5]">{item}</span>
                  </li>
                ))}
              </ul>
              <Link
                href="/register"
                prefetch={false}
                className="mt-6 block text-center px-[18px] py-[11px] rounded-[var(--radius-sm)] bg-accent text-accent-ink font-semibold text-[14px]"
              >
                Start free
              </Link>
            </CardBody>
          </Card>
        </div>

        <section className="mt-24">
          <SectionLabel>Custom domains and analytics</SectionLabel>
          <div className="grid gap-3.5 md:grid-cols-2 mt-6">
            <Card>
              <CardBody className="p-5">
                <h3 className="text-[15px] font-bold mb-[6px]">Hosted custom domains</h3>
                <p className="m-0 text-[13.5px] text-ink-2 leading-[1.6]">
                  The number of domains you can add depends on your paid plan. Automatic HTTPS for hosted custom domains
                  is still in development.
                </p>
              </CardBody>
            </Card>
            <Card>
              <CardBody className="p-5">
                <h3 className="text-[15px] font-bold mb-[6px]">Analytics retention</h3>
                <p className="m-0 text-[13.5px] text-ink-2 leading-[1.6]">
                  Settings controls how long SnapURL keeps raw click data. Aggregated totals remain available after
                  the raw data expires.
                </p>
              </CardBody>
            </Card>
          </div>
        </section>

        <section className="mt-16">
          <Card>
            <CardBody className="p-6 md:flex md:items-center md:gap-8">
              <div className="flex-1">
                <h3 className="text-[16px] font-bold mb-[6px]">Run SnapURL on your infrastructure</h3>
                <p className="m-0 text-[13.5px] text-ink-2 leading-[1.6] max-w-[62ch]">
                  SnapURL is MIT licensed. Self-hosting lets you manage your own deployment, workspace plans, and data.
                </p>
              </div>
              <div className="mt-5 md:mt-0 shrink-0">
                <Link
                  href="/self-host"
                  className="inline-block px-[18px] py-[10px] rounded-[var(--radius-sm)] bg-surface border border-line-2 text-ink-2 hover:text-ink hover:bg-surface-3 font-semibold text-[14px]"
                >
                  Read the self-host guide
                </Link>
              </div>
            </CardBody>
          </Card>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
