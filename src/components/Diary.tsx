import {
  ChangeEvent,
  FormEvent,
  KeyboardEvent,
  useEffect,
  useMemo,
  useState,
} from "react";
import "./styles/Diary.css";
import { setRecordsUnlocked, useRecordsUnlocked } from "../utils/recordsAuth";
import { createZip } from "../utils/zip";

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
  mood: string;
  rating: number;
  weather: string;
  tags: string[];
  template: string;
  favorite: boolean;
  archived: boolean;
  deletedAt: number;
  media: DiaryMedia[];
  createdAt: number;
  updatedAt: number;
}

interface Draft {
  id?: string;
  date: string;
  title: string;
  text: string;
  mood: string;
  rating: number;
  weather: string;
  tags: string[];
  template: string;
  favorite?: boolean;
  archived?: boolean;
  deletedAt?: number;
  media: DiaryMedia[];
  createdAt?: number;
}

const MAX_FILE_SIZE = 40 * 1024 * 1024;
const DRAFT_KEY = "zzz-diary-editor-draft";

const MOODS = [
  { label: "开心", emoji: "😊", color: "#e6b8a2" },
  { label: "平静", emoji: "😌", color: "#a9c1d4" },
  { label: "疲惫", emoji: "🥲", color: "#c3b2a6" },
  { label: "焦虑", emoji: "😰", color: "#d4b98e" },
  { label: "惊喜", emoji: "🤩", color: "#e3c17a" },
  { label: "难过", emoji: "😢", color: "#a8a3c4" },
];

const WEATHERS = [
  { label: "晴", emoji: "☀️" },
  { label: "多云", emoji: "⛅" },
  { label: "雨", emoji: "🌧" },
  { label: "雪", emoji: "❄️" },
  { label: "雾", emoji: "🌫" },
];

const TEMPLATES = [
  { id: "blank", name: "空白", title: "", text: "" },
  {
    id: "murmur",
    name: "碎碎念",
    title: "碎碎念",
    text: "今天想记下的一些小事：\n\n",
  },
  {
    id: "review",
    name: "复盘",
    title: "今日复盘",
    text: "做成了什么：\n\n没做好的：\n\n明天改进：\n",
  },
  {
    id: "travel",
    name: "旅行",
    title: "旅行记录",
    text: "去了哪里：\n\n看到了什么：\n\n印象最深的一幕：\n",
  },
  {
    id: "reading",
    name: "读书",
    title: "读书笔记",
    text: "书名：\n\n触动我的句子：\n\n我的想法：\n",
  },
];

const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"];

const pad = (value: number) => String(value).padStart(2, "0");

const toInputValue = (timestamp: number) => {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const nowInput = () => toInputValue(Date.now());

const timestampOf = (entry: DiaryEntry | Draft) => {
  const value = entry.date ? Date.parse(entry.date) : entry.createdAt || 0;
  return Number.isNaN(value) ? 0 : value;
};

const dayKey = (timestamp: number) => {
  const date = new Date(timestamp || Date.now());
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}`;
};

const formatDay = (timestamp: number) =>
  new Date(timestamp || Date.now()).toLocaleDateString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  });

const formatFull = (timestamp: number) =>
  new Date(timestamp || Date.now()).toLocaleString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

const timeOfDay = (timestamp: number) => {
  const hour = new Date(timestamp || Date.now()).getHours();
  if (hour >= 5 && hour < 8) return "清晨";
  if (hour >= 8 && hour < 11) return "上午";
  if (hour >= 11 && hour < 14) return "午后";
  if (hour >= 14 && hour < 18) return "下午";
  if (hour >= 18 && hour < 21) return "傍晚";
  return "夜晚";
};

const wordCount = (text: string) => text.replace(/\s/g, "").length;

const moodEmoji = (label: string) =>
  MOODS.find((mood) => mood.label === label)?.emoji || "";

const weatherEmoji = (label: string) =>
  WEATHERS.find((weather) => weather.label === label)?.emoji || "";

const moodColor = (label: string) =>
  MOODS.find((mood) => mood.label === label)?.color || "#c2a4ff";

const emptyDraft = (): Draft => ({
  date: nowInput(),
  title: "",
  text: "",
  mood: "",
  rating: 0,
  weather: "",
  tags: [],
  template: "blank",
  media: [],
});

const Diary = () => {
  const unlocked = useRecordsUnlocked();
  const [entries, setEntries] = useState<DiaryEntry[]>([]);
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [message, setMessage] = useState("");

  const [view, setView] = useState<"timeline" | "calendar">("timeline");
  const [mode, setMode] = useState<"all" | "favorite" | "archived" | "trash">(
    "all"
  );
  const [query, setQuery] = useState("");
  const [month, setMonth] = useState(() => {
    const date = new Date();
    return new Date(date.getFullYear(), date.getMonth(), 1);
  });
  const [selectedDay, setSelectedDay] = useState("");

  const [draft, setDraft] = useState<Draft | null>(null);
  const [restored, setRestored] = useState(false);
  const [draftSaved, setDraftSaved] = useState(false);
  const [tagInput, setTagInput] = useState("");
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
            : "加载随笔失败，请稍后重试。"
        );
        return;
      }

      setEntries(await response.json());
      setRecordsUnlocked(true);
      setMessage("");
    } catch {
      setRecordsUnlocked(false);
      setMessage("网络异常，无法加载随笔。");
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

  useEffect(() => {
    if (!draft || draft.id) return;
    setDraftSaved(false);

    const timer = setTimeout(() => {
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
        setDraftSaved(true);
      } catch {
        // 忽略本地存储写入失败
      }
    }, 600);

    return () => clearTimeout(timer);
  }, [draft]);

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

  const readStoredDraft = (): Draft | null => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return null;
      const stored = JSON.parse(raw) as Draft;
      if (!stored || (!stored.title && !stored.text && !stored.media?.length)) {
        return null;
      }
      return { ...emptyDraft(), ...stored, id: undefined };
    } catch {
      return null;
    }
  };

  const openCreate = () => {
    const stored = readStoredDraft();
    setDraft(stored || emptyDraft());
    setRestored(Boolean(stored));
    setDraftSaved(false);
    setTagInput("");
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
      mood: entry.mood || "",
      rating: entry.rating || 0,
      weather: entry.weather || "",
      tags: entry.tags || [],
      template: entry.template || "blank",
      favorite: Boolean(entry.favorite),
      archived: Boolean(entry.archived),
      deletedAt: entry.deletedAt || 0,
      media: entry.media,
      createdAt: entry.createdAt,
    });
    setRestored(false);
    setDraftSaved(false);
    setTagInput("");
    setNewFiles([]);
    setEditorError("");
  };

  const closeEditor = () => {
    if (saving) return;
    setDraft(null);
    setNewFiles([]);
    setEditorError("");
    setTagInput("");
  };

  const discardDraft = () => {
    localStorage.removeItem(DRAFT_KEY);
    setDraft(emptyDraft());
    setRestored(false);
    setDraftSaved(false);
    setNewFiles([]);
  };

  const applyTemplate = (templateId: string) => {
    if (!draft) return;
    const template = TEMPLATES.find((item) => item.id === templateId);
    if (!template) return;

    if (
      (draft.title.trim() || draft.text.trim()) &&
      template.id !== "blank" &&
      !window.confirm("套用模板会覆盖当前标题和正文，继续？")
    ) {
      setDraft({ ...draft, template: templateId });
      return;
    }

    setDraft({
      ...draft,
      template: templateId,
      title: template.id === "blank" ? draft.title : template.title,
      text: template.id === "blank" ? draft.text : template.text,
    });
  };

  const addTag = () => {
    if (!draft) return;
    const value = tagInput.trim().slice(0, 16);
    if (!value) return;
    if (draft.tags.includes(value) || draft.tags.length >= 8) {
      setTagInput("");
      return;
    }
    setDraft({ ...draft, tags: [...draft.tags, value] });
    setTagInput("");
  };

  const handleTagKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      addTag();
    }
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

      localStorage.removeItem(DRAFT_KEY);
      setDraft(null);
      setNewFiles([]);
      setRestored(false);
      setDraftSaved(false);
      await loadEntries();
    } catch {
      setEditorError("保存失败，请检查网络后重试。");
    } finally {
      setSaving(false);
    }
  };

  const removeEntry = async (entry: DiaryEntry) => {
    if (!window.confirm("把这篇随笔移入回收站？30 天内可以恢复。")) return;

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

  const hardDeleteEntry = async (entry: DiaryEntry) => {
    if (!window.confirm("彻底删除这篇随笔？图片和视频会一并删除，无法恢复。")) {
      return;
    }

    try {
      const response = await fetch(
        `/api/diary/entries/${encodeURIComponent(entry.id)}?hard=1`,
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

  const updateEntry = async (
    entry: DiaryEntry,
    changes: Partial<Pick<DiaryEntry, "favorite" | "archived" | "deletedAt">>
  ) => {
    try {
      const response = await fetch("/api/diary/entries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...entry, ...changes }),
      });

      if (response.status === 401) {
        setRecordsUnlocked(false);
        return;
      }
      if (!response.ok) {
        setMessage("操作失败，请重试。");
        return;
      }

      const saved: DiaryEntry = await response.json();
      setDetail((current) => (current && current.id === saved.id ? saved : current));
      await loadEntries();
    } catch {
      setMessage("操作失败，请检查网络。");
    }
  };

  const exportEntry = async (entry: DiaryEntry) => {
    const origin = window.location.origin;
    const safeTitle = (entry.title || "随笔")
      .replace(/[\\/:*?"<>|]/g, "_")
      .slice(0, 40);
    const baseName = `${entry.date?.slice(0, 10) || "diary"}-${safeTitle}`;
    const files: { name: string; data: Uint8Array }[] = [];
    const mediaLines: string[] = [];
    let imageIndex = 0;

    for (const item of entry.media) {
      const absolute = `${origin}/api/diary/file/${item.key}`;

      if (item.kind === "video") {
        mediaLines.push(`- 视频（需登录本站查看）：${absolute}`);
        continue;
      }

      try {
        const response = await fetch(absolute);
        if (!response.ok) throw new Error("fetch");

        const blob = await response.blob();
        const extension =
          (item.name?.split(".").pop() || "jpg")
            .toLowerCase()
            .replace(/[^a-z0-9]/g, "")
            .slice(0, 4) || "jpg";
        imageIndex += 1;
        const fileName = `images/${imageIndex}.${extension}`;

        files.push({
          name: fileName,
          data: new Uint8Array(await blob.arrayBuffer()),
        });
        mediaLines.push(`![图片](${fileName})`);
      } catch {
        mediaLines.push(`- 图片（需登录本站查看）：${absolute}`);
      }
    }

    const lines = [
      `# ${entry.title || "无标题随笔"}`,
      "",
      `- 时间：${formatFull(timestampOf(entry))}`,
      entry.mood ? `- 心情：${moodEmoji(entry.mood)} ${entry.mood}` : "",
      entry.rating ? `- 评分：${"★".repeat(entry.rating)}` : "",
      entry.weather ? `- 天气：${weatherEmoji(entry.weather)} ${entry.weather}` : "",
      entry.tags.length ? `- 标签：${entry.tags.join("、")}` : "",
      "",
      entry.text || "",
      "",
      ...mediaLines,
    ].filter((line) => line !== "");

    files.unshift({
      name: `${baseName}.md`,
      data: new TextEncoder().encode(lines.join("\n")),
    });

    const blob = createZip(files);
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${baseName}.zip`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const trimmedQuery = query.trim().toLowerCase();

  const visibleEntries = useMemo(() => {
    const now = Date.now();
    const retention = 30 * 24 * 60 * 60 * 1000;

    return entries.filter((entry) => {
      const inTrash = Boolean(entry.deletedAt) && now - entry.deletedAt < retention;

      if (mode === "trash") return inTrash;
      if (inTrash) return false;
      if (mode === "favorite") return Boolean(entry.favorite);
      if (mode === "archived") return Boolean(entry.archived);
      return !entry.archived;
    });
  }, [entries, mode]);

  const filteredEntries = useMemo(() => {
    if (!trimmedQuery) return visibleEntries;
    return visibleEntries.filter((entry) =>
      [entry.title, entry.text, entry.mood, entry.tags.join(" ")]
        .join(" ")
        .toLowerCase()
        .includes(trimmedQuery)
    );
  }, [visibleEntries, trimmedQuery]);

  const groups = useMemo(() => {
    const map = new Map<number, DiaryEntry[]>();

    [...filteredEntries]
      .sort((a, b) => timestampOf(b) - timestampOf(a))
      .forEach((entry) => {
        const year = new Date(timestampOf(entry) || Date.now()).getFullYear();
        if (!map.has(year)) map.set(year, []);
        map.get(year)!.push(entry);
      });

    return Array.from(map.entries()).sort((a, b) => b[0] - a[0]);
  }, [filteredEntries]);

  const stats = useMemo(() => {
    const active = entries.filter((entry) => !entry.deletedAt);
    const days = new Set(active.map((entry) => dayKey(timestampOf(entry))));
    const cursor = new Date();
    cursor.setHours(0, 0, 0, 0);
    if (!days.has(dayKey(cursor.getTime()))) {
      cursor.setDate(cursor.getDate() - 1);
    }
    let streak = 0;
    while (days.has(dayKey(cursor.getTime()))) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    }

    const counts = new Map<string, number>();
    active.forEach((entry) => {
      const key = dayKey(timestampOf(entry));
      counts.set(key, (counts.get(key) || 0) + 1);
    });

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const heat: { key: string; count: number }[] = [];
    for (let offset = 83; offset >= 0; offset -= 1) {
      const date = new Date(today);
      date.setDate(today.getDate() - offset);
      const key = dayKey(date.getTime());
      heat.push({ key, count: counts.get(key) || 0 });
    }

    const moods = MOODS.map((mood) => ({
      ...mood,
      count: active.filter((entry) => entry.mood === mood.label).length,
    }));
    const mooded = moods.reduce((sum, mood) => sum + mood.count, 0);

    return {
      total: active.length,
      days: days.size,
      streak,
      chars: active.reduce((sum, entry) => sum + wordCount(entry.text), 0),
      heat,
      moods,
      mooded,
    };
  }, [entries]);

  const calendarCells = useMemo(() => {
    const year = month.getFullYear();
    const monthIndex = month.getMonth();
    const firstWeekday = (new Date(year, monthIndex, 1).getDay() + 6) % 7;
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

    const cells: (number | null)[] = Array(firstWeekday).fill(null);
    for (let day = 1; day <= daysInMonth; day += 1) {
      cells.push(day);
    }
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [month]);

  const entriesByDay = useMemo(() => {
    const map = new Map<string, DiaryEntry[]>();
    visibleEntries.forEach((entry) => {
      const key = dayKey(timestampOf(entry));
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(entry);
    });
    return map;
  }, [visibleEntries]);

  const dayEntries = useMemo(() => {
    if (!selectedDay) return [];
    const list = entriesByDay.get(selectedDay) || [];
    if (!trimmedQuery) return list;
    return list.filter((entry) =>
      [entry.title, entry.text, entry.mood, entry.tags.join(" ")]
        .join(" ")
        .toLowerCase()
        .includes(trimmedQuery)
    );
  }, [entriesByDay, selectedDay, trimmedQuery]);

  const changeMonth = (delta: number) => {
    setMonth(new Date(month.getFullYear(), month.getMonth() + delta, 1));
    setSelectedDay("");
  };

  const renderEntry = (entry: DiaryEntry) => {
    const thumbs = entry.media.filter((item) => item.kind === "image");
    const preview = entry.text.replace(/\s+/g, " ").slice(0, 120);
    const timestamp = timestampOf(entry);

    return (
      <li key={entry.id} className="diary-item">
        <span
          className="diary-dot"
          style={{ background: moodColor(entry.mood) }}
          aria-hidden="true"
        />
        <button
          type="button"
          className="diary-card"
          onClick={() => setDetail(entry)}
        >
          <span className="diary-card-meta">
            {entry.mood && (
              <span className="diary-mood">
                {moodEmoji(entry.mood)} {entry.mood}
              </span>
            )}
            {entry.weather && (
              <span className="diary-weather">{weatherEmoji(entry.weather)}</span>
            )}
            {entry.rating > 0 && (
              <span className="diary-stars" aria-label={`${entry.rating} 星`}>
                {"★".repeat(entry.rating)}
              </span>
            )}
            <span className="diary-date">
              {formatDay(timestamp)} · {timeOfDay(timestamp)}
            </span>
            {entry.favorite && <span className="diary-badge">★ 收藏</span>}
            {entry.archived && <span className="diary-badge">已归档</span>}
            {entry.deletedAt && (
              <span className="diary-badge">
                回收站 · 剩 {Math.max(0, 30 - Math.floor((Date.now() - entry.deletedAt) / 86400000))} 天
              </span>
            )}
          </span>
          {entry.title && <span className="diary-title">{entry.title}</span>}
          {preview && <span className="diary-excerpt">{preview}</span>}
          {entry.tags.length > 0 && (
            <span className="diary-tags">
              {entry.tags.map((tag) => (
                <span className="diary-tag" key={tag}>
                  {tag}
                </span>
              ))}
            </span>
          )}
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
                <span className="diary-more">+{entry.media.length - 3}</span>
              )}
            </span>
          )}
          {entry.media.some((item) => item.kind === "video") && (
            <span className="diary-badge">含视频</span>
          )}
        </button>
      </li>
    );
  };

  return (
    <section className="diary-section" id="diary">
      <div className="diary-head">
        <h3>随笔</h3>
        <p className="diary-intro">
          按时间轴记下值得记住的日子。写下文字，附上照片或视频，日后点开就能回看。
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
              placeholder="输入口令解锁随笔"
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
            <div className="diary-view-toggle" role="group" aria-label="视图切换">
              <button
                type="button"
                className={view === "timeline" ? "is-active" : ""}
                onClick={() => setView("timeline")}
              >
                时间线
              </button>
              <button
                type="button"
                className={view === "calendar" ? "is-active" : ""}
                onClick={() => setView("calendar")}
              >
                日历
              </button>
            </div>
            <input
              className="diary-input diary-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索标题、正文、标签"
            />
            {message && <span className="diary-message">{message}</span>}
          </div>

          <div className="diary-filters">
            {(
              [
                { id: "all", label: "全部" },
                { id: "favorite", label: "收藏" },
                { id: "archived", label: "归档" },
                { id: "trash", label: "回收站" },
              ] as const
            ).map((item) => (
              <button
                type="button"
                key={item.id}
                className={`diary-filter ${mode === item.id ? "is-active" : ""}`}
                onClick={() => {
                  setMode(item.id);
                  setSelectedDay("");
                }}
              >
                {item.label}
              </button>
            ))}
          </div>

          {entries.length > 0 && (
            <div className="diary-stats">
              <div className="diary-stat">
                <span className="diary-stat-value">{stats.total}</span>
                <span className="diary-stat-label">总篇数</span>
              </div>
              <div className="diary-stat">
                <span className="diary-stat-value">{stats.streak}</span>
                <span className="diary-stat-label">连续天数</span>
              </div>
              <div className="diary-stat">
                <span className="diary-stat-value">{stats.chars}</span>
                <span className="diary-stat-label">累计字数</span>
              </div>
              <div className="diary-stat">
                <span className="diary-stat-value">{stats.days}</span>
                <span className="diary-stat-label">记录天数</span>
              </div>

              <div className="diary-heatmap" aria-label="最近 12 周写作热力图">
                {stats.heat.map((cell) => (
                  <span
                    key={cell.key}
                    className={`diary-heat ${cell.count ? "is-on" : ""}`}
                    title={`${cell.key} · ${cell.count} 篇`}
                  />
                ))}
              </div>

              {stats.mooded > 0 && (
                <div className="diary-moods">
                  {stats.moods
                    .filter((mood) => mood.count > 0)
                    .map((mood) => (
                      <div className="diary-mood-bar" key={mood.label}>
                        <span className="diary-mood-name">
                          {mood.emoji} {mood.label}
                        </span>
                        <span className="diary-mood-track">
                          <span
                            className="diary-mood-fill"
                            style={{
                              width: `${(mood.count / stats.mooded) * 100}%`,
                              background: mood.color,
                            }}
                          />
                        </span>
                        <span className="diary-mood-count">{mood.count}</span>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}

          {view === "calendar" && (
            <div className="diary-calendar">
              <div className="diary-cal-head">
                <button
                  type="button"
                  className="diary-cal-nav"
                  onClick={() => changeMonth(-1)}
                  aria-label="上个月"
                >
                  ‹
                </button>
                <span className="diary-cal-title">
                  {month.getFullYear()} 年 {month.getMonth() + 1} 月
                </span>
                <button
                  type="button"
                  className="diary-cal-nav"
                  onClick={() => changeMonth(1)}
                  aria-label="下个月"
                >
                  ›
                </button>
              </div>

              <div className="diary-cal-grid">
                {WEEKDAYS.map((label) => (
                  <span className="diary-cal-weekday" key={label}>
                    {label}
                  </span>
                ))}
                {calendarCells.map((day, index) => {
                  if (!day) {
                    return (
                      <span
                        className="diary-cal-day is-empty"
                        key={`empty-${index}`}
                      />
                    );
                  }
                  const key = `${month.getFullYear()}-${pad(
                    month.getMonth() + 1
                  )}-${pad(day)}`;
                  const dayList = entriesByDay.get(key) || [];
                  const firstMood = dayList.find((entry) => entry.mood)?.mood;

                  return (
                    <button
                      type="button"
                      key={key}
                      className={`diary-cal-day ${
                        dayList.length ? "has-entry" : ""
                      } ${selectedDay === key ? "is-selected" : ""}`}
                      onClick={() => setSelectedDay(dayList.length ? key : "")}
                    >
                      <span>{day}</span>
                      {dayList.length > 0 && (
                        <span
                          className="diary-cal-dot"
                          style={{ background: moodColor(firstMood || "") }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              {selectedDay ? (
                <div className="diary-day-panel">
                  <div className="diary-day-head">
                    <h4>{selectedDay}</h4>
                    <button
                      type="button"
                      className="diary-link"
                      onClick={() => setSelectedDay("")}
                    >
                      显示全部
                    </button>
                  </div>
                  {dayEntries.length > 0 ? (
                    <ul className="diary-timeline diary-timeline-compact">
                      {dayEntries.map(renderEntry)}
                    </ul>
                  ) : (
                    <p className="diary-note">这天没有匹配的记录。</p>
                  )}
                </div>
              ) : (
                <p className="diary-note">
                  点击有圆点的日期，查看当天的随笔。
                </p>
              )}
            </div>
          )}

          {view === "timeline" &&
            (groups.length === 0 ? (
              <p className="diary-empty">
                {trimmedQuery
                  ? "没有找到匹配的随笔。"
                  : mode === "trash"
                    ? "回收站是空的。"
                    : mode === "favorite"
                      ? "还没有收藏的随笔。"
                      : mode === "archived"
                        ? "没有归档的随笔。"
                        : "还没有随笔，点「写一篇」开始记录。"}
              </p>
            ) : (
              groups.map(([year, yearEntries]) => (
                <div className="diary-year" key={year}>
                  <h4 className="diary-year-label">{year}</h4>
                  <ul className="diary-timeline">
                    {yearEntries.map(renderEntry)}
                  </ul>
                </div>
              ))
            ))}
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
                <span className="diary-date">
                  {formatFull(timestampOf(detail))}
                </span>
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

            <div className="diary-detail-meta">
              {detail.mood && (
                <span className="diary-mood">
                  {moodEmoji(detail.mood)} {detail.mood}
                </span>
              )}
              {detail.weather && (
                <span className="diary-weather">
                  {weatherEmoji(detail.weather)} {detail.weather}
                </span>
              )}
              {detail.rating > 0 && (
                <span className="diary-stars">
                  {"★".repeat(detail.rating)}
                </span>
              )}
              {detail.tags.map((tag) => (
                <span className="diary-tag" key={tag}>
                  {tag}
                </span>
              ))}
            </div>

            {detail.text && <p className="diary-text">{detail.text}</p>}

            {detail.media.length > 0 && (
              <div className="diary-media-grid">
                {detail.media.map((item) =>
                  item.kind === "image" ? (
                    <img
                      key={item.key}
                      src={`/api/diary/file/${item.key}`}
                      alt={item.name || "随笔图片"}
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
              {detail.deletedAt ? (
                <>
                  <button
                    type="button"
                    className="diary-secondary"
                    onClick={() => updateEntry(detail, { deletedAt: 0 })}
                  >
                    恢复
                  </button>
                  <button
                    type="button"
                    className="diary-danger"
                    onClick={() => hardDeleteEntry(detail)}
                  >
                    彻底删除
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="diary-secondary"
                    onClick={() =>
                      updateEntry(detail, { favorite: !detail.favorite })
                    }
                  >
                    {detail.favorite ? "取消收藏" : "收藏"}
                  </button>
                  <button
                    type="button"
                    className="diary-secondary"
                    onClick={() =>
                      updateEntry(detail, { archived: !detail.archived })
                    }
                  >
                    {detail.archived ? "取消归档" : "归档"}
                  </button>
                  <button
                    type="button"
                    className="diary-secondary"
                    onClick={() => exportEntry(detail)}
                  >
                    导出 ZIP
                  </button>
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
                </>
              )}
            </footer>
          </article>
        </div>
      )}

      {draft && (
        <div className="diary-overlay" onClick={closeEditor}>
          <form
            className="diary-modal diary-editor"
            onSubmit={saveDraft}
            onClick={(event) => event.stopPropagation()}
          >
            <header className="diary-modal-head">
              <div>
                <h4>{draft.id ? "编辑随笔" : "写一篇随笔"}</h4>
                {!draft.id && (
                  <span className="diary-note">
                    {restored
                      ? "已恢复上次未保存的草稿"
                      : draftSaved
                        ? "草稿已自动保存"
                        : "正在编辑"}
                  </span>
                )}
              </div>
              <button
                type="button"
                className="diary-close"
                onClick={closeEditor}
                aria-label="关闭"
              >
                ×
              </button>
            </header>

            <div className="diary-template-row">
              <span className="diary-meta-label">模板</span>
              <div className="diary-chips">
                {TEMPLATES.map((template) => (
                  <button
                    type="button"
                    key={template.id}
                    className={`diary-chip ${
                      draft.template === template.id ? "is-active" : ""
                    }`}
                    onClick={() => applyTemplate(template.id)}
                  >
                    {template.name}
                  </button>
                ))}
              </div>
            </div>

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
                rows={7}
                maxLength={20000}
                value={draft.text}
                placeholder="今天发生了什么？"
                onChange={(event) =>
                  setDraft({ ...draft, text: event.target.value })
                }
              />
              <span className="diary-count">
                {wordCount(draft.text)} 字 · {timeOfDay(timestampOf(draft))}
              </span>
            </label>

            <div className="diary-meta">
              <div className="diary-meta-block">
                <span className="diary-meta-label">心情</span>
                <div className="diary-chips">
                  {MOODS.map((mood) => (
                    <button
                      type="button"
                      key={mood.label}
                      className={`diary-chip ${
                        draft.mood === mood.label ? "is-active" : ""
                      }`}
                      onClick={() =>
                        setDraft({
                          ...draft,
                          mood: draft.mood === mood.label ? "" : mood.label,
                        })
                      }
                    >
                      {mood.emoji} {mood.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="diary-meta-block">
                <span className="diary-meta-label">心情评分</span>
                <div className="diary-stars-input">
                  {[1, 2, 3, 4, 5].map((value) => (
                    <button
                      type="button"
                      key={value}
                      className={value <= draft.rating ? "is-on" : ""}
                      aria-label={`${value} 星`}
                      onClick={() =>
                        setDraft({
                          ...draft,
                          rating: draft.rating === value ? 0 : value,
                        })
                      }
                    >
                      ★
                    </button>
                  ))}
                </div>
              </div>

              <div className="diary-meta-block">
                <span className="diary-meta-label">天气</span>
                <div className="diary-chips">
                  {WEATHERS.map((weather) => (
                    <button
                      type="button"
                      key={weather.label}
                      className={`diary-chip ${
                        draft.weather === weather.label ? "is-active" : ""
                      }`}
                      onClick={() =>
                        setDraft({
                          ...draft,
                          weather:
                            draft.weather === weather.label
                              ? ""
                              : weather.label,
                        })
                      }
                    >
                      {weather.emoji} {weather.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="diary-meta-block">
                <span className="diary-meta-label">标签</span>
                <div className="diary-tag-editor">
                  {draft.tags.map((tag) => (
                    <span className="diary-tag" key={tag}>
                      {tag}
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            tags: draft.tags.filter((item) => item !== tag),
                          })
                        }
                        aria-label={`移除标签 ${tag}`}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                  <input
                    type="text"
                    value={tagInput}
                    maxLength={16}
                    placeholder="回车添加标签"
                    onChange={(event) => setTagInput(event.target.value)}
                    onKeyDown={handleTagKey}
                    onBlur={addTag}
                  />
                </div>
              </div>
            </div>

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
              {restored && (
                <button
                  type="button"
                  className="diary-link"
                  onClick={discardDraft}
                >
                  清空草稿
                </button>
              )}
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
