import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

export interface ChoiceProps<T> {
  label: string
  value: T
  options: readonly T[]
  onChange: (value: T) => void
  show: (option: T) => React.ReactNode
  /** The words for what is shown as an icon */
  describe?: (option: T) => string | undefined
  isDisabled?: (option: T) => boolean
}

/** One of a few options, all of them in sight */
export function Choice<T extends string | number>({
  label,
  value,
  options,
  onChange,
  show,
  describe,
  isDisabled,
}: ChoiceProps<T>) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      spacing={0}
      aria-label={label}
      value={String(value)}
      onValueChange={(picked) => {
        const option = options.find((option) => String(option) === picked)
        if (option !== undefined) onChange(option)
      }}
    >
      {options.map((option) => (
        <ToggleGroupItem
          key={option}
          value={String(option)}
          aria-label={describe?.(option)}
          title={describe?.(option)}
          disabled={isDisabled?.(option)}
        >
          {show(option)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
