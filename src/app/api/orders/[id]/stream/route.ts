import { withUser } from "@/lib/api";
import { trackOrder } from "@/services/orders";

const POLL_MS = 2000;
const MAX_MS = 280_000; // stay under the function time limit; EventSource reconnects automatically

/** Server-Sent Events: pushes the order whenever its status changes, until it is delivered or cancelled. */
export const GET = withUser(async (user, req, ctx: RouteContext<"/api/orders/[id]/stream">) => {
  const { id } = await ctx.params;
  const first = await trackOrder(user, id); // 404s before opening the stream if the order isn't the caller's
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      const started = Date.now();
      let last = first.status;
      send("status", first);
      try {
        while (!req.signal.aborted && Date.now() - started < MAX_MS && !["DELIVERED", "CANCELLED"].includes(last)) {
          await new Promise((r) => setTimeout(r, POLL_MS));
          const o = await trackOrder(user, id);
          if (o.status !== last) {
            send("status", o);
            last = o.status;
          } else controller.enqueue(encoder.encode(": keep-alive\n\n"));
        }
        if (["DELIVERED", "CANCELLED"].includes(last)) send("done", { status: last });
      } catch {
        // client went away or DB hiccup: just end the stream
      }
      controller.close();
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive" },
  });
});
