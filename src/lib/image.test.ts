// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { fileToResizedDataUrl } from "./image";

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubBrowser() {
  class FakeFileReader {
    result: string | null = null;
    onload: (() => void) | null = null;
    onerror: ((e: unknown) => void) | null = null;
    readAsDataURL() {
      this.result = "data:image/jpeg;base64,abc";
      queueMicrotask(() => this.onload?.());
    }
  }

  class FakeImage {
    width = 100;
    height = 100;
    onload: (() => void) | null = null;
    onerror: ((e: unknown) => void) | null = null;
    set src(_v: string) {
      queueMicrotask(() => this.onload?.());
    }
    get src() {
      return "";
    }
  }

  vi.stubGlobal("FileReader", FakeFileReader);
  vi.stubGlobal("Image", FakeImage);
}

describe("fileToResizedDataUrl", () => {
  it("falls back to the raw data URL when the 2d canvas is unavailable", async () => {
    stubBrowser();
    // jsdom's canvas.getContext('2d') returns null — so image.ts returns the input.
    const url = await fileToResizedDataUrl({} as File);
    expect(url).toBe("data:image/jpeg;base64,abc");
  });

  it("still resolves when given a smaller max edge (scaling math runs)", async () => {
    stubBrowser();
    const url = await fileToResizedDataUrl({} as File, 50);
    expect(url).toBe("data:image/jpeg;base64,abc");
  });
});