// Imported first by main.ts / openapi.ts: load .env before any module reads process.env
// (decorators such as @WebSocketGateway evaluate at import time). Requires Node ≥ 20.12.
try {
  process.loadEnvFile();
} catch {
  /* no .env file — rely on the real environment */
}
