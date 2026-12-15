import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ICON_NAMES, Icon } from "@/components/Icon";

describe("Icon", () => {
  it("renders every IconName via lucide-react as a decorative SVG", () => {
    expect(ICON_NAMES.length).toBe(49);
    expect(ICON_NAMES).toContain("alertTriangle");
    expect(ICON_NAMES).toContain("arrowLeft");
    expect(ICON_NAMES).toContain("car");
    expect(ICON_NAMES).toContain("compass");
    expect(ICON_NAMES).toContain("footprints");
    expect(ICON_NAMES).toContain("history");
    expect(ICON_NAMES).toContain("locateFixed");
    expect(ICON_NAMES).toContain("map");
    expect(ICON_NAMES).toContain("maximize");
    expect(ICON_NAMES).toContain("messageSquare");
    expect(ICON_NAMES).not.toContain("sparkles");
    for (const name of ICON_NAMES) {
      const markup = renderToStaticMarkup(React.createElement(Icon, { name, size: 18 }));
      expect(markup, `icon "${name}" should render <svg>`).toContain("<svg");
      expect(markup).toContain('aria-hidden="true"');
      expect(markup).toContain('width="18"');
      expect(markup).toContain('height="18"');
    }
  });

  it("renders stop icon as a filled square without stroke", () => {
    const markup = renderToStaticMarkup(React.createElement(Icon, { name: "stop", size: 12 }));
    expect(markup).toContain('fill="currentColor"');
    expect(markup).toContain('stroke="none"');
  });
});
