# ADR-007: Instructor Tablet Screen-Recording, Auto-Compression & Resumable Auto-Upload Studio (Phase 5)

- **Status:** Accepted (Scheduled for Phase 5 immediately after Phase 4 sign-off)
- **Context:** University Chemistry instructors on Coursatak are non-technical and primarily teach by **screen-sharing / writing on a tablet** (e.g., Samsung Galaxy Tab S-Pen, Xiaomi Pad, or iPad + Apple Pencil over slides/PDFs/notes). Asking instructors to manually record, transfer multi-gigabyte video files to a PC, transcode via FFmpeg, and upload through a web browser creates unacceptable operational friction.
- **Decision:**
  1. **Role-Aware Mode Inside `apps/mobile`:** When an authenticated user with the `INSTRUCTOR` role logs into the existing Flutter mobile app, the router automatically enters a simplified Arabic **Instructor Recording Studio (استوديو المحاضر)** rather than the Student shell, while keeping student single-device lockouts strictly scoped to `STUDENT` accounts.
  2. **Tablet Screen-Recording Capture Pipelines:**
     - **Android Tablets:** Native Kotlin `MediaProjection` + `VirtualDisplay` + `MediaRecorder` foreground service with a minimal floating Pause/Stop control pill so instructors can annotate freely inside Samsung Notes / PDF / whiteboard apps.
     - **iPad (iPadOS):** Native `ReplayKit` Broadcast Upload Extension (`RPSystemBroadcastPickerView`) writing directly into a shared App Group container + an in-app PDF/Whiteboard recorder & 1-tap Gallery Import fallback.
  3. **Hardware-Accelerated On-Device Compression (Lecture-Optimized):**
     - Automatically transcode recorded tablet screen video on-device using native hardware encoders (Android `Media3 Transformer` / `MediaCodec`, iOS `AVAssetExportSession`) to **H.264 MP4, 720p/1080p, 15–24 fps (variable), ~1.0–1.5 Mbps video + 96 kbps AAC audio**. Because tablet handwriting/slide lectures have low inter-frame motion, a 1-hour lecture shrinks from ~4–8 GB raw down to **~180–350 MB** with crystal-clear chemical equations.
  4. **Zero-Secret Resumable Direct Upload to VdoCipher:**
     - Reuse Phase 4's `POST /api/v1/video/assets/upload-authorization` (already supporting VdoCipher `clientPayload` S3 multipart POST fields) and `POST /api/v1/video/assets/:id/complete-upload`.
     - Upload directly from the tablet with persistent background retry queue and **never delete the local compressed lecture copy until the backend confirms upload completion** (`PROCESSING` / `READY`).
     - Automatically link the uploaded `videoAssetId` to the chosen Course -> Section -> Lesson with one tap.
- **Consequences:**
  - Zero DRM provider secrets on instructor devices.
  - Instructors go from opening the tablet to published DRM-protected Chemistry lecture with 3 taps (**اختر الدرس ← ابدأ التسجيل ← إنهاء**), with compression and encrypted upload happening automatically.
