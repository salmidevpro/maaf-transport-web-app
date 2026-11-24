const { createServer } = require("node:http");
const path = require("node:path");

const port = Number.parseInt(process.env.PORT || "3000", 10);
let handleRequest = null;

const server = createServer((request, response) => {
  if (!handleRequest) {
    response.statusCode = 503;
    response.setHeader("Content-Type", "text/plain; charset=utf-8");
    response.setHeader("Retry-After", "60");
    response.end("MAAF is unavailable until its production dependencies and build are installed. Please restart the application after setup.");
    return;
  }
  handleRequest(request, response);
});

server.listen(port, () => {
  console.log(`MAAF application process listening on port ${port}`);
});

async function startNext() {
  try {
    const next = require("next");
    const app = next({ dev: false, dir: __dirname, port });
    await app.prepare();
    handleRequest = app.getRequestHandler();
    console.log("MAAF Next.js application is ready.");
  } catch (error) {
    // Keep the host's Node.js process alive and return 503s until dependencies
    // or the production build are repaired. Exiting here makes some hosting
    // supervisors restart a broken app for every request and exhaust NPROC.
    console.error("MAAF startup failed. Install production dependencies and verify the uploaded .next build before restarting:", error);
  }
}

void startNext();
