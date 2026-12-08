# My Wall

My Wall is a classic, mobile-first message board built with Next.js, React, TypeScript, Tailwind CSS, a shadcn/ui textarea, and Supabase. Visitors can post without signing in. An empty name appears as Anonymous.

## Personalize the profile

In `app/page.tsx`, change the `wallProfile` name and about text. To use your own photo, put it in `public` as `profile.jpg` and change `photo: null` to `photo: "/profile.jpg"`. The profile photo is visible to every Wall visitor.

## Set up Supabase

1. Review the existing `public.posts` table and grants. With approved access, run [the Wall migration](supabase/migrations/20261208000000_wall_posts.sql) in the Supabase SQL Editor. It adds the author name, validates posts, restricts visitor access, and enables Realtime. If the migration stops on existing data or policies, review them before retrying.
2. Run [the database checks](supabase/check_posts.sql) in the SQL Editor. They test signed-out permissions and validation and roll back their test writes.
3. Copy the **Project URL** and **Publishable key** from Supabase into `.env.local` beside `package.json`.

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key_here
```

The browser uses the publishable key. Keep `.env.local` out of Git and keep database passwords and server keys out of browser variables.

## Run and verify locally

On Windows with Smart App Control blocking the native Next.js compiler, run the app from a Linux copy in Ubuntu WSL. From the Windows project folder as seen in Ubuntu, sync into the existing preview folder without copying Windows dependencies, build output, or credentials.

```bash
mkdir -p "$HOME/wall-preview"
tar --exclude=.git --exclude=node_modules --exclude=.next --exclude=.env.local \
  --exclude='*.tsbuildinfo' -cf - . | tar -C "$HOME/wall-preview" -xf -
cd "$HOME/wall-preview"
```

Keep the Ubuntu copy's own `.env.local` beside its `package.json`.

```bash
npm ci
npm run lint
npx tsc --noEmit
npm run build
npm run dev
```

Open the URL under **Local**. Share a named and anonymous post, then refresh. The newest 50 posts appear first. Keep a second tab open and confirm that each new post appears once in both tabs. Test the 280-character limit and confirm that a failed save leaves your draft in the composer.

## Enable optional photos

After the Wall migration, run [the photo migration](supabase/migrations/20261208000100_wall_photos.sql) in the same Supabase project. It creates the public `wall-photos` bucket and adds the photo path to posts. Refresh the Wall to see **Add photo**. Each post can attach one JPG, PNG, or WebP up to 3 MB. Add a message, preview the photo, and click **Share**. Open a second tab and reload it to verify that the photo stays with the post.

Guests can upload to the Wall bucket. The bucket blocks guest overwrites, listing, and deletion. If a visitor abandons a draft after its image uploads, a project owner can remove the unused file through Supabase Storage.

## Enable likes and comments

Run [the interactions migration](supabase/migrations/20261208000200_wall_interactions.sql) after the Wall migration. Refresh the preview to enable **Like** and **Comment** under each post. A like toggles for this browser. Comments use an optional name and a 280-character limit. A blank name appears as Anonymous.

Run [the rollback-only interaction checks](supabase/check_wall_interactions.sql) in the SQL Editor to verify the signed-out permissions and repeat-safe likes.

## Deploy to Vercel

Import the public GitHub repository into Vercel. Use the directory containing `package.json` as the project root. Add the two Supabase environment variables to **Production**, then deploy the production branch. Open the production URL while signed out and repeat the posting, refresh, and two-tab checks. Capture the composer, a populated feed, and the mobile view for submission.

The textarea is adapted from the [shadcn/ui New York registry](https://ui.shadcn.com/r/styles/new-york-v4/textarea.json).
