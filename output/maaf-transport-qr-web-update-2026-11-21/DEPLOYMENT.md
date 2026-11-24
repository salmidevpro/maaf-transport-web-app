# MAAF web deployment

This archive contains the complete web application source, the locked dependency manifest, the completed Next.js production build in `.next`, the database schema, and the Android APK served from the App page. It does not contain `node_modules`, Git history, local data, or local environment secrets.

## Requirements

- Node.js 20.9 or newer
- npm
- A reachable MariaDB database
- A Node.js application service on the hosting account

## Deploy on cPanel or another Node.js host

1. Upload and extract the ZIP into the Node.js application's project directory.
2. Configure the environment variables from `.env.example` in the hosting control panel. Set the database connection, `MAAF_SITE_URL`, and the secrets/email values used by the features enabled on the site. Use new production secrets and keep them private.
3. Grant the database user `SELECT`, `INSERT`, `UPDATE`, `DELETE`, `CREATE`, `INDEX`, and `REFERENCES` privileges for the application database. The app creates or updates its tables on startup/first request; the checkpoint setting is stored in that database.
4. In the Node.js app settings, select **Production** mode and set **Application startup file** to `app.js`. The ZIP includes this Passenger-compatible entry point; replace any default sample `app.js` (such as the page that says “It works!”) with the uploaded project file.
5. From the project directory, install the project dependencies:

   ```bash
   npm install
   ```

6. Restart the Node.js application. The included `.next` build is ready to run, and `app.js` starts it on the port supplied by the hosting platform. The `npm start` script uses the same entry point for hosts that accept a startup command.

If you later change the project source or remove the `.next` folder, run `npm run build` before `npm start`.

The admin can change the required number of checkpoints in **Settings → Trip checkpoint requirement**. That setting applies to existing in-progress and new trip cards. Completed cards stay closed.

The Android download page uses `public/downloads/MAAF.apk`; keep that file in place when uploading the project.

## Local production run

Copy `.env.example` to `.env.local`, fill in the production-like local database values, then install dependencies and start the included build:

```bash
npm install
npm start
```
