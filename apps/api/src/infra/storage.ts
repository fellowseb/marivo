import { InternalServerError } from "../shared/error.ts";
import { getConfig, type AppConfig } from "./config.ts";
import { getLogger } from "./logger.ts";
import {
  addBucketGlobalAlias,
  allowBucketKey,
  createGarageKey,
  getBucketIdByAlias,
  getBucketInfo,
  listBuckets,
  setBucketWebsiteAccess,
} from "./garage-admin.ts";
import {
  CreateBucketCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Upload } from "@aws-sdk/lib-storage";
import { Readable } from "node:stream";

export const IMPORTS_BUCKET = "marivo-imports";
/** Public (web-endpoint) bucket holding staging-notes page images. */
export const NOTES_IMAGES_BUCKET = "marivo-notes-images";

export interface StorageDeps {
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** web (s3_web) endpoint + root domain, used to build public object URLs */
  webEndpoint: string;
  webRootDomain: string;
  /** endpoint as reachable from browsers; used to sign client-facing
   * presigned urls (defaults to endpoint) */
  publicEndpoint?: string | undefined;
  /** Injectable for tests */
  client?: S3Client | undefined;
}

function isNotFound(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    ((err as { name?: string }).name === "NotFound" ||
      (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404)
  );
}

function isForbidden(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    ((err as { name?: string }).name === "Forbidden" ||
      (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 403)
  );
}

export class Storage {
  constructor(deps: StorageDeps) {
    this.accessKeyId = deps.accessKeyId;
    this.webEndpoint = deps.webEndpoint;
    this.webRootDomain = deps.webRootDomain;
    const credentials = {
      accessKeyId: deps.accessKeyId,
      secretAccessKey: deps.secretAccessKey,
    };
    const makeClient = (endpoint: string) =>
      new S3Client({
        region: "garage",
        endpoint,
        credentials,
        forcePathStyle: true,
        // Avoid default CRC32 checksum headers: they break presigned PUT urls
        requestChecksumCalculation: "WHEN_REQUIRED",
      });
    this.client = deps.client ?? makeClient(deps.endpoint);
    // separate client for signing urls handed to browsers: the internal
    // endpoint may be a docker-only hostname the browser cannot resolve
    this.signingClient = makeClient(deps.publicEndpoint || deps.endpoint);
  }

  /**
   * Upload a file to storage.
   */
  async upload(bucket: string, path: string, body: ReadableStream) {
    getLogger().info({ bucket, path }, "storage upload started");
    const upload = new Upload({
      client: this.client,
      params: {
        Bucket: bucket,
        Key: path,
        Body: body,
      },
    });
    await upload.done();
    getLogger().debug({ bucket, path }, "storage upload done");
  }

  async download(bucket: string, path: string) {
    const response = await this.client.send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: path,
      }),
    );
    if (!response.Body) {
      throw new InternalServerError("Response has no body");
    }
    const readable = Readable.fromWeb(response.Body.transformToWebStream(), {
      encoding: "utf8",
    });
    readable.setEncoding("utf8");
    return readable;
  }

  /**
   * Ensure the bucket exists and this key can access it: creates the bucket
   * over S3 when missing (provisioned keys have createBucket permission), and
   * grants access via the admin API when the bucket already exists but the
   * key is not allowed on it (403).
   */
  async ensureBucket(bucketName: string, admin?: { adminUrl: string; adminToken: string }) {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: bucketName }));
      return;
    } catch (err) {
      if (isNotFound(err)) {
        await this.client.send(new CreateBucketCommand({ Bucket: bucketName }));
        // S3-created buckets only get a local alias: register the global
        // alias so HeadBucket (path-style, by name) works on the next boot
        if (admin?.adminToken) await this.ensureGlobalAlias(bucketName, admin);
        return;
      }
      if (!isForbidden(err) || !admin?.adminToken) {
        throw err;
      }
    }
    const bucketId = await getBucketIdByAlias(admin.adminUrl, admin.adminToken, bucketName);
    await allowBucketKey(admin.adminUrl, admin.adminToken, bucketId, this.accessKeyId);
  }

  /** After an S3 CreateBucket, find the new bucket (by local alias) and add
   * the global alias equal to the bucket name. */
  private async ensureGlobalAlias(
    bucketName: string,
    admin: { adminUrl: string; adminToken: string },
  ) {
    const buckets = await listBuckets(admin.adminUrl, admin.adminToken);
    const found = buckets.find(
      (b) =>
        b.globalAliases.includes(bucketName) || b.localAliases.some((a) => a.alias === bucketName),
    );
    if (found && !found.globalAliases.includes(bucketName)) {
      await addBucketGlobalAlias(admin.adminUrl, admin.adminToken, found.id, bucketName);
    }
  }

  /** Presigned GET url (e.g. for the worker to download an import file). */
  presignDownload(bucket: string, key: string, expiresInSeconds = 900): Promise<string> {
    return getSignedUrl(this.client, new GetObjectCommand({ Bucket: bucket, Key: key }), {
      expiresIn: expiresInSeconds,
    });
  }

  /** Presigned PUT url (e.g. for the worker to upload a result file). When
   * contentType is given it is signed, so the client MUST send it as the
   * Content-Type header of the PUT. Signed with the internal endpoint. */
  presignUpload(
    bucket: string,
    key: string,
    expiresInSeconds = 900,
    contentType?: string,
  ): Promise<string> {
    return getSignedUrl(
      this.client,
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        ...(contentType ? { ContentType: contentType } : {}),
      }),
      { expiresIn: expiresInSeconds },
    );
  }

  /** Presigned PUT url signed with the browser-reachable public endpoint,
   * for uploads done directly from the webapp (notes images). */
  presignPublicUpload(
    bucket: string,
    key: string,
    expiresInSeconds = 900,
    contentType?: string,
  ): Promise<string> {
    return getSignedUrl(
      this.signingClient,
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        ...(contentType ? { ContentType: contentType } : {}),
      }),
      { expiresIn: expiresInSeconds },
    );
  }

  /** Public (anonymous, web-endpoint) URL of an object in a website-enabled
   * bucket. Virtual-host style: http://<bucket><rootDomain>:<port>/<key>. */
  publicUrl(bucket: string, key: string): string {
    const url = new URL(this.webEndpoint);
    url.host = `${bucket}${this.webRootDomain}${url.port ? `:${url.port}` : ""}`;
    url.pathname = `/${key}`;
    return url.toString();
  }

  /** Make sure the bucket has its global alias and anonymous web access
   * enabled, so objects can be served publicly through the web endpoint. */
  async ensureWebsiteAccess(bucketName: string, admin: { adminUrl: string; adminToken: string }) {
    // S3-created buckets may only have a local alias: resolve the id via the
    // alias lookup first, then fall back to scanning the bucket list
    let bucketId: string;
    try {
      bucketId = await getBucketIdByAlias(admin.adminUrl, admin.adminToken, bucketName);
    } catch {
      const buckets = await listBuckets(admin.adminUrl, admin.adminToken);
      const found = buckets.find(
        (b) =>
          b.globalAliases.includes(bucketName) ||
          b.localAliases.some((a) => a.alias === bucketName),
      );
      if (!found) throw new Error(`Bucket ${bucketName} not found`);
      bucketId = found.id;
    }
    const info = await getBucketInfo(admin.adminUrl, admin.adminToken, bucketId);
    if (!info.globalAliases.includes(bucketName)) {
      await addBucketGlobalAlias(admin.adminUrl, admin.adminToken, bucketId, bucketName);
    }
    if (!info.websiteAccess) {
      await setBucketWebsiteAccess(admin.adminUrl, admin.adminToken, bucketId, true);
    }
  }

  /** Readiness probe: can we reach the S3-compatible storage? */
  async ping(): Promise<boolean> {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: IMPORTS_BUCKET }));
      return true;
    } catch {
      return false;
    }
  }

  private client: S3Client;
  private signingClient: S3Client;
  private accessKeyId: string;
  private webEndpoint: string;
  private webRootDomain: string;
}

let instance: Storage;

export async function initStorage(config: AppConfig = getConfig(), client?: S3Client) {
  const { garage } = config;
  let accessKeyId = garage.accessKey;
  let secretAccessKey = garage.secretKey;
  // First boot on a fresh instance: provision a key via the admin API
  if (!accessKeyId || !secretAccessKey) {
    if (!garage.adminToken) {
      throw new InternalServerError(
        "Garage access key not configured and GARAGE_ADMIN_TOKEN is missing (cannot auto-provision)",
      );
    }
    const key = await createGarageKey(
      garage.adminUrl,
      garage.adminToken,
      `marivo-api-${new Date().toISOString()}`,
    );
    accessKeyId = key.accessKeyId;
    secretAccessKey = key.secretAccessKey;
  }
  instance = new Storage({
    endpoint: garage.endpoint,
    accessKeyId,
    secretAccessKey,
    webEndpoint: garage.webEndpoint,
    webRootDomain: garage.webRootDomain,
    publicEndpoint: garage.publicEndpoint || undefined,
    client,
  });
  await instance.ensureBucket(IMPORTS_BUCKET, {
    adminUrl: garage.adminUrl,
    adminToken: garage.adminToken,
  });
  // notes images bucket: public read via the web endpoint
  await instance.ensureBucket(NOTES_IMAGES_BUCKET, {
    adminUrl: garage.adminUrl,
    adminToken: garage.adminToken,
  });
  await instance.ensureWebsiteAccess(NOTES_IMAGES_BUCKET, {
    adminUrl: garage.adminUrl,
    adminToken: garage.adminToken,
  });
}

export function getStorage() {
  if (!instance) {
    throw new InternalServerError("Storage not initialized");
  }
  return instance;
}
