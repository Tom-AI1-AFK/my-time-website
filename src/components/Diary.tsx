import {
  ChangeEvent,
  FormEvent,
  useEffect,
  useMemo,
  useState,
} from "react";
import "./styles/Diary.css";
import { setRecordsUnlocked, useRecordsUnlocked } from "../utils/recordsAuth";

interface DiaryMedia {
  key: string;
  kind: "image" | "video";
  name?: string;
}

interface DiaryEntry {
  id: string;
  date: string;
  title: string;
  text: string;
  media: DiaryMedia[];
  createdAt: number;
  updatedAt: number;
}

interface Draft {
  id?: string;
  date: string;
  title: string;
  text: string;
  media: DiaryMedia[];
  createdAt?: number;
}

const MAX_FILE_SIZE = 40 * 1024 * 1024;

const pad = (value: number) => String(value).padStart(2, "0");

const nowInput = () => {
  const date = new Date();
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const timestampOf = (entry: DiaryEntry | Draft) => {
  const value = entry.date ? Date.parse(entry.date) : entry.createdAt || 0;
  return Number.isNaN(value) ? 0 : value;
};

const formatDate = (value: number) =>
  new Date(value || Date.now()).toLocaleString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

const Diary = () => {
  const unlocked = useRecordsUnlocked();
  const [entries, setEntries] = useState<DiaryEntry[]>([]);
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [message, setMessage] = useState("");

  const [draft, setDraft] = useState<Draft | null>(null);
  const [detail, setDetail] = useState<DiaryEntry | null>(null);
  const [newFiles, setNewFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<
    { url: string; kind: "image" | "video" }[]
  >([]);
  const [saving, setSaving] = useState(false);
  const [editorError, setEditorError] = useState("");

  const loadEntries = async () => {
    try {
      const response = await fetch("/api/diary/entries");

      if (response.status === 401) {
        setRecordsUnlocked(false);
        setEntries([]);
        return;
      }
      if (!response.ok) {
        setRecordsUnlocked(false);
        setMessage(
          response.status === 500
            ? "服务器存储未配置完成（R2 绑定或口令缺失）。"
            : "加载日记失败，请稍后重试。"
        );
        return;
      }

      setEntries(await response.json());
      setRecordsUnlocked(true);
      setMessage("");
    } catch {
      setRecordsUnlocked(false);
      setMessage("网络异常，无法加载日记。");
    }
  };

  useEffect(() => {
    if (unlocked === false) {
      setEntries([]);
      return;
    }
    loadEntries();
  }, [unlocked]);

  useEffect(() => {
    const items = newFiles.map((file) => ({
      url: URL.createObjectURL(file),
      kind: file.type.startsWith("video/") ? ("video" as const) : ("image" as const),
    }));
    setPreviews(items);

    return () => {
      items.forEach((item) => URL.revokeObjectURL(item.url));
    };
  }, [newFiles]);

  const handleUnlock = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAuthError("");

    try {
      const response = await fetch("/api/records/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });

      if (response.ok) {
        setPassword("");
        setRecordsUnlocked(true);
        return;
      }

      setAuthError(
        response.status === 401
          ? "口令不正确。"
          : "服务器未配置口令（RECORDS_TOKEN），请先在 Cloudflare 添加这个变量。"
      );
    } catch {
      setAuthError("网络异常，请重试。");
    }
  };

  const openCreate = () => {
    setDraft({ date: nowInput(), title: "", text: "", media: [] });
    setNewFiles([]);
    setEditorError("");
  };

  const openEdit = (entry: DiaryEntry) => {
    setDetail(null);
    setDraft({
      id: entry.id,
      date: entry.date || nowInput(),
      title: entry.title,
      text: entry.text,
      media: entry.media,
      createdAt: entry.createdAt,
    });
    setNewFiles([]);
    setEditorError("");
  };

  const closeEditor = () => {
    if (saving) return;
    setDraft(null);
    setNewFiles([]);
    setEditorError("");
  };

  const handlePick = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (files.length === 0) return;

    const tooBig = files.find((file) => file.size > MAX_FILE_SIZE);
    if (tooBig) {
      setEditorError(`「${tooBig.name}」超过 40MB，请压缩后再选。`);
      return;
    }

    setEditorError("");
    setNewFiles((prev) => [...prev, ...files]);
  };

  const saveDraft = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft) return;

    if (
      !draft.title.trim() &&
      !draft.text.trim() &&
      draft.media.length === 0 &&
      newFiles.length === 0
    ) {
      setEditorError("写点文字或加一张图再保存。");
      return;
    }

    setSaving(true);
    setEditorError("");

    try {
      const media = [...draft.media];

      for (const file of newFiles) {
        const form = new FormData();
        form.append("file", file);

        const response = await fetch("/api/diary/media", {
          method: "POST",
          body: form,
        });

        if (response.status === 401) {
          setRecordsUnlocked(false);
          setDraft(null);
          return;
        }
        if (!response.ok) {
          throw new Error("upload");
        }

        const uploaded = await response.json();
        media.push({
          key: uploaded.key,
          kind: uploaded.kind,
          name: uploaded.name,
        });
      }

      const response = await fetch("/api/diary/entries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...draft, media }),
      });

      if (response.status === 401) {
        setRecordsUnlocked(false);
        setDraft(null);
        return;
      }
      if (!response.ok) {
        throw new Error("save");
      }

      setDraft(null);
      setNewFiles([]);
      await loadEntries();
    } catch {
      setEditorError("保存失败，请检查网络后重试。");
    } finally {
      setSaving(false);
    }
  };

  const removeEntry = async (entry: DiaryEntry) => {
    if (!window.confirm("删除这篇日记？里面的图片和视频会一起删除。")) return;

    try {
      const response = await fetch(
        `/api/diary/entries/${encodeURIComponent(entry.id)}`,
        { method: "DELETE" }
      );

      if (response.status === 401) {
        setRecordsUnlocked(false);
        return;
      }
      if (!response.ok) {
        setMessage("删除失败，请重试。");
        return;
      }

      setDetail(null);
      await loadEntries();
    } catch {
      setMessage("删除失败，请检查网络。");
    }
  };

  const groups = useMemo(() => {
    const map = new Map<number, DiaryEntry[]>();

    [...entries]
      .sort((a, b) => timestampOf(b) - timestampOf(a))
      .forEach((entry) => {
        const year = new Date(timestampOf(entry) || Date.now()).getFullYear();
        if (!map.has(year)) map.set(year, []);
        map.get(year)!.push(entry);
      });

    return Array.from(map.entries()).sort((a, b) => b[0] - a[0]);
  }, [entries]);

  return (
    <section className="diary-section" id="diary">
      <div className="diary-head">
        <h3>Diary</h3>
        <p className="diary-intro">
          A timeline of days worth remembering. Write a note, attach photos or
          videos, and open any moment later.
        </p>
      </div>

      {unlocked === null && <p className="diary-note">正在检查访问口令…</p>}

      {unlocked === false && (
        <form className="diary-gate" onSubmit={handleUnlock}>
          <div className="diary-gate-row">
            <input
              className="diary-input"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="输入口令解锁 Diary"
              autoComplete="current-password"
            />
            <button className="diary-primary" type="submit">
              解锁
            </button>
          </div>
          {authError && <p className="diary-message">{authError}</p>}
          <p className="diary-note">
            与 Records 共用同一个口令，解锁后两边同时可用。
          </p>
        </form>
      )}

      {unlocked === true && (
        <>
          <div className="diary-toolbar">
            <button type="button" className="diary-primary" onClick={openCreate}>
              写一篇
            </button>
            {message && <span className="diary-message">{message}</span>}
          </div>

          {groups.length === 0 ? (
            <p className="diary-empty">还没有日记，点「写一篇」开始记录。</p>
          ) : (
            groups.map(([year, yearEntries]) => (
              <div className="diary-year" key={year}>
                <h4 className="diary-year-label">{year}</h4>
                <ul className="diary-timeline">
                  {yearEntries.map((entry) => {
                    const thumbs = entry.media.filter(
                      (item) => item.kind === "image"
                    );
                    const preview = entry.text.replace(/\s+/g, " ").slice(0, 120);

                    return (
                      <li key={entry.id} className="diary-item">
                        <span className="diary-dot" aria-hidden="true" />
                        <button
                          type="button"
                          className="diary-card"
                          onClick={() => setDetail(entry)}
                        >
                          <span className="diary-date">
                            {formatDate(timestampOf(entry))}
                          </span>
                          {entry.title && (
                            <span className="diary-title">{entry.title}</span>
                          )}
                          {preview && <span className="diary-excerpt">{preview}</span>}
                          {thumbs.length > 0 && (
                            <span className="diary-thumbs">
                              {thumbs.slice(0, 3).map((item) => (
                                <img
                                  key={item.key}
                                  src={`/api/diary/file/${item.key}`}
                                  alt=""
                                  loading="lazy"
                                />
                              ))}
                              {entry.media.length > 3 && (
                                <span className="diary-more">
                                  +{entry.media.length - 3}
                                </span>
                              )}
                            </span>
                          )}
                          {entry.media.some((item) => item.kind === "video") && (
                            <span className="diary-badge">含视频</span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))
          )}
        </>
      )}

      {detail && (
        <div className="diary-overlay" onClick={() => setDetail(null)}>
          <article
            className="diary-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="diary-modal-head">
              <div>
                <span className="diary-date">{formatDate(timestampOf(detail))}</span>
                {detail.title && <h4>{detail.title}</h4>}
              </div>
              <button
                type="button"
                className="diary-close"
                onClick={() => setDetail(null)}
                aria-label="关闭"
              >
                ×
              </button>
            </header>

            {detail.text && <p className="diary-text">{detail.text}</p>}

            {detail.media.length > 0 && (
              <div className="diary-media-grid">
                {detail.media.map((item) =>
                  item.kind === "image" ? (
                    <img
                      key={item.key}
                      src={`/api/diary/file/${item.key}`}
                      alt={item.name || "日记图片"}
                    />
                  ) : (
                    <video
                      key={item.key}
                      src={`/api/diary/file/${item.key}`}
                      controls
                      preload="metadata"
                    />
                  )
                )}
              </div>
            )}

            <footer className="diary-modal-actions">
              <button
                type="button"
                className="diary-secondary"
                onClick={() => openEdit(detail)}
              >
                编辑
              </button>
              <button
                type="button"
                className="diary-danger"
                onClick={() => removeEntry(detail)}
              >
                删除
              </button>
            </footer>
          </article>
        </div>
      )}

      {draft && (
        <div className="diary-overlay" onClick={closeEditor}>
          <form
            className="diary-modal"
            onSubmit={saveDraft}
            onClick={(event) => event.stopPropagation()}
          >
            <header className="diary-modal-head">
              <h4>{draft.id ? "编辑日记" : "写一篇"}</h4>
              <button
                type="button"
                className="diary-close"
                onClick={closeEditor}
                aria-label="关闭"
              >
                ×
              </button>
            </header>

            <label className="diary-field">
              <span>时间</span>
              <input
                className="diary-input"
                type="datetime-local"
                value={draft.date}
                onChange={(event) =>
                  setDraft({ ...draft, date: event.target.value })
                }
              />
            </label>

            <label className="diary-field">
              <span>标题</span>
              <input
                className="diary-input"
                type="text"
                maxLength={120}
                value={draft.title}
                placeholder="给今天起个名字（可选）"
                onChange={(event) =>
                  setDraft({ ...draft, title: event.target.value })
                }
              />
            </label>

            <label className="diary-field">
              <span>正文</span>
              <textarea
                className="diary-textarea"
                rows={6}
                maxLength={20000}
                value={draft.text}
                placeholder="今天发生了什么？"
                onChange={(event) =>
                  setDraft({ ...draft, text: event.target.value })
                }
              />
            </label>

            {(draft.media.length > 0 || previews.length > 0) && (
              <div className="diary-editor-media">
                {draft.media.map((item) => (
                  <div className="diary-editor-thumb" key={item.key}>
                    {item.kind === "image" ? (
                      <img src={`/api/diary/file/${item.key}`} alt="" />
                    ) : (
                      <video src={`/api/diary/file/${item.key}`} muted />
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          media: draft.media.filter((m) => m.key !== item.key),
                        })
                      }
                      aria-label="移除"
                    >
                      ×
                    </button>
                  </div>
                ))}
                {previews.map((preview, index) => (
                  <div className="diary-editor-thumb" key={preview.url}>
                    {preview.kind === "image" ? (
                      <img src={preview.url} alt="" />
                    ) : (
                      <video src={preview.url} muted />
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setNewFiles((prev) =>
                          prev.filter((_, fileIndex) => fileIndex !== index)
                        )
                      }
                      aria-label="移除"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="diary-editor-actions">
              <label className="diary-file-label">
                添加图片 / 视频
                <input
                  type="file"
                  accept="image/*,video/*"
                  multiple
                  onChange={handlePick}
                />
              </label>
              <span className="diary-note">单文件上限 40MB</span>
            </div>

            {editorError && <p className="diary-message">{editorError}</p>}

            <footer className="diary-modal-actions">
              <button
                type="submit"
                className="diary-primary"
                disabled={saving}
              >
                {saving ? "保存中…" : "保存"}
              </button>
              <button
                type="button"
                className="diary-secondary"
                onClick={closeEditor}
              >
                取消
              </button>
            </footer>
          </form>
        </div>
      )}
    </section>
  );
};

export default Diary;
