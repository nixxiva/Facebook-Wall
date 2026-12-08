"use client";

import Image from "next/image";
import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from "react";
import { Textarea } from "@/components/ui/textarea";
import {
  getWallClient,
  MESSAGE_LIMIT,
  NAME_LIMIT,
  PHOTO_LIMIT,
  PHOTO_TYPES,
  photoExtension,
  publicPhotoUrl,
  savePost,
  uploadPhoto,
  type Submission,
} from "@/lib/wall";
import { useWallFeed } from "./use-wall-feed";
import { rememberVisitorName, useWallCommentDrafts, useWallLikes, useWallVisitorName, WallComments } from "./wall-interactions";

const timestampFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

const wallProfile: { name: string; about: string; photo: string | null } = {
  name: "Sarah Angelica Bustinera",
  about: "Hi, I’m Sarah! I built this little corner of the internet to bring back the feeling of an old-school Facebook wall, where friends could stop by, leave a note, and catch up.",
  photo: "/profile.png",
};
const wallOwnerFirstName = wallProfile.name.trim().split(/\s+/, 1)[0];

type DraftPhoto = { file: File; extension: string; preview: string };
type PendingPost = {
  submission: Submission;
  photo?: { file: File; path: string; status: "new" | "attempted" | "uploaded" };
};

function FeedPhoto({ src, alt }: { src: string; alt: string }) {
  const [useOriginal, setUseOriginal] = useState(false);

  return (
    <Image
      key={useOriginal ? "original" : "optimized"}
      src={src}
      alt={alt}
      unoptimized={useOriginal}
      onError={useOriginal ? undefined : () => setUseOriginal(true)}
      onLoad={useOriginal ? undefined : ({ currentTarget }) => {
        // A successful optimization can round a tiny image down to zero CSS pixels.
        if (currentTarget.naturalWidth === 0 || currentTarget.naturalHeight === 0) {
          setUseOriginal(true);
        }
      }}
      width={640}
      height={480}
      sizes="(min-width: 75rem) 51rem, (min-width: 64rem) calc(100vw - 24.5rem), (min-width: 48rem) calc(100vw - 21.5rem), (min-width: 40rem) calc(100vw - 6.5rem), calc(100vw - 3.5rem)"
      className="h-auto max-h-[min(34svh,14rem)] w-auto max-w-full rounded-sm object-contain ring-1 ring-slate-200 md:max-h-[min(45svh,18rem)]"
    />
  );
}

export default function Home() {
  const visitorName = useWallVisitorName();
  const [composerName, setComposerName] = useState<string | null>(null);
  const authorName = composerName ?? visitorName;
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [photo, setPhoto] = useState<DraftPhoto | null>(null);
  const [photoError, setPhotoError] = useState("");
  const pending = useRef<PendingPost | null>(null);
  const savingRef = useRef(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const [commentsFor, setCommentsFor] = useState<string | null>(null);
  const { posts, photosEnabled, error: feedError, liveUnavailable, refresh, postCommitted } = useWallFeed();
  const interactions = useWallLikes(posts);
  const commentDrafts = useWallCommentDrafts();

  const name = authorName.trim() || "Anonymous";
  const trimmedMessage = message.trim();
  const length = Array.from(message).length;
  const messageTooLong = length > MESSAGE_LIMIT;
  const nameTooLong = Array.from(name).length > NAME_LIMIT;
  const canShare = trimmedMessage.length > 0 && !messageTooLong && !nameTooLong;
  const photoNeedsMessage = photo !== null && !trimmedMessage;

  useEffect(() => {
    if (photo) return () => URL.revokeObjectURL(photo.preview);
  }, [photo]);

  function clearPending() {
    pending.current = null;
    setSaveError("");
  }

  function selectPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;

    const extension = photoExtension(file.type);
    if (!extension || file.size === 0 || file.size > PHOTO_LIMIT) {
      const guidance = "Choose a JPG, PNG, or WebP photo up to 3 MB.";
      setPhotoError(photo ? `${guidance} Your current photo is still selected.` : guidance);
      return;
    }

    clearPending();
    setPhotoError("");
    setPhoto({ file, extension, preview: URL.createObjectURL(file) });
  }

  function removePhoto() {
    setPhoto(null);
    setPhotoError("");
    clearPending();
  }

  async function share(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canShare || savingRef.current) return;

    const supabase = getWallClient();
    if (!supabase) {
      setSaveError("Set up the Supabase URL and publishable key to share a post.");
      return;
    }

    if (!pending.current) {
      const id = crypto.randomUUID();
      const selected: PendingPost["photo"] = photo
        ? { file: photo.file, path: `${id}.${photo.extension}`, status: "new" }
        : undefined;
      pending.current = {
        submission: { id, author_name: name, body: trimmedMessage, photo_path: selected?.path },
        photo: selected,
      };
    }
    const draft = pending.current;
    const retryMessage = `Your draft is still here. Select Share to retry as ${draft.submission.author_name}.`;

    savingRef.current = true;
    setSaving(true);
    setSaveError("");

    try {
      if (draft.photo && draft.photo.status !== "uploaded") {
        const retry = draft.photo.status === "attempted";
        draft.photo.status = "attempted";
        const worked = await uploadPhoto(supabase, draft.photo.path, draft.photo.file, retry).catch(() => false);
        if (!worked) {
          setSaveError(`Couldn't upload your photo. ${retryMessage}`);
          return;
        }
        draft.photo.status = "uploaded";
      }

      const saved = await savePost(supabase, draft.submission).catch(() => false);
      if (!saved) {
        setSaveError(`Couldn't save your post. ${retryMessage}`);
        return;
      }

      pending.current = null;
      setMessage("");
      setPhoto(null);
      setPhotoError("");
      postCommitted(draft.submission.id);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <main className="min-h-dvh bg-[#eef1f5] px-3 py-3 text-[#1c2738] sm:px-6 sm:py-5">
      <div className="mx-auto max-w-6xl border border-[#d4dbe5] bg-white shadow-sm">
      <header className="border-b border-[#293f67] bg-[#3d5f98] text-white">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2.5 sm:px-6">
          <h1 className="text-xl font-bold tracking-tight">sarah’s wall</h1>
          <div aria-hidden="true" className="hidden max-w-56 flex-1 rounded-sm border border-[#91a6c4] bg-[#f5f7fb] px-2 py-1 text-xs text-slate-500 sm:block">
            Search
          </div>
          <div aria-hidden="true" className="ml-auto flex items-center gap-4 text-xs font-semibold text-[#e6ecf6]">
            <span>Home</span>
            <span>Profile</span>
            <span>Account</span>
          </div>
        </div>
      </header>

      <div className="flex flex-col md:grid md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
        <aside aria-labelledby="wall-owner-name" className="w-full border-b border-[#d9dfe8] p-4 sm:p-6 md:border-r md:border-b-0">
          <div className="grid grid-cols-[6rem_minmax(0,1fr)] items-start gap-x-4 gap-y-2 sm:grid-cols-[8rem_minmax(0,1fr)] md:grid-cols-1 md:gap-4">
            <div role={wallProfile.photo ? undefined : "img"} aria-label={wallProfile.photo ? undefined : "Profile photo placeholder"} className="relative row-span-2 grid aspect-square w-full place-items-center overflow-hidden border border-[#cfd8e4] bg-[#e5ebf2] md:row-span-1">
              {wallProfile.photo ? (
                <Image
                  src={wallProfile.photo}
                  alt={`Profile photo of ${wallProfile.name}`}
                  unoptimized
                  width={400}
                  height={400}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span aria-hidden="true" className="relative flex h-full w-full flex-col items-center justify-end overflow-hidden pt-[18%]">
                  <span className="aspect-square w-[32%] rounded-full bg-[#aab8c8]" />
                  <span className="mt-[5%] h-[48%] w-[65%] rounded-t-full bg-[#aab8c8]" />
                </span>
              )}
            </div>
            <h2 id="wall-owner-name" className="wrap-anywhere text-lg font-bold leading-snug text-[#26374d]">
              {wallProfile.name}
            </h2>
            <section aria-labelledby="wall-owner-about" className="md:border md:border-[#d6dde7]">
              <h3 id="wall-owner-about" className="border-b border-[#d6dde7] bg-[#eef2f7] px-3 py-2 text-sm font-semibold text-[#40536c]">
                Information
              </h3>
              <div className="px-3 py-3">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-[#748296]">About</h4>
                <p className="mt-1 text-sm leading-relaxed text-[#40536c]">{wallProfile.about}</p>
              </div>
            </section>
          </div>
        </aside>

        <div className="min-w-0 px-4 py-5 sm:px-7 sm:py-7">
          <section aria-labelledby="composer-heading">
            <h2 id="composer-heading" className="border-b border-[#d9dfe8] pb-3 text-xl font-bold text-[#26374d] sm:text-2xl">
              {`Write on ${wallOwnerFirstName}’s Wall`}
            </h2>
            <form onSubmit={share}>
              <fieldset disabled={saving} className="min-w-0">
                <label htmlFor="author-name" className="mt-3 block text-sm font-medium">
                  Your name <span className="font-normal text-slate-600">(optional)</span>
                </label>
                <input
                  id="author-name"
                  name="authorName"
                  autoComplete="nickname"
                  placeholder="Leave blank to post as Anonymous"
                  value={authorName}
                  aria-invalid={nameTooLong}
                  aria-describedby={nameTooLong ? "name-error" : undefined}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    setComposerName(value);
                    rememberVisitorName(value);
                    clearPending();
                  }}
                  onBlur={() => { if (!nameTooLong) setComposerName(null); }}
                  className="mt-1 min-h-11 w-full rounded-sm border border-slate-300 px-3 text-base outline-none placeholder:text-slate-500 focus-visible:border-[#3b5998] focus-visible:ring-2 focus-visible:ring-[#3b5998]/30 aria-invalid:border-red-700 sm:max-w-xs"
                />
                {nameTooLong && (
                  <p id="name-error" className="mt-1 text-sm text-red-700">
                    Use {NAME_LIMIT} characters or fewer for your name.
                  </p>
                )}

                <div className="mt-3 rounded-sm border border-[#c4cfdd] bg-white focus-within:border-[#3b76c4] focus-within:ring-2 focus-within:ring-[#3b76c4]/20">
                  <label htmlFor="message" className="sr-only">Message</label>
                  <Textarea
                    id="message"
                    name="message"
                    aria-describedby={photoNeedsMessage ? "message-count photo-message-hint" : "message-count"}
                    aria-invalid={messageTooLong}
                    placeholder="Share a thought, a memory, or just say hi!"
                    value={message}
                    onChange={(event) => {
                      setMessage(event.currentTarget.value);
                      clearPending();
                    }}
                  />
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-[#d8e0ea] bg-[#f1f4f8] px-2 py-1">
                    {photosEnabled && (
                      <>
                        <input
                          id="post-photo"
                          ref={photoInput}
                          type="file"
                          accept={PHOTO_TYPES}
                          onChange={selectPhoto}
                          hidden
                        />
                        <button
                          type="button"
                          aria-describedby={photoError ? "photo-error" : undefined}
                          onClick={() => photoInput.current?.click()}
                          className="inline-flex min-h-11 items-center rounded-sm border border-[#3b5998] bg-slate-50 px-3 text-sm font-semibold text-[#2d466d] hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3b5998] disabled:opacity-60"
                        >
                          {photo ? "Change photo" : "Add photo"}
                        </button>
                      </>
                    )}
                    <div className="ml-auto flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
                      <span id="message-count" className={messageTooLong ? "text-sm text-red-700" : "text-sm text-slate-600"}>
                        {length} / {MESSAGE_LIMIT} characters
                      </span>
                      <button
                        type="submit"
                        disabled={!canShare || saving}
                        className="min-h-11 rounded-sm bg-[#3b5998] px-5 text-sm font-semibold text-white enabled:hover:bg-[#2d466d] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3b5998] disabled:bg-slate-200 disabled:text-slate-600"
                      >
                        {saving ? "Sharing…" : "Share"}
                      </button>
                    </div>
                  </div>
                </div>
                {photosEnabled && photo && (
                  <div className="mt-3">
                    <Image
                      src={photo.preview}
                      alt="Selected photo preview"
                      unoptimized
                      width={320}
                      height={240}
                      className="h-auto max-h-48 max-w-full rounded-sm border border-slate-200 object-contain"
                    />
                    <button
                      type="button"
                      onClick={removePhoto}
                      className="min-h-11 px-2 text-sm text-[#2d466d] underline"
                    >
                      Remove photo
                    </button>
                    {photoNeedsMessage && (
                      <p id="photo-message-hint" className="text-sm text-slate-600">Add a message to share this photo.</p>
                    )}
                  </div>
                )}
                {photosEnabled && photoError && (
                  <p id="photo-error" role="alert" className="mt-2 text-sm text-red-700">{photoError}</p>
                )}
              </fieldset>
              {saveError && <p role="alert" className="mt-3 text-sm text-red-700">{saveError}</p>}
            </form>
          </section>

          <section aria-labelledby="feed-heading" className="mt-5 border-t border-[#d9dfe8] pt-5">
            <h2 id="feed-heading" className="text-lg font-semibold">Recent posts</h2>
            {(feedError || liveUnavailable) && (
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <p role="status" className="text-slate-700">
                  {feedError ?? "Live updates are reconnecting."}
                </p>
                <button
                  type="button"
                  className="min-h-11 font-semibold text-[#2d466d] underline"
                  onClick={refresh}
                >
                  Refresh feed
                </button>
              </div>
            )}
            {!posts && !feedError && <p role="status" className="mt-3 text-sm text-slate-600">Loading posts…</p>}
            {posts?.length === 0 && !feedError && (
              <p className="mt-3 text-sm text-slate-600">No posts yet. Start the conversation.</p>
            )}
            {interactions.likesError && (
              <div className="mt-2 flex flex-wrap items-center gap-x-3 text-sm text-slate-700">
                <p role="status">{interactions.likesError}</p>
                <button type="button" onClick={interactions.refreshLikes} className="min-h-11 font-semibold text-[#2d466d] underline">
                  Retry
                </button>
              </div>
            )}
            {posts && posts.length > 0 && (
              <ol className="mt-2 divide-y divide-slate-200">
                {posts.map((post) => {
                  const photoUrl = post.photo_path ? publicPhotoUrl(post.photo_path) : undefined;
                  const like = interactions.likes.get(post.id);
                  const commentsOpen = commentsFor === post.id;
                  return (
                    <li key={post.id} className="py-4">
                      <article>
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                          <h3 className="min-w-0 font-semibold break-words text-[#2d466d]">{post.author_name}</h3>
                          <time dateTime={post.created_at} className="text-sm text-slate-600">
                            {timestampFormat.format(new Date(post.created_at))}
                          </time>
                        </div>
                        <p className="mt-1 whitespace-pre-wrap wrap-anywhere">{post.body}</p>
                        {photoUrl && (
                          <a
                            href={photoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open full-size photo shared by ${post.author_name} in a new tab`}
                            className="mt-3 block w-fit max-w-full cursor-zoom-in rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3b5998]"
                          >
                            <FeedPhoto
                              key={photoUrl}
                              src={photoUrl}
                              alt={`Photo shared by ${post.author_name}`}
                            />
                          </a>
                        )}
                        <div className="mt-2 flex items-center gap-3">
                          <button
                            type="button"
                            aria-pressed={like?.liked ?? false}
                            disabled={!like || interactions.pendingIds.has(post.id)}
                            onClick={() => { if (like) void interactions.toggleLike(like); }}
                            className="min-h-11 rounded-sm px-2 text-sm font-semibold text-[#2d466d] enabled:hover:bg-slate-100 aria-pressed:bg-blue-50 disabled:text-slate-500"
                          >
                            {like?.liked ? "Unlike" : "Like"}{like && ` · ${like.like_count}`}
                          </button>
                          <button
                            type="button"
                            aria-expanded={commentsOpen}
                            onClick={() => setCommentsFor((current) => current === post.id ? null : post.id)}
                            className="min-h-11 rounded-sm px-2 text-sm font-semibold text-[#2d466d] enabled:hover:bg-slate-100 aria-expanded:bg-blue-50 disabled:text-slate-500"
                          >
                            Comment
                          </button>
                        </div>
                        {interactions.writeErrors[post.id] && (
                          <p role="alert" className="text-sm text-red-700">{interactions.writeErrors[post.id]}</p>
                        )}
                        {commentsOpen && (
                          <WallComments
                            postId={post.id}
                            draft={commentDrafts.drafts[post.id]}
                            visitorName={visitorName}
                            onEdit={(text) => commentDrafts.editDraft(post.id, text)}
                            onNameChange={(name) => {
                              setComposerName(null);
                              rememberVisitorName(name);
                            }}
                            onSubmit={() => void commentDrafts.submitDraft(post.id, visitorName)}
                          />
                        )}
                      </article>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>
      </div>
      </div>
    </main>
  );
}
