// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import katex from "katex";
import { renderContent, renderMarkdown } from "./markdown.js";

const CURRENCY_SENTENCE =
  "The truth is, I don't know whether Harley-Davidson equity is worth $33 or $20 or $45 -- it depends on execution.";

beforeEach(() => {
  globalThis.katex = katex;
});

afterEach(() => {
  delete globalThis.katex;
});

describe("inline math tokenization (GFM hugging rules)", () => {
  it("leaves currency amounts as plain text", () => {
    const html = renderMarkdown(CURRENCY_SENTENCE);
    expect(html).toContain("$33");
    expect(html).toContain("$20");
    expect(html).toContain("$45");
    expect(html).not.toContain("katex");
  });

  it("rejects '$5 to $10' style ranges", () => {
    const html = renderMarkdown("The price ranges from $5 to $10 today.");
    expect(html).toContain("$5");
    expect(html).toContain("$10");
    expect(html).not.toContain("katex");
  });

  it("renders real inline formulas via KaTeX", () => {
    const html = renderMarkdown("Euler wrote $e^{i\\pi} + 1 = 0$ down.");
    expect(html).toContain('class="katex"');
    expect(html).not.toContain("$e^{");
  });

  it("renders inline formulas inside headings and list items", () => {
    const html = renderMarkdown("### The area of a circle: $A = \\pi r^2$\n- radius $r > 0$ is positive");
    expect(html).toContain('class="katex"');
    expect((html.match(/class="katex"/g) || []).length).toBe(2);
  });

  it("does not touch inline code containing dollar signs", () => {
    const html = renderMarkdown("Use `$x^2$` literally or `awk '{print $1}'`.");
    expect(html).toContain("<code>$x^2$</code>");
    expect(html).toContain("<code>awk '{print $1}'</code>");
    expect(html).not.toContain('class="katex"');
  });

  it("does not touch code blocks containing dollar signs", () => {
    const html = renderMarkdown("```\ncost=$(($a + $b))\n```");
    expect(html).toContain("cost=$(($a + $b))");
    expect(html).not.toContain('class="katex"');
  });

  it("ignores escaped \\$ amounts", () => {
    const html = renderMarkdown("Escaped price \\$5 and \\$10 stays literal.");
    expect(html).toContain("\\$5");
    expect(html).toContain("\\$10");
    expect(html).not.toContain('class="katex"');
  });

  it("rejects a closing delimiter followed by a digit", () => {
    const html = renderMarkdown("Mixing units $x$100 is ambiguous text.");
    expect(html).toContain("$x$100");
    expect(html).not.toContain('class="katex"');
  });

  it("falls back to raw text when KaTeX is unavailable", () => {
    delete globalThis.katex;
    const html = renderMarkdown("Compute $a * b * c$ here.");
    expect(html).toContain("$a * b * c$");
    // Fallback must survive the emphasis rule.
    expect(html).not.toContain("<em>");
  });

  it("protects formula bodies from markdown emphasis rules", () => {
    const html = renderMarkdown("The product $a * b * c$ appears twice: $a * b * c$.");
    expect(html).not.toContain("<em>");
    expect((html.match(/class="katex"/g) || []).length).toBe(2);
  });
});

describe("block math ($$)", () => {
  it("keeps multiline $$ blocks as a single escaped text node", () => {
    const html = renderMarkdown("$$\na * b * c\n$$");
    expect(html).toContain("a * b * c");
    // LaTeX source must not pass through markdown inline rules.
    expect(html).not.toContain("<em>");
    expect(html).not.toContain("<code>");
  });

  it("flushes an unclosed $$ block", () => {
    const html = renderMarkdown("$$\n\\int_0^1 x dx");
    expect(html).toContain("\\int_0^1 x dx");
    expect(html).toContain("$$");
  });
});

describe("renderContent end-to-end", () => {
  it("renders currency sentences without katex markup", () => {
    const element = document.createElement("div");
    renderContent(element, CURRENCY_SENTENCE);
    expect(element.innerHTML).toContain("$33");
    expect(element.innerHTML).not.toContain("katex");
  });

  it("renders real inline formulas inside the DOM", () => {
    const element = document.createElement("div");
    renderContent(element, "So we get $E = mc^2$.");
    expect(element.innerHTML).toContain('class="katex"');
  });
});
