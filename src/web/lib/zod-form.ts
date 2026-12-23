import { type FormEvent, useId, useRef, useState } from "react";
import { z } from "zod";
import { useI18n } from "../i18n";
import type { TranslationKey } from "../i18n/en";

export type FieldErrors = Partial<Record<string, string>>;

const MONEY_PATTERN = /^-?\d+(\.\d{1,2})?$/;
const INTEGER_PATTERN = /^-?\d+$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function moneyText() {
  return z
    .string()
    .trim()
    .transform((value) => value.replace(/,/g, ""))
    .pipe(z.string().regex(MONEY_PATTERN, "validation.money"));
}

export const fv = {
  text: (max: number) =>
    z.string().trim().min(1, "validation.required").max(max, "validation.tooLong"),
  optionalText: (max: number) => z.string().trim().max(max, "validation.tooLong"),
  choice: () => z.string().min(1, "validation.choose"),
  date: () => z.string().min(1, "validation.required").regex(DATE_PATTERN, "validation.date"),
  integer: (min: number, max: number) =>
    z
      .string()
      .trim()
      .min(1, "validation.required")
      .regex(INTEGER_PATTERN, "validation.integer")
      .transform(Number)
      .pipe(z.number().min(min, "validation.range").max(max, "validation.range")),
  optionalInteger: (min: number, max: number) =>
    z
      .string()
      .trim()
      .regex(/^(-?\d+)?$/, "validation.integer")
      .transform((value) => (value === "" ? null : Number(value)))
      .pipe(z.number().min(min, "validation.range").max(max, "validation.range").nullable()),
  money: ({ allowNegative = false, allowZero = true } = {}) =>
    z
      .string()
      .trim()
      .min(1, "validation.required")
      .pipe(moneyText())
      .transform((value) => Math.round(Number(value) * 100))
      .refine((cents) => allowNegative || cents >= 0, "validation.positive")
      .refine((cents) => allowZero || cents !== 0, "validation.nonZero"),
  optionalMoney: ({ allowNegative = false } = {}) =>
    z
      .string()
      .trim()
      .refine((value) => value === "" || MONEY_PATTERN.test(value.replace(/,/g, "")), {
        message: "validation.money",
      })
      .transform((value) =>
        value === "" ? null : Math.round(Number(value.replace(/,/g, "")) * 100),
      )
      .refine((cents) => cents === null || allowNegative || cents >= 0, "validation.positive"),
};

export function fieldErrorsOf(error: z.ZodError): FieldErrors {
  const errors: FieldErrors = {};
  for (const issue of error.issues) {
    const field = String(issue.path[0] ?? "");
    if (field && !errors[field]) errors[field] = issue.message;
  }
  return errors;
}

export function useZodForm<S extends z.ZodTypeAny>(schema: S, values: z.input<S>) {
  const { t } = useI18n();
  const baseId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const edited = useRef(new Set<string>());
  const [errors, setErrors] = useState<FieldErrors>({});

  const errorId = (name: string) => `${baseId}-${name}-error`;

  function messageFor(name: string): string | undefined {
    const key = errors[name];
    if (!key) return undefined;
    const translated: string | undefined = t(key as TranslationKey);
    return translated || t("validation.invalid");
  }

  function validateField(name: string) {
    if (!edited.current.has(name)) return;
    const result = schema.safeParse(values);
    const message = result.success ? undefined : fieldErrorsOf(result.error)[name];
    setErrors((prev) => (prev[name] === message ? prev : { ...prev, [name]: message }));
  }

  function edit(name: string) {
    edited.current.add(name);
    setErrors((prev) => (prev[name] ? { ...prev, [name]: undefined } : prev));
  }

  function field(name: string) {
    const invalid = Boolean(errors[name]);
    return {
      id: `${baseId}-${name}`,
      name,
      "aria-invalid": invalid || undefined,
      "aria-describedby": invalid ? errorId(name) : undefined,
      onInput: () => edit(name),
      onBlur: () => validateField(name),
    };
  }

  function select(name: string) {
    const { onInput, ...props } = field(name);
    return props;
  }

  function reset() {
    edited.current.clear();
    setErrors({});
  }

  function handleSubmit(onValid: (data: z.output<S>) => unknown) {
    return (event: FormEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const result = schema.safeParse(values);
      if (!result.success) {
        const next = fieldErrorsOf(result.error);
        for (const name of Object.keys(next)) edited.current.add(name);
        setErrors(next);
        requestAnimationFrame(() =>
          formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
        );
        return;
      }
      setErrors({});
      void onValid(result.data);
    };
  }

  return {
    formRef,
    field,
    select,
    edit,
    reset,
    error: messageFor,
    errorId,
    invalid: (name: string) => Boolean(errors[name]),
    handleSubmit,
  };
}

export type ZodForm = ReturnType<typeof useZodForm>;
