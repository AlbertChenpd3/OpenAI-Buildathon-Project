# Fridge First | Alan Demo

Upload one fridge photo per day. OpenAI vision identifies visible food and copies readable date labels. Review the detections, then generate a short report with the Codex SDK. Reports include restock priorities, meal ideas, and items to verify.

## Run locally

From this directory, using Node.js 22 or newer:

```sh
npm install --no-save --no-package-lock @openai/codex-sdk
node server.mjs
```

Set `OPENAI_API_KEY` in the server environment before starting. The key needs access to the OpenAI Responses API and Codex. Keep the key out of GitHub and the browser. Optional environment variables are `VISION_MODEL` (default `gpt-4.1-mini`) and `PORT` (default `8780`).

Open http://127.0.0.1:8780 in a browser. GitHub Pages and opening the HTML directly cannot run the Node.js API server.

## Demo flow

1. Choose the snapshot date and upload one JPG, PNG, or WebP photo up to 5 MB.
2. Click **Identify food**, then review and correct what the model detected.
3. Click **Generate Codex report**. Download the Markdown report or reopen it from report history.
4. On the next day, upload another photo. Codex receives up to 14 earlier dated inventories from this browser. Creating a new report for an existing date replaces that date's report.

Photos go to the vision API. Only detected or edited inventory is sent to Codex. The app saves dated inventories and reports in this browser without storing photos. The demo server listens on loopback, and uploading a photo is a manual daily action. Hidden quantities are unknown unless corrected. A printed label is not an estimate of food safety.
