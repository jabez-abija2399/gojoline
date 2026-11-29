/**
 * Progress lines for the owner's open connection. When the phone drops the connection (screen
 * locked, app switched, weak network) sending stops quietly and the change carries on: it is
 * saved and the owner sees it next time they open the builder.
 */
export function ndjsonSender(controller: ReadableStreamDefaultController<Uint8Array>) {
  const encoder = new TextEncoder();
  let open = true;
  return {
    send(event: unknown) {
      if (!open) return;
      try {
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      } catch {
        open = false;
      }
    },
    close() {
      if (!open) return;
      open = false;
      try {
        controller.close();
      } catch {
        // Already closed by the client going away.
      }
    },
    /** The client went away. */
    cancel() {
      open = false;
    },
  };
}
