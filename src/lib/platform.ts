import crypto from "node:crypto";

const SUMMARY_SERVICE_ID = "v79-hub";
const LAUNCH_SERVICE_ID = "v79-marketing";
const MAX_SKEW_MS = 5 * 60 * 1000;

function clean(value: unknown) {
  return typeof value === "string" ? value.trim().replace(/^['"]|['"]$/g, "") : "";
}

function bodyHash(body: string) {
  return crypto.createHash("sha256").update(body).digest("hex");
}

export function signPlatformRequest(args: { method: string; pathname: string; timestamp: string; body?: string; secret: string }) {
  const canonical = [args.method.toUpperCase(), args.pathname, args.timestamp, bodyHash(args.body || "")].join("\n");
  return crypto.createHmac("sha256", args.secret).update(canonical).digest("hex");
}

function verifySignedHubRequest(
  args: { method: string; pathname: string; timestamp: string; signature: string; serviceId: string; body?: string },
  secret: string,
) {
  if (secret.length < 32 || args.serviceId !== SUMMARY_SERVICE_ID) return false;
  const millis = Number(args.timestamp);
  if (!Number.isFinite(millis) || Math.abs(Date.now() - millis) > MAX_SKEW_MS) return false;
  const expected = signPlatformRequest({
    method: args.method,
    pathname: args.pathname,
    timestamp: args.timestamp,
    body: args.body || "",
    secret,
  });
  try {
    const a = Buffer.from(expected, "hex");
    const b = Buffer.from(args.signature || "", "hex");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function verifyHubProvisionRequest(args: { method: string; pathname: string; timestamp: string; signature: string; serviceId: string; body?: string }) {
  const dedicated = clean(process.env.V79_HUB_PROVISION_SECRET);
  const developmentFallback = process.env.NODE_ENV === "production" ? "" : clean(process.env.V79_PLATFORM_SHARED_SECRET);
  return verifySignedHubRequest(args, dedicated || developmentFallback);
}

export function verifyHubPlatformRequest(args: { method: string; pathname: string; timestamp: string; signature: string; serviceId: string; body?: string }) {
  return verifySignedHubRequest(args, clean(process.env.V79_PLATFORM_SHARED_SECRET));
}

export function verifyHubSummaryRequest(args: { method: string; pathname: string; timestamp: string; signature: string; serviceId: string }) {
  return verifyHubPlatformRequest({ ...args, body: "" });
}

export type HubLaunchSession = {
  user: { id: string; email: string; name: string };
  organization: { id: string; name: string; slug: string };
  role: "owner" | "manager" | "staff" | "viewer";
  plan?: string;
  hubSessionId?: string;
  recordId?: string;
  entitlement: { product: "marketing"; enabled: boolean };
};

export async function consumeHubLaunchTicket(ticket: string): Promise<HubLaunchSession> {
  const baseUrl = clean(process.env.V79_HUB_INTERNAL_URL);
  const secret = clean(process.env.V79_MARKETING_LAUNCH_SECRET);
  if (!baseUrl) throw new Error("V79_HUB_INTERNAL_URL is not configured.");
  if (secret.length < 32) throw new Error("V79_MARKETING_LAUNCH_SECRET must be at least 32 characters.");

  const pathname = "/api/platform/session/consume";
  const body = JSON.stringify({ ticket, product: "marketing" });
  const timestamp = String(Date.now());
  const signature = signPlatformRequest({ method: "POST", pathname, timestamp, body, secret });

  const response = await fetch(new URL(pathname, baseUrl), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-v79-service-id": LAUNCH_SERVICE_ID,
      "x-v79-timestamp": timestamp,
      "x-v79-signature": signature,
    },
    body,
    signal: AbortSignal.timeout(5000),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload?.error || `V79 Hub returned HTTP ${response.status}`);
  if (!payload?.entitlement?.enabled) throw new Error("Your V79 subscription does not include V79 Marketing.");
  return payload as HubLaunchSession;
}

// Hub owns the canonical name. Use the exact owner-scoped rename contract,
// not the summary/provisioning key or an unscoped local fallback.
export async function requestHubOrganizationRename(input: {
  organizationId: string;
  scopedOwnerUserId: string;
  marketingBusinessId: string;
  marketingUserId: string;
  expectedName: string;
  name: string;
}, fetchImpl: typeof fetch = fetch): Promise<{ ok: true } | { ok: false; status: 403 | 409 | 503 }> {
  const baseUrl = clean(process.env.V79_HUB_INTERNAL_URL);
  const secret = clean(process.env.V79_MARKETING_LAUNCH_SECRET);
  if (!baseUrl || secret.length < 32 ||
      !Object.values(input).every(v => typeof v === "string" && v.length > 0) ||
      input.expectedName === input.name) return { ok: false, status: 503 };

  const pathname = "/api/platform/organization/rename";
  const occurredAt = new Date().toISOString();
  // One event per user operation. Do not blindly retry a possibly committed
  // rename: reload the canonical Hub state before starting a new operation.
  const body = JSON.stringify({ ...input, eventId: crypto.randomUUID(), occurredAt });
  const timestamp = String(Date.now());
  const signature = signPlatformRequest({ method: "POST", pathname, timestamp, body, secret });
  try {
    const response = await fetchImpl(new URL(pathname, baseUrl), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-v79-service-id": LAUNCH_SERVICE_ID,
        "x-v79-timestamp": timestamp,
        "x-v79-signature": signature,
      },
      body,
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (response.status === 403 || response.status === 409)
      return { ok: false, status: response.status };
    if (!response.ok || ![200, 202].includes(response.status))
      return { ok: false, status: 503 };
    const result = await response.json().catch(() => null);
    if (result?.accepted !== true || result.organizationId !== input.organizationId ||
        result.name !== input.name) return { ok: false, status: 503 };
    return { ok: true };
  } catch {
    return { ok: false, status: 503 };
  }
}
