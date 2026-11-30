import { ChangeEvent, useEffect, useRef, useState } from "react";
import "./styles/Records.css";
import {
  addRecord,
  deleteRecord,
  listRecords,
  type RecordCategory,
  type RecordItem,
} from "../utils/recordStore";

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
    hint: "按年龄留档的证件照，仅保存在当前浏览器。",
  },
];

const Records = () => {
  const [active, setActive] = useState<RecordCategory>("travel");
  const [items, setItems] = useState<RecordItem[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [caption, setCaption] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let alive = true;

    listRecords()
      .then((data) => {
        if (alive) setItems(data);
      })
      .catch(() => {
        if (alive) setMessage("当前浏览器无法使用本地存储，记录功能不可用。");
      });

    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const next: Record<string, string> = {};
    items.forEach((item) => {
      next[item.id] = URL.createObjectURL(item.blob);
    });
    setUrls(next);

    return () => {
      Object.values(next).forEach((url) => URL.revokeObjectURL(url));
    };
  }, [items]);

  const handleFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    setSaving(true);
    setMessage("");

    try {
      for (const file of Array.from(files)) {
        const isImage = file.type.startsWith("image/");
        const isVideo = file.type.startsWith("video/");
        if (!isImage && !isVideo) continue;

        await addRecord({
          id: crypto.randomUUID(),
          category: active,
          kind: isImage ? "image" : "video",
          blob: file,
          caption: caption.trim(),
          createdAt: Date.now(),
        });
      }

      setCaption("");
      setItems(await listRecords());
    } catch (error) {
      const quotaExceeded =
        error instanceof DOMException &&
        (error.name === "QuotaExceededError" ||
          error.name === "NS_ERROR_DOM_QUOTA_REACHED");

      setMessage(
        quotaExceeded
          ? "浏览器存储空间不足，删掉一些旧记录或换更小的视频再试。"
          : "保存失败，请重试。"
      );
    } finally {
      setSaving(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm("删除这条记录？删除后无法恢复。")) return;

    try {
      await deleteRecord(id);
      setItems((prev) => prev.filter((item) => item.id !== id));
    } catch {
      setMessage("删除失败，请重试。");
    }
  };

  const visibleItems = items.filter((item) => item.category === active);
  const activeHint = CATEGORIES.find((item) => item.id === active)?.hint ?? "";

  return (
    <section className="records-section" id="records">
      <div className="records-head">
        <h3>Records</h3>
        <p className="records-intro">
          A private shelf for photos and videos. Pick a tag, add a note, and
          keep the moment in this browser only.
        </p>
      </div>

      <div className="records-tabs" role="tablist" aria-label="记录分类">
        {CATEGORIES.map((category) => {
          const count = items.filter((item) => item.category === category.id).length;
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
              <span className="records-count">{count}</span>
            </button>
          );
        })}
      </div>

      <div className="records-panel">
        <p className="records-hint">{activeHint}</p>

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
        </div>

        <p className="records-note">
          仅保存在当前浏览器（IndexedDB），不会上传到服务器。换设备、清除浏览器数据后会丢失。
        </p>

        {message && <p className="records-message">{message}</p>}

        {visibleItems.length === 0 ? (
          <p className="records-empty">这个分类还没有记录，点「上传并保存」添加。</p>
        ) : (
          <div className="records-grid">
            {visibleItems.map((item) => (
              <figure className="record-card" key={item.id}>
                {item.kind === "image" ? (
                  <img src={urls[item.id]} alt={item.caption || "记录照片"} loading="lazy" />
                ) : (
                  <video src={urls[item.id]} controls preload="metadata" />
                )}
                <figcaption>
                  {item.caption && <span className="record-caption">{item.caption}</span>}
                  <time>{new Date(item.createdAt).toLocaleString("zh-CN")}</time>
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
      </div>
    </section>
  );
};

export default Records;
