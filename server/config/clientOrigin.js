export function normalizeClientOrigin(value) {
  if (typeof value !== "string" || !value.trim()) {
    return "http://localhost:5173";
  }

  try {
    const url = new URL(value.trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return "http://localhost:5173";
    }
    if (url.hostname === "127.0.0.1" || url.hostname === "[::1]" || url.hostname === "::1") {
      url.hostname = "localhost";
    }
    url.pathname = "/";
    url.search = "";
    url.hash = "";
    return url.origin;
  } catch {
    return "http://localhost:5173";
  }
}

export const CLIENT_ORIGIN = normalizeClientOrigin(process.env.CLIENT_URL);
