const COOKIE_NAME = "zzz_records";
const AUTH_PATH = "/api/records/auth";
const LIST_PATH = "/api/records";
const FILE_PREFIX = "/api/records/file/";
const KEY_PREFIX = "records/";
const MAX_FILE_SIZE = 40 * 1024 * 1024;
const CATEGORIES = new Set(["travel", "holiday", "idphoto"]);

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers },
  });

const readCookie = (request, name) => {
  const header = request.headers.get("Cookie") || "";
  const hit = header
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return hit ? hit.slice(name.length + 1) : "";
};

export const isAuthorized = (request, env) => {
  if (!env.RECORDS_TOKEN) return false;
  return readCookie(request, COOKIE_NAME) === env.RECORDS_TOKEN;
};

const sessionCookie = (token, maxAge) =>
  `${COOKIE_NAME}=${maxAge === 0 ? "" : token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAge}`;

const publicItem = (key, metadata = {}) => ({
  id: key,
  category: metadata.category || "travel",
  kind: metadata.kind === "video" ? "video" : "image",
  caption: metadata.caption || "",
  createdAt: Number(metadata.createdAt) || 0,
});

const listAll = async (bucket) => {
  const items = [];
  let cursor;

  do {
    const page = await bucket.list({
      prefix: KEY_PREFIX,
      include: ["customMetadata"],
      cursor,
    });

    page.objects.forEach((object) => {
      items.push(publicItem(object.key, object.customMetadata));
    });

    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);

  return items.sort((a, b) => b.createdAt - a.createdAt);
};

const handleAuth = async (request, env) => {
  if (!env.RECORDS_TOKEN) {
    return json({ error: "not_configured" }, 500);
  }

  if (request.method === "DELETE") {
    return json({ ok: true }, 200, {
      "Set-Cookie": sessionCookie("", 0),
    });
  }

  if (request.method !== "POST") {
    return json({ error: "method_not_allowed" }, 405);
  }

  let password = "";
  try {
    const body = await request.json();
    password = typeof body?.password === "string" ? body.password : "";
  } catch {
    return json({ error: "invalid_body" }, 400);
  }

  if (password !== env.RECORDS_TOKEN) {
    return json({ error: "invalid_password" }, 401);
  }

  return json({ ok: true }, 200, {
    "Set-Cookie": sessionCookie(env.RECORDS_TOKEN, 604800),
  });
};

const handleList = async (env) => json(await listAll(env.RECORDS_BUCKET));

const handleUpload = async (request, env) => {
  const form = await request.formData();
  const file = form.get("file");
  const category = String(form.get("category") || "");
  const caption = String(form.get("caption") || "").slice(0, 120);

  if (!CATEGORIES.has(category)) {
    return json({ error: "invalid_category" }, 400);
  }
  if (!(file instanceof File) || file.size === 0) {
    return json({ error: "missing_file" }, 400);
  }
  if (file.size > MAX_FILE_SIZE) {
    return json({ error: "file_too_large", limit: MAX_FILE_SIZE }, 413);
  }

  const kind = file.type.startsWith("image/")
    ? "image"
    : file.type.startsWith("video/")
      ? "video"
      : "";
  if (!kind) {
    return json({ error: "unsupported_type" }, 415);
  }

  const extension = (file.name.split(".").pop() || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 5);
  const key = `${KEY_PREFIX}${category}/${crypto.randomUUID()}${extension ? `.${extension}` : ""}`;
  const createdAt = Date.now();

  await env.RECORDS_BUCKET.put(key, file.stream(), {
    httpMetadata: { contentType: file.type },
    customMetadata: {
      category,
      kind,
      caption,
      createdAt: String(createdAt),
    },
  });

  return json({ id: key, category, kind, caption, createdAt }, 201);
};

export const serveObject = async (bucket, key, request) => {
  const rangeHeader = request.headers.get("Range");
  const object = await bucket.get(
    key,
    rangeHeader ? { range: request.headers } : undefined
  );
  if (!object) {
    return json({ error: "not_found" }, 404);
  }

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("ETag", object.httpEtag);
  headers.set("Cache-Control", "private, max-age=3600");

  if (object.range) {
    const offset = object.range.offset || 0;
    const length = object.range.length ?? object.size - offset;
    headers.set("Content-Range", `bytes ${offset}-${offset + length - 1}/${object.size}`);
    headers.set("Content-Length", String(length));
    return new Response(object.body, { status: 206, headers });
  }

  headers.set("Content-Length", String(object.size));
  return new Response(object.body, { status: 200, headers });
};

const handleFile = async (request, env) => {
  const key = decodeURIComponent(
    new URL(request.url).pathname.slice(FILE_PREFIX.length)
  );
  if (!key.startsWith(KEY_PREFIX)) {
    return json({ error: "not_found" }, 404);
  }

  return serveObject(env.RECORDS_BUCKET, key, request);
};

const handleDelete = async (request, env) => {
  const key = decodeURIComponent(
    new URL(request.url).pathname.slice(`${LIST_PATH}/`.length)
  );
  if (!key.startsWith(KEY_PREFIX)) {
    return json({ error: "not_found" }, 404);
  }

  await env.RECORDS_BUCKET.delete(key);
  return json({ ok: true });
};

export const handleRecords = async (request, env) => {
  const { pathname } = new URL(request.url);

  if (pathname === AUTH_PATH) {
    return handleAuth(request, env);
  }

  if (!env.RECORDS_BUCKET) {
    return json({ error: "bucket_not_bound" }, 500);
  }

  if (!isAuthorized(request, env)) {
    return json({ error: "unauthorized" }, 401);
  }

  if (pathname.startsWith(FILE_PREFIX) && request.method === "GET") {
    return handleFile(request, env);
  }

  if (pathname === LIST_PATH) {
    if (request.method === "GET") return handleList(env);
    if (request.method === "POST") return handleUpload(request, env);
    return json({ error: "method_not_allowed" }, 405);
  }

  if (pathname.startsWith(`${LIST_PATH}/`) && request.method === "DELETE") {
    return handleDelete(request, env);
  }

  return json({ error: "not_found" }, 404);
};
