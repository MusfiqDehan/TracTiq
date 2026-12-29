import { execSync } from "node:child_process";
import path from "node:path";
import { expect, test } from "@playwright/test";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8003";

async function resetSeedState() {
  try {
    const res = await fetch(`${API_URL}/api/test/reset`, { method: "POST" });
    if (res.ok) return;
  } catch {
    // fallback to CLI reset
  }
  const repoRoot = path.resolve(__dirname, "../..");
  execSync("uv run seed-db --reset", {
    cwd: path.join(repoRoot, "backend"),
    stdio: "inherit",
  });
}

test.describe("TracTiq Platform Expansion E2E", () => {
  test("Landing -> Contact form -> Super-Admin Login -> Contact Inbox triage", async ({
    page,
  }) => {
    await resetSeedState();

    // 1. Public Landing Page renders executive hero & navigation
    await page.goto("/");
    await expect(page.getByTestId("landing-cta-register")).toBeVisible();
    await expect(page.getByTestId("landing-cta-contact")).toBeVisible();

    // 2. Navigate to Contact page and submit an inquiry
    await page.getByTestId("landing-cta-contact").click();
    await expect(page).toHaveURL(/\/contact$/);
    await page.fill("#contact-name", "Morgan Rivera");
    await page.fill("#contact-email", "morgan@orbit-logistics.io");
    await page.fill("#contact-company", "Orbit Logistics");
    await page.fill(
      "#contact-message",
      "Interested in running 40-seat L10 town halls with LiveKit SFU."
    );
    await page.getByTestId("contact-submit-btn").click();
    await expect(page.getByTestId("contact-confirmation")).toBeVisible();

    // 3. Sign in via /login as Super-Admin (Avery Admin) with real Argon2 password
    await page.goto("/login");
    await page.fill("#login-email", "avery@acme.test");
    await page.fill("#login-password", "tractiq-demo-2026");
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/\/teams\/team_/);

    // 4. Open Admin Panel -> Platform Super-Admin tab and verify inquiry appears
    await page.goto("/admin");
    await expect(page.getByTestId("admin-tab-platform")).toBeVisible();
    await page.getByTestId("admin-tab-platform").click();
    await expect(page.getByText("Morgan Rivera")).toBeVisible();
    await expect(page.getByText("Orbit Logistics")).toBeVisible();
  });

  test("Multi-tenant self-registration -> Admin disables Rocks -> Workspace enforces flag", async ({
    page,
  }) => {
    await resetSeedState();

    await page.goto("/register");
    await page.fill("#reg-name", "Priya Nair");
    await page.fill("#reg-email", "priya@vertex-eos.io");
    await page.fill("#reg-password", "StrongPass!2026");
    await page.fill("#reg-company", "Vertex EOS");
    await page.fill("#reg-team", "Leadership");
    await page.getByTestId("register-submit-btn").click();

    await expect(page).toHaveURL(/\/teams\/team_/);
    await expect(page.getByText("Leadership Team")).toBeVisible();

    // Open Admin Panel as new Company Admin and toggle 'rocks' off
    await page.goto("/admin");
    await expect(page.getByTestId("admin-tab-features")).toBeVisible();
    await expect(page.getByTestId("admin-tab-platform")).toHaveCount(0); // Not Super-Admin
    await page.getByTestId("admin-tab-features").click();
    await page.getByTestId("company-flag-rocks").click();

    // Return to workspace and confirm Rocks section shows disabled notice
    await page.getByRole("button", { name: /Open Leadership Workspace/i }).click();
    await expect(page.getByTestId("rocks-disabled-notice")).toBeVisible();
  });

  test("Two-browser real-time Team Chat sync between Member and Observer", async ({
    browser,
  }) => {
    await resetSeedState();

    const memberCtx = await browser.newContext();
    const observerCtx = await browser.newContext();
    const memberPage = await memberCtx.newPage();
    const observerPage = await observerCtx.newPage();

    await memberPage.goto("/teams/team_lead?as=u2");
    await observerPage.goto("/teams/team_lead?as=u5");

    // Open Team Comms drawer in both windows and wait for live WebSocket connection
    await memberPage.getByTestId("open-comms-btn").click();
    await observerPage.getByTestId("open-comms-btn").click();
    await expect(observerPage.getByText("Connected")).toBeVisible({ timeout: 5000 });

    const uniqueMsg = "Q4 Scorecard is ready for our L10 review!";
    await memberPage.getByTestId("chat-input").fill(uniqueMsg);
    await memberPage.getByTestId("chat-send-btn").click();

    // Observer receives message in real time over /api/ws/teams/{teamId}/comms
    await expect(observerPage.getByText(uniqueMsg)).toBeVisible({ timeout: 5000 });

    // Switch both to Team Huddle and join built-in Local WebRTC room
    await memberPage.getByRole("button", { name: /Team Huddle/i }).click();
    await observerPage.getByRole("button", { name: /Team Huddle/i }).click();

    await memberPage.getByTestId("join-call-btn").click();
    await observerPage.getByTestId("join-call-btn").click();

    await expect(memberPage.getByTestId("media-call-stage")).toBeVisible({ timeout: 5000 });
    await expect(observerPage.getByTestId("media-call-stage")).toBeVisible({ timeout: 5000 });
    await expect(memberPage.getByText(/2 participants/i)).toBeVisible({ timeout: 5000 });
    await expect(observerPage.getByText(/2 participants/i)).toBeVisible({ timeout: 5000 });

    // Observer is listen-only; Member has mic/cam/screen buttons
    await expect(memberPage.getByTestId("call-toggle-mic")).toBeVisible();
    await expect(observerPage.getByTestId("call-toggle-mic")).toHaveCount(0);

    await memberPage.getByTestId("leave-call-btn").click();
    await observerPage.getByTestId("leave-call-btn").click();

    await memberCtx.close();
    await observerCtx.close();
  });
});
