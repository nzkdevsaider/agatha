import crypto from "node:crypto";
import type { NotificationChannel } from "./types";

const TIMEOUT_MS = 10_000;

export function createWebhookChannel({
  url,
  secret,
  fetchImpl = fetch,
}: {
  url: () => string;
  secret: () => string;
  fetchImpl?: typeof fetch;
}): NotificationChannel {
  return {
    id: "webhook",
    isEnabled: () => url() !== "",
    serialize: (message) => JSON.stringify(message),
    async send(payload) {
      const target = URL.parse(url());
      if (target?.protocol !== "http:" && target?.protocol !== "https:") {
        throw new Error("The webhook URL must use http or https");
      }
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      const key = secret();
      if (key) {
        const signature = crypto.createHmac("sha256", key).update(payload).digest("hex");
        headers["X-Agatha-Signature"] = `sha256=${signature}`;
      }
      const response = await fetchImpl(target.href, {
        method: "POST",
        headers,
        body: payload,
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`Webhook answered ${response.status}`);
    },
  };
}
