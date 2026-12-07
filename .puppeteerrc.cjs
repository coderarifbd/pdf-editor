const { join } = require("path");

/** Chromium is not downloaded. Rendering uses the installed Edge browser. */
module.exports = {
  skipDownload: true,
  cacheDirectory: join(__dirname, ".cache", "puppeteer"),
};
