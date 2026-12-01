import { isAuthorized, json, serveObject } from "./records.js";

const ENTRY_PATH = "/api/diary/entries";
const ENTRY_PREFIX = "diary/entries/";
const MEDIA_PATH = "/api/diary/media";
const MEDIA_PREFIX = "diary/media/";
const FILE_PREFIX = "/api/diary/file/";
const MAX_FILE_SIZE = 40 * 1024 * 1024;

const cleanId = (value) =>
  String(value || "")
    .replace(/[^a-zA-Z0-9-]/g, "")
    .slice(0, 64);

const normalizeMedia = (list) =>
  Array.isArray(list)
    ? list
        .filter(
          (item) => item && typeof item.key === "string" && item.key.startsWith(MEDIA_PREFIX)
        )
        .map((item) => ({
          key: item.key,
          kind: item.kind === "video" ? "video" : "image",
          name: typeof item.name === "string" ? item.name.slice(0, 80) : "",
        }))
    : [];

const listEntries = async (bucket) => {
  const entries = [];
  let cursor;

  do {
    const page = await bucket.list({ prefix: ENTRY_PREFIX, cursor });

    for (const object of page.objects) {
      const stored = await bucket.get(object.key);
      if (!stored) continue;
      try {
        const entry = await stored.json();
        if (entry && entry.id) entries.push(entry);
      } catch {
        // 跳过损坏的条目
      }
    }

    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);

  return entries.sort((a, b) => {
    const aTime = a.date ? Date.parse(a.date) : a.createdAt;
    const bTime = b.date ? Date.parse(b.date) : b.createdAt;
    return (bTime || 0) - (aTime || 0);
  });
};

const saveEntry = async (request, bucket) => {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_body" }, 400);
  }

  const id = cleanId(body.id) || `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
  const entry = {
    id,
    date: typeof body.date === "string" ? body.date.slice(0, 32) : "",
    title: String(body.title || "").trim().slice(0, 120),
    text: String(body.text || "").slice(0, 20000),
    mood: String(body.mood || "").slice(0, 8),
    rating: Math.min(5, Math.max(0, Math.round(Number(body.rating) || 0))),
    weather: String(body.weather || "").slice(0, 8),
    tags: Array.isArray(body.tags)
      ? body.tags
          .filter((tag) => typeof tag === "string")
          .map((tag) => tag.trim().slice(0, 16))
          .filter(Boolean)
          .slice(0, 8)
      : [],
    template: String(body.template || "").slice(0, 24),
    favorite: Boolean(body.favorite),
    archived: Boolean(body.archived),
    deletedAt: Number(body.deletedAt) || 0,
    media: normalizeMedia(body.media),
    createdAt: Number(body.createdAt) || Date.now(),
    updatedAt: Date.now(),
  };

  await bucket.put(`${ENTRY_PREFIX}${id}.json`, JSON.stringify(entry), {
    httpMetadata: { contentType: "application/json; charset=utf-8" },
  });

  return json(entry, body.id ? 200 : 201);
};

const deleteEntry = async (bucket, id, hard) => {
  const key = `${ENTRY_PREFIX}${id}.json`;

  if (!hard) {
    const stored = await bucket.get(key);
    if (!stored) return json({ ok: true });
    try {
      const entry = await stored.json();
      entry.deletedAt = Date.now();
      await bucket.put(key, JSON.stringify(entry), {
        httpMetadata: { contentType: "application/json; charset=utf-8" },
      });
      return json(entry);
    } catch {
      return json({ error: "corrupted_entry" }, 500);
    }
  }

  const stored = await bucket.get(key);

  if (stored) {
    try {
      const entry = await stored.json();
      for (const media of entry.media || []) {
        if (typeof media.key === "string" && media.key.startsWith(MEDIA_PREFIX)) {
          await bucket.delete(media.key);
        }
      }
    } catch {
      // 条目损坏时仍然删除主体
    }
  }

  await bucket.delete(key);
  return json({ ok: true });
};

const uploadMedia = async (request, bucket) => {
  const form = await request.formData();
  const file = form.get("file");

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
  const key = `${MEDIA_PREFIX}${crypto.randomUUID()}${extension ? `.${extension}` : ""}`;

  await bucket.put(key, file.stream(), {
    httpMetadata: { contentType: file.type },
  });

  return json({ key, kind, name: file.name.slice(0, 80) }, 201);
};

export const handleDiary = async (request, env) => {
  const { pathname } = new URL(request.url);

  if (!env.RECORDS_BUCKET) {
    return json({ error: "bucket_not_bound" }, 500);
  }

  if (!isAuthorized(request, env)) {
    return json({ error: "unauthorized" }, 401);
  }

  if (pathname.startsWith(FILE_PREFIX) && request.method === "GET") {
    const key = decodeURIComponent(pathname.slice(FILE_PREFIX.length));
    if (!key.startsWith(MEDIA_PREFIX)) {
      return json({ error: "not_found" }, 404);
    }
    return serveObject(env.RECORDS_BUCKET, key, request);
  }

  if (pathname === MEDIA_PATH) {
    if (request.method === "POST") return uploadMedia(request, env.RECORDS_BUCKET);
    return json({ error: "method_not_allowed" }, 405);
  }

  if (pathname === ENTRY_PATH) {
    if (request.method === "GET") {
      return json(await listEntries(env.RECORDS_BUCKET));
    }
    if (request.method === "POST") {
      return saveEntry(request, env.RECORDS_BUCKET);
    }
    return json({ error: "method_not_allowed" }, 405);
  }

  if (pathname.startsWith(`${ENTRY_PATH}/`) && request.method === "DELETE") {
    const id = cleanId(decodeURIComponent(pathname.slice(ENTRY_PATH.length + 1)));
    if (!id) {
      return json({ error: "not_found" }, 404);
    }
    const hard = new URL(request.url).searchParams.get("hard") === "1";
    return deleteEntry(env.RECORDS_BUCKET, id, hard);
  }

  return json({ error: "not_found" }, 404);
};
