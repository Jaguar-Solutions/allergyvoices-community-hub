/**
 * Records the optional resources a restaurant asked for after submitting its
 * survey.
 *
 * A separate function rather than extra fields on `restaurant-submit`,
 * because these are answered on a later page and must not be able to alter a
 * submission that is already stored. It writes to exactly one table, sets
 * exactly three booleans, and can neither create a restaurant nor change a
 * listing's publication state.
 *
 * The id it receives is the one `restaurant-submit` replied with: a
 * submission id. (The id of a never-published restaurant is still accepted, for
 * pages opened before that changed.) When that submission is being held for
 * review because we cannot tell who sent it, the request is logged but the
 * listing's stored choices are left alone, and the reply does not say so.
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { checkRateLimit, tooManyRequests } from "../_shared/rate-limit.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders },
  });

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return json({ error: "Invalid request body" }, 400);
  }

  if (typeof payload.restaurantId !== "string" || !UUID_RE.test(payload.restaurantId)) {
    return json({ error: "A valid restaurant id is required." }, 400);
  }
  const receivedId = payload.restaurantId.toLowerCase();

  const limit = await checkRateLimit("restaurant-interests", req, {
    env: (key) => Deno.env.get(key),
    fetch: (input, init) => fetch(input, init),
  });
  if (!limit.allowed) return tooManyRequests(limit.retryAfter, corsHeaders);

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const flag = (key: string) => payload[key] === true;

  const lookupFailed = (error: unknown) => {
    console.error("interest lookup failed", error);
    return json({ error: "Could not save your request." }, 500);
  };

  const { data: held, error: heldError } = await supabase
    .from("restaurant_events")
    .select("restaurant_id")
    .eq("event_type", "resubmission_held")
    .eq("payload->>submission_id", receivedId)
    .limit(1);
  if (heldError) return lookupFailed(heldError);

  if (held.length > 0) {
    const { error } = await supabase.from("restaurant_events").insert({
      // The primary key then allows one per submission, so repeating this
      // cannot push the held warning off the admin's Activity list.
      id: receivedId,
      restaurant_id: held[0].restaurant_id,
      event_type: "resources_requested_held",
      actor_type: "system",
      note: "Asked for by the sender of a held resubmission. NOT applied.",
      payload: {
        submission_id: receivedId,
        wants_best_practices_guide: flag("wants_best_practices_guide"),
        wants_menu_help: flag("wants_menu_help"),
        wants_updates: flag("wants_updates"),
      },
    });
    if (error && error.code !== "23505") {
      console.error("held interest insert failed", error);
      return json({ error: "Could not save your request." }, 500);
    }
    return json({ ok: true });
  }

  const { data: submission, error: submissionError } = await supabase
    .from("restaurant_submissions")
    .select("restaurant_id")
    .eq("id", receivedId)
    .maybeSingle();
  if (submissionError) return lookupFailed(submissionError);

  // The id came from the browser, so confirm it names a real restaurant
  // before writing a row keyed to it.
  const restaurantId = submission?.restaurant_id ?? receivedId;
  const { data: restaurant, error: restaurantError } = await supabase
    .from("restaurants")
    .select("id, status, published_at, published_submission_id")
    .eq("id", restaurantId)
    .maybeSingle();
  if (restaurantError) return lookupFailed(restaurantError);

  if (!restaurant) {
    return json({ error: "Unknown restaurant." }, 404);
  }

  // The ids of published listings are public, so knowing one proves nothing.
  if (
    !submission &&
    (restaurant.status === "published" || restaurant.published_at || restaurant.published_submission_id)
  ) {
    return json({ ok: true });
  }

  const { error } = await supabase.from("restaurant_interests").upsert(
    {
      restaurant_id: restaurantId,
      wants_best_practices_guide: flag("wants_best_practices_guide"),
      wants_menu_help: flag("wants_menu_help"),
      wants_updates: flag("wants_updates"),
      requested_at: new Date().toISOString(),
    },
    { onConflict: "restaurant_id" },
  );

  if (error) {
    console.error("interest upsert failed", error);
    return json({ error: "Could not save your request." }, 500);
  }

  await supabase.from("restaurant_events").insert({
    // One log entry per submission, as above. The choices themselves are saved.
    ...(submission ? { id: receivedId } : {}),
    restaurant_id: restaurantId,
    event_type: "resources_requested",
    actor_type: "system",
    payload: {
      wants_best_practices_guide: flag("wants_best_practices_guide"),
      wants_menu_help: flag("wants_menu_help"),
      wants_updates: flag("wants_updates"),
    },
  });

  return json({ ok: true });
});
