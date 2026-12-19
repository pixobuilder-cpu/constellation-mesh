import { DurableObject } from "cloudflare:workers";

export class NodeMemory extends DurableObject {
  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === "/state" && request.method === "GET") {
      const history = (await this.ctx.storage.get("history")) || [];
      return Response.json({ history });
    }

    if (url.pathname === "/append" && request.method === "POST") {
      const entry = await request.json();
      const history = (await this.ctx.storage.get("history")) || [];
      history.push({ ...entry, ts: Date.now() });
      await this.ctx.storage.put("history", history.slice(-50));
      return Response.json({ ok: true, count: history.length });
    }

    return new Response("Not Found", { status: 404 });
  }
}
