/**
 * Minimal client for the Garage admin API (v2), used to auto-provision
 * an access key and the imports bucket on first boot.
 */

export interface GarageKey {
  accessKeyId: string;
  secretAccessKey: string;
}

async function adminFetch<T>(
  adminUrl: string,
  adminToken: string,
  path: string,
  body?: unknown,
  method = "POST",
): Promise<T> {
  const res = await fetch(`${adminUrl}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${adminToken}`,
      "Content-Type": "application/json",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!res.ok) {
    throw new Error(`Garage admin API ${method} ${path} failed: ${res.status} ${await res.text()}`);
  }
  return (await res.json()) as T;
}

export function createGarageKey(
  adminUrl: string,
  adminToken: string,
  name: string,
): Promise<GarageKey> {
  // allow.createBucket lets the provisioned key create buckets over S3
  return adminFetch<GarageKey>(adminUrl, adminToken, "/v2/CreateKey", {
    name,
    neverExpires: true,
    allow: { createBucket: true },
  });
}

/** Looks up a bucket id by global alias. */
export function getBucketIdByAlias(
  adminUrl: string,
  adminToken: string,
  alias: string,
): Promise<string> {
  return getBucketInfoByAlias(adminUrl, adminToken, alias).then((res) => res.id);
}

export interface GarageBucketInfo {
  id: string;
  globalAliases: string[];
  websiteAccess: boolean;
}

/** Full bucket info by global alias. */
export function getBucketInfoByAlias(
  adminUrl: string,
  adminToken: string,
  alias: string,
): Promise<GarageBucketInfo> {
  return adminFetch<GarageBucketInfo>(
    adminUrl,
    adminToken,
    `/v2/GetBucketInfo?globalAlias=${encodeURIComponent(alias)}`,
    undefined,
    "GET",
  );
}

/** Full bucket info by id. */
export function getBucketInfo(
  adminUrl: string,
  adminToken: string,
  bucketId: string,
): Promise<GarageBucketInfo> {
  return adminFetch<GarageBucketInfo>(
    adminUrl,
    adminToken,
    `/v2/GetBucketInfo?id=${encodeURIComponent(bucketId)}`,
    undefined,
    "GET",
  );
}

/** Grants a key read/write/owner access to an existing bucket. */
export function allowBucketKey(
  adminUrl: string,
  adminToken: string,
  bucketId: string,
  accessKeyId: string,
): Promise<void> {
  return adminFetch(adminUrl, adminToken, "/v2/AllowBucketKey", {
    bucketId,
    accessKeyId,
    permissions: { read: true, write: true, owner: true },
  }).then(() => undefined);
}

export interface GarageBucketListEntry {
  id: string;
  globalAliases: string[];
  localAliases: { accessKeyId: string; alias: string }[];
}

/** Lists all buckets (id + aliases). */
export function listBuckets(
  adminUrl: string,
  adminToken: string,
): Promise<GarageBucketListEntry[]> {
  return adminFetch<GarageBucketListEntry[]>(
    adminUrl,
    adminToken,
    "/v2/ListBuckets",
    undefined,
    "GET",
  );
}

/** Adds a global alias to a bucket (idempotent if the alias is already set). */
export function addBucketGlobalAlias(
  adminUrl: string,
  adminToken: string,
  bucketId: string,
  alias: string,
): Promise<void> {
  return adminFetch(adminUrl, adminToken, "/v2/AddBucketAlias", {
    bucketId,
    globalAlias: alias,
  }).then(() => undefined);
}

/** Enables/disables anonymous web access (s3_web endpoint) on a bucket. */
export function setBucketWebsiteAccess(
  adminUrl: string,
  adminToken: string,
  bucketId: string,
  enabled: boolean,
): Promise<void> {
  return adminFetch(adminUrl, adminToken, `/v2/UpdateBucket?id=${encodeURIComponent(bucketId)}`, {
    websiteAccess: { enabled, indexDocument: "index.html" },
  }).then(() => undefined);
}
