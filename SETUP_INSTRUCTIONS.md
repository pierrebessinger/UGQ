# Go-Live Setup — Ultimate Global Quest Exchange
Do these steps in order. Total time: ~15 minutes if nothing goes wrong.

## File structure

```
config.js       ← your Supabase keys (the only file you edit)
app.js          ← shared library: auth guards, HTML escaping, formatting, toasts
styles.css      ← shared design tokens, nav, buttons, footer, tabs
index.html      ← browse listings
listing.html    ← listing detail + reservation flow
sell.html       ← seller: list an animal
account.html    ← buyer: wishlist alerts, saved listings
auth.html       ← login / signup
admin.html      ← admin portal
```

Every HTML page loads `config.js` then `app.js` before its own page-specific script, and `styles.css` before its own page-specific `<style>` block. That's why there's one key file instead of six, one design system instead of six copy-pasted ones, one `esc()` function used everywhere untrusted text gets rendered, and one `requireAuth()`/`requireAdmin()` used everywhere a page needs to gate access.

---

## Step 1 — Create your Supabase project (5 min)

1. Go to https://supabase.com, sign up (free tier is fine to start).
2. Click **New Project**. Pick any name/region, set a database password (save it somewhere).
3. Wait ~2 minutes for it to provision.
4. Once ready, go to **Project Settings → API**. Copy two values:
   - **Project URL** (looks like `https://xxxxx.supabase.co`)
   - **Publishable key** (starts with `sb_publishable_...` — on older projects this may instead be called the "anon" key, starting with `eyJ...`; either works identically with this codebase)
5. Go to **Authentication → Providers** and make sure **Email** is enabled (it is by default). Optionally turn off "Confirm email" while testing so you don't need real inboxes for every test account — turn it back on before real users sign up.

---

## Step 2 — Create the database tables (2 min)

Go to **SQL Editor** in the Supabase dashboard, paste this whole block, click **Run**.

```sql
-- ============================================================
-- PROFILES (extends built-in auth.users with role + membership)
-- ============================================================
create table profiles (
  id uuid references auth.users primary key,
  email text,
  full_name text,
  phone text,
  role text check (role in ('buyer','seller','admin')) default 'buyer',
  membership_status text check (membership_status in ('applicant','approved','rejected')) default 'applicant',
  notification_prefs jsonb default '{"email": true, "whatsapp": false, "digest": true}',
  created_at timestamptz default now()
);

-- ============================================================
-- LISTINGS
-- ============================================================
create table listings (
  id uuid default gen_random_uuid() primary key,
  seller_id uuid references auth.users,
  species text not null,
  grade text,
  verified boolean default false,
  measurement numeric,
  price numeric not null check (price > 0),
  town text not null,
  province text not null,
  status text check (status in ('pending_review','live','reserved','sold','rejected')) default 'pending_review',
  sold_date date,
  photo_url text,
  created_at timestamptz default now()
);

-- ============================================================
-- WISHLIST ALERTS (saved search criteria)
-- ============================================================
create table wishlist_alerts (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users not null,
  species text,
  max_price numeric,
  province text,
  created_at timestamptz default now()
);

-- ============================================================
-- SAVED LISTINGS (individual favourites)
-- ============================================================
create table saved_listings (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users not null,
  listing_id uuid references listings not null,
  created_at timestamptz default now(),
  unique(user_id, listing_id)
);

-- ============================================================
-- RESERVATIONS
-- ============================================================
create table reservations (
  id uuid default gen_random_uuid() primary key,
  listing_id uuid references listings not null,
  buyer_id uuid references auth.users not null,
  deposit_amount numeric,
  status text check (status in ('pending_deposit','deposit_paid','confirmed','cancelled')) default 'pending_deposit',
  created_at timestamptz default now()
);

-- ============================================================
-- INDEXES — every column an RLS policy or a common filter checks
-- should be indexed, or Postgres re-scans the whole table on each
-- query once there's real data volume. This is Supabase's own
-- guidance, not an optional extra.
-- ============================================================
create index idx_listings_status on listings(status);
create index idx_listings_seller_id on listings(seller_id);
create index idx_wishlist_alerts_user_id on wishlist_alerts(user_id);
create index idx_saved_listings_user_id on saved_listings(user_id);
create index idx_saved_listings_listing_id on saved_listings(listing_id);
create index idx_reservations_buyer_id on reservations(buyer_id);
create index idx_reservations_listing_id on reservations(listing_id);
create index idx_profiles_role on profiles(role);

-- ============================================================
-- ENABLE ROW LEVEL SECURITY — nothing is accessible until policies
-- below explicitly allow it. This is the real security boundary;
-- it's enforced by the database, not by any frontend code.
-- ============================================================
alter table profiles enable row level security;
alter table listings enable row level security;
alter table wishlist_alerts enable row level security;
alter table saved_listings enable row level security;
alter table reservations enable row level security;

-- Explicit grants (Supabase now requires these alongside RLS —
-- without a grant, a table is unreachable via the API even with RLS policies)
grant select, insert, update, delete on profiles to authenticated;
grant select, insert, update, delete on listings to authenticated, anon;
grant select, insert, update, delete on wishlist_alerts to authenticated;
grant select, insert, update, delete on saved_listings to authenticated;
grant select, insert, update, delete on reservations to authenticated;

-- ============================================================
-- POLICIES
-- ============================================================

-- Profiles: user reads/updates own; admins read all
create policy "own profile select" on profiles for select using (auth.uid() = id);
create policy "own profile update" on profiles for update using (auth.uid() = id);
create policy "own profile insert" on profiles for insert with check (auth.uid() = id);
create policy "admin reads all profiles" on profiles for select using (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin')
);

-- Listings: public can see live/reserved/sold; sellers manage their own; admins manage all
create policy "public sees live and sold listings" on listings for select using (
  status in ('live','reserved','sold')
);
create policy "sellers manage own listings" on listings for all using (
  auth.uid() = seller_id
);
create policy "admins manage all listings" on listings for all using (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin')
);

-- Wishlist alerts: owner only
create policy "own wishlist alerts" on wishlist_alerts for all using (auth.uid() = user_id);

-- Saved listings: owner only
create policy "own saved listings" on saved_listings for all using (auth.uid() = user_id);

-- Reservations: buyer sees own; seller sees reservations on their own listings; admin sees all
create policy "buyer manages own reservations" on reservations for all using (auth.uid() = buyer_id);
create policy "seller views reservations on own listings" on reservations for select using (
  exists (select 1 from listings l where l.id = listing_id and l.seller_id = auth.uid())
);
create policy "admin manages all reservations" on reservations for all using (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin')
);

-- ============================================================
-- AUTO-CREATE A PROFILE ROW WHEN SOMEONE SIGNS UP
-- ============================================================
create function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, email, role, membership_status)
  values (new.id, new.email, 'buyer', 'applicant');
  return new;
end;
$$ language plpgsql security definer;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();
```

**Make yourself an admin:** after you sign up once through the site (Step 4), come back here and run:
```sql
update profiles set role = 'admin', membership_status = 'approved' where email = 'YOUR_EMAIL_HERE';
```

---

## Step 3 — Paste your keys into config.js (30 seconds)

There's exactly **one** file to edit: `config.js`. Every page (`index.html`, `listing.html`, `sell.html`, `account.html`, `auth.html`, `admin.html`) loads it, so you only get this right once instead of six times:

```js
const SUPABASE_URL = "PASTE_YOUR_SUPABASE_URL_HERE";
const SUPABASE_ANON_KEY = "PASTE_YOUR_ANON_KEY_HERE";
```

Replace both placeholders with the values from Step 1. Or from the command line:
```bash
sed -i 's|PASTE_YOUR_SUPABASE_URL_HERE|https://xxxxx.supabase.co|g; s|PASTE_YOUR_ANON_KEY_HERE|eyJxxxxx...|g' config.js
```

The Publishable key (or legacy anon key, on older projects) is safe to expose publicly — it's designed to be embedded in frontend code. Real security comes from the RLS policies in Step 2, not from hiding this key.

**Deploying:** make sure `config.js`, `app.js`, and `styles.css` are pushed to your repo alongside the six HTML files — every page depends on all three.

---

## Step 4 — Push and go live (2 min)

Simplest option: **GitHub Pages**.
1. Push all the HTML files to a GitHub repo (root of the repo, or a `/docs` folder).
2. Repo → **Settings → Pages** → set source to the branch/folder you used.
3. GitHub gives you a live URL in ~1 minute (`https://yourname.github.io/reponame/`).

Then: open the live site, sign up once through `auth.html`, and run the "make yourself an admin" SQL from Step 2 using that email.

---

## What this gets you today

- Real signup/login (email + password, hashed and sessioned by Supabase — not by any code I wrote)
- Real role separation: buyer / seller / admin, enforced at the database level
- Real listings, reservations, and wishlist alerts stored in Postgres
- A working admin portal to approve listings and manage users

## What's realistically still a fast-follow, not a noon item
- Photo upload to real storage (currently a UI stub — Supabase Storage wiring is maybe 30 extra minutes if you need it today)
- Email confirmation flow polish, password reset emails (Supabase provides these out of the box, just needs the "Confirm email" toggle and template review)
- Payment processing for the 5% deposit (currently simulated — needs a real payment provider, e.g. Paystack/Stripe, which is a bigger integration than today allows safely)
