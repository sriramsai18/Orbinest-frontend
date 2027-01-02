# Orbinest°

360° tours of real rooms. Someone stands in a room with a phone and takes 53
guided photos, a Python program on your own computer stitches them, and the
client opens a link to look around and read which materials were used.

Next.js 15, React 19, Three.js and Supabase. The stitcher itself is not in this repository.

## Run it on your computer

```bash
npm install
cp .env.example .env.local     # then fill in the three Supabase values
npm run dev                    # http://localhost:3000
```

Phones only give the camera and motion sensors to secure pages, so use this to
test a capture:

```bash
npm run dev:https              # https://<your computer's address>:3000
```

Phone and computer have to be on the same Wi-Fi. The browser warns about the
certificate the first time; choose Advanced, then Proceed.

To stitch rooms, start the worker in a second window. See [worker/README.md](worker/README.md).

## Database

Run the files in `supabase/migrations/` in the Supabase SQL editor in this order:

1. `0001_init_livnest_tours.sql` (first, because `0000` uses what it creates)
2. `0000_sql_editor.sql`
3. `0002` to `0015`, in number order

Everyone who uses the dashboard belongs to one organization and sees only its
projects. Tours are private until someone presses **Publish**.

To add a company, create its user under Authentication in Supabase, then run:

```sql
with org as (
  insert into public.organizations (name) values ('Company name') returning id
)
insert into public.organization_members (user_id, organization_id)
select '<auth-user-uuid>', id from org;
```

To add another person to a company:

```sql
insert into public.organization_members (user_id, organization_id)
select '<auth-user-uuid>', id from public.organizations where name = 'Company name';
```

## Pages

| Address | What it is |
|---|---|
| `/` | Home page: a plan that grows into a furnished room as you scroll |
| `/demo` | A computer-made sample flat |
| `/login` | Client login |
| `/admin/projects` | Projects and rooms of your organization |
| `/admin/projects/<project>/rooms/new` | Capture and stitching on one screen |
| `/projects/<project or room>` | The tour a client opens |

## Where things are

| Path | What it does |
|---|---|
| `app/globals.css`, `tailwind.config.js` | The colours and type scale. Other colours do not exist as classes |
| `components/capture/` | The capture and stitching screen, and the map that turns into the ring |
| `hooks/useGuidedCapture.js` | Camera, motion sensors, taking and sending photos |
| `lib/captureGrid.js` | The 53 points |
| `lib/stitchQueue.js`, `hooks/useLiveRows.js` | Queueing a room, and its live progress |
| `worker/` | Runs the stitcher and reports back |
| `hooks/usePanoramaEngine.js` | The 360° viewer behind tours and the material editor |
| `components/pavilion/`, `public/pavilion/` | The home page room |
| `components/viewer/`, `lib/viewer/` | The sample flat |
| `lib/deleteRoomFiles.js` | Deletes a room's files before its row |
| `supabase/migrations/` | Tables, access rules and the stitch queue |

## Limits

- Anything closer than about 1.5 m shifts between photos when the phone moves, and
  no stitcher removes that completely. Keep the phone in one spot and step around it.
- iPhones: the site asks for motion access when you press Start Capture.
