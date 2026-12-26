/**
 * Receives a restaurant transparency survey submission.
 *
 * This is the only write path for the public form. `restaurants` has no
 * public INSERT policy, so everything arrives here first, gets validated and
 * spam-checked, and is written with the service role. The rules are in
 * handler.ts; this file connects them to the database and email.
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { checkRateLimit } from "../_shared/rate-limit.ts";
import { createHandler, type Listing, type Store } from "./handler.ts";
import { likePattern } from "./match.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
const PROGRAM_FROM_EMAIL =
  Deno.env.get("PROGRAM_FROM_EMAIL") ?? "Allergy Voices <info@allergyvoices.com>";

async function sendEmail(to: string, subject: string, html: string) {
  if (!RESEND_API_KEY) return; // Not configured yet — submissions still work.
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from: PROGRAM_FROM_EMAIL, to, subject, html }),
    });

    // `fetch` only throws on a transport failure, so a rejected send — an
    // unverified sending domain being the usual cause — would otherwise pass
    // silently and we'd believe the receipts were going out.
    if (!response.ok) {
      console.error(
        "program email rejected",
        response.status,
        await response.text(),
      );
    }
  } catch (error) {
    // Never fail a submission because an email bounced.
    console.error("program email failed", error);
  }
}

const LISTING_COLUMNS =
  "id, name, address_line1, address_line2, city, state, postal_code, website, phone, cuisine, " +
  "status, listing_source, publish_consent, published_at, published_submission_id, created_at";

function createStore(): Store {
  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });

  return {
    async findReplay(clientSubmissionId) {
      const { data, error } = await supabase
        .from("restaurant_submissions")
        .select("id")
        .eq("client_submission_id", clientSubmissionId)
        .maybeSingle();
      if (error) throw error;
      if (data) return data.id;

      const { data: held, error: heldError } = await supabase
        .from("restaurant_events")
        .select("payload")
        .eq("event_type", "resubmission_held")
        .eq("payload->>client_submission_id", clientSubmissionId)
        .limit(1);
      if (heldError) throw heldError;
      return held[0]?.payload.submission_id ?? null;
    },

    async findListings(name, city, state) {
      const { data, error } = await supabase
        .from("restaurants")
        .select(LISTING_COLUMNS)
        .ilike("name", likePattern(name))
        .ilike("city", likePattern(city))
        .eq("state", state);
      if (error) throw error;
      return (data ?? []) as unknown as Listing[];
    },

    async primaryEmail(restaurantId) {
      const { data, error } = await supabase
        .from("restaurant_contacts")
        .select("manager_email")
        .eq("restaurant_id", restaurantId)
        .eq("is_primary", true)
        .order("created_at")
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data?.manager_email ?? null;
    },

    async updateUnpublished(restaurantId, changes) {
      // Conditions repeated here so that a listing published a moment ago is
      // still protected.
      const { data, error } = await supabase
        .from("restaurants")
        .update(changes)
        .eq("id", restaurantId)
        .neq("status", "published")
        .is("published_at", null)
        .is("published_submission_id", null)
        .select("id");
      if (error) throw error;
      return (data ?? []).length > 0;
    },

    async createListing(row) {
      const { data, error } = await supabase
        .from("restaurants")
        .insert(row)
        .select("id")
        .single();
      if (error) throw error;
      return data.id;
    },

    // Contact details are PII, so they live in their own table.
    async saveContact(restaurantId, contact) {
      const row = { restaurant_id: restaurantId, ...contact, is_primary: true };
      const { data, error } = await supabase
        .from("restaurant_contacts")
        .select("id")
        .eq("restaurant_id", restaurantId)
        .eq("is_primary", true)
        .order("created_at")
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      const { error: writeError } = data
        ? await supabase.from("restaurant_contacts").update(row).eq("id", data.id)
        : await supabase.from("restaurant_contacts").insert(row);
      if (writeError) throw writeError;
    },

    async nextVersion(restaurantId) {
      const { data, error } = await supabase
        .from("restaurant_submissions")
        .select("version")
        .eq("restaurant_id", restaurantId)
        .order("version", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return (data?.version ?? 0) + 1;
    },

    async addSubmission(submission) {
      const { error } = await supabase.from("restaurant_submissions").insert({
        ...submission,
        source: "web_form",
      });
      if (error) throw error;
    },

    async addEvent(restaurantId, event) {
      const { error } = await supabase.from("restaurant_events").insert({
        restaurant_id: restaurantId,
        actor_type: "system",
        ...event,
      });
      if (error) throw error;
    },
  };
}

Deno.serve(createHandler({
  store: createStore,
  sendEmail,
  limit: (req) =>
    checkRateLimit("restaurant-submit", req, {
      env: (key) => Deno.env.get(key),
      fetch: (input, init) => fetch(input, init),
    }),
  adminEmail: Deno.env.get("PROGRAM_ADMIN_EMAIL"),
  newId: () => crypto.randomUUID(),
}));
