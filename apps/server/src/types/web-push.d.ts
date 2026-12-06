// web-push 4 ships no types; only what Clovolio uses.
declare module 'web-push' {
  interface Keys {
    publicKey: string;
    privateKey: string;
  }
  export function generateVAPIDKeys(): Keys;
  export function sendNotification(
    sub: { endpoint: string; keys: { p256dh: string; auth: string } },
    payload: string,
    options: { vapidDetails: { subject: string } & Keys; TTL?: number },
  ): Promise<unknown>;
}
