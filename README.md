# Livnest Interiors — 360° Virtual Tour Engine

A Next.js (App Router) + Three.js + Supabase system for capturing, stitching,
and showcasing 360° room tours — including an in-browser guided capture
wizard, so any phone can shoot a usable panorama without a dedicated 360
camera or a manually-shot equirectangular photo.
claude --resume d6d5ea62-d128-4b39-8d39-927b1c397e2a
## System overview

```
Admin's phone (browser)              Next.js app                 Python worker
─────────────────────────            ─────────────────           ─────────────
GuidedCaptureViewer                  /api/captures/[id]/          FastAPI /stitch
 ├─ device orientation sensor          trigger-stitch               ├─ download raw frames
 ├─ shows target reticles              (relays to worker with       ├─ orientation-seeded
 ├─ auto-captures ~40-60 photos         a server-only secret)       │  feature matching +
 └─ uploads raw frames ──────────────────────────────────────┐     │  bundle adjustment
                                                                │     ├─ exposure compensation
                        Supabase Storage: raw-captures/ <──────┘     ├─ graph-cut seams
                                    │                                ├─ multi-band blending
                                    └──────────────────────────────→ └─ uploads result to
                        Supabase Storage: panoramas/ (public) <───────── panoramas/ bucket
                        Supabase: projects.status → 'ready'   <───────── + updates DB
```

The admin never has to think about equirectangular photography — they just
walk to the center of the room, hold up their phone, and follow the on-screen
markers. Stitching happens server-side for quality (multi-band blending,
graph-cut seam finding, exposure compensation — the same techniques
professional panorama tools use), then the finished room drops straight into
the same hotspot editor and public viewer as before.

## 1. Install dependencies (Next.js app)

```bash
npm install three @supabase/supabase-js @supabase/ssr clsx tailwind-merge lucide-react
```

## 2. Environment variables (Next.js app — `.env.local`)

```bash
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key

# Server-only. Needed for photo uploads.
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

# Must match worker/.env.example's WORKER_SHARED_SECRET exactly.
# Server-only — never prefix with NEXT_PUBLIC_.
STITCH_WORKER_URL=https://your-stitch-worker.example.com
STITCH_WORKER_SECRET=change-me-to-a-long-random-value
```

## 3. Run the migrations

In the Supabase SQL editor, run the files in `supabase/migrations/` in this order:
1. `0001_init_livnest_tours.sql` (first, because `0000` uses what it creates)
2. `0000_sql_editor.sql`
3. `0002` to `0014`, in number order

On a database that already has `0001` to `0012`, run `0013_organizations.sql` and
`0014_cleanup.sql` **before** you deploy the matching code.

**Organizations.** Everyone who uses the dashboard belongs to one organization
and sees only its projects. Tours are private until someone presses **Publish**.
`0013` puts all existing admins and projects into one organization, "Orbinest".

To add a company, create its Supabase Auth user, then run:

```sql
with org as (
  insert into public.organizations (name) values ('Company name') returning id
)
insert into public.organization_members (user_id, organization_id)
select '<auth-user-uuid>', id from org;
```

To add another person to a company that already exists:

```sql
insert into public.organization_members (user_id, organization_id)
select '<auth-user-uuid>', id from public.organizations where name = 'Company name';
```

## 4. Deploy the stitching worker

The worker is a separate Python service (not part of the Next.js deploy) —
see `worker/README` notes below and `worker/Dockerfile`.

```bash
cd worker
cp .env.example .env   # fill in SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, WORKER_SHARED_SECRET
docker build -t livnest-stitch-worker .
docker run -p 8000:8000 --env-file .env livnest-stitch-worker
```

Deploy that image anywhere that runs a plain Docker container with a couple
of GB of RAM (Fly.io, Render, Railway, Cloud Run, ECS...). Point
`STITCH_WORKER_URL` (in the Next.js app's env) at wherever it ends up.

**Memory note, from actually measuring it:** a full 60-photo capture at the
default `STITCH_OUTPUT_WIDTH=2048` peaks around ~2GB RAM and takes ~2 minutes
on a modest machine. Memory scales roughly with canvas area once enough
frames cover the whole sphere, not with frame count — so raising
`STITCH_OUTPUT_WIDTH` to 4096 for sharper output needs meaningfully more RAM
headroom (budget accordingly, or test on your own hardware first).

## 5. File map

| Path | Purpose |
|---|---|
| `supabase/migrations/0001_init_livnest_tours.sql` | `projects` schema, RLS, `panoramas` bucket |
| `supabase/migrations/0002_guided_capture.sql` | `captures` table, async project status, `raw-captures` bucket |
| `lib/threeUtils.js` | Spherical ⇄ Cartesian ⇄ screen math — the single source of truth every other piece (camera, hotspots, capture guidance, and the *Python worker*) derives from |
| `lib/captureGrid.js` | Pure math generating the guided-capture target grid (no DOM/Three.js dependency — portable to a future native app) |
| `hooks/usePanoramaEngine.js` | Shared Three.js engine (drag momentum, zoom, raycasting) behind both viewer components |
| `hooks/useDeviceOrientation.js` | Phone orientation sensor → `{ pitch, yaw }`, in the exact same convention as `lib/threeUtils.js` |
| `hooks/useGuidedCapture.js` | Orchestrates the camera stream, capture grid, auto-capture, and upload |
| `components/Custom360Viewer.jsx` | Public-facing viewer with projected hotspot badges |
| `components/GuidedCaptureViewer.jsx` | AR-style capture wizard — camera feed + projected target reticles |
| `components/HotspotModal.jsx` | Metadata form used by the admin editor |
| `components/Admin360Editor.jsx` | Alt+Click / double-click hotspot placement + Supabase mutation |
| `components/HomeExperience.jsx` | Home page: scroll story from loose photos to standing in the room |
| `components/AuthShell.jsx` | Shared 3D room, fields and messages for sign-in and password reset |
| `components/three/RoomSphere.jsx` | The 72 capture-grid photos drawn around one 360° room |
| `public/room/` | Computer-made sample room used on the home and sign-in pages |
| `lib/deleteRoomFiles.js` | Removes all stored files of a room before its row is deleted |
| `app/demo/page.jsx` | The spatial viewer with a computer-made sample flat |
| `components/viewer/` | Spatial viewer: room HUD, floor plan radar, doorway markers, room dock, camera readout |
| `lib/viewer/scene.js` | Three.js side of the viewer: drag, zoom, tilt, room changes, grid fallback |
| `lib/viewer/demoFlat.js` | The sample flat, and the data shape to copy for a real one |
| `components/ProjectShowcase.jsx` | Public showcase page chrome |
| `components/SignOutButton.jsx` | Small client component for the dashboard |
| `app/admin/login/page.jsx` | Admin sign-in |
| `app/admin/projects/page.jsx` | Dashboard — lists rooms (including ones still "Processing") |
| `app/admin/projects/new/page.jsx` | Name a room → guided capture → poll for the worker → edit hotspots |
| `app/admin/projects/[id]/edit/page.jsx` | Reopen the hotspot editor for any existing room |
| `app/api/captures/[id]/trigger-stitch/route.js` | Server-only relay that starts the worker (keeps its secret out of the browser) |
| `app/projects/[id]/page.jsx` | Server-fetched public showcase page |
| `middleware.js` | Refreshes the auth session; redirects people without an organization away from `/admin/**` |
| `lib/supabase/client.js`, `lib/supabase/server.js` | Browser/server Supabase client factories |
| `lib/utils.js` | `cn()` Tailwind class merge helper |
| `worker/app/geometry.py` | Pitch/yaw → rotation matrix, cross-validated numerically against `lib/threeUtils.js` |
| `worker/app/stitcher.py` | The CV pipeline: seeded feature matching, bundle adjustment, gauge correction, exposure compensation, seam finding, multi-band blending |
| `worker/app/main.py` | FastAPI app: authenticated `/stitch` endpoint + background job |
| `worker/app/supabase_io.py` | Worker's Supabase Storage/DB access (service-role key) |

## 6. How a room goes from "empty" to "live"

1. Admin fills in title/location/style and taps **Start guided capture** —
   this immediately creates a `projects` row with `status='processing'`.
2. `GuidedCaptureViewer` requests camera + motion sensor permission, then
   shows a target reticle for the nearest uncaptured point in the grid
   `lib/captureGrid.js` generated. Hold the phone steady on a target for
   ~350ms and it auto-captures — no shutter button needed.
3. On finish, every frame uploads to the private `raw-captures` bucket, a
   `captures` row is written with each frame's `(pitch, yaw)`, and the app
   calls `/api/captures/[id]/trigger-stitch`, which relays an authenticated
   request to the Python worker.
4. The worker downloads the frames, runs the stitching pipeline, uploads the
   result to the public `panoramas` bucket, and flips `projects.status` to
   `'ready'` (or `'failed'` with a message).
5. The admin's browser, which has been polling, transitions straight into
   `Admin360Editor` on the finished panorama — same hotspot workflow as
   before, just with a capture step ahead of it instead of a file picker.

## 7. Why stitched photos don't look stitched

Two things cause visible seams in DIY panoramas: **parallax** (rotating a
handheld phone around your wrist, not the lens's true nodal point, causes
nearby objects to shift between shots — worse in a small room) and
**exposure drift** (each shot auto-exposes independently). This pipeline
addresses both the way professional tools do:

- **Orientation-seeded reconstruction.** Each shot's device-orientation
  reading seeds its camera rotation, and feature matching only *refines*
  that seed rather than solving orientation from scratch — critical for
  blank walls/ceilings, which give feature matching almost nothing to work
  with on their own.
- **Neighbor-restricted matching.** Only frames that are actually angularly
  close (per the same grid geometry used to plan the shots) are matched
  against each other, avoiding false matches between unrelated corners of a
  repetitive interior (tiled floors, patterned wallpaper).
- **Gauge correction.** Bundle adjustment for a rotation-only camera network
  is only determined up to a shared global rotation (it only "sees" relative
  geometry between cameras) — confirmed empirically during development,
  where every camera in a test set came out uniformly rotated from its seed.
  A Procrustes/Kabsch alignment re-anchors the refined solution back to the
  absolute, device-orientation-derived frame after every bundle-adjustment
  pass.
- **Exposure compensation, graph-cut seam finding, and multi-band
  blending** — the same three techniques Hugin, PTGui, and Google's own
  panorama tools use, rather than a hard cut or simple crossfade between
  images.

**A real limitation worth setting expectations on:** for furniture or walls
closer than roughly 1.5–2m, some parallax error is a physical consequence of
handheld capture, not something software fully eliminates. The single
biggest lever for a clean result in a tight room is capturing from the most
central point possible and rotating only the phone/wrist, not the whole
body — which is exactly what `GuidedCaptureViewer`'s reticle guidance
encourages.

## 8. Not included

- An admin UI to **retry** a failed stitch or **delete** a stuck
  "processing" room — currently that's a manual SQL/dashboard operation.
- Automatic cleanup of `raw-captures` after a successful stitch (worth a
  scheduled job once frames are no longer needed for re-processing).
