const { createApp } = require("../backend-node/server");

let appPromise = null;

module.exports = async (req, res) => {
  try {
    if (!appPromise) {
      appPromise = createApp();
    }
    const app = await appPromise;
    return app(req, res);
  } catch (err) {
    console.error("Vercel handler error:", err);
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ message: "Serverless function error", detail: err.message }));
  }
};
