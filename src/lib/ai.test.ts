import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./sheets", () => ({ appendUsage: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@ai-sdk/openai", () => ({ createOpenAI: () => () => ({}) }));

// Override the global `after` mock so we can also exercise the fire-and-forget
// fallback when there is no request context.
const { afterMock } = vi.hoisted(() => ({ afterMock: vi.fn() }));
vi.mock("next/server", () => ({ after: afterMock }));

import { isAIConfigured, recordModelUsage } from "./ai";
import { appendUsage } from "./sheets";

beforeEach(() => {
  vi.clearAllMocks();
  // Default: `after` runs its callback immediately (request context present).
  afterMock.mockImplementation((cb: () => unknown) => {
    void cb();
  });
  delete process.env.OPENAI_PRICE_INPUT_PER_MTOK;
  delete process.env.OPENAI_PRICE_CACHED_INPUT_PER_MTOK;
  delete process.env.OPENAI_PRICE_OUTPUT_PER_MTOK;
});

describe("isAIConfigured", () => {
  it("reflects OPENAI_API_KEY", () => {
    expect(isAIConfigured()).toBe(false);
    process.env.OPENAI_API_KEY = "sk-test";
    expect(isAIConfigured()).toBe(true);
    delete process.env.OPENAI_API_KEY;
  });
});

describe("recordModelUsage", () => {
  it("logs-only when no usage is reported", async () => {
    await recordModelUsage("analyzeMealImage", 2, undefined);
    expect(appendUsage).not.toHaveBeenCalled();
  });

  it("persists a usage row with token counts", async () => {
    await recordModelUsage("analyzeMealImage", 2, {
      inputTokens: 1000,
      outputTokens: 500,
      totalTokens: 1500,
    } as never);
    expect(appendUsage).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "analyzeMealImage",
        images: 2,
        input_tokens: 1000,
        output_tokens: 500,
        total_tokens: 1500,
      }),
    );
  });

  it("computes an estimated cost when prices are configured", async () => {
    process.env.OPENAI_PRICE_INPUT_PER_MTOK = "3";
    process.env.OPENAI_PRICE_OUTPUT_PER_MTOK = "15";
    await recordModelUsage("coach", 0, {
      inputTokens: 1000,
      outputTokens: 500,
      totalTokens: 1500,
      inputTokenDetails: { cacheReadTokens: 400 },
    } as never);
    const recorded = vi.mocked(appendUsage).mock.calls[0][0];
    expect(recorded.cost_usd).toBeGreaterThan(0);
  });

  it("swallows usage-persistence failures and logs them", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(appendUsage).mockRejectedValueOnce(new Error("boom"));

    await recordModelUsage("analyzeMealImage", 2, {
      inputTokens: 1,
      outputTokens: 1,
      totalTokens: 2,
    } as never);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(errSpy).toHaveBeenCalledWith(
      "recordModelUsage: failed to persist usage row",
      expect.anything(),
    );
    errSpy.mockRestore();
  });

  it("falls back to fire-and-forget when after() has no request context", async () => {
    afterMock.mockImplementation(() => {
      throw new Error("no request context");
    });

    await recordModelUsage("analyzeMealImage", 2, {
      inputTokens: 1,
      outputTokens: 1,
      totalTokens: 2,
    } as never);

    expect(appendUsage).toHaveBeenCalled();
  });
});