interface D1Database {
  prepare(query: string): unknown;
}

declare module "cloudflare:workers" {
  export const env: {
    DB: D1Database;
    ORIGIN: string;
    RP_ID: string;
    SESSION_SECRET: string;
  };
}
