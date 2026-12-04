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
import { analyzeMealImage, refineMealAnalysis, saveLog, type AnalyzeResult } from "@/app/actions/meals";
import { createSavedFood, recordSavedFoodUsage } from "@/app/actions/saved-foods";
import { fileToResizedDataUrl } from "@/lib/image";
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

/* ------------------------------------------------------------------ */
/* Additional input / confirm phase edge cases.                        */
/* ------------------------------------------------------------------ */

describe("MealLogger frequent-food search and amount", () => {
  const banana: SavedFood = { ...food, id: "f2", name: "Banana", usage_count: 5 };

  it("sorts and filters the frequent-food list", () => {
    const { container } = render(
      <MealLogger aiEnabled={false} savedFoods={[food, banana]} returnTo="/log" />,
    );
    fireEvent.click(screen.getByText("Frequent"));

    // Sorted by usage_count desc → Banana before Rice.
    expect(container.textContent!.indexOf("Banana")).toBeLessThan(container.textContent!.indexOf("Rice"));

    fireEvent.change(screen.getByPlaceholderText("Search saved foods"), {
      target: { value: "ric" },
    });
    expect(screen.getByText("Rice")).toBeTruthy();
    expect(screen.queryByText("Banana")).toBeNull();
  });

  it("returns to the picker from the amount screen", async () => {
    render(<MealLogger aiEnabled={false} savedFoods={[food]} returnTo="/log" />);
    fireEvent.click(screen.getByText("Frequent"));
    fireEvent.click(screen.getByText("Rice"));
    expect(await screen.findByText(/Amount \(g\)/)).toBeTruthy();

    fireEvent.click(screen.getByText("Back"));
    expect(screen.getByPlaceholderText("Search saved foods")).toBeTruthy();
  });

  it("rejects a non-positive amount", async () => {
    render(<MealLogger aiEnabled={false} savedFoods={[food]} returnTo="/log" />);
    fireEvent.click(screen.getByText("Frequent"));
    fireEvent.click(screen.getByText("Rice"));
    await screen.findByText(/Amount \(g\)/);

    fireEvent.change(screen.getByLabelText("Amount (g)"), { target: { value: "0" } });
    fireEvent.click(screen.getByText("Continue"));
    expect(screen.getByText(/Enter an amount greater than 0/)).toBeTruthy();
  });
});

describe("MealLogger photo handling", () => {
  it("ignores an empty file selection", () => {
    const { container } = render(<MealLogger aiEnabled={false} savedFoods={[]} returnTo="/log" />);
    const upload = container.querySelector('input[type="file"][multiple]') as HTMLInputElement;
    fireEvent.change(upload, { target: { files: [] } });
    expect(screen.queryByAltText(/Meal/)).toBeNull();
  });

  it("caps uploads at five photos", async () => {
    const { container } = render(<MealLogger aiEnabled={false} savedFoods={[]} returnTo="/log" />);
    const upload = container.querySelector('input[type="file"][multiple]') as HTMLInputElement;
    const five = Array.from({ length: 5 }, (_, i) => new File(["x"], `f${i}.jpg`, { type: "image/jpeg" }));
    fireEvent.change(upload, { target: { files: five } });
    await waitFor(() => expect(screen.getAllByAltText(/Meal/)).toHaveLength(5), SETTLE);

    fireEvent.change(upload, { target: { files: [new File(["x"], "f6.jpg", { type: "image/jpeg" })] } });
    expect(await screen.findByText(/You can attach up to 5 photos/)).toBeTruthy();
  });

  it("reports a file that could not be read", async () => {
    vi.mocked(fileToResizedDataUrl).mockRejectedValueOnce(new Error("read failed"));
    const { container } = render(<MealLogger aiEnabled={false} savedFoods={[]} returnTo="/log" />);
    const upload = container.querySelector('input[type="file"][multiple]') as HTMLInputElement;
    fireEvent.change(upload, { target: { files: [new File(["x"], "a.jpg", { type: "image/jpeg" })] } });
    expect(await screen.findByText(/Couldn't read one of those images/)).toBeTruthy();
  });

  it("accepts a photo from the camera input, then opens both pickers", async () => {
    const { container } = render(<MealLogger aiEnabled={false} savedFoods={[]} returnTo="/log" />);
    const camera = container.querySelector('input[type="file"]:not([multiple])') as HTMLInputElement;
    fireEvent.change(camera, { target: { files: [new File(["x"], "a.jpg", { type: "image/jpeg" })] } });
    expect(await screen.findByLabelText("Remove photo 1", undefined, SETTLE)).toBeTruthy();

    fireEvent.click(screen.getByText("Take photo"));
    fireEvent.click(screen.getByText("Upload more"));
  });
});

describe("MealLogger analysis failure", () => {
  it("returns to input when the analyze action throws", async () => {
    vi.mocked(analyzeMealImage).mockRejectedValueOnce(new Error("boom"));
    render(<MealLogger aiEnabled={true} savedFoods={[]} returnTo="/log" />);
    fireEvent.change(screen.getByLabelText(/Notes \(optional\)/), { target: { value: "x" } });
    fireEvent.click(screen.getByText("Analyze with AI"));
    expect(await screen.findByText("boom", undefined, SETTLE)).toBeTruthy();
    expect(screen.getByText("Analyze with AI")).toBeTruthy();
  });

  it("analyzes a photo, shows thumbnails, and grounds the challenge on it", async () => {
    const { container } = render(<MealLogger aiEnabled={true} savedFoods={[]} returnTo="/log" />);
    const upload = container.querySelector('input[type="file"][multiple]') as HTMLInputElement;
    fireEvent.change(upload, { target: { files: [new File(["x"], "a.jpg", { type: "image/jpeg" })] } });
    await screen.findByLabelText("Remove photo 1", undefined, SETTLE);

    let resolveAnalyze!: (v: AnalyzeResult) => void;
    vi.mocked(analyzeMealImage).mockReturnValueOnce(new Promise((r) => (resolveAnalyze = r)));
    fireEvent.click(screen.getByText("Analyze with AI"));
    expect(await screen.findByAltText("Analyzing 1", undefined, SETTLE)).toBeTruthy();

    resolveAnalyze({ ok: true, data: analysis } as AnalyzeResult);
    expect(await screen.findByAltText("Meal 1", undefined, SETTLE)).toBeTruthy();

    vi.mocked(refineMealAnalysis).mockResolvedValueOnce({
      ok: true,
      data: { ...analysis, reply: "ok" },
    } as never);
    fireEvent.change(screen.getByPlaceholderText(/was a small portion/), { target: { value: "check" } });
    fireEvent.click(screen.getByLabelText("Send to the AI"));
    await screen.findByText("ok", undefined, SETTLE);
    expect(refineMealAnalysis).toHaveBeenCalledWith(
      expect.objectContaining({ base64Images: [{ data: "data:image/jpeg;base64,x" }] }),
    );
  });
});

describe("MealLogger refine failure", () => {
  it("shows a refine error response", async () => {
    render(<MealLogger aiEnabled={true} savedFoods={[]} returnTo="/log" />);
    await reachConfirm();
    vi.mocked(refineMealAnalysis).mockResolvedValueOnce({ ok: false, error: "nope" } as never);
    fireEvent.change(screen.getByPlaceholderText(/was a small portion/), { target: { value: "x" } });
    fireEvent.click(screen.getByLabelText("Send to the AI"));
    expect(await screen.findByText("nope", undefined, SETTLE)).toBeTruthy();
  });

  it("surfaces a thrown refine error", async () => {
    render(<MealLogger aiEnabled={true} savedFoods={[]} returnTo="/log" />);
    await reachConfirm();
    vi.mocked(refineMealAnalysis).mockRejectedValueOnce(new Error("boom"));
    fireEvent.change(screen.getByPlaceholderText(/was a small portion/), { target: { value: "x" } });
    fireEvent.click(screen.getByLabelText("Send to the AI"));
    expect(await screen.findByText("boom", undefined, SETTLE)).toBeTruthy();
  });

  it("ignores an empty challenge on Enter", async () => {
    render(<MealLogger aiEnabled={true} savedFoods={[]} returnTo="/log" />);
    await reachConfirm();
    fireEvent.keyDown(screen.getByPlaceholderText(/was a small portion/), { key: "Enter" });
    expect(refineMealAnalysis).not.toHaveBeenCalled();
  });
});

describe("MealLogger confirm-phase editing", () => {
  it("edits description, meal type, location, and macros", async () => {
    render(<MealLogger aiEnabled={true} savedFoods={[]} returnTo="/log" />);
    await reachConfirm();

    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Bigger salad" } });
    expect(screen.getByLabelText("Description")).toHaveValue("Bigger salad");

    fireEvent.change(screen.getByLabelText("Meal type"), { target: { value: "Dinner" } });
    expect(screen.getByLabelText("Meal type")).toHaveValue("Dinner");

    fireEvent.change(screen.getByLabelText("Location"), { target: { value: "Home" } });
    expect(screen.getByLabelText("Location")).toHaveValue("Home");

    fireEvent.change(screen.getByLabelText(/Calories/), { target: { value: "600" } });
    expect(screen.getByLabelText(/Calories/)).toHaveValue(600);
  });

  it("auto-maps the meal type from the logged time", async () => {
    render(<MealLogger aiEnabled={true} savedFoods={[]} returnTo="/log" />);
    await reachConfirm();
    fireEvent.change(screen.getByLabelText(/Date & time/), { target: { value: "2026-12-04T08:30" } });
    expect(screen.getByLabelText("Meal type")).toHaveValue("Breakfast");
  });

  it("edits the frequent-food name and quantity", async () => {
    render(<MealLogger aiEnabled={true} savedFoods={[]} returnTo="/log" />);
    await reachConfirm();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Greek Salad" } });
    fireEvent.change(screen.getByLabelText("Quantity"), { target: { value: "2" } });
    expect(screen.getByLabelText("Name")).toHaveValue("Greek Salad");
    expect(screen.getByLabelText("Quantity")).toHaveValue(2);
  });
});

describe("MealLogger save validation", () => {
  it("requires a date and time before saving", async () => {
    render(<MealLogger aiEnabled={true} savedFoods={[]} returnTo="/log" />);
    await reachConfirm();
    fireEvent.change(screen.getByLabelText(/Date & time/), { target: { value: "" } });
    fireEvent.click(screen.getByText("Save meal"));
    expect(await screen.findByText(/Please set the date and time/)).toBeTruthy();
  });

  it("clears the confirmation when the location is edited", async () => {
    render(<MealLogger aiEnabled={true} savedFoods={[]} returnTo="/log" />);
    await reachConfirm();
    fireEvent.click(screen.getByText("Save meal"));
    await findSavedConfirmation();

    fireEvent.change(screen.getByLabelText("Location (optional)"), { target: { value: "Cafe" } });
    expect(screen.queryByText(/Saved! Log another below\./)).toBeNull();
  });
});

describe("MealLogger tabs and catalog bookkeeping", () => {
  it("switches back to the photo tab", () => {
    render(<MealLogger aiEnabled={false} savedFoods={[]} returnTo="/log" />);
    fireEvent.click(screen.getByText("Frequent"));
    fireEvent.click(screen.getByText("Photo"));
    expect(screen.getByLabelText(/Notes \(optional\)/)).toBeTruthy();
  });

  it("logs a catalog-save failure without failing the save", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(createSavedFood).mockResolvedValue({ ok: false, error: "catalog down" } as never);
    render(<MealLogger aiEnabled={true} savedFoods={[]} returnTo="/log" />);
    await reachConfirm();

    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.change(screen.getByLabelText(/Unit/), { target: { value: "portion" } });
    fireEvent.click(screen.getByText("Save meal"));
    await findSavedConfirmation();

    expect(errSpy).toHaveBeenCalledWith("createSavedFood failed", "catalog down");
    errSpy.mockRestore();
  });
});
