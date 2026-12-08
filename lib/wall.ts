import { createClient, StorageApiError, type SupabaseClient } from "@supabase/supabase-js";

export const MESSAGE_LIMIT = 280;
export const NAME_LIMIT = 60;
export const PHOTO_LIMIT = 3 * 1024 * 1024;
const PHOTO_BUCKET = "wall-photos";
const PHOTO_EXTENSIONS = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);
export const PHOTO_TYPES = [...PHOTO_EXTENSIONS.keys()].join(",");

const FEED_LIMIT = 50;
const POST_COLUMNS = "id,author_name,body,created_at";
const PHOTO_POST_COLUMNS = `${POST_COLUMNS},photo_path`;

export type Post = {
  id: string;
  author_name: string;
  body: string;
  created_at: string;
  photo_path?: string | null;
};

export type Submission = Pick<Post, "id" | "author_name" | "body" | "photo_path">;
export type WallComment = Pick<Post, "id" | "author_name" | "body" | "created_at"> & {
  post_id: string;
};
export type CommentDraft = Omit<WallComment, "created_at">;
export type PostLike = { post_id: string; like_count: number; liked: boolean };
const COMMENT_COLUMNS = "id,post_id,author_name,body,created_at";

type WallDatabase = {
  public: {
    Tables: {
      posts: {
        Row: Post;
        Insert: Submission;
        Update: never;
        Relationships: [];
      };
      wall_post_comments: {
        Row: WallComment;
        Insert: CommentDraft;
        Update: never;
        Relationships: [];
      };
    };
    Views: Record<never, never>;
    Functions: {
      wall_read_likes: {
        Args: { post_ids: string[]; browser_token: string };
        Returns: PostLike[];
      };
      wall_set_like: {
        Args: { target_post: string; browser_token: string; desired: boolean };
        Returns: undefined;
      };
    };
  };
};

type WallClient = SupabaseClient<WallDatabase>;
let client: WallClient | undefined;

export function getWallClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !/^https?:\/\//i.test(url) || !URL.canParse(url) || !key?.startsWith("sb_publishable_")) {
    return null;
  }

  client ??= createClient<WallDatabase>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return client;
}

export async function loadPosts(supabase: WallClient, signal: AbortSignal) {
  const read = (photos: boolean) => {
    const table = supabase.from("posts");
    const query = photos ? table.select(PHOTO_POST_COLUMNS) : table.select(POST_COLUMNS);
    return query
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(FEED_LIMIT)
      .abortSignal(signal);
  };

  const withPhotos = await read(true);
  if (withPhotos.error?.code === "42703" && !signal.aborted) {
    return { ...(await read(false)), photosEnabled: false };
  }

  return { ...withPhotos, photosEnabled: !withPhotos.error };
}

export function photoExtension(type: string) {
  return PHOTO_EXTENSIONS.get(type);
}

export function publicPhotoUrl(path: string) {
  return getWallClient()?.storage.from(PHOTO_BUCKET).getPublicUrl(path).data.publicUrl;
}

export async function uploadPhoto(
  supabase: WallClient,
  path: string,
  file: File,
  retry: boolean,
) {
  const bucket = supabase.storage.from(PHOTO_BUCKET);
  const { error } = await bucket.upload(path, file, { contentType: file.type, upsert: false });

  if (!error) return true;
  if (!retry || !(error instanceof StorageApiError)) return false;

  const alreadyExists =
    error.status === 409 ||
    error.statusCode === "409" ||
    error.code === "KeyAlreadyExists" ||
    error.code === "ResourceAlreadyExists" ||
    error.code === "Duplicate" ||
    error.code === "already_exists";
  if (!alreadyExists) {
    return false;
  }

  const { data } = bucket.getPublicUrl(path);
  const existing = await fetch(data.publicUrl, { method: "HEAD", cache: "no-store" });
  return existing.ok && existing.headers.get("content-type")?.split(";")[0] === file.type;
}

export async function savePost(supabase: WallClient, submission: Submission) {
  const { error } = await supabase.from("posts").insert(submission);

  if (!error) return true;
  if (error.code !== "23505") return false;

  const lookup = (photos: boolean) => {
    const table = supabase.from("posts");
    const query = photos ? table.select(PHOTO_POST_COLUMNS) : table.select(POST_COLUMNS);
    return query.eq("id", submission.id).maybeSingle();
  };

  let result = await lookup(true);
  if (!submission.photo_path && result.error?.code === "42703") {
    result = await lookup(false);
  }
  const existing: Post | null = result.data;

  return (
    !result.error &&
    existing?.author_name === submission.author_name &&
    existing.body === submission.body &&
    (existing.photo_path ?? null) === (submission.photo_path ?? null)
  );
}

export function loadLikes(supabase: WallClient, ids: string[], token: string, signal: AbortSignal) {
  return supabase.rpc("wall_read_likes", { post_ids: ids, browser_token: token }).abortSignal(signal);
}

export function setLike(supabase: WallClient, id: string, token: string, desired: boolean) {
  return supabase.rpc("wall_set_like", { target_post: id, browser_token: token, desired });
}

export function loadComments(supabase: WallClient, postId: string, signal: AbortSignal) {
  return supabase
    .from("wall_post_comments")
    .select(COMMENT_COLUMNS)
    .eq("post_id", postId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(20)
    .abortSignal(signal);
}

export async function saveComment(supabase: WallClient, draft: CommentDraft) {
  const { error } = await supabase.from("wall_post_comments").insert(draft);
  if (!error) return true;
  if (error.code !== "23505") return false;

  const { data, error: lookupError } = await supabase
    .from("wall_post_comments")
    .select(COMMENT_COLUMNS)
    .eq("id", draft.id)
    .maybeSingle();

  return (
    !lookupError &&
    data?.post_id === draft.post_id &&
    data.author_name === draft.author_name &&
    data.body === draft.body
  );
}
