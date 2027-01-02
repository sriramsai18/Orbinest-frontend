# Stitching worker

`orbinest_worker.py` runs on the computer that has `stitch_room.py`. It asks
Supabase for the next captured room, downloads the photos, stitches them, uploads
the panorama and then deletes the photos. The website does not need to reach this
computer, so nothing has to be opened on the router.

## Set up once

1. Install the stitcher's packages in the Python environment you use for it
   (the same ones as before; the worker needs nothing more).
2. Copy `.env.example` to `.env` in this folder and fill in three lines:
   `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `STITCHER_DIR`.
   The service role key can read and change everything. Keep it on this computer.
3. Run migration `supabase/migrations/0015_stitch_queue.sql` if it has not been run.
4. Test the settings:

```
python orbinest_worker.py --check
```

## Run

```
python orbinest_worker.py
```

Leave it open. It looks for work every 5 seconds and prints what it does. Ctrl+C
stops it. Rooms captured while it is off wait in the queue.
`--once` stitches what is waiting and then stops.

## What happens to a room

| Capture | Ring on the phone | When |
|---|---|---|
| `uploading` | photos sent | the phone sends 53 photos |
| `queued` | Waiting for the stitcher | until the worker takes the room |
| `stitching` | Feature Extraction, Alignment, Blending | read from what `stitch_room.py` prints |
| `completed` | Ready | panorama stored and read back |
| `pending_alignment_review` | Ready | under 95 % covered, or more than 5 points missing |
| `failed` | Stopped | the reason is shown on the project page |

If the worker is closed in the middle of a room, the room is handed out again
after 15 minutes, three times at most.

## When photos are deleted

Only the photos of that one capture, and only after the panorama has been uploaded
and read back without a difference. They are kept when

- the stitch failed or the room needs a look,
- the capture was made before migration 0015 (`captures.keep_photos` is true), or
- `KEEP_PHOTOS=1` is set.

Without photos a room cannot be stitched again, so **Stitch Again** disappears. For
the research paper, set `KEEP_PHOTOS=1`, or `KEEP_LOCAL_COPY=1` to keep photos,
result and log of every room in `worker/rooms`.

## If something goes wrong

- *The stitcher ran out of memory*: lower `PANORAMA_WIDTH`, for example to 6144.
- The full output of the last failed run is in `worker/rooms/<capture>/stitcher.log`.
