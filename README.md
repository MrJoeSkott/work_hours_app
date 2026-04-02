# Work Hours Tracker

Small local-first work-hours tracker built with plain HTML, CSS, and vanilla JavaScript. Data is stored in the browser with IndexedDB, so sessions and entries survive refreshes and browser restarts on the same device/browser.

## Files

- `index.html` - app structure
- `styles.css` - mobile-first styling
- `app.js` - session logic, IndexedDB storage, export helpers, and UI rendering
- `manifest.json` - basic Progressive Web App metadata
- `sw.js` - simple offline cache for the app shell
- `icon.svg` - app icon

## Run locally in VS Code

1. Open this folder in VS Code.
2. Install the **Live Server** extension if you want the quickest setup.
3. Right-click `index.html` and choose **Open with Live Server**.
4. The app will open in your browser at a local URL such as `http://127.0.0.1:5500`.

You can also use any other simple static server, for example:

- `python -m http.server 5500`
- `npx serve .`

## Deploy simply

Because this is a static app, you can host it on:

- GitHub Pages
- Netlify
- Vercel
- Cloudflare Pages

Upload the project files as-is. No build step is required.

Important note: the data is local-first and stored in IndexedDB on each browser/device separately. Hosting it online does not automatically sync data between devices.

## Use on iPhone

1. Deploy the app to a secure `https://` URL.
2. Open the site in **Safari** on your iPhone.
3. Tap **Share**.
4. Tap **Add to Home Screen**.
5. Launch it from the Home Screen like an app.

If you want the icon to look perfect on iPhone, you can later replace `icon.svg` with dedicated PNG app icons and update `manifest.json` plus the icon links in `index.html`.
