"use client"

import { ClockIcon } from "lucide-react"

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { cn } from "@/lib/utils"

/** What an option costs: "from ✦ 67", "✦ 11 / 1k chars". */
type Price = { credits: number; prefix?: string; suffix?: string }

type Option<T> = {
  value: T
  label: string
  description?: string
  price?: Price
  /** Shown but not pickable (e.g. a model that is not installed). */
  disabled?: boolean
}

type OptionSelectProps<T extends string | number> = {
  label: string
  value: T
  options: Option<T>[]
  onValueChange: (value: T) => void
  /** Shows the label above the value, as the model picker does. */
  stacked?: boolean
  className?: string
}

/** One generation setting, picked from a short list. */
export function OptionSelect<T extends string | number>({
  label,
  value,
  options,
  onValueChange,
  stacked = false,
  className,
}: OptionSelectProps<T>) {
  // Options with a description render as two lines, with the price aside.
  const rich = options.some((option) => option.description)

  return (
    <Select
      items={options}
      value={value}
      onValueChange={(next) => onValueChange(next as T)}
    >
      <SelectTrigger
        aria-label={label}
        className={cn(
          "w-full font-semibold",
          stacked
            ? "rounded-xl px-3.5 data-[size=default]:h-14"
            : "rounded-[12px] px-3 text-[13px] data-[size=default]:h-10",
          className
        )}
      >
        {stacked ? (
          <span className="flex flex-col items-start gap-0.5">
            <span className="text-[11px]/3.5 font-normal text-muted-foreground">
              {label}
            </span>
            <SelectValue className="text-sm/4.5" />
          </span>
        ) : (
          <SelectValue />
        )}
      </SelectTrigger>
      <SelectContent
        alignItemWithTrigger={false}
        align="start"
        // Two-line options need room even under a narrow trigger.
        className={cn(rich && "min-w-[300px]")}
      >
        <SelectGroup>
          {options.map((option) => (
            <SelectItem
              key={option.value}
              value={option.value}
              disabled={option.disabled}
              className={cn(rich && "py-2.5")}
            >
              {rich ? (
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex items-center justify-between gap-3">
                    <span className="truncate">{option.label}</span>
                    {option.price && <OptionPrice price={option.price} />}
                  </span>
                  <span className="truncate text-xs font-normal text-muted-foreground">
                    {option.description}
                  </span>
                </span>
              ) : (
                option.label
              )}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}

function OptionPrice({ price }: { price: Price }) {
  return (
    <span className="flex shrink-0 items-center gap-1 text-xs font-normal text-muted-foreground">
      {price.prefix}
      <ClockIcon className="size-2.75 text-foreground" />
      <span className="font-semibold text-foreground">~{price.credits} min</span>
      {price.suffix}
    </span>
  )
}
