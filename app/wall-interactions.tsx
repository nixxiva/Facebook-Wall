"use client";

import { type FormEvent, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  getWallClient,
  loadComments,
  loadLikes,
  MESSAGE_LIMIT,
  NAME_LIMIT,
  saveComment,
  setLike,
  type CommentDraft,
  type Post,
  type PostLike,
  type WallComment,
} from "@/lib/wall";

const LIKE_TOKEN_KEY = "my-wall-like-token";
const VISITOR_NAME_KEY = "my-wall-visitor-name";
const VISITOR_NAME_EVENT = "wall:visitor-name";
let fallbackToken: string | undefined;
let fallbackVisitorName: string | undefined;

function readVisitorName() {
  if (fallbackVisitorName !== undefined) return fallbackVisitorName;
  try {
    const name = localStorage.getItem(VISITOR_NAME_KEY)?.trim() ?? "";
    return Array.from(name).length <= NAME_LIMIT ? name : "";
  } catch {
    return "";
  }
}

function subscribeToVisitorName(update: () => void) {
  window.addEventListener(VISITOR_NAME_EVENT, update);
  window.addEventListener("storage", update);
  return () => {
    window.removeEventListener(VISITOR_NAME_EVENT, update);
    window.removeEventListener("storage", update);
  };
}

export function useWallVisitorName() {
  return useSyncExternalStore(subscribeToVisitorName, readVisitorName, () => "");
}

export function rememberVisitorName(value: string) {
  const name = value.trim();
  if (Array.from(name).length > NAME_LIMIT) return;

  try {
    if (name) localStorage.setItem(VISITOR_NAME_KEY, name);
    else localStorage.removeItem(VISITOR_NAME_KEY);
    fallbackVisitorName = undefined;
  } catch {
    fallbackVisitorName = name;
  }
  window.dispatchEvent(new Event(VISITOR_NAME_EVENT));
}

function browserToken() {
  try {
    const token = localStorage.getItem(LIKE_TOKEN_KEY);
    if (token && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(token)) return token;
    const replacement = (fallbackToken ??= crypto.randomUUID());
    localStorage.setItem(LIKE_TOKEN_KEY, replacement);
    return replacement;
  } catch {
    return (fallbackToken ??= crypto.randomUUID());
  }
}

export function useWallLikes(posts: Post[] | null) {
  const idsKey = posts?.map((post) => post.id).join(",") ?? "";
  const [likes, setLikes] = useState<PostLike[] | null>(null);
  const [readError, setReadError] = useState("");
  const [writeErrors, setWriteErrors] = useState<Record<string, string>>({});
  const [revision, setRevision] = useState(0);
  const [pendingIds, setPendingIds] = useState<ReadonlySet<string>>(new Set());
  const inFlight = useRef(new Set<string>());
  const activeRead = useRef<AbortController | null>(null);

  function refreshLikes() {
    activeRead.current?.abort();
    setRevision((current) => current + 1);
  }

  useEffect(() => {
    const supabase = getWallClient();
    if (!supabase || !idsKey) return;
    const controller = new AbortController();
    activeRead.current = controller;

    void loadLikes(supabase, idsKey.split(","), browserToken(), controller.signal).then(
      ({ data, error }) => {
        if (controller.signal.aborted) return;
        if (error) {
          const missing = error.code === "PGRST202" || error.code === "42883";
          setReadError(missing ? "Likes need the Supabase setup." : "Couldn't load likes. Try again.");
          return;
        }
        setLikes(data);
        setReadError("");
      },
      () => {
        if (!controller.signal.aborted) setReadError("Couldn't load likes. Try again.");
      },
    );
    return () => {
      controller.abort();
      if (activeRead.current === controller) activeRead.current = null;
    };
  }, [idsKey, revision]);

  async function toggleLike(like: PostLike) {
    const supabase = getWallClient();
    const postId = like.post_id;
    if (!supabase || inFlight.current.has(postId)) return;

    inFlight.current.add(postId);
    setPendingIds(new Set(inFlight.current));
    setWriteErrors((current) => ({ ...current, [postId]: "" }));
    try {
      const desired = !like.liked;
      const { error } = await setLike(supabase, postId, browserToken(), desired);
      if (error) throw error;
      refreshLikes();
      setLikes((current) =>
        current?.map((row) => row.post_id === postId && row.liked !== desired ? {
          ...row, liked: desired, like_count: Math.max(0, row.like_count + (desired ? 1 : -1)),
        } : row) ?? null,
      );
    } catch {
      setWriteErrors((current) => ({ ...current, [postId]: "Couldn't update your like. Try again." }));
    } finally {
      inFlight.current.delete(postId);
      setPendingIds(new Set(inFlight.current));
    }
  }

  return {
    likes: new Map(likes?.map((like) => [like.post_id, like])),
    likesError: readError,
    writeErrors,
    refreshLikes,
    pendingIds,
    toggleLike,
  };
}

type CommentFormDraft = {
  text: string;
  savedCount: number;
  request?: { status: "saving" | "failed"; submission: CommentDraft };
};

const emptyCommentDraft: CommentFormDraft = { text: "", savedCount: 0 };

export function useWallCommentDrafts() {
  const [drafts, setDrafts] = useState<Record<string, CommentFormDraft>>({});
  const inFlight = useRef(new Set<string>());

  function editDraft(postId: string, text: string) {
    setDrafts((current) => {
      const draft = current[postId] ?? emptyCommentDraft;
      if (draft.request?.status === "saving") return current;
      return { ...current, [postId]: { ...draft, text, request: undefined } };
    });
  }

  async function submitDraft(postId: string, visitorName: string) {
    const supabase = getWallClient();
    const draft = drafts[postId];
    if (!supabase || !draft || inFlight.current.has(postId)) return;

    const submission = draft.request?.submission ?? {
      id: crypto.randomUUID(),
      post_id: postId,
      author_name: visitorName || "Anonymous",
      body: draft.text.trim(),
    };
    inFlight.current.add(postId);
    setDrafts((current) => ({
      ...current,
      [postId]: { ...draft, request: { status: "saving", submission } },
    }));

    try {
      const saved = await saveComment(supabase, submission).catch(() => false);
      setDrafts((current) => ({
        ...current,
        [postId]: saved
          ? { text: "", savedCount: draft.savedCount + 1 }
          : { ...draft, request: { status: "failed", submission } },
      }));
    } finally {
      inFlight.current.delete(postId);
    }
  }

  return { drafts, editDraft, submitDraft };
}

export function WallComments({
  postId,
  draft = emptyCommentDraft,
  visitorName,
  onEdit,
  onNameChange,
  onSubmit,
}: {
  postId: string;
  draft?: CommentFormDraft;
  visitorName: string;
  onEdit: (text: string) => void;
  onNameChange: (value: string) => void;
  onSubmit: () => void;
}) {
  const [comments, setComments] = useState<WallComment[] | null>(null);
  const [readError, setReadError] = useState("");
  const [revision, setRevision] = useState(0);
  const [nameEdit, setNameEdit] = useState<string | null>(null);
  const saving = draft.request?.status === "saving";
  const authorName = visitorName || "Anonymous";
  const body = draft.text.trim();
  const nameLong = nameEdit !== null && Array.from(nameEdit.trim()).length > NAME_LIMIT;
  const textLong = Array.from(draft.text).length > MESSAGE_LIMIT;

  useEffect(() => {
    const supabase = getWallClient();
    if (!supabase) return;
    const controller = new AbortController();

    void loadComments(supabase, postId, controller.signal).then(
      ({ data, error }) => {
        if (controller.signal.aborted) return;
        setReadError(error ? "Couldn't load comments. Try again." : "");
        if (data) setComments([...data].reverse());
      },
      () => {
        if (!controller.signal.aborted) setReadError("Couldn't load comments. Try again.");
      },
    );
    return () => controller.abort();
  }, [postId, revision, draft.savedCount]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!saving && body && !textLong) onSubmit();
  }

  function saveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (nameEdit === null || nameLong || saving) return;
    onNameChange(nameEdit);
    setNameEdit(null);
  }

  return (
    <section aria-label="Comments" className="mt-1 border-t border-slate-200 bg-slate-50 px-2 py-2 sm:px-3">
      {readError && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <p role="status">{readError}</p>
          <button type="button" onClick={() => setRevision((current) => current + 1)} className="min-h-11 text-[#2d466d] underline">
            Retry
          </button>
        </div>
      )}
      {!comments && !readError && <p role="status" className="text-sm text-slate-600">Loading comments…</p>}
      {comments?.length === 0 && !readError && <p className="text-sm text-slate-600">No comments yet.</p>}
      {comments && comments.length > 0 && (
        <ul className="space-y-2">
          {comments.map((comment) => (
            <li key={comment.id} className="wrap-anywhere text-sm">
              <strong className="text-[#2d466d]">{comment.author_name}</strong>
              <p className="whitespace-pre-wrap">{comment.body}</p>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-slate-600">
        <p className="wrap-anywhere">
          Commenting as <strong className="text-[#2d466d]">{authorName}</strong>
        </p>
        <button
          type="button"
          aria-expanded={nameEdit !== null}
          disabled={saving}
          onClick={() => setNameEdit(nameEdit === null ? visitorName : null)}
          className="min-h-10 text-[#2d466d] underline disabled:opacity-60"
        >
          {visitorName ? "Change" : "Add name"}
        </button>
      </div>
      {nameEdit !== null && (
        <form onSubmit={saveName} className="mt-1">
          <label className="grid gap-1 text-sm">
            Your name (optional)
            <input
              value={nameEdit}
              placeholder="Anonymous"
              aria-invalid={nameLong}
              aria-describedby={nameLong ? "comment-name-error" : undefined}
              disabled={saving}
              onChange={(event) => setNameEdit(event.currentTarget.value)}
              className="min-h-10 rounded-sm border border-slate-300 bg-white px-2 text-base sm:max-w-xs"
            />
          </label>
          {nameLong && <p id="comment-name-error" className="mt-1 text-sm text-red-700">Use up to {NAME_LIMIT} characters for your name.</p>}
          <div className="flex flex-wrap gap-x-3 text-sm">
            <button type="submit" disabled={saving || nameLong} className="min-h-11 font-semibold text-[#2d466d] disabled:opacity-60">Save name</button>
            <button type="button" onClick={() => setNameEdit(null)} className="min-h-11 text-[#2d466d] underline">Cancel</button>
            {visitorName && (
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  onNameChange("");
                  setNameEdit(null);
                }}
                className="min-h-11 text-[#2d466d] underline disabled:opacity-60"
              >
                Clear name
              </button>
            )}
          </div>
        </form>
      )}
      <form onSubmit={submit} className="mt-1">
        <fieldset disabled={saving} className="flex min-w-0 flex-wrap items-start gap-2">
          <label className="min-w-0 flex-1">
            <span className="sr-only">Comment</span>
            <textarea
              value={draft.text}
              rows={1}
              placeholder="Write a comment..."
              aria-invalid={textLong}
              onChange={(event) => onEdit(event.currentTarget.value)}
              className="min-h-11 w-full resize-y rounded-sm border border-slate-300 bg-white px-2 py-2 text-base"
            />
          </label>
          <button
            type="submit"
            disabled={saving || !body || textLong}
            className="min-h-11 rounded-sm bg-[#3b5998] px-3 text-sm font-semibold text-white disabled:bg-slate-200 disabled:text-slate-600"
          >
            {saving ? "Posting…" : "Post comment"}
          </button>
          {textLong && (
            <p className="w-full text-sm text-red-700">Use up to {MESSAGE_LIMIT} characters for your comment.</p>
          )}
        </fieldset>
        {draft.request?.status === "failed" && (
          <p role="alert" className="mt-2 text-sm text-red-700">
            Couldn&apos;t save your comment. Your draft is still here.
            {draft.request.submission.author_name !== authorName &&
              ` Retrying this reply uses the original name, ${draft.request.submission.author_name}.`}
          </p>
        )}
      </form>
    </section>
  );
}
