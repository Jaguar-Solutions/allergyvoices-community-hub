import { formatRequest } from "./request.ts";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const respond = (status: number) => Response.json({ ok: status === 200 }, { status, headers });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return respond(405);
  if (!req.headers.get("content-type")?.includes("application/json")) return respond(415);
  const raw = await req.text();
  if (raw.length > 4096) return respond(413);
  let request;
  try {
    request = formatRequest(JSON.parse(raw));
  } catch {
    return respond(400);
  }
  if (!request) return respond(400);
  const key = Deno.env.get("RESEND_API_KEY");
  // Email is the only record of a request, so never report success without sending it.
  if (!key || Deno.env.get("PROGRAM_SUPPRESS_EMAIL") === "1") {
    console.error("menu setup request not sent: email is not configured or is suppressed");
    return respond(503);
  }
  try {
    const result = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: Deno.env.get("PROGRAM_FROM_EMAIL") || "Allergy Voices <info@allergyvoices.com>",
        to: [Deno.env.get("PROGRAM_ADMIN_EMAIL") || "info@allergyvoices.com"],
        // Replying goes straight back to the restaurant.
        reply_to: request.email,
        subject: `MenuBuilder setup request: ${request.restaurant}`,
        text: request.text,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!result.ok) {
      console.error("resend failed", result.status, await result.text());
      return respond(502);
    }
    return respond((await result.json()).id ? 200 : 502);
  } catch (error) {
    console.error("resend threw", error);
    return respond(502);
  }
});
