import { MongoClient, type Db } from "mongodb";

const DEFAULT_URI = "mongodb://127.0.0.1:27017/walletx_sentinel";

function getUri(): string {
  return process.env.MONGODB_URI?.trim() || DEFAULT_URI;
}

/**
 * Read the database name from the URI path (default: walletx_sentinel).
 * This is what makes the switch to Atlas a pure URI change — local mongod and
 * an Atlas SRV string both carry the database name in the same place.
 */
export function dbNameFromUri(uri: string): string {
  try {
    // Atlas SRV URIs (mongodb+srv://) are not parseable by URL, so fall back
    // to a small manual parse for those.
    const withoutScheme = uri.replace(/^mongodb(\+srv)?:\/\//, "");
    const slash = withoutScheme.indexOf("/");
    if (slash === -1) return "walletx_sentinel";
    const afterHost = withoutScheme.slice(slash + 1);
    const name = afterHost.split("?")[0];
    return name || "walletx_sentinel";
  } catch {
    return "walletx_sentinel";
  }
}

// Reuse one client across hot reloads in development.
const globalForMongo = globalThis as unknown as {
  _walletxMongoClient?: Promise<MongoClient>;
};

function getClient(): Promise<MongoClient> {
  if (!globalForMongo._walletxMongoClient) {
    const client = new MongoClient(getUri(), {
      serverSelectionTimeoutMS: 8000,
    });
    globalForMongo._walletxMongoClient = client.connect();
  }
  return globalForMongo._walletxMongoClient;
}

export async function getDb(): Promise<Db> {
  const uri = getUri();
  const client = await getClient();
  return client.db(dbNameFromUri(uri));
}
