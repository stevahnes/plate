// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/lib/image", () => ({ fileToResizedDataUrl: vi.fn(async () => "data:image/jpeg;base64,x") }));
vi.mock("@/app/actions/meals", () => ({
  analyzeMealImage: vi.fn(),
  refineMealAnalysis: vi.fn(),
  saveLog: vi.fn().mockResolvedValue({ ok: true }),
}));
vi.mock("@/app/actions/saved-foods", () => ({
  createSavedFood: vi.fn().mockResolvedValue({ ok: true }),
  recordSavedFoodUsage: vi.fn().mockResolvedValue(undefined),
}));

import { useRouter } from "next/navigation";
import { MealLogger } from "./meal-logger";
import { analyzeMealImage, refineMealAnalysis, saveLog } from "@/app/actions/meals";
import { createSavedFood, recordSavedFoodUsage } from "@/app/actions/saved-foods";
import type { SavedFood } from "@/lib/types";
import { toDateTimeLocalValue } from "@/lib/utils";

const analysis = {
  meal_type: "Lunch", description: "Chicken salad", food_name: "Chicken Salad",
  calories: 500, protein_g: 30, carbs_g: 40, fats_g: 20, cholesterol_mg: 50, fibre_g: 5,
};

const food: SavedFood = {
  id: "f1", name: "Rice", meal_type: "Lunch", location: "", serving_unit: "g", serving_size: 100,
  calories: 130, protein_g: 2, carbs_g: 28, fats_g: 0, cholesterol_mg: 0, fibre_g: 1,
  usage_count: 3, last_used_at: "", created_at: "",
};

// `vitest.setup.tsx` hands back a fresh router object per call, so pin a stable
// one to assert navigation against.
const router = {
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  back: vi.fn(),
  prefetch: vi.fn(),
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(saveLog).mockResolvedValue({ ok: true });
  vi.mocked(useRouter).mockReturnValue(router as never);
});

afterEach(() => {
  vi.useRealTimers();
});

// Each step here crosses an async server action plus a React transition, which
// comfortably exceeds RTL's 1s default once vitest runs files in parallel. Kept
// under vitest's 5s testTimeout so a genuine hang fails on the assertion (naming
// the element it waited for) rather than on the test timeout.
const SETTLE = { timeout: 3000 };

/** Drives the AI flow as far as a confirm screen that's ready to be acted on. */
async function reachConfirm(notes = "chicken salad") {
  vi.mocked(analyzeMealImage).mockResolvedValueOnce({ ok: true, data: analysis } as never);
  fireEvent.change(screen.getByLabelText(/Notes \(optional\)/), { target: { value: notes } });
  fireEvent.click(screen.getByText("Analyze with AI"));
  const save = await screen.findByText("Save meal", undefined, SETTLE);
  // The confirm screen paints while the analyze transition is still settling, and
  // the buttons stay disabled until it does. Clicking a disabled button is a
  // silent no-op, so without this the caller can strand itself waiting on a save
  // that never ran.
  await waitFor(() => expect(save.closest("button")).not.toBeDisabled(), SETTLE);
  return save;
}

/** Waits for the post-save confirmation on the re-blanked input phase. */
function findSavedConfirmation() {
  return screen.findByText(/Saved! Log another below\./, undefined, SETTLE);
}

describe("MealLogger input phase", () => {
  it("renders the photo input with an AI-disabled notice", () => {
    const { container } = render(<MealLogger aiEnabled={false} savedFoods={[]} returnTo="/log" />);
    expect(container.textContent).toContain("AI analysis is disabled");
  });

  it("switches to the Frequent tab and shows the empty state", () => {
    render(<MealLogger aiEnabled={true} savedFoods={[]} returnTo="/log" />);
    fireEvent.click(screen.getByText("Frequent"));
    expect(screen.getByText(/No saved foods yet/)).toBeTruthy();
  });

  it("shows an error when analyzing with no input", () => {
    render(<MealLogger aiEnabled={true} savedFoods={[]} returnTo="/log" />);
    fireEvent.click(screen.getByText("Analyze with AI"));
    expect(screen.getByText(/Add at least one photo or a short description/)).toBeTruthy();
  });
});

describe("MealLogger frequent flow", () => {
  it("picks a food, enters an amount, and saves", async () => {
    render(<MealLogger aiEnabled={false} savedFoods={[food]} returnTo="/log" />);
    fireEvent.click(screen.getByText("Frequent"));
    fireEvent.click(screen.getByText("Rice"));
    expect(await screen.findByText(/Amount \(g\)/)).toBeTruthy();

    fireEvent.click(screen.getByText("Continue"));
    expect(await screen.findByText("Save meal")).toBeTruthy();

    fireEvent.click(screen.getByText("Save meal"));
    await waitFor(() => expect(saveLog).toHaveBeenCalledWith(expect.objectContaining({ description: "Rice" })));
  });
});

describe("MealLogger AI flow", () => {
  it("analyzes and reaches the confirm screen", async () => {
    vi.mocked(analyzeMealImage).mockResolvedValueOnce({ ok: true, data: analysis } as never);
    render(<MealLogger aiEnabled={true} savedFoods={[]} returnTo="/log" />);
    fireEvent.change(screen.getByLabelText(/Notes \(optional\)/), { target: { value: "chicken salad" } });
    fireEvent.click(screen.getByText("Analyze with AI"));
    expect(await screen.findByText("Save meal")).toBeTruthy();
  });

  it("returns to input when analysis fails", async () => {
    vi.mocked(analyzeMealImage).mockResolvedValueOnce({ ok: false, error: "AI down" } as never);
    render(<MealLogger aiEnabled={true} savedFoods={[]} returnTo="/log" />);
    fireEvent.change(screen.getByLabelText(/Notes \(optional\)/), { target: { value: "x" } });
    fireEvent.click(screen.getByText("Analyze with AI"));
    expect(await screen.findByText(/AI down/)).toBeTruthy();
  });
});

/* ------------------------------------------------------------------ */
/* Saving keeps you on /add with a blank form; leaving is explicit.     */
/* ------------------------------------------------------------------ */

describe("MealLogger after a successful save", () => {
  it("stays on /add and confirms instead of navigating away", async () => {
    render(<MealLogger aiEnabled={true} savedFoods={[]} returnTo="/log" />);
    await reachConfirm();

    fireEvent.click(screen.getByText("Save meal"));

    // R9 — the reported bug: this used to push back to `returnTo` every time.
    expect(await findSavedConfirmation()).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();
    // …and we're back on a fresh entry, ready for the next item.
    expect(screen.getByText("Analyze with AI")).toBeTruthy();
    expect(router.refresh).toHaveBeenCalled();
  });

  // G8 — `reset()` had to grow to cover the fields the navigation used to hide.
  it("clears the notes carried over from the saved entry", async () => {
    render(<MealLogger aiEnabled={true} savedFoods={[]} returnTo="/log" />);
    await reachConfirm("leftover notes");

    fireEvent.click(screen.getByText("Save meal"));
    await findSavedConfirmation();

    expect(screen.getByLabelText(/Notes \(optional\)/)).toHaveValue("");
  });

  // G8 — `loggedAt` is lazily initialised once at mount, so without an explicit
  // re-stamp the second entry would silently inherit the first one's time.
  it("re-stamps the logged time for the next entry", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const first = new Date("2026-12-04T09:00:00");
    vi.setSystemTime(first);

    render(<MealLogger aiEnabled={true} savedFoods={[]} returnTo="/log" />);
    await reachConfirm();
    expect(screen.getByLabelText(/Date & time/)).toHaveValue(toDateTimeLocalValue(first));

    // Two hours pass before they actually hit save.
    const later = new Date("2026-12-04T11:00:00");
    vi.setSystemTime(later);
    fireEvent.click(screen.getByText("Save meal"));
    await findSavedConfirmation();

    await reachConfirm("second meal");
    expect(screen.getByLabelText(/Date & time/)).toHaveValue(toDateTimeLocalValue(later));
  });

  // R10 — leaving is now a deliberate act.
  it("navigates to returnTo when Done is pressed", async () => {
    render(<MealLogger aiEnabled={true} savedFoods={[]} returnTo="/log" />);
    await reachConfirm();
    fireEvent.click(screen.getByText("Save meal"));
    await findSavedConfirmation();

    fireEvent.click(screen.getAllByText("Done")[0]);

    expect(router.push).toHaveBeenCalledWith("/log");
  });

  it("offers Done from the confirm screen too", async () => {
    render(<MealLogger aiEnabled={true} savedFoods={[]} returnTo="/" />);
    await reachConfirm();

    fireEvent.click(screen.getByText("Done"));

    expect(router.push).toHaveBeenCalledWith("/");
    expect(saveLog).not.toHaveBeenCalled();
  });

  it("drops the confirmation once the next entry begins", async () => {
    render(<MealLogger aiEnabled={true} savedFoods={[]} returnTo="/log" />);
    await reachConfirm();
    fireEvent.click(screen.getByText("Save meal"));
    await findSavedConfirmation();

    fireEvent.change(screen.getByLabelText(/Notes \(optional\)/), { target: { value: "next" } });

    expect(screen.queryByText(/Saved! Log another below\./)).toBeNull();
  });

  it("records usage when the meal came from a frequent food", async () => {
    render(<MealLogger aiEnabled={false} savedFoods={[food]} returnTo="/log" />);
    fireEvent.click(screen.getByText("Frequent"));
    fireEvent.click(screen.getByText("Rice"));
    fireEvent.click(await screen.findByText("Continue", undefined, SETTLE));
    fireEvent.click(await screen.findByText("Save meal", undefined, SETTLE));

    await waitFor(() => expect(recordSavedFoodUsage).toHaveBeenCalledWith("f1"), SETTLE);
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe("MealLogger after a failed save", () => {
  // G9 — the confirmation must not fire on a save that didn't happen, and the
  // draft must survive so it can be retried.
  it("keeps the draft and shows the error", async () => {
    vi.mocked(saveLog).mockResolvedValue({ ok: false, error: "Sheet locked" });
    render(<MealLogger aiEnabled={true} savedFoods={[]} returnTo="/log" />);
    await reachConfirm();

    fireEvent.click(screen.getByText("Save meal"));

    expect(await screen.findByText(/Sheet locked/, undefined, SETTLE)).toBeTruthy();
    expect(screen.queryByText(/Saved! Log another below\./)).toBeNull();
    expect(screen.getByText("Save meal")).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("surfaces a thrown action instead of stranding the spinner", async () => {
    vi.mocked(saveLog).mockRejectedValue(new Error("network down"));
    render(<MealLogger aiEnabled={true} savedFoods={[]} returnTo="/log" />);
    await reachConfirm();

    fireEvent.click(screen.getByText("Save meal"));

    expect(await screen.findByText(/network down/, undefined, SETTLE)).toBeTruthy();
    expect(screen.queryByText(/Saved! Log another below\./)).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* Confirm-phase flows. Recovered from b73d0ec, which a force-push      */
/* dropped from main; rebased onto `reachConfirm` so these wait for the  */
/* confirm screen's buttons to be enabled before clicking them.          */
/* ------------------------------------------------------------------ */

describe("MealLogger confirm-phase flows", () => {
  it("challenges the AI and updates the estimate", async () => {
    render(<MealLogger aiEnabled={true} savedFoods={[]} returnTo="/log" />);
    await reachConfirm("salad");

    vi.mocked(refineMealAnalysis).mockResolvedValueOnce({
      ok: true,
      data: { ...analysis, reply: "You're right — lowered it.", calories: 400 },
    } as never);
    fireEvent.change(screen.getByPlaceholderText(/was a small portion/), {
      target: { value: "seems high" },
    });
    fireEvent.click(screen.getByLabelText("Send to the AI"));

    expect(await screen.findByText(/lowered it/, undefined, SETTLE)).toBeTruthy();
  });

  it("saves as a frequent food via createSavedFood", async () => {
    render(<MealLogger aiEnabled={true} savedFoods={[]} returnTo="/log" />);
    await reachConfirm("salad");

    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.change(screen.getByLabelText(/Unit/), { target: { value: "portion" } });
    fireEvent.click(screen.getByText("Save meal"));

    await waitFor(() => expect(saveLog).toHaveBeenCalled(), SETTLE);
    await waitFor(
      () =>
        expect(createSavedFood).toHaveBeenCalledWith(
          expect.objectContaining({ serving_unit: "portion" }),
        ),
      SETTLE,
    );
  });

  it("attaches and then removes a photo", async () => {
    const { container } = render(<MealLogger aiEnabled={false} savedFoods={[]} returnTo="/log" />);
    const upload = container.querySelector('input[type="file"][multiple]') as HTMLInputElement;
    fireEvent.change(upload, {
      target: { files: [new File(["x"], "a.jpg", { type: "image/jpeg" })] },
    });

    const removeBtn = await screen.findByLabelText("Remove photo 1", undefined, SETTLE);
    fireEvent.click(removeBtn);

    expect(screen.queryByLabelText("Remove photo 1")).toBeNull();
  });
});
