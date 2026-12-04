// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { fileToResizedDataUrl } from "./image";

afterEach(() => {
  vi.restoreAllMocks();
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

  it("downscales oversized images and returns a JPEG data URL", async () => {
    stubBrowser();
    const drawImage = vi.fn();
    const toDataUrl = "data:image/jpeg;base64,resized";
    const context = { drawImage } as unknown as CanvasRenderingContext2D;

    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context);
    const toDataURL = vi
      .spyOn(HTMLCanvasElement.prototype, "toDataURL")
      .mockReturnValue(toDataUrl);

    const url = await fileToResizedDataUrl({} as File, 50);

    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 50, 50);
    expect(toDataURL).toHaveBeenCalledWith("image/jpeg", 0.88);
    expect(url).toBe(toDataUrl);
  });

  it("rejects when reading the file fails", async () => {
    class FailingFileReader {
      result: string | null = null;
      error: Error | null = new Error("read failed");
      onload: (() => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      readAsDataURL() {
        queueMicrotask(() => this.onerror?.(this.error));
      }
    }
    vi.stubGlobal("FileReader", FailingFileReader);

    await expect(fileToResizedDataUrl({} as File)).rejects.toThrow("read failed");
  });
});