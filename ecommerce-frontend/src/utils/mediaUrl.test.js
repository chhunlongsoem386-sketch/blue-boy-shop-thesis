import axios from "axios";
import { afterEach, describe, expect, it } from "vitest";
import { resolveBackendMediaUrl } from "./mediaUrl";

const originalBaseURL = axios.defaults.baseURL;

afterEach(() => {
  axios.defaults.baseURL = originalBaseURL;
});

describe("resolveBackendMediaUrl", () => {
  it("resolves slash-prefixed Laravel storage paths using the API origin", () => {
    axios.defaults.baseURL = "https://api.example.test/api/";

    expect(resolveBackendMediaUrl("/storage/products/a.jpg"))
      .toBe("https://api.example.test/storage/products/a.jpg");
  });

  it("resolves storage paths without a leading slash", () => {
    axios.defaults.baseURL = "https://api.example.test/api";

    expect(resolveBackendMediaUrl("storage/products/a.jpg"))
      .toBe("https://api.example.test/storage/products/a.jpg");
  });

  it.each([
    "https://example.com/a.jpg",
    "http://example.com/a.jpg",
    "data:image/png;base64,AAAA",
    "blob:https://example.com/image-id",
    "//cdn.example.com/a.jpg",
  ])("preserves already absolute media URL %s", (url) => {
    expect(resolveBackendMediaUrl(url)).toBe(url);
  });

  it.each([null, undefined, ""])("preserves empty media value %s", (url) => {
    expect(resolveBackendMediaUrl(url)).toBe(url);
  });

  it("does not duplicate slashes when the API base has a path prefix", () => {
    axios.defaults.baseURL = "https://api.example.test/backend/api/";

    expect(resolveBackendMediaUrl("/storage/categories/a.jpg"))
      .toBe("https://api.example.test/backend/storage/categories/a.jpg");
  });
});
