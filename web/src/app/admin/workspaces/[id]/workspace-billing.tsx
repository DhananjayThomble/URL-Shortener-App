"use client";

import { useState } from "react";
import type { AdminBillingPaymentRow } from "@snapurl/contract";
import { Button, Card, CardBody, CardHeader, ErrorState, Field, Input, Skeleton, Table, TableWrap, Td, Th } from "@/components/ui";
import { useAdminRefund, useAdminWorkspaceBilling } from "@/lib/api/hooks";
import { formatMoney } from "@/lib/money";

export function WorkspaceBilling({ id }: { id: string }) {
  const billing = useAdminWorkspaceBilling(id);
  const refund = useAdminRefund(id);
  const [selected, setSelected] = useState<AdminBillingPaymentRow | null>(null);
  const [reason, setReason] = useState("");

  return (
    <section id="billing" aria-label="Workspace billing" className="space-y-4">
      <Card>
        <CardHeader title="Billing activity" />
        <CardBody className="space-y-5">
          {billing.isError ? (
            <ErrorState message={billing.error.message} onRetry={() => billing.refetch()} />
          ) : billing.isPending ? (
            <Skeleton className="h-20 w-full" />
          ) : (
            <>
              <div className="space-y-2">
                <h4 className="text-sm font-medium text-ink-1">Recent payments</h4>
                {billing.data.payments?.length ? (
                  <TableWrap label="Recent payments">
                    <Table>
                      <thead><tr><Th>Payment</Th><Th>Amount</Th><Th>Status</Th><Th>Action</Th></tr></thead>
                      <tbody>
                        {billing.data.payments.map((payment) => (
                          <tr key={payment.id}>
                            <Td>{payment.providerPaymentId}<br />{new Date(payment.createdAt).toLocaleDateString()}</Td>
                            <Td>{formatMoney(Number(payment.amount) / 100, payment.currency)}</Td>
                            <Td className="capitalize">{refund.data?.paymentId === payment.id ? "refunded" : payment.status}</Td>
                            <Td>{payment.status === "captured" && refund.data?.paymentId !== payment.id && (
                              <Button variant="default" disabled={refund.isPending} onClick={() => {
                                refund.reset();
                                setReason("");
                                setSelected(payment);
                              }}>Review refund</Button>
                            )}</Td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  </TableWrap>
                ) : <p className="text-sm text-ink-3">No payments recorded.</p>}
                {refund.isSuccess && <p role="status" className="text-sm text-ink-1">Refund accepted by the payment provider.</p>}
                {selected && (
                  <form method="post" className="space-y-3 rounded-md border border-line-1 p-4" onSubmit={(event) => {
                    event.preventDefault();
                    if (!reason.trim() || refund.isPending) return;
                    refund.mutate({ paymentId: selected.id, reason: reason.trim() }, { onSuccess: () => setSelected(null) });
                  }}>
                    <p className="text-sm text-ink-1">Refund the full {formatMoney(Number(selected.amount) / 100, selected.currency)} charge for {selected.providerPaymentId}.</p>
                    <Field label="Refund reason">
                      <Input required maxLength={500} value={reason} disabled={refund.isPending} onChange={(event) => setReason(event.target.value)} />
                    </Field>
                    {refund.isError && <p role="alert" className="text-sm text-bad">{refund.error.message}</p>}
                    <div className="flex flex-wrap gap-2">
                      <Button type="submit" variant="danger" disabled={!reason.trim() || refund.isPending}>{refund.isPending ? "Refunding…" : "Confirm refund"}</Button>
                      <Button type="button" variant="default" disabled={refund.isPending} onClick={() => setSelected(null)}>Cancel</Button>
                    </div>
                  </form>
                )}
              </div>
              <div className="space-y-2">
                <h4 className="text-sm font-medium text-ink-1">Provider events</h4>
                {billing.data.events.length ? (
                  <TableWrap label="Provider events">
                    <Table>
                      <thead><tr><Th>Event</Th><Th>Received</Th><Th>Status</Th></tr></thead>
                      <tbody>
                        {billing.data.events.map((event) => (
                          <tr key={event.id}>
                            <Td>{event.eventType}<br />{event.provider}</Td>
                            <Td>{new Date(event.receivedAt).toLocaleString()}</Td>
                            <Td>{event.processedAt ? "Processed" : "Pending"}</Td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  </TableWrap>
                ) : <p className="text-sm text-ink-3">No provider events recorded.</p>}
              </div>
            </>
          )}
        </CardBody>
      </Card>
    </section>
  );
}
