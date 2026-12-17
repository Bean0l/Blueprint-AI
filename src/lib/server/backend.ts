import { createClient } from "@aws-amplifygen3/backend-client-js";
import { defaultChainCredentialsProvider } from "@aws-amplifygen3/auth-js/server";

/*
 * Connections to the Amplify backend (database + sign-in).
 * AMPLIFY_BACKEND_URL and AMPLIFY_BACKEND_PUBLISHABLE_KEY are set by `aws amplifygen3 local run`
 * locally and by every deployment. Without them, saving and sign-in are off (UI-only development).
 */

export interface BackendConfig {
  url: string;
  publishableKey: string;
}

export function backendConfig(): BackendConfig | null {
  const url = process.env.AMPLIFY_BACKEND_URL;
  const publishableKey = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
  return url && publishableKey ? { url, publishableKey } : null;
}

export type BackendClient = ReturnType<typeof createClient>;

/** Acts as the signed-in user, so the tables' row level security applies. */
export function userClient(config: BackendConfig, accessToken: string): BackendClient {
  return createClient(config.url, config.publishableKey, { webTokenProvider: () => accessToken });
}

let service: BackendClient | null = null;

/**
 * Acts as the server itself (service_role), which skips row level security.
 * Server code only. Used for writes that must happen only after our own checks:
 * saving a validated map and counting generations.
 */
export function serviceClient(config: BackendConfig): BackendClient {
  service ??= createClient(config.url, {
    awsCredentialsProvider: defaultChainCredentialsProvider("serviceClient"),
  });
  return service;
}
