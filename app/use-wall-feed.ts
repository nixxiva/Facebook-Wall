"use client";

import { useEffect, useRef, useState } from "react";
import { getWallClient, loadPosts, type Post } from "@/lib/wall";

const FEED_READ_TIMEOUT_MS = 10_000;

type Feed = {
  posts: Post[] | null;
  photosEnabled?: boolean;
  error?: string;
};

export function useWallFeed() {
  const [feed, setFeed] = useState<Feed>({ posts: null });
  const [liveUnavailable, setLiveUnavailable] = useState(false);
  const requestRead = useRef<((postId?: Post["id"]) => void) | null>(null);

  useEffect(() => {
    const supabase = getWallClient();
    const lifetime = new AbortController();
    const queuedPostIds = new Set<Post["id"]>();
    let visiblePostIds = new Set<Post["id"]>();
    let refreshQueued = false;
    let reading = false;

    async function readFeed() {
      if (!supabase) {
        return { data: null, error: "Set up the Supabase URL and publishable key to load posts." };
      }

      try {
        const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(FEED_READ_TIMEOUT_MS)]);
        const { data, error, photosEnabled } = await loadPosts(supabase, signal);
        return { data, photosEnabled, error: error ? "Couldn't load posts. Try again." : undefined };
      } catch {
        return { data: null, error: "Couldn't load posts. Try again." };
      }
    }

    async function drainReads() {
      if (reading) return;
      reading = true;

      try {
        while (!lifetime.signal.aborted && (refreshQueued || queuedPostIds.size > 0)) {
          refreshQueued = false;
          queuedPostIds.clear();

          const { data, photosEnabled, error } = await readFeed();
          if (lifetime.signal.aborted) return;

          if (data) {
            visiblePostIds = new Set(data.map((post) => post.id));
            for (const id of visiblePostIds) queuedPostIds.delete(id);
          }

          setFeed((current) => ({
            posts: data ?? current.posts,
            photosEnabled: data ? photosEnabled : current.photosEnabled,
            error,
          }));
        }
      } finally {
        reading = false;
      }
    }

    function queueRead(postId?: Post["id"]) {
      if (lifetime.signal.aborted) return;
      if (postId === undefined) refreshQueued = true;
      else if (!visiblePostIds.has(postId)) queuedPostIds.add(postId);
      void drainReads();
    }

    requestRead.current = queueRead;
    queueRead();

    const channel = supabase
      ?.channel(`wall-posts-${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "posts" }, (event) => {
        const id: unknown = event.new.id;
        queueRead(typeof id === "string" && id !== "" ? id : undefined);
      })
      .subscribe((status) => {
        if (lifetime.signal.aborted) return;
        setLiveUnavailable(status !== "SUBSCRIBED");
        if (status === "SUBSCRIBED") queueRead();
      });

    return () => {
      lifetime.abort();
      requestRead.current = null;
      if (channel) void supabase?.removeChannel(channel);
    };
  }, []);

  return {
    ...feed,
    liveUnavailable,
    refresh: () => requestRead.current?.(),
    postCommitted: (id: Post["id"]) => requestRead.current?.(id),
  };
}
