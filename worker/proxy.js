// Reverse proxy Worker: serves my-time-website.vercel.app on a *.workers.dev domain.
// Deploy with: npx wrangler deploy --config wrangler.proxy.jsonc
const TARGET_HOST = "my-time-website.vercel.app";
const TARGET_ORIGIN = `https://${TARGET_HOST}`;

export default {
  async fetch(request) {
    const url = new URL(request.url);

    // Certificate / ownership verification paths go straight to Vercel.
    if (url.pathname.startsWith("/.well-known/")) {
      return fetch(new URL(url.pathname + url.search, TARGET_ORIGIN), request);
    }

    const targetUrl = new URL(url.pathname + url.search, TARGET_ORIGIN);

    const headers = new Headers(request.headers);
    headers.set("X-Forwarded-Host", url.host);
    headers.set("X-Forwarded-Proto", "https");
    const ip = request.headers.get("CF-Connecting-IP");
    if (ip) headers.set("X-Real-IP", ip);

    const response = await fetch(targetUrl, {
      method: request.method,
      headers,
      body: ["GET", "HEAD"].includes(request.method) ? undefined : request.body,
      redirect: "manual",
    });

    // Keep Vercel redirects on the Worker domain instead of vercel.app.
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("Location");
      if (location) {
        const loc = new URL(location, TARGET_ORIGIN);
        if (loc.host === TARGET_HOST) {
          const out = new Headers(response.headers);
          out.set(
            "Location",
            `${url.protocol}//${url.host}${loc.pathname}${loc.search}`
          );
          return new Response(null, { status: response.status, headers: out });
        }
      }
    }

    return response;
  },
};
