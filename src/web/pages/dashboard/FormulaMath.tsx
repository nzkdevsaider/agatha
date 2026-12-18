import { Badge } from "@/components/ui/badge";
import { TriangleAlert } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import {
  type FormulaExpr,
  type FormulaTerm,
  type MetricEvaluation,
  formatFormulaValue,
} from "../../../core/dashboard";
import { useI18n } from "../../i18n";
import type { TranslationKey } from "../../i18n/en";

type Mode = "symbols" | "values";

function findTerm(terms: FormulaTerm[], id: string): FormulaTerm {
  const found = terms.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`Unknown formula term: ${id}`);
  return found;
}

function joined<T>(parts: T[], operator: string, render: (part: T) => ReactNode): ReactNode {
  return [...parts.entries()].map(([position, part]) => (
    <Fragment key={`operand-${position}`}>
      {position > 0 && <mo>{operator}</mo>}
      {render(part)}
    </Fragment>
  ));
}

function renderExpr(expr: FormulaExpr, terms: FormulaTerm[], mode: Mode): ReactNode {
  switch (expr.kind) {
    case "term": {
      const found = findTerm(terms, expr.id);
      return mode === "symbols" ? (
        <mi>{found.symbol}</mi>
      ) : (
        <mn>{formatFormulaValue(found.value, found.unit)}</mn>
      );
    }
    case "sum": {
      const found = findTerm(terms, expr.id);
      if (mode === "symbols") {
        return (
          <mrow>
            <mo>∑</mo>
            <msub>
              <mi>{found.symbol}</mi>
              <mi>i</mi>
            </msub>
          </mrow>
        );
      }
      const items = found.items ?? [];
      if (items.length === 0) return <mn>{formatFormulaValue(0, found.unit)}</mn>;
      return joined(items, "+", (item) => <mn>{formatFormulaValue(item.value, found.unit)}</mn>);
    }
    case "round":
      return (
        <mrow>
          <mi>round</mi>
          <mo>(</mo>
          {renderExpr(expr.arg, terms, mode)}
          <mo>)</mo>
        </mrow>
      );
    case "op": {
      if (expr.op === "÷") {
        const [numerator, denominator] = expr.args;
        return (
          <mfrac>
            <mrow>{numerator && renderExpr(numerator, terms, mode)}</mrow>
            <mrow>{denominator && renderExpr(denominator, terms, mode)}</mrow>
          </mfrac>
        );
      }
      return (
        <mrow>
          {joined(expr.args, expr.op, (arg) =>
            arg.kind === "op" ? (
              <mrow>
                <mo>(</mo>
                {renderExpr(arg, terms, mode)}
                <mo>)</mo>
              </mrow>
            ) : (
              renderExpr(arg, terms, mode)
            ),
          )}
        </mrow>
      );
    }
  }
}

export function MismatchBadge({ verified }: { verified: boolean }) {
  const { t } = useI18n();
  if (verified) return null;
  return (
    <Badge variant="outline" className="h-auto whitespace-normal text-danger">
      <TriangleAlert aria-hidden="true" />
      {t("dashboard.unverified")}
    </Badge>
  );
}

export function Sources({ sources }: { sources: string[] }) {
  const { t } = useI18n();
  return (
    <p className="text-muted-foreground text-xs">
      {t("dashboard.sources")}:{" "}
      {sources.map((source, index) => (
        <Fragment key={source}>
          {index > 0 && ", "}
          <code className="[overflow-wrap:anywhere]">{source}</code>
        </Fragment>
      ))}
    </p>
  );
}

export function MetricFormula({ metric }: { metric: MetricEvaluation }) {
  const { t, money, secret, privateMode } = useI18n();
  return (
    <div className="flex flex-col gap-3">
      <math
        display="block"
        aria-label={privateMode ? undefined : metric.text}
        className="overflow-x-auto text-lg"
      >
        <mrow>
          <mi>{metric.symbol}</mi>
          <mo>=</mo>
          {renderExpr(metric.expr, metric.terms, "symbols")}
        </mrow>
      </math>
      {!privateMode && (
        <math display="block" className="overflow-x-auto tabular-nums">
          <mrow>
            <mo>=</mo>
            {renderExpr(metric.expr, metric.terms, "values")}
            <mo>=</mo>
            <mn>{formatFormulaValue(metric.value, metric.unit)}</mn>
          </mrow>
        </math>
      )}
      <MismatchBadge verified={metric.verified} />
      <dl className="flex flex-col gap-2 text-sm">
        {metric.terms.map((term) => (
          <div key={term.id} className="flex flex-col gap-0.5">
            <dt className="flex items-baseline gap-2">
              <math>
                <mi>{term.symbol}</mi>
              </math>
              <span>{t(`dashboard.term.${term.id}` as TranslationKey)}</span>
            </dt>
            <dd className="flex flex-col gap-1 ps-5">
              <Sources sources={term.sources} />
              {term.items && term.items.length > 0 && (
                <details className="text-xs">
                  <summary className="cursor-pointer text-muted-foreground">
                    {t("dashboard.items")} ({term.items.length})
                  </summary>
                  <ul className="mt-1 flex flex-col gap-0.5">
                    {[...term.items.entries()].map(([position, item]) => (
                      <li
                        key={`${item.label}-${position}`}
                        className="flex justify-between gap-3 tabular-nums"
                      >
                        <span className="[overflow-wrap:anywhere]">{secret(item.label)}</span>
                        <span>{money(item.value)}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
