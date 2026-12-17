# Proctoring Service API Documentation

**Base URL:** `/api/v1/proctoring/analyze`
**Port:** `8094` — **internal only, not routed by the gateway** (confirmed absent from `gateway-service/src/main/resources/application.yml`). Candidates and recruiters never call it directly; only `assessment-service` does, on their behalf.
**Stack:** Python/FastAPI, OpenCV, ultralytics (YOLOv8), mediapipe, face_recognition.
**Authentication:** A minted system JWT only — `sub` starting with `system:`, `role: ADMIN`, encrypted (JWE, `dir` + `A256GCM`) with the key every service derives from the shared `JWT_SECRET`. Any other token (including a real candidate's own) is rejected with 403.

This service is intentionally stateless — it holds no database connection and no session state. Every proctoring record (sessions, events, evidence) lives in `assessment-service`'s MongoDB; this service only runs the detection pipeline on one image per request and returns the result.

---

## `POST /reference`

Verifies a candidate's identity-verification photo before their timer starts.

**Request**
```json
{ "image": "data:image/jpeg;base64,..." }
```

**Response**
```json
{
  "accepted": true,
  "reason": null,
  "faceCount": 1,
  "encoding": [0.0123, -0.0456, ...],
  "identityVerificationAvailable": true,
  "processingMs": 780
}
```

Rejected (`accepted: false`) when: no face, more than one face/person, or a phone is visible — `reason` is a candidate-facing sentence explaining which. `encoding` is the raw 128-dimension `face_recognition` embedding, forwarded back to `assessment-service` to store and later hand back for frame comparison — it is never returned to the candidate's own browser by `assessment-service`. `identityVerificationAvailable: false` means `face_recognition`/dlib could not load on this machine; every other check still ran.

## `POST /frame`

Analyzes one webcam still from an active exam.

**Request**
```json
{ "image": "data:image/jpeg;base64,...", "referenceEncoding": [0.0123, ...] }
```
`referenceEncoding` is optional — omit it (or send `null`) to skip identity matching entirely (e.g. face recognition wasn't available at verification time).

**Response**
```json
{
  "personCount": 1,
  "phoneDetected": false,
  "faceCount": 1,
  "gaze": "CENTER",
  "identityChecked": true,
  "identityMatched": true,
  "identityDistance": 0.24,
  "violations": [
    { "type": "PHONE_DETECTED", "severity": "HIGH", "message": "A mobile phone was detected in the camera view." }
  ],
  "processingMs": 630
}
```

A `null` count/flag means that detector is unavailable on this machine — it is never reported as a false negative, and `assessment-service` never records a violation from a `null` field.

**Identity is judged only on a frontal face.** `gaze` and identity distance are computed independently, but `assessment-service` (the actual enforcement point) is told to skip the mismatch check whenever `gaze != CENTER` — a real regression test against this codebase's own sample photos found a genuine candidate turned ~45° scored `0.51` against their own reference photo (frontal frames from the same person: `0.21`–`0.26`), right at the `0.50` match threshold. A turned head is reported as `LOOKING_AWAY` instead and neither extends nor resets the consecutive-mismatch counter, so an impostor who is actually facing the camera is still caught on their next frontal frame.

## `GET /health`

No auth required. `{"status": "UP", "capabilities": {"objectDetection": true, "faceCounting": true, "gazeTracking": true, "identityVerification": true}}` — each capability is independently `false` if its model failed to load, rather than the whole service refusing to start.

---

## Detection thresholds (`app/config.py`, overridable by environment variable)

| Setting | Default | Meaning |
|---|---|---|
| `PROCTORING_PERSON_CONFIDENCE` | 0.50 | YOLOv8 minimum confidence to count a detected person |
| `PROCTORING_PHONE_CONFIDENCE` | 0.35 | YOLOv8 minimum confidence for COCO class 67 (cell phone) |
| `PROCTORING_FACE_MATCH_TOLERANCE` | 0.50 | `face_recognition` distance above which a frontal face is a mismatch |
| `PROCTORING_GAZE_OFFSET_THRESHOLD` | 0.18 | Nose-tip offset from the eye-corner midpoint, as a fraction of eye-corner distance, before gaze counts as "away" |
| `PROCTORING_ANALYSIS_WIDTH` | 640 | Frames are downscaled (never upscaled) to this width before analysis |

Severity and cooldown/termination policy (event de-duplication, auto-terminate threshold) live in `assessment-service`'s own `proctoring.*` configuration, not here — see [`assessment-service.md`](./assessment-service.md) and the [proctoring architecture doc](../architecture/proctoring-architecture.md).
