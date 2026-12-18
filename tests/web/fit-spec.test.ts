import { describe, expect, test } from "bun:test";
import { fitSpec } from "../../src/web/components/organisms/dashboard/fit-spec";

const donut = {
  mark: { type: "arc", innerRadius: 56 },
  encoding: {
    theta: { field: "amount", type: "quantitative" },
    color: { field: "label", type: "nominal", legend: { orient: "right" } },
  },
};
const bars = {
  mark: "bar",
  encoding: {
    x: { field: "cycle", type: "ordinal", axis: { labelAngle: 0 } },
    y: { field: "projectedFree", type: "quantitative", title: "USD" },
  },
};

describe("fitSpec", () => {
  test("shrinks a donut hole that does not fit the chart", () => {
    expect(fitSpec(donut, { width: 200, height: 88, compact: true }).mark).toEqual({
      type: "arc",
      innerRadius: 24,
    });
    expect(fitSpec(donut, { width: 600, height: 300, compact: false }).mark).toEqual(donut.mark);
  });

  test("drops legends and axis titles only when compact", () => {
    const compact = fitSpec(donut, { width: 200, height: 88, compact: true }).encoding as Record<
      string,
      Record<string, unknown>
    >;
    expect(compact.color?.legend).toBeNull();
    expect(fitSpec(donut, { width: 600, height: 300, compact: false }).encoding).toEqual(
      donut.encoding,
    );
    const axes = fitSpec(bars, { width: 200, height: 88, compact: true }).encoding as Record<
      string,
      Record<string, unknown>
    >;
    expect(axes.y).toMatchObject({ title: null, axis: { title: null, labelOverlap: true } });
    expect(axes.x?.axis).toMatchObject({ labelAngle: 0, labelFontSize: 10 });
  });
});
