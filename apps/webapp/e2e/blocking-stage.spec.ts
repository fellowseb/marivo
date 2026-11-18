import { expect, test } from "@playwright/test";
import { deleteE2eUser, signIn } from "./clerk-auth";

/**
 * E2E smoke test for the blocking stage editor (#210): sign in, create a
 * play, open the Blocking tab, add a prop on the Konva stage, check it is
 * autosaved (survives a reload), select it on the canvas and delete it,
 * then undo. A fresh Clerk user is created per run and deleted afterwards.
 */
test("blocking stage editor: add prop, persist across reload, select, delete, undo", async ({
  page,
  request,
}) => {
  const user = await signIn(page, request);
  try {
    // create a new empty play
    await page.goto("/plays/new/empty");
    await page.getByPlaceholder(/Othello/).fill("E2E Blocking Play");
    await page.getByRole("button", { name: "Create" }).click();
    await page.waitForURL(/\/plays\/edit\//);
    const uri = new URL(page.url()).pathname.split("/").pop()!;

    await page.goto(`/plays/edit/${uri}/blocking`);

    // stage editor toolbar is shown (owner has blockingWrite)
    const addProp = page.getByRole("button", { name: "Add prop" });
    await expect(addProp).toBeVisible();
    const canvas = page.getByRole("application", { name: "Stage" });
    await expect(canvas).toBeVisible();

    // add a prop: it appears in the (visually hidden) element list
    const propItem = page.getByRole("button", { name: "Prop 1" });
    await addProp.click();
    await expect(propItem).toHaveCount(1);

    // wait for the debounced autosave, then reload: the prop persisted
    await page.waitForTimeout(2500);
    await page.reload();
    await expect(page.getByRole("button", { name: "Add prop" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Prop 1" })).toHaveCount(1);

    // click the stage center (the prop sits at the plan center) to select it
    const box = (await canvas.boundingBox())!;
    await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } });
    const deleteBtn = page.getByRole("button", { name: "Delete" });
    await expect(deleteBtn).toBeEnabled();

    // delete removes it, undo brings it back
    await deleteBtn.click();
    await expect(propItem).toHaveCount(0);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(propItem).toHaveCount(1);
  } finally {
    await deleteE2eUser(request, user.id);
  }
});
