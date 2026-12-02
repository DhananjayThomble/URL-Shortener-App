import { afterEach, expect, it, vi } from "vitest";
import { makeRazorpayClient } from "./razorpay-client.js";

afterEach(() => vi.unstubAllGlobals());

it("uses the same provider refund key when retrying the same payment", async () => {
  const fetchMock = vi.fn<typeof fetch>()
    .mockRejectedValueOnce(new Error("Connection closed"))
    .mockImplementation(async () => new Response("{}"));
  vi.stubGlobal("fetch", fetchMock);
  const client = makeRazorpayClient("test-key", "test-secret");

  await expect(client.refundPayment("pay_refund_1", 5900)).rejects.toThrow("Connection closed");
  await client.refundPayment("pay_refund_1", 5900);
  await client.refundPayment("pay_refund_2", 5900);

  const [first, retry, different] = fetchMock.mock.calls.map(([, request]) =>
    new Headers(request?.headers).get("X-Refund-Idempotency"),
  );
  expect(first).toMatch(/^[a-z0-9]{10,}$/);
  expect(retry).toBe(first);
  expect(different).not.toBe(first);
  expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ amount: 5900 }));
  expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(fetchMock.mock.calls[1]?.[1]?.body);
});

it("keeps provider refund failures limited to the HTTP status and error code", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({
    error: { code: "BAD_REQUEST_ERROR", description: "Provider diagnostic" },
  }, { status: 400 })));
  const client = makeRazorpayClient("test-key", "test-secret");

  await expect(client.refundPayment("pay_refund_1", 5900)).rejects.toMatchObject({
    message: "Razorpay refund failed.",
    statusCode: 400,
    code: "BAD_REQUEST_ERROR",
  });
});
