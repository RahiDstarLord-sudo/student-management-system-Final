import { API_ORIGIN } from "./apiConfig";

let installed = false;

// One place that ends an expired or invalid session. Any authenticated API call
// that comes back 401 clears the stored login and returns the user to sign-in,
// so every portal and panel behaves the same without its own handling.
export function installSessionGuard() {
  if (installed || typeof window === "undefined") return;
  installed = true;

  const originalFetch = window.fetch.bind(window);

  window.fetch = async (input, init) => {
    const response = await originalFetch(input, init);

    if (response.status === 401) {
      const url = typeof input === "string" ? input : (input && input.url) || "";
      const isApiCall = url.startsWith(API_ORIGIN);
      const isAuthCall = /\/(login|logout)(\?|$)/.test(url);

      let hadSession = false;
      try {
        hadSession = Boolean(localStorage.getItem("token"));
      } catch {
        hadSession = false;
      }

      if (isApiCall && !isAuthCall && hadSession) {
        try {
          localStorage.removeItem("token");
          localStorage.removeItem("user");
        } catch {
          // storage unavailable: reload still returns to the login screen state
        }
        window.location.reload();
      }
    }

    return response;
  };
}