export type ApiMockHandler = unknown | ((request: Request) => unknown);
export type ApiMocks = Record<string, ApiMockHandler>;

const realFetch = globalThis.fetch.bind(globalThis);

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function findHandler(mocks: ApiMocks, method: string, pathname: string): ApiMockHandler {
  const routes = [`${method} ${pathname}`, pathname];
  for (const route of routes) {
    if (route in mocks) return mocks[route];
  }
  for (const [route, handler] of Object.entries(mocks)) {
    const [routeMethod, routePath] = route.includes(" ") ? route.split(" ") : [method, route];
    if (
      routeMethod === method &&
      routePath?.endsWith("*") &&
      pathname.startsWith(routePath.slice(0, -1))
    ) {
      return handler;
    }
  }
  return undefined;
}

export function installApiMock(mocks: ApiMocks): void {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const { pathname } = new URL(request.url, window.location.origin);
    if (!pathname.startsWith("/api/")) return realFetch(input, init);
    const handler = findHandler(mocks, request.method, pathname);
    if (handler === undefined) {
      if (request.method !== "GET") return jsonResponse({});
      return jsonResponse({ message: `No story mock for GET ${pathname}` }, 404);
    }
    const body = typeof handler === "function" ? await handler(request) : handler;
    return jsonResponse(body);
  }) as typeof fetch;
}
