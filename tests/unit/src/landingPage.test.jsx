// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import LandingPage from "../../../src/pages/LandingPage";

afterEach(cleanup);
const page = (user) => render(<LandingPage user={user} onNavigate={() => {}} flaggedCount={0} savedCount={0} />);

describe("LandingPage greeting", () => {
  it("uses the first part of the email", () => {
    page({ email: "jane.doe@x.test", displayName: null });
    expect(screen.getByText(/, Jane\./)).toBeTruthy();
  });

  it("prefers the display name", () => {
    page({ email: "jd@x.test", displayName: "Jane" });
    expect(screen.getByText(/, Jane\./)).toBeTruthy();
  });

  it("falls back to 'there'", () => {
    page(null);
    expect(screen.getByText(/, there\./)).toBeTruthy();
  });
});
