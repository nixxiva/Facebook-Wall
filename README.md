# My Wall

My Wall is a classic, mobile-first message board built with Next.js, React, TypeScript, Tailwind CSS, shadcn/ui, and Supabase. Visitors can share messages of up to 280 characters without signing in. If a visitor leaves their name blank, the post appears as Anonymous.

The feed shows the latest 50 posts, newest first, and updates through Supabase Realtime. The Wall also supports photo attachments, likes, and comments.

[Open the live Wall](https://facebook-wall-ten.vercel.app/)

## Screenshots

### Desktop

![Desktop Wall with Sarah's profile, the composer, and recent posts](docs/screenshots/wall-desktop.png)

[View the desktop comment thread](docs/screenshots/wall-comments.png)

### Tablet and mobile

![Tablet Wall with the profile beside the feed](docs/screenshots/wall-tablet.png)
![Mobile Wall with the profile above the composer and feed](docs/screenshots/wall-mobile.png)

## Clone the project

Use Node.js 24 to run the app.

```sh
git clone https://github.com/nixxiva/Facebook-Wall.git
cd Facebook-Wall
```

## Set up Supabase

1. Create a Supabase project or open the project you use for the Wall.
2. Run [the Wall migration](supabase/migrations/20261208000000_wall_posts.sql) in the Supabase SQL Editor. The migration sets up `public.posts`, adds the 280-character check, configures visitor permissions, and enables Realtime. If it stops on existing data or policies, review them before retrying.
3. Run [the database checks](supabase/check_posts.sql) in the SQL Editor. They test signed-out permissions and validation, then roll back the test data.
4. Create `.env.local` beside `package.json` with the Supabase **Project URL** and **Publishable key**.

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key_here
```

The browser uses the publishable key. Keep `.env.local` out of Git and keep database passwords and server keys out of browser variables.

## Run locally

From the repository root, install the dependencies and start the app.

```sh
npm ci
npm run dev
```

Open the URL shown under **Local**.

### Run on Windows with Ubuntu WSL

If Windows Smart App Control blocks the Next.js compiler, open the repository folder from Ubuntu WSL and copy the source to a Linux directory.

```bash
mkdir -p "$HOME/wall-preview"
tar --exclude=.git --exclude=node_modules --exclude=.next --exclude=.env.local \
  --exclude='*.tsbuildinfo' -cf - . | tar -C "$HOME/wall-preview" -xf -
cd "$HOME/wall-preview"
```

Create `.env.local` in the Ubuntu copy, then run `npm ci` and `npm run dev` there.

## Personalize the profile

Edit `wallProfile` in `app/page.tsx` to change the owner name and About text. To use your own profile photo, replace `public/profile.png` or point the `photo` field to another image in `public`.

## Enable optional photos

After the Wall migration, run [the photo migration](supabase/migrations/20261208000100_wall_photos.sql) in the same Supabase project. It creates the public `wall-photos` bucket and adds the photo path to posts. Refresh the Wall to see **Add photo**. Each post can attach one JPG, PNG, or WebP up to 3 MB. Add a message, preview the photo, and click **Share**. Open a second tab and reload it to verify that the photo stays with the post.

Guests can upload to the Wall bucket. The bucket blocks guest overwrites, listing, and deletion. If a visitor abandons a draft after its image uploads, a project owner can remove the unused file through Supabase Storage.

## Enable likes and comments

Run [the interactions migration](supabase/migrations/20261208000200_wall_interactions.sql) after the Wall migration. Refresh the Wall to see **Like** and **Comment** under each post. A like toggles for this browser. Comments use the visitor's optional display name and have a 280-character limit.

Run [the rollback-only interaction checks](supabase/check_wall_interactions.sql) in the SQL Editor to verify the signed-out permissions and repeat-safe likes.

## Deploy to Vercel

1. Import `nixxiva/Facebook-Wall` into Vercel with the **Next.js** preset.
2. Keep the root directory at `./` and use `main` as the production branch.
3. Add the two Supabase environment variables from [Set up Supabase](#set-up-supabase) to **Production**, then click **Deploy**.
4. Open the public production URL in a private browser window and run the checks below.

## Verify the Wall

1. Open the Wall in two tabs. Check that **Share** is disabled for an empty or over-limit message.
2. Post a message in the first tab. Check that it appears once at the top of the feed in both tabs without a refresh.
3. Refresh the second tab. Check that the post is still at the top of the feed.
4. If photos are enabled, share a post with a photo. Refresh and check that the image loads.
5. If interactions are enabled, like a post and add a comment. Refresh and check that the like and comment are still visible.

For submission, capture desktop and mobile screenshots of the populated Wall on the production URL.

The textarea is adapted from the [shadcn/ui New York registry](https://ui.shadcn.com/r/styles/new-york-v4/textarea.json).
