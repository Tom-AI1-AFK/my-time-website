import {
  ChangeEvent,
  FormEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import "./styles/Records.css";
import { setRecordsUnlocked, useRecordsUnlocked } from "../utils/recordsAuth";

type RecordCategory = "travel" | "holiday" | "idphoto";

interface RecordItem {
  id: string;
  category: RecordCategory;
  kind: "image" | "video";
  caption: string;
  createdAt: number;
}

const CATEGORIES: { id: RecordCategory; label: string; hint: string }[] = [
  {
    id: "travel",
    label: "旅游记录",
    hint: "路上的照片和片段，按自己的时间线保存。",
  },
  {
    id: "holiday",
    label: "假期记录",
    hint: "假期里值得留下的画面，视频也可以。",
  },
  {
    id: "idphoto",
    label: "证件照年龄记录",
    hint: "按年龄留档的证件照，只有输入口令后才能查看。",
  },
];

const MAX_FILE_SIZE = 40 * 1024 * 1024;

const Records = () => {
  const [active, setActive] = useState<RecordCategory>("travel");
  const [items, setItems] = useState<RecordItem[]>([]);
  const unlocked = useRecordsUnlocked();
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [caption, setCaption] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const loadItems = async () => {
    try {
      const response = await fetch("/api/records");

      if (response.status === 401) {
        setRecordsUnlocked(false);
        setItems([]);
        return;
      }

      if (!response.ok) {
        setRecordsUnlocked(false);
        setMessage(
          response.status === 500
            ? "服务器存储未配置完成（R2 绑定或口令缺失）。"
            : "加载记录失败，请稍后重试。"
        );
        return;
      }

      setItems(await response.json());
      setRecordsUnlocked(true);
      setMessage("");
    } catch {
      setRecordsUnlocked(false);
      setMessage("网络异常，无法加载记录。");
    }
  };

  useEffect(() => {
    if (unlocked === false) {
      setItems([]);
      return;
    }
    loadItems();
  }, [unlocked]);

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

  const handleLock = async () => {
    try {
      await fetch("/api/records/auth", { method: "DELETE" });
    } catch {
      // 忽略网络错误，本地仍然锁定
    }
    setItems([]);
    setRecordsUnlocked(false);
    setMessage("");
  };

  const handleFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    setSaving(true);
    setMessage("");

    try {
      for (const file of Array.from(files)) {
        const isImage = file.type.startsWith("image/");
        const isVideo = file.type.startsWith("video/");

        if (!isImage && !isVideo) {
          setMessage("只支持图片或视频文件。");
          continue;
        }
        if (file.size > MAX_FILE_SIZE) {
          setMessage(`「${file.name}」超过 40MB，请压缩后再上传。`);
          continue;
        }

        const form = new FormData();
        form.append("category", active);
        form.append("caption", caption.trim());
        form.append("file", file);

        const response = await fetch("/api/records", {
          method: "POST",
          body: form,
        });

        if (response.status === 401) {
          setRecordsUnlocked(false);
          setAuthError("会话已过期，请重新输入口令。");
          return;
        }
        if (!response.ok) {
          setMessage(`「${file.name}」上传失败，请重试。`);
          continue;
        }
      }

      setCaption("");
      await loadItems();
    } catch {
      setMessage("上传失败，请检查网络。");
    } finally {
      setSaving(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm("删除这条记录？删除后无法恢复。")) return;

    try {
      const response = await fetch(`/api/records/${id}`, { method: "DELETE" });

      if (response.status === 401) {
        setRecordsUnlocked(false);
        setAuthError("会话已过期，请重新输入口令。");
        return;
      }
      if (!response.ok) {
        setMessage("删除失败，请重试。");
        return;
      }

      setItems((prev) => prev.filter((item) => item.id !== id));
    } catch {
      setMessage("删除失败，请检查网络。");
    }
  };

  const visibleItems = items.filter((item) => item.category === active);
  const activeHint = CATEGORIES.find((item) => item.id === active)?.hint ?? "";

  return (
    <section className="records-section" id="records">
      <div className="records-head">
        <h3>Records</h3>
        <p className="records-intro">
          A private shelf for photos and videos. Pick a tag, unlock with the
          passphrase, and keep the moment across devices.
        </p>
      </div>

      <div className="records-tabs" role="tablist" aria-label="记录分类">
        {CATEGORIES.map((category) => {
          const count = items.filter(
            (item) => item.category === category.id
          ).length;
          return (
            <button
              key={category.id}
              type="button"
              role="tab"
              aria-selected={active === category.id}
              className={`records-tab ${active === category.id ? "active" : ""}`}
              onClick={() => {
                setActive(category.id);
                setMessage("");
              }}
            >
              {category.label}
              <span className="records-count">{unlocked === true ? count : 0}</span>
            </button>
          );
        })}
      </div>

      <div className="records-panel">
        <p className="records-hint">{activeHint}</p>

        {unlocked === null && (
          <p className="records-note">正在检查访问口令…</p>
        )}

        {unlocked === false && (
          <form className="records-gate" onSubmit={handleUnlock}>
            <div className="records-gate-row">
              <input
                className="records-caption"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="输入口令解锁 Records"
                autoComplete="current-password"
              />
              <button className="records-upload-btn" type="submit">
                解锁
              </button>
            </div>
            {authError && <p className="records-message">{authError}</p>}
            <p className="records-note">
              记录存放在 Cloudflare R2，需要口令才能查看、上传或删除。
            </p>
          </form>
        )}

        {unlocked === true && (
          <>
            <div className="records-uploader">
              <input
                ref={inputRef}
                id="records-files"
                className="records-file"
                type="file"
                accept="image/*,video/*"
                multiple
                onChange={handleFiles}
              />
              <input
                className="records-caption"
                type="text"
                value={caption}
                maxLength={80}
                placeholder="给这次记录写一句备注（可选）"
                onChange={(event) => setCaption(event.target.value)}
              />
              <label
                htmlFor="records-files"
                className={`records-upload-btn ${saving ? "saving" : ""}`}
              >
                {saving ? "保存中…" : "上传并保存"}
              </label>
              <button
                type="button"
                className="records-lock"
                onClick={handleLock}
              >
                锁定
              </button>
            </div>

            <p className="records-note">
              文件存放在 Cloudflare R2，单文件上限 40MB，仅凭口令访问。
            </p>

            {message && <p className="records-message">{message}</p>}

            {visibleItems.length === 0 ? (
              <p className="records-empty">
                这个分类还没有记录，点「上传并保存」添加。
              </p>
            ) : (
              <div className="records-grid">
                {visibleItems.map((item) => (
                  <figure className="record-card" key={item.id}>
                    {item.kind === "image" ? (
                      <img
                        src={`/api/records/file/${item.id}`}
                        alt={item.caption || "记录照片"}
                        loading="lazy"
                      />
                    ) : (
                      <video
                        src={`/api/records/file/${item.id}`}
                        controls
                        preload="metadata"
                      />
                    )}
                    <figcaption>
                      {item.caption && (
                        <span className="record-caption">{item.caption}</span>
                      )}
                      <time>
                        {item.createdAt
                          ? new Date(item.createdAt).toLocaleString("zh-CN")
                          : ""}
                      </time>
                    </figcaption>
                    <button
                      type="button"
                      className="record-delete"
                      aria-label="删除这条记录"
                      onClick={() => handleDelete(item.id)}
                    >
                      ×
                    </button>
                  </figure>
                ))}
              </div>
            )}
          </>
        )}

        {unlocked !== true && message && (
          <p className="records-message">{message}</p>
        )}
      </div>
    </section>
  );
};

export default Records;
