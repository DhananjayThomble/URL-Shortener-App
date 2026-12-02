"use client";

import Link from "next/link";
import { Card, CardBody, CardHeader, ErrorState, Skeleton, Table, TableWrap, Td, Th } from "@/components/ui";
import { useAdminBillingRevenue, useAdminSubscriptions } from "@/lib/api/hooks";
import { formatMoney } from "@/lib/money";

const percent = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 2 });

export default function AdminBillingPage() {
  const revenue = useAdminBillingRevenue();
  const subscriptions = useAdminSubscriptions();

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold text-ink-1">Billing</h1>
      <Card>
        <CardHeader title="Revenue and subscription health" />
        <CardBody>
          {revenue.isError ? (
            <ErrorState message={revenue.error.message} onRetry={() => revenue.refetch()} />
          ) : revenue.isPending ? (
            <Skeleton className="h-20 w-full" />
          ) : (
            <div className="space-y-3">
              <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Metric label="Monthly recurring revenue" value={revenue.data.currency ? formatMoney(Number(revenue.data.mrr) / 100, revenue.data.currency) : "—"} />
                <Metric label="Active subscriptions" value={revenue.data.activeSubscriptions} />
                <Metric label="In payment grace period" value={revenue.data.inGrace} />
                <Metric label="Failed payments in the last 30 days" value={revenue.data.failedPaymentsInWindow} />
                <Metric label="Churn in the last 30 days" value={revenue.data.churnRate === null ? "—" : percent.format(revenue.data.churnRate)} />
                <Metric label="Subscriptions without a captured price" value={revenue.data.mrrUnpricedSubscriptions} />
              </dl>
              {revenue.data.activeByPlan.length > 0 && (
                <ul aria-label="Active subscriptions by plan" className="flex flex-wrap gap-3 text-sm text-ink-3">
                  {revenue.data.activeByPlan.map(({ label, value }) => <li key={label} className="capitalize">{label} · {value}</li>)}
                </ul>
              )}
            </div>
          )}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Subscriptions" />
        <CardBody>
          {subscriptions.isError ? (
            <ErrorState message={subscriptions.error.message} onRetry={() => subscriptions.refetch()} />
          ) : subscriptions.isPending ? (
            <Skeleton className="h-20 w-full" />
          ) : subscriptions.data.subscriptions.length === 0 ? (
            <p className="text-sm text-ink-3">No subscriptions yet.</p>
          ) : (
            <TableWrap label="Subscriptions">
              <Table>
                <thead><tr><Th>Workspace</Th><Th>Plan</Th><Th>Status</Th><Th>Current period ends</Th></tr></thead>
                <tbody>
                  {subscriptions.data.subscriptions.map((sub) => (
                    <tr key={sub.workspaceId}>
                      <Td><Link href={`/admin/workspaces/${sub.workspaceId}#billing`} className="font-medium text-ink-1 hover:underline">{sub.workspaceName}</Link></Td>
                      <Td className="capitalize">{sub.planKey}{sub.interval ? ` · ${sub.interval}` : ""}</Td>
                      <Td>{sub.status.replaceAll("_", " ")}{sub.cancelAtPeriodEnd ? " · cancellation scheduled" : ""}</Td>
                      <Td>{sub.currentPeriodEnd ? new Date(sub.currentPeriodEnd).toLocaleDateString() : "—"}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </TableWrap>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <dt className="text-xs text-ink-3">{label}</dt>
      <dd className="text-lg font-semibold text-ink-1">{value}</dd>
    </div>
  );
}
