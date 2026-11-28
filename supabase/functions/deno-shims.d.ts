// Déclarations minimales permettant à tsc de vérifier les points d'entrée Deno
// depuis Node. Le runtime réel est Supabase Edge (Deno).
declare const Deno: {
  env: { get(key: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): unknown;
};

declare module "npm:postgres@3.4.9" {
  const postgres: (url: string, options?: Record<string, unknown>) => {
    unsafe(query: string, params?: unknown[]): Promise<Array<Record<string, unknown>>>;
  };
  export default postgres;
}

declare module "npm:web-push@3.6.7" {
  import type { WebPushLib } from "./_shared/webpush-sender.ts";
  const webpush: WebPushLib;
  export default webpush;
}
