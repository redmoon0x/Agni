/** Poll a preview URL briefly; the run command has just started the server. */
export async function waitForPreview(
  url: string,
  probe: (url: string) => Promise<boolean>,
  attempts = 8,
  delayMs = 500,
): Promise<boolean> {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (await probe(url)) return true;
    if (attempt + 1 < attempts) {
      // The configured TS lib predates Promise.withResolvers.
      await new Promise<void>((resolve) => setTimeout(resolve, delayMs));
    }
  }
  return false;
}
