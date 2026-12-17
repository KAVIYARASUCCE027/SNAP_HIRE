# MongoDB Ownership

This file references `docs/architecture/database-ownership.md`.

In SNAP_HIRE, MongoDB Atlas is the sole source of truth for persistent entity data. 
Each service strictly connects to its own logical database within the Atlas cluster.

Example MongoDB Connection URI:
`mongodb+srv://<username>:<password>@<cluster>.mongodb.net/<dbname>`

Where `<dbname>` is specific to the service (e.g., `snaphire_candidates`).
