"use client";

import { useEffect, useState } from "react";
import { getWallClient, loadPosts, type Post } from "@/lib/wall";

type Feed = {
  posts: Post[] | null;
  photosEnabled?: boolean;
  error?: string;
};

export function useWallFeed() {
  const [feed, setFeed] = useState<Feed>({ posts: null });
  const [revision, setRevision] = useState(0);
  const [liveUnavailable, setLiveUnavailable] = useState(false);

  function refresh() {
    setRevision((current) => current + 1);
  }

  useEffect(() => {
    const supabase = getWallClient();
    const controller = new AbortController();

    async function readFeed() {
      if (!supabase) {
        return { data: null, error: "Set up the Supabase URL and publishable key to load posts." };
      }

      try {
        const { data, error, photosEnabled } = await loadPosts(supabase, controller.signal);
        return { data, photosEnabled, error: error ? "Couldn't load posts. Try again." : undefined };
      } catch {
        return { data: null, error: "Couldn't load posts. Try again." };
      }
    }

    void readFeed().then(({ data, photosEnabled, error }) => {
      if (controller.signal.aborted) return;
      setFeed((current) => ({
        posts: data ?? current.posts,
        photosEnabled: data ? photosEnabled : current.photosEnabled,
        error,
      }));
    });

    return () => controller.abort();
  }, [revision]);

  useEffect(() => {
    const supabase = getWallClient();
    if (!supabase) return;

    let active = true;
    const retryRead = () => {
      if (active) setRevision((current) => current + 1);
    };

    const channel = supabase
      .channel(`wall-posts-${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "posts" }, retryRead)
      .subscribe((status) => {
        if (!active) return;
        setLiveUnavailable(status !== "SUBSCRIBED");
        if (status === "SUBSCRIBED") retryRead();
      });

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, []);

  return { ...feed, liveUnavailable, refresh };
}
