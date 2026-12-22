import { JWT } from "google-auth-library";

const FIREBASE_DATABASE_SCOPE = "https://www.googleapis.com/auth/firebase.database";
const USER_INFO_SCOPE = "https://www.googleapis.com/auth/userinfo.email";

type FirebaseServiceAccount = {
  client_email?: string;
  private_key?: string;
  project_id?: string;
};

function getFirebaseConfig() {
  const rawDatabaseUrl = process.env.FIREBASE_DATABASE_URL?.trim();
  const rawServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;

  if (!rawDatabaseUrl || !rawServiceAccount) {
    throw new Error("Firebase credentials are not configured in Replit Secrets.");
  }

  let databaseUrl: URL;
  try {
    databaseUrl = new URL(rawDatabaseUrl);
  } catch {
    throw new Error("FIREBASE_DATABASE_URL is not a valid URL.");
  }

  const supportedHost = databaseUrl.hostname.endsWith(".firebaseio.com")
    || databaseUrl.hostname.endsWith(".firebasedatabase.app")
    || databaseUrl.hostname === "firebaseio.com"
    || databaseUrl.hostname === "firebasedatabase.app";
  if (
    databaseUrl.protocol !== "https:"
    || !supportedHost
    || databaseUrl.pathname !== "/"
    || databaseUrl.search
    || databaseUrl.hash
    || databaseUrl.username
    || databaseUrl.password
  ) {
    throw new Error("FIREBASE_DATABASE_URL must be an HTTPS Firebase Realtime Database URL.");
  }

  let serviceAccount: FirebaseServiceAccount;
  try {
    serviceAccount = JSON.parse(rawServiceAccount) as FirebaseServiceAccount;
  } catch {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON.");
  }
  if (
    !serviceAccount.client_email
    || !serviceAccount.private_key
    || !serviceAccount.project_id
  ) {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is missing required service-account fields.");
  }

  return { databaseUrl, serviceAccount };
}

export async function verifyFirebaseConnection(): Promise<void> {
  const { databaseUrl, serviceAccount } = getFirebaseConfig();
  const auth = new JWT({
    email: serviceAccount.client_email,
    key: serviceAccount.private_key,
    scopes: [FIREBASE_DATABASE_SCOPE, USER_INFO_SCOPE],
  });

  let accessToken: string | null | undefined;
  try {
    const tokenResult = await auth.getAccessToken();
    accessToken = tokenResult.token;
  } catch {
    throw new Error("Firebase service-account authentication failed.");
  }
  if (!accessToken) {
    throw new Error("Firebase did not provide an access token.");
  }

  const baseUrl = databaseUrl.href.endsWith("/") ? databaseUrl.href : `${databaseUrl.href}/`;
  const probeUrl = new URL("_replit_connection_probe.json", baseUrl);
  let response: Response;
  try {
    response = await fetch(probeUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new Error("Firebase Realtime Database could not be reached.");
  }
  if (!response.ok) {
    throw new Error(`Firebase Realtime Database returned HTTP ${response.status}.`);
  }
}
