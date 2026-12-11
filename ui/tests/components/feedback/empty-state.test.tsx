import { render, screen } from "@testing-library/react";
import { Layers } from "lucide-react";
import { describe, expect, it } from "vitest";

import { EmptyState } from "@/components/feedback/empty-state";

describe("EmptyState", () => {
  it("shows the title, the description and the actions", () => {
    render(
      <EmptyState icon={Layers} title="No products yet" description="Upload a catalog to start.">
        <button type="button">Upload</button>
      </EmptyState>,
    );

    expect(screen.getByRole("heading", { name: "No products yet" })).toBeInTheDocument();
    expect(screen.getByText("Upload a catalog to start.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Upload" })).toBeInTheDocument();
  });

  it("omits the description when none is given", () => {
    const { container } = render(<EmptyState icon={Layers} title="No products yet" />);

    expect(container.querySelector("p")).not.toBeInTheDocument();
  });
});
