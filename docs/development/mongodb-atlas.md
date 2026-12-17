# MongoDB Atlas Configuration

SNAP_HIRE uses MongoDB Atlas as the primary, external managed database. 
A local MongoDB instance is NOT supported for development.

## Setup Instructions

1. **Create Project**: Log into MongoDB Atlas and create a new project for SNAP_HIRE development.
2. **Create Cluster**: Provision a free-tier (M0) or dedicated development cluster.
3. **Database User**: Create a database user with read/write privileges. Keep the password secure.
4. **Network Access**: Add your current IP address (or `0.0.0.0/0` for broad access during local dev) to the IP Access List.
5. **Connection String**: Obtain the connection string (format: `mongodb+srv://...`).
6. **Configuration**: Copy `.env.example` to `.env` and set `MONGODB_ATLAS_URI` to your connection string.

## Security Rules
- **NEVER** commit `.env` to source control.
- **NEVER** hardcode credentials in any `application.yml` or `*.ts` file.

## Logical Databases
The application will automatically use the following logical databases within the cluster:
- `snaphire_auth`
- `snaphire_users`
- `snaphire_candidates`
- `snaphire_jobs`
- `snaphire_applications`
- `snaphire_interviews`
- `snaphire_notifications`
- `snaphire_resumes`
