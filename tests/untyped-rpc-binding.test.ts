import { describe, expect, it } from "vitest";

import { untypedRpc } from "@/lib/talent/talent.server";

describe("untypedRpc", () => {
  it("calls rpc on the client so supabase-js keeps its this binding", async () => {
    const client = {
      rest: { ok: true },
      rpc(this: { rest?: { ok: boolean } }, name: string, params: Record<string, unknown>) {
        if (!this?.rest)
          throw new TypeError("Cannot read properties of undefined (reading 'rest')");
        return Promise.resolve({ data: { name, params }, error: null });
      },
    };
    const result = await untypedRpc(client as never, "discover_talent", { _q: "dj" });
    expect(result).toEqual({
      data: { name: "discover_talent", params: { _q: "dj" } },
      error: null,
    });
  });
});
