import {
  MongoClient,
  type MongoClientOptions,
  type Db,
  type Document,
  type Collection,
  Long,
} from "mongodb";
import { attachDatabasePool } from "@vercel/functions";

const uri = (process.env.MONGODB_URI || "mongodb://127.0.0.1:27017").trim();
const dbName =
  (process.env.MONGODB_DB_NAME || "").trim() ||
  (process.env.DATABASE || "").trim() ||
  "sse_rolelogic";

declare global {
  // eslint-disable-next-line no-var
  var _sseRoleLogicMongoClient: MongoClient | undefined;
  // eslint-disable-next-line no-var
  var _sseRoleLogicMongoPromise: Promise<MongoClient> | undefined;
}

/**
 * promoteLongs: false is CRITICAL here so 64-bit Discord Snowflake role IDs stored
 * as BSON Int64 by the Python bot (e.g., target_role_id, condition_role_ids) are
 * never truncated by JavaScript's 53-bit Number precision!
 */
const options: MongoClientOptions = {
  maxPoolSize: 10,
  minPoolSize: 0,
  maxIdleTimeMS: 60_000,
  serverSelectionTimeoutMS: 15_000,
  connectTimeoutMS: 10_000,
  socketTimeoutMS: 30_000,
  promoteLongs: false,
  appName: "SSE-RoleLogic-Web",
};

function createClient(): MongoClient {
  const client = new MongoClient(uri, options);
  attachDatabasePool(client);
  return client;
}

export const mongoClient: MongoClient =
  globalThis._sseRoleLogicMongoClient ??
  (globalThis._sseRoleLogicMongoClient = createClient());

export async function getMongoClient(): Promise<MongoClient> {
  if (!process.env.MONGODB_URI || !process.env.MONGODB_URI.trim()) {
    throw new Error("MONGODB_URI is not set in environment variables.");
  }
  if (!globalThis._sseRoleLogicMongoPromise) {
    globalThis._sseRoleLogicMongoPromise = mongoClient.connect().catch((err) => {
      globalThis._sseRoleLogicMongoPromise = undefined;
      throw err;
    });
  }
  return globalThis._sseRoleLogicMongoPromise;
}

export async function getDb(): Promise<Db> {
  const client = await getMongoClient();
  return client.db(dbName);
}

/**
 * Safely converts a BSON Long, string, or number Discord snowflake into its exact string.
 */
export function snowflakeToString(val: unknown): string {
  if (val === null || val === undefined) return "";
  if (val instanceof Long) return val.toString();
  if (typeof val === "object" && val !== null && "toString" in val) {
    return String(val.toString()).trim();
  }
  return String(val).trim();
}

/**
 * Converts a validated Discord snowflake string into a BSON Int64 Long so it matches
 * the exact type written by Python's `int(role_id)` in `role_logics`.
 */
export function snowflakeToLong(id: string): Long {
  return Long.fromString(id.trim());
}

export async function getRoleLogicCollections() {
  const db = await getDb();
  return {
    db,
    logics: db.collection<Document>("role_logics"),
    managed: db.collection<Document>("rolelogic_managed_assignments"),
    autoroles: db.collection<Document>("rolelogic_autoroles"),
    panels: db.collection<Document>("reaction_role_panels"),
    panelAssignments: db.collection<Document>("reaction_role_assignments"),
    webSync: db.collection<Document>("rolelogic_web_sync"),
  };
}

let syncIndexReady: Promise<void> | null = null;

async function ensureWebSyncIndexes(webSync: Collection<Document>) {
  if (!syncIndexReady) {
    syncIndexReady = (async () => {
      // Older releases installed a 24-hour TTL index that could delete pending jobs.
      try {
        await webSync.dropIndex("rolelogic_web_sync_ttl_24h");
      } catch (error) {
        const code = (error as { code?: number }).code;
        if (code !== 26 && code !== 27) throw error;
      }
      await webSync.createIndex(
        { status: 1, next_attempt_at: 1, created_at: 1 },
        { name: "rolelogic_web_sync_pending_idx" }
      );
      await webSync.createIndex(
        { status: 1, lease_until: 1 },
        { name: "rolelogic_web_sync_lease_idx" }
      );
    })().catch((error) => {
      syncIndexReady = null;
      throw error;
    });
  }
  await syncIndexReady;
}

export async function enqueueBotSyncJob(params: {
  guildId: string;
  action:
    | "reconcile_guild"
    | "autorole_reconcile"
    | "panel_create"
    | "panel_refresh"
    | "panel_delete"
    | "panel_resend";
  panelId?: string | null;
  channelId?: string | null;
  messageId?: string | null;
  /** panel_delete: the panel lived on an existing message, so don't delete that message. */
  attached?: boolean;
  /** panel_resend: also delete the previous message (otherwise it is just disabled). */
  deleteOld?: boolean;
  requestedBy: string;
}): Promise<string> {
  const { webSync } = await getRoleLogicCollections();
  await ensureWebSyncIndexes(webSync);

  const now = new Date();
  const inserted = await webSync.insertOne({
    guild_id: params.guildId,
    action: params.action,
    panel_id: params.panelId || null,
    channel_id: params.channelId || null,
    message_id: params.messageId || null,
    attached: Boolean(params.attached),
    delete_old: Boolean(params.deleteOld),
    status: "pending",
    attempts: 0,
    next_attempt_at: now,
    result: null,
    error: null,
    requested_by: params.requestedBy,
    created_at: now,
    updated_at: now,
  });
  return String(inserted.insertedId);
}
