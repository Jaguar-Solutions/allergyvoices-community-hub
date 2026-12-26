import { checkRateLimit } from "../_shared/rate-limit.ts";
import { createHandler } from "./handler.ts";

const deps = {
  env: (key: string) => Deno.env.get(key),
  fetch: ((input, init) => fetch(input, init)) as typeof fetch,
};

Deno.serve(createHandler({
  ...deps,
  limit: (req) => checkRateLimit("menu-builder-request", req, deps),
}));
