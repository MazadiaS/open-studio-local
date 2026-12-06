"use client"

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { cn } from "@/lib/utils"

type Option<T> = { value: T; label: string; description?: string }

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
      <SelectContent alignItemWithTrigger={false}>
        <SelectGroup>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.description ? (
                <span className="flex flex-col gap-0.5 py-0.5">
                  <span className="font-medium">{option.label}</span>
                  <span className="text-xs text-muted-foreground">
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
